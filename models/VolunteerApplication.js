const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");
const VolunteerProgram = require("./VolunteerProgram");
const User = require("./User");

const VolunteerApplication = sequelize.define(
  "VolunteerApplication",
  {
    programId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    notes: {
      type: DataTypes.TEXT,
    },
    status: {
      type: DataTypes.ENUM("pending", "approved", "rejected"),
      defaultValue: "pending",
    },
    reviewedBy: {
      type: DataTypes.INTEGER,
    },
    reviewedAt: {
      type: DataTypes.DATE,
    },
    rejectionReason: {
      type: DataTypes.TEXT,
    },
  },
  {
    indexes: [
      {
        unique: true,
        fields: ["programId", "userId"],
      },
    ],
  }
);

VolunteerProgram.hasMany(VolunteerApplication, {
  as: "applications",
  foreignKey: "programId",
  onDelete: "CASCADE",
});
VolunteerApplication.belongsTo(VolunteerProgram, {
  as: "program",
  foreignKey: "programId",
});
VolunteerApplication.belongsTo(User, {
  as: "user",
  foreignKey: "userId",
});

module.exports = VolunteerApplication;
