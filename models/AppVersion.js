const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const AppVersion = sequelize.define("AppVersion", {
  platform: {
    type: DataTypes.ENUM("android", "ios", "all"),
    allowNull: false,
    unique: true,
    defaultValue: "all",
  },
  latestVersion: {
    type: DataTypes.STRING(50),
    allowNull: false,
  },
  minSupportedVersion: {
    type: DataTypes.STRING(50),
    allowNull: false,
  },
  forceUpdate: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  updateTitle: {
    type: DataTypes.STRING(255),
    defaultValue: "Pembaruan Tersedia",
  },
  updateMessage: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  storeUrl: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  isActive: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
});

module.exports = AppVersion;
