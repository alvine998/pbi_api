const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Notification = sequelize.define("Notification", {
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  message: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: "Unread",
  },
  type: {
    type: DataTypes.STRING,
    defaultValue: "info",
  },
  category: {
    type: DataTypes.STRING,
    defaultValue: "Sistem",
  },
  referenceType: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  referenceId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  sender: {
    type: DataTypes.STRING,
    defaultValue: "System",
  },
});

module.exports = Notification;
