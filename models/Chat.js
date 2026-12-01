const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

// One support conversation per user. sessionId = `user-<userId>`.
const ChatMessage = sequelize.define("ChatMessage", {
  sessionId: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  text: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
  type: {
    type: DataTypes.STRING,
    defaultValue: "text",
  },
  senderId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  senderRole: {
    type: DataTypes.STRING, // "user" | "admin"
    allowNull: false,
    defaultValue: "user",
  },
  readAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
});

module.exports = ChatMessage;
