const { Op, fn, col } = require("sequelize");
const ChatMessage = require("../models/Chat");
const User = require("../models/User");
const hub = require("../helpers/chatHub");

/**
 * Resolve the caller and verify access to a session.
 * Regular users may only touch `user-<theirId>`; admins may touch any.
 */
async function authorize(req, sessionId) {
  const user = await User.findByPk(req.user.id, {
    attributes: ["id", "name", "role"],
  });
  if (!user) return { error: [401, "Unauthorized", "User not found"] };
  const isAdmin = hub.isAdminRole(user.role);
  if (sessionId !== null && !isAdmin && sessionId !== hub.sessionFor(user.id)) {
    return { error: [403, "Forbidden", "Not your chat session"] };
  }
  return { user, isAdmin };
}

const fail = (res, [status, error, message]) =>
  res.status(status).json({ error, message });

const uidOf = (sessionId) => parseInt(sessionId.replace("user-", ""), 10);

// Current user's own session id
exports.getMySession = async (req, res) => {
  res.json({ sessionId: hub.sessionFor(req.user.id) });
};

// Admin: list conversations with last message + unread count
exports.getSessions = async (req, res) => {
  try {
    const auth = await authorize(req, null);
    if (auth.error) return fail(res, auth.error);
    if (!auth.isAdmin) {
      return res.status(403).json({ error: "Forbidden", message: "Admin access required" });
    }

    const latest = await ChatMessage.findAll({
      attributes: [[fn("MAX", col("id")), "id"]],
      group: ["sessionId"],
      raw: true,
    });
    const last = await ChatMessage.findAll({
      where: { id: { [Op.in]: latest.map((l) => l.id) } },
      order: [["createdAt", "DESC"]],
    });
    const unread = await ChatMessage.findAll({
      attributes: ["sessionId", [fn("COUNT", col("id")), "count"]],
      where: { senderRole: "user", readAt: null },
      group: ["sessionId"],
      raw: true,
    });
    const unreadMap = Object.fromEntries(unread.map((u) => [u.sessionId, Number(u.count)]));

    const userIds = last.map((m) => uidOf(m.sessionId)).filter((n) => !Number.isNaN(n));
    const users = await User.findAll({
      where: { id: { [Op.in]: userIds } },
      attributes: ["id", "name", "avatar"],
    });
    const userMap = Object.fromEntries(users.map((u) => [u.id, u]));

    res.json(
      last.map((m) => {
        const uid = uidOf(m.sessionId);
        return {
          sessionId: m.sessionId,
          userId: uid,
          userName: userMap[uid]?.name || `User ${uid}`,
          userAvatar: userMap[uid]?.avatar || null,
          lastMessage: m.text,
          lastMessageAt: m.createdAt,
          unreadCount: unreadMap[m.sessionId] || 0,
          online: hub.isOnline(uid),
        };
      })
    );
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.getMessages = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const auth = await authorize(req, sessionId);
    if (auth.error) return fail(res, auth.error);

    const { page = 1, limit = 50 } = req.query;
    const lim = Math.min(parseInt(limit) || 50, 200);
    const pg = Math.max(parseInt(page) || 1, 1);

    // Page 1 = most recent messages; returned oldest -> newest
    const { count, rows } = await ChatMessage.findAndCountAll({
      where: { sessionId },
      limit: lim,
      offset: (pg - 1) * lim,
      order: [["createdAt", "DESC"], ["id", "DESC"]],
    });

    res.json({
      totalItems: count,
      totalPages: Math.ceil(count / lim),
      currentPage: pg,
      items: rows.reverse(),
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.sendMessage = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const auth = await authorize(req, sessionId);
    if (auth.error) return fail(res, auth.error);

    const text = typeof req.body.text === "string" ? req.body.text.trim() : "";
    if (!text) {
      return res.status(400).json({ error: "Bad Request", message: "text is required" });
    }
    if (text.length > 4000) {
      return res.status(400).json({ error: "Bad Request", message: "text too long" });
    }

    const message = await ChatMessage.create({
      sessionId,
      text,
      type: req.body.type || "text",
      senderId: auth.user.id,
      senderRole: auth.isAdmin ? "admin" : "user",
    });

    hub.broadcast(sessionId, { event: "message", message });
    res.status(201).json(message);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

// Mark messages from the *other* side as read
exports.markRead = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const auth = await authorize(req, sessionId);
    if (auth.error) return fail(res, auth.error);

    const fromRole = auth.isAdmin ? "user" : "admin";
    const [updated] = await ChatMessage.update(
      { readAt: new Date() },
      { where: { sessionId, senderRole: fromRole, readAt: null } }
    );
    if (updated > 0) {
      hub.broadcast(sessionId, { event: "read", by: auth.isAdmin ? "admin" : "user" });
    }
    res.json({ updated });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.deleteMessage = async (req, res) => {
  try {
    const { sessionId, messageId } = req.params;
    const auth = await authorize(req, sessionId);
    if (auth.error) return fail(res, auth.error);

    const message = await ChatMessage.findOne({
      where: { id: messageId, sessionId },
    });
    if (!message) {
      return res.status(404).json({ error: "Not Found", message: "Message not found" });
    }
    if (!auth.isAdmin && message.senderId !== auth.user.id) {
      return res.status(403).json({ error: "Forbidden", message: "Cannot delete others' messages" });
    }

    await message.destroy();
    hub.broadcast(sessionId, { event: "deleted", messageId: message.id });
    res.json({ message: "Message deleted successfully" });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};
