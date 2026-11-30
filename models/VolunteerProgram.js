const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const VolunteerProgram = sequelize.define("VolunteerProgram", {
  title: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  description: {
    type: DataTypes.TEXT,
  },
  quota: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  location: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  schedule: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  status: {
    type: DataTypes.ENUM("active", "inactive", "completed"),
    defaultValue: "active",
  },
  createdBy: {
    type: DataTypes.INTEGER,
  },
});

module.exports = VolunteerProgram;
