const express = require("express");
const PaymentController = require("../controllers/PaymentController");
const router = express.Router();

/**
 * @swagger
 * /v1/payments/poketo/webhook:
 *   post:
 *     summary: Receive a signed Poketo invoice event or ping
 *     tags: [Transactions]
 *     security: []
 *     parameters:
 *       - in: header
 *         name: Poketo-Signature
 *         required: true
 *         schema: { type: string }
 *       - in: header
 *         name: Poketo-Event-Id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { type: object }
 *     responses:
 *       200: { description: Accepted or already handled }
 *       400: { description: Invalid signature, payload or invoice }
 *       503: { description: Merchant not configured }
 */
router.post("/webhook", express.raw({ type: "application/json", limit: "256kb", inflate: false }), PaymentController.webhook);

module.exports = router;
