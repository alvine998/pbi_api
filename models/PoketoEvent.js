const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

module.exports = sequelize.define("PoketoEvent", {
  id: { type: DataTypes.STRING, primaryKey: true },
  transactionId: { type: DataTypes.INTEGER, allowNull: false },
  type: { type: DataTypes.STRING, allowNull: false },
}, { updatedAt: false });
