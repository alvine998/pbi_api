const Transaction = require("../models/Transaction");
const Voucher = require("../models/Voucher");
const User = require("../models/User");
const sequelize = require("../config/database");
const { releaseStock, reserveLatePayment } = require("../services/martCheckout");
const { logActivity } = require("../helpers/activityLogger");

async function visibleTo(req) {
  const user = await User.findByPk(req.user.id, { attributes: ["role"] });
  return user?.role?.toLowerCase() === "admin" ? {} : { userId: req.user.id };
}

exports.listTransactions = async (req, res) => {
  try {
    const { page = 1, limit = 10, userId, status, paymentStatus } = req.query;
    const offset = (page - 1) * limit;

    const where = await visibleTo(req);
    if (userId && !where.userId) {
      where.userId = userId;
    }
    if (status) {
      where.status = status;
    }
    if (paymentStatus) {
      where.paymentStatus = paymentStatus;
    }

    const { count, rows } = await Transaction.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [["createdAt", "DESC"], ["id", "DESC"]],
    });

    res.json({
      totalItems: count,
      totalPages: Math.ceil(count / limit),
      currentPage: parseInt(page),
      items: rows,
    });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.getTransactionById = async (req, res) => {
  try {
    const { id } = req.params;
    const transaction = await Transaction.findOne({ where: { id, ...await visibleTo(req) } });

    if (!transaction) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Transaction not found" });
    }

    res.json(transaction);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.getTransactionByNumber = async (req, res) => {
  try {
    const { transactionNumber } = req.params;
    const transaction = await Transaction.findOne({
      where: { transactionNumber, ...await visibleTo(req) },
    });

    if (!transaction) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Transaction not found" });
    }

    res.json(transaction);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.createTransaction = async (req, res) => {
  try {
    const {
      userId,
      items,
      subtotal,
      discountAmount,
      voucherCode,
      tax,
      paymentMethod,
      notes,
    } = req.body;

    if (paymentMethod === "poketo") {
      return res.status(400).json({ message: "Gunakan /v1/transactions/checkout." });
    }
    let voucherDiscount = 0;

    // Apply voucher if provided
    if (voucherCode) {
      const voucher = await Voucher.findOne({
        where: { code: voucherCode.toUpperCase() },
      });

      if (voucher && voucher.status === "active") {
        const now = new Date();
        const isValid =
          (!voucher.startDate || new Date(voucher.startDate) <= now) &&
          (!voucher.endDate || new Date(voucher.endDate) >= now) &&
          (!voucher.usageLimit || voucher.usedCount < voucher.usageLimit) &&
          subtotal >= (voucher.minPurchase || 0);

        if (isValid) {
          if (voucher.discountType === "percentage") {
            voucherDiscount = (subtotal * voucher.discountValue) / 100;
            if (voucher.maxDiscount && voucherDiscount > voucher.maxDiscount) {
              voucherDiscount = parseFloat(voucher.maxDiscount);
            }
          } else {
            voucherDiscount = parseFloat(voucher.discountValue);
          }

          // Update voucher used count
          await voucher.update({ usedCount: voucher.usedCount + 1 });
        }
      }
    }

    const total =
      parseFloat(subtotal) -
      parseFloat(discountAmount || 0) -
      voucherDiscount +
      parseFloat(tax || 0);

    const transaction = await Transaction.create({
      userId,
      items,
      subtotal,
      discountAmount: discountAmount || 0,
      voucherCode: voucherCode ? voucherCode.toUpperCase() : null,
      voucherDiscount,
      tax: tax || 0,
      total: total > 0 ? total : 0,
      paymentMethod,
      notes,
    });

    await logActivity(
      req,
      "create",
      "Transaction",
      transaction.id,
      `Created transaction ${transaction.transactionNumber}`
    );

    res.status(201).json(transaction);
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.updateTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, paymentStatus, notes } = req.body;

    const transaction = await sequelize.transaction(async t => {
      const order = await Transaction.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!order) return null;
      if (order.paymentMethod === "poketo") {
        if (paymentStatus !== undefined) throw new Error("Status pembayaran dikelola oleh Poketo.");
        if (status !== undefined && status !== order.status) {
          if (order.paymentStatus !== "paid") throw new Error("Pembayaran belum lunas.");
          if (order.status === "pending" && status === "processing") {
            if (!await reserveLatePayment(order, t)) throw new Error("Stok belum tersedia.");
          } else if (order.status !== "processing" || status !== "completed") {
            throw new Error("Status pesanan tidak valid.");
          }
        }
      }
      if (order.checkoutKey && order.paymentMethod === "cash" && status !== undefined) {
        if (order.status !== "processing" || !["cancelled", "completed"].includes(status)) {
          throw new Error("Status pesanan COD tidak valid.");
        }
        if (status === "cancelled") {
          if (order.paymentStatus === "paid" || paymentStatus === "paid") {
            throw new Error("Pesanan COD sudah dibayar.");
          }
          await releaseStock(order, t);
        }
      }
      const nextPayment = order.checkoutKey && order.paymentMethod === "cash" && status === "cancelled"
        ? "failed" : paymentStatus;
      return order.update({ status, paymentStatus: nextPayment, notes }, { transaction: t });
    });
    if (!transaction) return res.status(404).json({ message: "Transaction not found" });
    await logActivity(
      req,
      "update",
      "Transaction",
      transaction.id,
      `Updated transaction ${transaction.transactionNumber}`
    );

    res.json({ message: "Transaction updated successfully", transaction });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};

exports.deleteTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const transaction = await Transaction.findByPk(id);

    if (!transaction) {
      return res
        .status(404)
        .json({ error: "Not Found", message: "Transaction not found" });
    }

    if (transaction.checkoutKey) {
      return res.status(409).json({ message: "Pesanan Mart tidak dapat dihapus." });
    }
    const trxNumber = transaction.transactionNumber;
    await transaction.destroy();
    await logActivity(
      req,
      "delete",
      "Transaction",
      parseInt(id),
      `Deleted transaction ${trxNumber}`
    );

    res.json({ message: "Transaction deleted successfully" });
  } catch (error) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
};
