const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");
const Product = require("./Product");

const CartItem = sequelize.define(
  "CartItem",
  {
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    productId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
      validate: { min: 1 },
    },
  },
  {
    indexes: [{ unique: true, fields: ["userId", "productId"] }],
  }
);

CartItem.belongsTo(Product, { foreignKey: "productId", as: "product" });

module.exports = CartItem;
