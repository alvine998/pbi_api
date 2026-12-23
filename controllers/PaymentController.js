const Transaction = require("../models/Transaction");
const mart = require("../services/martCheckout");
const { verifyWebhook, PaymentError } = require("../services/poketo");

function failure(res, error) {
  if (error instanceof PaymentError) {
    return res.status(error.status).json({ message: error.message });
  }
  console.error("Payment processing failed", error.name, error.original?.code);
  return res.status(500).json({ message: "Gagal memproses pembayaran." });
}

exports.checkout = async (req, res) => {
  try {
    const { order, replay } = await mart.checkout(req.user.id, req.get("Idempotency-Key"), req.body);
    res.status(replay ? 200 : 201).json(order);
  } catch (error) {
    failure(res, error);
  }
};

exports.refresh = async (req, res) => {
  try {
    const order = await Transaction.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!order || order.paymentMethod !== "poketo") {
      return res.status(404).json({ message: "Tagihan tidak ditemukan." });
    }
    res.json(await mart.refresh(order, true));
  } catch (error) {
    failure(res, error);
  }
};

exports.webhook = async (req, res) => {
  try {
    const event = verifyWebhook(req);
    if (event) await mart.applyInvoice(event.data, event);
    res.sendStatus(200);
  } catch (error) {
    failure(res, error);
  }
};
