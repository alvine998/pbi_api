const { createHmac, timingSafeEqual } = require("node:crypto");

class PaymentError extends Error {
  constructor(status, message, providerStatus) {
    super(message);
    this.status = status;
    this.providerStatus = providerStatus;
  }
}

function config() {
  const environment = process.env.POKETO_ENVIRONMENT ?? "sandbox";
  const key = process.env.POKETO_SECRET_KEY;
  const secret = process.env.POKETO_WEBHOOK_SECRET;
  const redirectUrl = process.env.POKETO_REDIRECT_URL || undefined;
  if (!/^sk_(test|live)_\S+$/.test(key) || !/^whsec_\S+$/.test(secret) ||
      (redirectUrl && (!URL.canParse(redirectUrl) || new URL(redirectUrl).protocol !== "https:"))) {
    throw new PaymentError(503, "Pembayaran Poketo belum dikonfigurasi.");
  }
  const keyEnvironment = key.startsWith("sk_test_") ? "sandbox" : "live";
  if (environment !== keyEnvironment) {
    throw new PaymentError(503, "API key Poketo tidak sesuai dengan lingkungan pembayaran.");
  }
  return { key, secret, environment, redirectUrl };
}

async function request(order, create) {
  const { key, environment, redirectUrl } = config();
  if (order.environment !== environment) {
    throw new PaymentError(409, "Lingkungan pembayaran berbeda.");
  }
  const referenceId = order.transactionNumber;
  const headers = { Authorization: "Bearer " + key };
  let body;
  if (create) {
    headers["Content-Type"] = "application/json";
    headers["Idempotency-Key"] = referenceId;
    body = JSON.stringify({
      referenceId,
      title: "Pesanan PBI Mart " + referenceId,
      amount: Number(order.total),
      items: [
        ...order.items.map(({ name, price, quantity }) => ({ name, price, quantity })),
        { name: "Ongkos kirim", quantity: 1, price: order.shippingCost },
      ],
      customer: { name: order.shipping.name, phone: order.shipping.phone },
      expiresInMinutes: 30,
      redirectUrl,
    });
  }

  const path = create ? "" : "/" + encodeURIComponent(order.invoiceId || referenceId);
  try {
    const response = await fetch("https://poketo.id/api/v1/invoices" + path, {
      method: create ? "POST" : "GET", headers, body,
      signal: AbortSignal.timeout(8000), redirect: "error",
    });
    if (response.ok) {
      const { data } = await response.json();
      if (data) return data;
    }
    throw new PaymentError(502, "Poketo belum dapat memproses tagihan.", response.status);
  } catch (error) {
    if (error instanceof PaymentError) throw error;
    throw new PaymentError(502, "Poketo belum dapat dihubungi.");
  }
}

function verifyWebhook(req) {
  const { secret, environment } = config();
  const signature = req.get("Poketo-Signature") || "";
  const { t, v1 } = Object.fromEntries(signature.split(",").map(part => part.trim().split("=")));
  const invalid = new PaymentError(400, "Webhook Poketo tidak valid.");
  if (!Buffer.isBuffer(req.body) || !/^\d+$/.test(t) || !/^[a-f0-9]{64}$/i.test(v1) ||
      Math.abs(Date.now() / 1000 - Number(t)) >= 300) throw invalid;
  const expected = createHmac("sha256", secret).update(t + ".").update(req.body).digest();
  if (!timingSafeEqual(expected, Buffer.from(v1, "hex"))) throw invalid;
  let event;
  try {
    event = JSON.parse(req.body.toString("utf8"));
  } catch {
    throw invalid;
  }
  if (event?.type === "ping") return null;
  if (typeof event?.id !== "string" || !event.id || event.id !== req.get("Poketo-Event-Id")) throw invalid;
  if (event.environment !== environment || !["invoice.paid", "invoice.expired",
    "invoice.cancelled", "invoice.refunded"].includes(event.type)) return null;
  if (event.type !== "invoice." + event.data?.status || event.data.environment !== environment) throw invalid;
  return event;
}

module.exports = {
  PaymentError, config, verifyWebhook,
  createInvoice: order => request(order, true),
  getInvoice: order => request(order, false),
};
