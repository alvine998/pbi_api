const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const jwt = require("jsonwebtoken");
const express = require("express");
const { once } = require("node:events");
const { config, verifyWebhook } = require("../services/poketo");

process.env.POKETO_SECRET_KEY = "sk_test_fixture";
process.env.POKETO_WEBHOOK_SECRET = "whsec_fixture";
process.env.JWT_SECRET = "test-only";
process.env.POKETO_REDIRECT_URL = "";
process.env.POKETO_ENVIRONMENT = "sandbox";
const sign = (body, t = Math.floor(Date.now() / 1000)) =>
  "t=" + t + ",v1=" + createHmac("sha256", "whsec_fixture").update(t + ".").update(body).digest("hex");

test("sandbox is the default and the key must match the configured environment", () => {
  try {
    delete process.env.POKETO_ENVIRONMENT;
    assert.equal(config().environment, "sandbox");
    process.env.POKETO_SECRET_KEY = "sk_live_fixture";
    assert.throws(config, { status: 503 });
    process.env.POKETO_ENVIRONMENT = "live";
    assert.equal(config().environment, "live");
    process.env.POKETO_SECRET_KEY = "sk_test_fixture";
    assert.throws(config, { status: 503 });
  } finally {
    process.env.POKETO_ENVIRONMENT = "sandbox";
    process.env.POKETO_SECRET_KEY = "sk_test_fixture";
  }
});

test("raw webhook verification rejects tampering and expired signatures", () => {
  const body = Buffer.from('{ "type": "ping" }');
  for (const signature of ["", sign(body, 1), sign(Buffer.from('{"type":"ping"}')), "t=abc,v1=xxx"]) {
    assert.throws(() => verifyWebhook({ body, get: () => signature }), { status: 400 });
  }
  assert.equal(verifyWebhook({ body, get: () => sign(body) }), null);
});

test("Swagger documents checkout, status and webhook", () => {
  const { paths } = require("../config/swagger");
  for (const route of ["transactions/checkout", "transactions/{id}/payment", "payments/poketo/webhook"]) {
    assert.ok(paths["/v1/" + route].post);
  }
});

// Use a disposable local MySQL socket only, never the application's DB settings.
const socketPath = process.env.PBI_TEST_MYSQL_SOCKET;
test("Mart and Poketo HTTP integration", { skip: !socketPath }, async t => {
  const { Sequelize } = require("sequelize");
  const db = new Sequelize("pbi_poketo_test", "root", "", {
    dialect: "mysql", dialectOptions: { socketPath }, logging: false,
  });
  require.cache[require.resolve("../config/database")] = { exports: db };
  const app = express();
  app.use("/v1/payments/poketo", require("../routes/poketo"));
  app.use(express.json());
  app.use("/v1/transactions", require("../routes/transactions"));
  app.use("/v1/dashboard", require("../routes/dashboard"));
  app.use("/v1/products", require("../routes/products"));
  app.use("/v1/users", require("../routes/users"));
  const Product = require("../models/Product");
  const User = require("../models/User");
  const Cart = require("../models/CartItem");
  const Transaction = require("../models/Transaction");
  const Event = require("../models/PoketoEvent");
  const { recoverExpired } = require("../services/martCheckout");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/v1/";
  const http = global.fetch;
  t.after(async () => {
    global.fetch = http;
    server.close();
    await db.close();
  });
  await db.sync({ force: true });
  const buyer = await User.create({ name: "Buyer", email: "buyer@example.org", password: "fixture" });
  const admin = await User.create({ name: "Admin", role: "Admin", email: "admin@example.org", password: "fixture" });
  const product = await Product.create({ name: "Buku", price: 25000, stock: 10 });
  const stock = async () => (await product.reload()).stock;

  const invoices = new Map();
  let fail;
  let creates = 0;
  global.fetch = async (url, options) => {
    assert.equal(options.headers.Authorization, "Bearer sk_test_fixture");
    if (options.method === "POST") {
      assert.equal(url, "https://poketo.id/api/v1/invoices");
      const { referenceId, amount, items } = JSON.parse(options.body);
      assert.equal(referenceId, options.headers["Idempotency-Key"]);
      assert.equal(amount, 65000);
      assert.equal(items.reduce((n, i) => n + i.price * i.quantity, 0), amount);
      if (fail === 422) return new Response(null, { status: 422 });
      const invoice = {
        referenceId, id: "INV-" + referenceId, status: "pending", currency: "IDR",
        amount, environment: "sandbox", paymentUrl: "https://pay.poketo.id/inv/" + referenceId,
        expiresAt: new Date(Date.now() + 1800000).toISOString(),
      };
      creates++;
      invoices.set(referenceId, invoice);
      if (fail === "timeout") throw new Error("Lost response");
      return Response.json({ data: invoice });
    }
    const ref = url.split("/").pop().replace(/^INV-/, "");
    return invoices.has(ref) ? Response.json({ data: invoices.get(ref) }) : new Response(null, { status: 404 });
  };

  const call = async (path, method = "GET", data, id = buyer.id, headers = {}) => {
    const response = await http(base + path, {
      method, body: JSON.stringify(data), headers: {
        "Content-Type": "application/json",
        ...(id && { Authorization: "Bearer " + jwt.sign({ id }, process.env.JWT_SECRET) }),
        ...headers,
      },
    });
    const text = await response.text();
    return { status: response.status, data: text.startsWith("{") ? JSON.parse(text) : text };
  };
  const body = {
    userId: 99, subtotal: 1, paymentStatus: "paid", paymentMethod: "poketo",
    items: [{ productId: product.id, quantity: 2, price: 1 }],
    shipping: { name: "Test", phone: "08123456789", address: "Test" }, expectedTotal: 65000,
  };
  const buy = (key, options) => call("transactions/checkout", "POST", { ...body, ...options },
    buyer.id, { "Idempotency-Key": "checkout-" + key });
  const notify = (order, status, id, overrides = {}) => {
    const data = { ...invoices.get(order.transactionNumber), status, paymentMethod: "QRIS", totalAmount: 66310, ...overrides };
    const event = { type: "invoice." + status, id, environment: "sandbox", data };
    return call("payments/poketo/webhook", "POST", event, null, {
      "Poketo-Event-Id": id, "Poketo-Signature": sign(JSON.stringify(event)),
    });
  };
  await t.test("authentication, stock, cart and price checks run before any charge", async () => {
    assert.equal((await call("transactions", "GET", undefined, null)).status, 401);
    assert.equal((await call("products/1", "PUT", { price: 1 })).status, 403);
    assert.equal((await call("users/1", "PUT", { role: "Admin" })).status, 403);
    assert.equal((await buy("total", { expectedTotal: 1 })).status, 409);
    assert.equal((await buy("stock", { items: [{ productId: 1, quantity: 20 }] })).status, 409);
    assert.equal((await buy("duplicates", { items: [...body.items, ...body.items] })).status, 400);
    assert.equal((await buy("cart", { fromCart: true })).status, 409);
    assert.equal(await stock(), 10);
    assert.equal(creates, 0);
  });
  await t.test("same request retries once, other buyers and admin cannot forge payment", async () => {
    await Cart.create({ userId: buyer.id, productId: product.id, quantity: 2 });
    const { status, data: order } = await buy("cart", { fromCart: true });
    assert.equal(status, 201, JSON.stringify(order));
    assert.equal(order.userId, buyer.id);
    assert.equal(order.paymentStatus, "pending");
    assert.equal(Number(order.total), 65000);
    assert.ok(order.paymentUrl);
    assert.equal(order.checkoutKey, undefined);
    assert.equal((await buy("cart", { fromCart: true })).data.id, order.id);
    assert.equal((await buy("cart", { notes: "changed" })).status, 409);
    assert.equal(creates, 1);
    assert.equal(await stock(), 8);
    const path = "transactions/" + order.id;
    assert.equal((await call(path, "GET", undefined, 99)).status, 404);
    assert.equal((await call(path + "/payment", "POST", {}, 99)).status, 404);
    assert.equal((await call("transactions?userId=1", "GET", undefined, 99)).data.totalItems, 0);
    assert.equal((await call(path, "PUT", { paymentStatus: "paid" })).status, 403);
    assert.equal((await call(path, "PUT", { paymentStatus: "paid" }, admin.id)).status, 400);
    assert.equal((await call(path, "DELETE", undefined, admin.id)).status, 409);
    const recent = (await call("dashboard/transactions")).data.items[0];
    assert.equal((await call("dashboard/transactions", "GET", undefined, 99)).data.items.length, 0);
    assert.equal(recent.paymentUrl, undefined);
    assert.equal(recent.shipping, undefined);
    assert.equal((await call("payments/poketo/webhook", "POST", {})).status, 400);
    for (const mismatch of [{ amount: 1 }, { currency: "USD" }, { id: "wrong" }, { environment: "live" }]) {
      assert.equal((await notify(order, "paid", "evt_wrong", mismatch)).status, 400);
    }
    assert.equal(await Cart.count(), 1);
    const replies = await Promise.all([notify(order, "paid", "evt_paid"), notify(order, "paid", "evt_paid")]);
    assert.deepEqual(replies.map(r => r.status), [200, 200]);
    assert.equal(await Event.count(), 1);
    await notify(order, "expired", "evt_old");
    const paid = (await call(path)).data;
    assert.equal(paid.paymentStatus, "paid");
    assert.equal(paid.status, "processing");
    assert.equal(paid.paymentUrl, null);
    assert.equal(await Cart.count(), 0);
    assert.equal(await stock(), 8);
    await notify(order, "refunded", "evt_refunded");
    await notify(order, "paid", "evt_stale");
    assert.equal((await call(path)).data.paymentStatus, "refunded");
  });
  await t.test("expiry restores stock once and a late payment reserves it again", async () => {
    const { data: order } = await buy("expiry");
    await notify(order, "expired", "evt_expired");
    await notify(order, "cancelled", "evt_cancel");
    assert.equal(await stock(), 8);
    await notify(order, "paid", "evt_late");
    assert.equal(await stock(), 6);
    assert.equal((await Transaction.findByPk(order.id)).paymentStatus, "paid");
  });
  await t.test("lost response recovers by reference, missed cancellation releases stock", async () => {
    fail = "timeout";
    assert.equal((await buy("timeout")).status, 502);
    fail = null;
    const order = await Transaction.findOne({ where: { invoiceStatus: "creating" } });
    const refreshed = await call("transactions/" + order.id + "/payment", "POST", {});
    assert.equal(refreshed.data.invoiceStatus, "pending");
    await order.update({ expiresAt: new Date(0) });
    invoices.get(order.transactionNumber).status = "cancelled";
    await recoverExpired();
    assert.equal((await order.reload()).paymentStatus, "failed");
    assert.equal(await stock(), 6);
  });
  await t.test("definitive failure releases stock, COD never calls gateway", async () => {
    fail = 422;
    assert.equal((await buy("rejected")).status, 502);
    assert.equal(await stock(), 6);
    const { data: order } = await buy("cod", { paymentMethod: "cash" });
    assert.equal(order.status, "processing");
    assert.equal(await stock(), 4);
    await call("transactions/" + order.id, "PUT", { status: "cancelled" }, admin.id);
    assert.equal(await stock(), 6);
  });
  await t.test("concurrent retries persist one reservation, changed cart survives settlement", async () => {
    fail = null;
    const cart = await Cart.create({ userId: buyer.id, productId: product.id, quantity: 2 });
    const [a, b] = await Promise.all([buy("concurrent", { fromCart: true }), buy("concurrent", { fromCart: true })]);
    assert.ok(a.data.id);
    assert.equal(a.data.id, b.data.id);
    assert.equal(await stock(), 4);
    await cart.update({ quantity: 3 });
    await notify(a.data, "paid", "evt_concurrent");
    assert.equal((await cart.reload()).quantity, 3);
  });
  await t.test("late payment with no stock remains paid until an admin can reserve", async () => {
    const { data: order } = await buy("no-stock");
    await notify(order, "expired", "evt_expired2");
    await product.update({ stock: 0 });
    await notify(order, "paid", "evt_late2");
    const current = await Transaction.findByPk(order.id);
    assert.equal(current.paymentStatus, "paid");
    assert.equal(current.status, "pending");
    assert.equal(await stock(), 0);
    const processOrder = () => call("transactions/" + order.id, "PUT", { status: "processing" }, admin.id);
    assert.equal((await processOrder()).status, 400);
    await product.update({ stock: 3 });
    assert.equal((await processOrder()).status, 200);
    assert.equal((await processOrder()).status, 200);
    assert.equal(await stock(), 1);
  });
  await t.test("no configured secrets means no new Poketo orders", async () => {
    delete process.env.POKETO_SECRET_KEY;
    assert.equal((await buy("not-configured")).status, 503);
    assert.equal(await stock(), 1);
  });
});
