const Notification = require("../models/Notification");
const User = require("../models/User");
const { Op } = require("sequelize");
const { broadcastNotification } = require("../helpers/notificationHelper");

const isAdminUser = async (req) => {
  if (req.user?.role && req.user.role.toLowerCase() === "admin") {
    return true;
  }
  if (!req.user?.id) {
    return false;
  }
  const user = await User.findByPk(req.user.id, { attributes: ["id", "role"] });
  return Boolean(user && user.role && user.role.toLowerCase() === "admin");
};

exports.listNotifications = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      status,
      category,
      search,
      userId,
      scope,
    } = req.query;

    const parsedLimit = Math.max(1, parseInt(limit, 10) || 10);
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const offset = (parsedPage - 1) * parsedLimit;

    const admin = await isAdminUser(req);
    const where = {};

    if (admin && scope === "all") {
      if (userId) {
        where.userId = parseInt(userId, 10);
      }
    } else if (admin && userId) {
      where.userId = parseInt(userId, 10);
    } else {
      where.userId = req.user.id;
    }

    if (status) {
      where.status = status;
    }

    if (category) {
      where.category = category;
    }

    if (search) {
      where[Op.or] = [
        { title: { [Op.like]: `%${search}%` } },
        { message: { [Op.like]: `%${search}%` } },
      ];
    }

    const [{ count, rows }, unreadCount] = await Promise.all([
      Notification.findAndCountAll({
        where,
        limit: parsedLimit,
        offset,
        order: [["createdAt", "DESC"]],
      }),
      Notification.count({
        where: {
          userId: where.userId || req.user.id,
          status: "Unread",
        },
      }),
    ]);

    res.json({
      totalItems: count,
      totalPages: Math.ceil(count / parsedLimit),
      currentPage: parsedPage,
      unreadCount,
      items: rows,
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.getUnreadCount = async (req, res) => {
  try {
    const unreadCount = await Notification.count({
      where: {
        userId: req.user.id,
        status: "Unread",
      },
    });
    res.json({ unreadCount });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.getNotificationById = async (req, res) => {
  try {
    const { id } = req.params;
    const notification = await Notification.findByPk(id);

    if (!notification) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Notification not found" });
    }

    const admin = await isAdminUser(req);
    if (notification.userId !== req.user.id && !admin) {
      return res
        .status(403)
        .json({ error: "Forbidden", message: "Access denied" });
    }

    res.json(notification);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.createNotification = async (req, res) => {
  try {
    const {
      userId,
      userIds,
      broadcast,
      title,
      message,
      status = "Unread",
      type = "info",
      category = "Sistem",
      referenceType = null,
      referenceId = null,
      sender,
    } = req.body;

    if (!title || !message) {
      return res.status(400).json({
        error: "Validation Error",
        message: "title and message are required",
      });
    }

    const admin = await isAdminUser(req);
    const senderName = sender || req.user?.name || req.user?.email || "System";

    if (broadcast || (Array.isArray(userIds) && userIds.length > 0)) {
      if (!admin) {
        return res.status(403).json({
          error: "Forbidden",
          message: "Admin access required to broadcast notifications",
        });
      }

      const created = await broadcastNotification({
        title,
        message,
        type,
        category,
        referenceType,
        referenceId,
        sender: senderName,
        userIds: broadcast ? null : userIds,
      });

      return res.status(201).json({
        message: `Notification sent to ${created.length} user(s)`,
        count: created.length,
        items: created,
      });
    }

    const targetUserId = userId ? parseInt(userId, 10) : req.user.id;
    if (targetUserId !== req.user.id && !admin) {
      return res.status(403).json({
        error: "Forbidden",
        message: "Admin access required to notify other users",
      });
    }

    const notification = await Notification.create({
      userId: targetUserId,
      title,
      message,
      status,
      type,
      category,
      referenceType,
      referenceId,
      sender: senderName,
    });
    res.status(201).json(notification);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.markRead = async (req, res) => {
  try {
    const { id } = req.params;
    const notification = await Notification.findByPk(id);
    if (!notification) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Notification not found" });
    }

    const admin = await isAdminUser(req);
    if (notification.userId !== req.user.id && !admin) {
      return res
        .status(403)
        .json({ error: "Forbidden", message: "Access denied" });
    }

    await notification.update({ status: "Read" });
    res.json({ message: "Notification marked as read", notification });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.markAllRead = async (req, res) => {
  try {
    const [updatedCount] = await Notification.update(
      { status: "Read" },
      {
        where: {
          userId: req.user.id,
          status: "Unread",
        },
      }
    );

    res.json({
      message: "All notifications marked as read",
      updatedCount,
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    const notification = await Notification.findByPk(id);

    if (!notification) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Notification not found" });
    }

    const admin = await isAdminUser(req);
    if (notification.userId !== req.user.id && !admin) {
      return res
        .status(403)
        .json({ error: "Forbidden", message: "Access denied" });
    }

    await notification.destroy();
    res.json({ message: "Notification deleted successfully" });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};
