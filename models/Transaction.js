const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Transaction = sequelize.define("Transaction", {
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  transactionNumber: {
    type: DataTypes.STRING,
    unique: true,
  },
  items: {
    type: DataTypes.TEXT,
    get() {
      const value = this.getDataValue("items");
      return value ? JSON.parse(value) : [];
    },
    set(value) {
      this.setDataValue("items", JSON.stringify(value));
    },
  },
  subtotal: {
    type: DataTypes.DECIMAL(15, 2),
    allowNull: false,
  },
  discountAmount: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0,
  },
  voucherCode: {
    type: DataTypes.STRING,
  },
  voucherDiscount: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0,
  },
  tax: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0,
  },
  total: {
    type: DataTypes.DECIMAL(15, 2),
    allowNull: false,
  },
  paymentMethod: {
    type: DataTypes.ENUM(
      "cash",
      "credit_card",
      "debit_card",
      "e_wallet",
      "bank_transfer",
      "poketo"
    ),
    defaultValue: "cash",
  },
  paymentStatus: {
    type: DataTypes.ENUM("pending", "paid", "failed", "refunded"),
    defaultValue: "pending",
  },
  status: {
    type: DataTypes.ENUM("pending", "processing", "completed", "cancelled"),
    defaultValue: "pending",
  },
  checkoutKey: { type: DataTypes.STRING(64), unique: true },
  checkoutHash: DataTypes.STRING(64),
  shipping: DataTypes.JSON,
  shippingCost: DataTypes.INTEGER,
  environment: DataTypes.STRING(10),
  invoiceId: { type: DataTypes.STRING, unique: true },
  invoiceStatus: DataTypes.STRING(20),
  paymentUrl: DataTypes.TEXT,
  paymentChannel: DataTypes.STRING(40),
  totalAmount: DataTypes.DECIMAL(15, 2),
  expiresAt: DataTypes.DATE,
  paidAt: DataTypes.DATE,
  notes: {
    type: DataTypes.TEXT,
  },
}, {
  indexes: [{ name: "pending_invoices", fields: ["environment", "paymentStatus", "expiresAt"] }],
});

// Generate transaction number before create
Transaction.beforeCreate(async (transaction) => {
  if (transaction.transactionNumber) return;
  const date = new Date();
  const prefix = `TRX${date.getFullYear()}${String(
    date.getMonth() + 1
  ).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const count = await Transaction.count({
    where: sequelize.where(
      sequelize.fn("DATE", sequelize.col("createdAt")),
      sequelize.fn("DATE", date)
    ),
  });
  transaction.transactionNumber = `${prefix}${String(count + 1).padStart(
    4,
    "0"
  )}`;
});

Transaction.prototype.toJSON = function () {
  const { checkoutKey, checkoutHash, ...data } = this.get({ plain: true });
  return data;
};

module.exports = Transaction;
