const { Op, fn, col, where: sqlWhere } = require("sequelize");
const Notification = require("../models/Notification");
const User = require("../models/User");

/**
 * Create a notification for a single user.
 * Never throws so callers' primary business flow is unaffected.
 */
const createUserNotification = async ({
  userId,
  title,
  message,
  type = "info",
  category = "Sistem",
  referenceType = null,
  referenceId = null,
  sender = "System",
}) => {
  try {
    if (!userId || !title || !message) {
      return null;
    }

    return await Notification.create({
      userId,
      title,
      message,
      status: "Unread",
      type,
      category,
      referenceType,
      referenceId,
      sender,
    });
  } catch (error) {
    console.error("Failed to create notification:", error.message);
    return null;
  }
};

/**
 * Send a notification to all admin users.
 */
const notifyAdmins = async ({
  title,
  message,
  type = "info",
  category = "Sistem",
  referenceType = null,
  referenceId = null,
  sender = "System",
}) => {
  try {
    const admins = await User.findAll({
      where: sqlWhere(fn("LOWER", col("role")), "admin"),
      attributes: ["id"],
    });

    if (!admins.length) {
      return [];
    }

    const records = admins.map((admin) => ({
      userId: admin.id,
      title,
      message,
      status: "Unread",
      type,
      category,
      referenceType,
      referenceId,
      sender,
    }));

    return await Notification.bulkCreate(records);
  } catch (error) {
    console.error("Failed to notify admins:", error.message);
    return [];
  }
};

/**
 * Broadcast a notification to specific userIds or all active users.
 */
const broadcastNotification = async ({
  title,
  message,
  type = "info",
  category = "Sistem",
  referenceType = null,
  referenceId = null,
  sender = "System",
  userIds = null,
}) => {
  try {
    let targetIds = [];

    if (Array.isArray(userIds) && userIds.length > 0) {
      targetIds = [...new Set(userIds.map((id) => parseInt(id, 10)).filter(Boolean))];
    } else {
      const users = await User.findAll({
        where: {
          status: { [Op.ne]: "Deleted" },
        },
        attributes: ["id"],
      });
      targetIds = users.map((u) => u.id);
    }

    if (!targetIds.length) {
      return [];
    }

    const records = targetIds.map((uid) => ({
      userId: uid,
      title,
      message,
      status: "Unread",
      type,
      category,
      referenceType,
      referenceId,
      sender,
    }));

    return await Notification.bulkCreate(records);
  } catch (error) {
    console.error("Failed to broadcast notification:", error.message);
    return [];
  }
};

module.exports = {
  createUserNotification,
  notifyAdmins,
  broadcastNotification,
};
