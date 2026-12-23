const { createHash, randomBytes } = require("node:crypto");
const { Op } = require("sequelize");
const sequelize = require("../config/database");
const Transaction = require("../models/Transaction");
const User = require("../models/User");
const Product = require("../models/Product");
const CartItem = require("../models/CartItem");
const PoketoEvent = require("../models/PoketoEvent");
const poketo = require("./poketo");
const { PaymentError } = poketo;

const SHIPPING = 15000;
const digest = value => createHash("sha256").update(value).digest("hex");
const positive = value => Number.isSafeInteger(value) && value > 0;

function parseCheckout(userId, key, body = {}) {
  const { items, paymentMethod, fromCart = false, expectedTotal, shipping, notes = "" } = body;
  if (!/^[\w.-]{8,120}$/.test(key || "") || !["cash", "poketo"].includes(paymentMethod) ||
      typeof fromCart !== "boolean" || !positive(expectedTotal) ||
      !Array.isArray(items) || !items.length || items.length > 49 ||
      items.some(i => !positive(i?.productId) || !positive(i?.quantity)) ||
      new Set(items.map(i => i.productId)).size !== items.length) {
    throw new PaymentError(400, "Data pesanan tidak valid. Pilih 1–49 produk berbeda.");
  }
  const text = (s, max) => typeof s === "string" && s.trim() && s.length <= max;
  if (!text(shipping?.name, 100) || !text(shipping?.phone, 25) ||
      !/^\+?[0-9]{8,15}$/.test(shipping.phone.replace(/[\s-]/g, "")) ||
      !text(shipping.address, 1000) || typeof notes !== "string" || notes.length > 1000) {
    throw new PaymentError(400, "Periksa nama, nomor telepon, alamat dan catatan.");
  }
  const input = {
    userId, paymentMethod, fromCart, expectedTotal, notes: notes.trim(),
    shipping: {
      name: shipping.name.trim(), phone: shipping.phone.replace(/[\s-]/g, ""),
      address: shipping.address.trim(),
    },
    items: items.map(({ productId, quantity }) => ({ productId, quantity }))
      .sort((a, b) => a.productId - b.productId),
  };
  return { ...input, checkoutKey: digest(userId + ":" + key), checkoutHash: digest(JSON.stringify(input)) };
}

async function clearPurchasedCart(order, transaction) {
  const conditions = order.items.filter(i => i.cartItemId).map(i => ({
    id: i.cartItemId, productId: i.productId, quantity: i.quantity,
  }));
  if (conditions.length) {
    await CartItem.destroy({ where: { userId: order.userId, [Op.or]: conditions }, transaction });
  }
}

async function reserve(input, transaction) {
  const { userId, paymentMethod, checkoutKey, checkoutHash, shipping, notes, fromCart } = input;
  const online = paymentMethod === "poketo";
  const environment = online ? poketo.config().environment : null;
  const buyer = await User.findByPk(userId, { attributes: ["status"], transaction });
  if (buyer?.status !== "Active") throw new PaymentError(403, "Akun tidak aktif.");
  const ids = input.items.map(i => i.productId);
  const products = await Product.findAll({
    where: { id: ids }, order: [["id", "ASC"]], transaction, lock: transaction.LOCK.UPDATE,
  });
  const cart = fromCart ? await CartItem.findAll({
    where: { userId, productId: ids }, transaction, lock: transaction.LOCK.UPDATE,
  }) : [];
  let subtotal = 0;
  const items = input.items.map(({ productId, quantity }) => {
    const product = products.find(p => p.id === productId);
    const price = Number(product?.price);
    if (!product || product.stock < quantity || !positive(price)) {
      throw new PaymentError(409, "Stok atau harga produk tidak tersedia. Muat ulang produk.");
    }
    const row = cart.find(c => c.productId === productId);
    if (fromCart && row?.quantity !== quantity) {
      throw new PaymentError(409, "Isi keranjang berubah. Muat ulang keranjang.");
    }
    subtotal += price * quantity;
    return { productId, name: product.name, price, quantity, cartItemId: row?.id };
  });
  const total = subtotal + SHIPPING;
  if (total !== input.expectedTotal || total >= 1e13) {
    throw new PaymentError(409, "Total pesanan berubah. Periksa kembali harga produk.");
  }
  const order = await Transaction.create({
    userId, checkoutKey, checkoutHash, shipping, notes, paymentMethod, environment,
    transactionNumber: "PBI-" + randomBytes(10).toString("hex").toUpperCase(),
    items, subtotal, shippingCost: SHIPPING, total,
    status: online ? "pending" : "processing",
    invoiceStatus: online ? "creating" : null,
    // Recover even if the process exits before it can save the invoice response.
    expiresAt: online ? new Date(Date.now() + 30 * 60000) : null,
  }, { transaction });
  for (const product of products) {
    const { quantity } = items.find(i => i.productId === product.id);
    await product.update({ stock: product.stock - quantity }, { transaction });
  }
  if (!online) await clearPurchasedCart(order, transaction);
  return order;
}

async function checkout(userId, key, body) {
  const input = parseCheckout(userId, key, body);
  const where = { userId, checkoutKey: input.checkoutKey };
  let order = await Transaction.findOne({ where });
  let replay = Boolean(order);
  if (!order) {
    try {
      order = await sequelize.transaction(t => reserve(input, t));
    } catch (error) {
      // A simultaneous submission may have reserved the last unit.
      order = await Transaction.findOne({ where });
      if (!order) throw error;
      replay = true;
    }
  }
  if (order.checkoutHash !== input.checkoutHash) {
    throw new PaymentError(409, "Kunci pesanan sudah digunakan untuk pesanan lain.");
  }
  if (order.invoiceStatus === "creating") {
    order = replay ? await refresh(order, true) : await issue(order);
  }
  return { order, replay };
}

async function releaseStock(order, transaction) {
  for (const item of order.items) {
    await Product.increment("stock", {
      by: item.quantity, where: { id: item.productId }, transaction,
    });
  }
}

// A payment can settle even after Poketo cancelled or expired an invoice.
async function reserveLatePayment(order, transaction) {
  const products = await Product.findAll({
    where: { id: order.items.map(i => i.productId) }, order: [["id", "ASC"]],
    transaction, lock: transaction.LOCK.UPDATE,
  });
  const available = new Map(products.map(p => [p.id, p.stock]));
  if (order.items.some(i => (available.get(i.productId) || 0) < i.quantity)) {
    return false;
  }
  for (const item of order.items) {
    await Product.decrement("stock", { by: item.quantity, where: { id: item.productId }, transaction });
  }
  return true;
}

function validateInvoice(order, invoice) {
  if (!invoice || typeof invoice.id !== "string" || !invoice.id ||
      invoice.referenceId !== order.transactionNumber || order.paymentMethod !== "poketo" ||
      invoice.environment !== order.environment || invoice.currency !== "IDR" ||
      invoice.amount !== Number(order.total) || (order.invoiceId && invoice.id !== order.invoiceId) ||
      !["pending", "paid", "refunded", "cancelled", "expired"].includes(invoice.status)) {
    throw new PaymentError(400, "Tagihan tidak sesuai dengan pesanan.");
  }
  if (invoice.status === "pending" &&
      (!/^https:\/\/(pay\.)?poketo\.id\//i.test(invoice.paymentUrl) || !Number.isFinite(Date.parse(invoice.expiresAt)))) {
    throw new PaymentError(502, "Tautan pembayaran tidak valid.");
  }
}

async function applyInvoice(invoice, event) {
  if (typeof invoice?.referenceId !== "string") throw new PaymentError(400, "Referensi tidak valid.");
  return sequelize.transaction(async transaction => {
    const order = await Transaction.findOne({
      where: { transactionNumber: invoice.referenceId }, transaction, lock: transaction.LOCK.UPDATE,
    });
    if (!order) throw new PaymentError(404, "Pesanan tidak ditemukan.");
    validateInvoice(order, invoice);
    if (event) {
      if (await PoketoEvent.findByPk(event.id, { transaction })) return order;
      await PoketoEvent.create({ id: event.id, transactionId: order.id, type: event.type }, { transaction });
    }
    const status = invoice.status;
    const previous = order.paymentStatus;
    // Stale responses and out-of-order notifications must never reopen a payment.
    if (previous === "refunded" || (previous === "paid" && status !== "refunded") ||
        (previous === "failed" && !["paid", "refunded"].includes(status))) return order;

    const changes = { invoiceId: invoice.id, invoiceStatus: status, paymentUrl: null };
    if (status === "pending") {
      changes.paymentUrl = invoice.paymentUrl;
      changes.expiresAt = new Date(invoice.expiresAt);
    } else if (status === "paid") {
      const ready = previous !== "failed" || await reserveLatePayment(order, transaction);
      changes.paymentStatus = "paid";
      changes.status = ready ? "processing" : "pending";
      changes.paidAt = invoice.paidAt || new Date();
      changes.totalAmount = invoice.totalAmount;
      changes.paymentChannel = invoice.paymentMethod;
      await clearPurchasedCart(order, transaction);
    } else {
      if (previous === "pending") await releaseStock(order, transaction);
      changes.paymentStatus = status === "refunded" ? "refunded" : "failed";
      changes.status = "cancelled";
    }
    return order.update(changes, { transaction });
  });
}

async function failCreation(id) {
  return sequelize.transaction(async transaction => {
    const order = await Transaction.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (order.invoiceStatus !== "creating") return order;
    await releaseStock(order, transaction);
    return order.update({
      invoiceStatus: "failed", paymentStatus: "failed", status: "cancelled",
    }, { transaction });
  });
}

async function issue(order) {
  try {
    const invoice = await poketo.createInvoice(order);
    validateInvoice(order, invoice);
    return await applyInvoice(invoice);
  } catch (error) {
    if ([400, 401, 403, 422].includes(error.providerStatus)) {
      await failCreation(order.id);
    }
    throw error;
  }
}

async function refresh(order, retryCreation = false) {
  if (order.paymentMethod !== "poketo" || order.paymentStatus !== "pending") return order;
  try {
    const invoice = await poketo.getInvoice(order);
    validateInvoice(order, invoice);
    return await applyInvoice(invoice);
  } catch (error) {
    if (error.providerStatus !== 404 || order.invoiceStatus !== "creating") throw error;
    if (order.expiresAt <= new Date()) return failCreation(order.id);
    if (retryCreation) return issue(order);
    return order;
  }
}

// Fallback for missed webhooks. Only an authoritative provider status releases stock.
async function recoverExpired() {
  if (!process.env.POKETO_SECRET_KEY) return;
  const rows = await Transaction.findAll({
    where: {
      environment: poketo.config().environment, paymentMethod: "poketo",
      paymentStatus: "pending", expiresAt: { [Op.lt]: new Date(Date.now() - 60000) },
    },
    order: [["updatedAt", "ASC"]], limit: 20,
  });
  for (const order of rows) {
    // Rotate the batch even when one invoice repeatedly fails at the provider.
    order.changed("updatedAt", true);
    await order.save({ fields: ["updatedAt"] });
    try {
      await refresh(order);
    } catch (error) {
      console.warn("Poketo reconciliation failed", order.transactionNumber, error.providerStatus || error.name);
    }
  }
}

module.exports = { checkout, applyInvoice, refresh, recoverExpired, releaseStock, reserveLatePayment };
