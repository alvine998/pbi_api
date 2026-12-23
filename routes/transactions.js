const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const admin = require("../middleware/admin");
const PaymentController = require("../controllers/PaymentController");
const TransactionController = require("../controllers/TransactionController");

router.use(auth);

/**
 * @swagger
 * /v1/transactions/checkout:
 *   post:
 *     summary: Create a Mart order with server-priced items and Rp15000 shipping
 *     tags: [Transactions]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: header
 *         name: Idempotency-Key
 *         required: true
 *         schema: { type: string, example: mart-20261223-001 }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [items, expectedTotal, shipping, paymentMethod]
 *             properties:
 *               paymentMethod: { type: string, enum: [poketo, cash], example: poketo }
 *               expectedTotal: { type: integer, example: 65000 }
 *               fromCart: { type: boolean, default: false }
 *               notes: { type: string }
 *               shipping:
 *                 type: object
 *                 required: [name, phone, address]
 *                 properties:
 *                   name: { type: string, example: Rini }
 *                   phone: { type: string, example: '081234567890' }
 *                   address: { type: string, example: Jalan Melati 12 }
 *               items:
 *                 type: array
 *                 minItems: 1
 *                 maxItems: 49
 *                 items:
 *                   type: object
 *                   required: [productId, quantity]
 *                   properties:
 *                     productId: { type: integer, example: 7 }
 *                     quantity: { type: integer, example: 1 }
 *     responses:
 *       201:
 *         description: New order with paymentUrl for pending Poketo invoices
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Transaction' }
 *       200: { description: Existing order for this key }
 *       400: { description: Invalid input }
 *       409: { description: Cart, price, stock or checkout key conflict }
 *       502: { description: Gateway unavailable. Retry with the same key. }
 *       503: { description: Merchant not configured }
 * /v1/transactions/{id}/payment:
 *   post:
 *     summary: Reconcile the signed-in buyer's invoice or resume interrupted creation
 *     tags: [Transactions]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Current transaction and pending payment URL
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Transaction' }
 *       404: { description: Invoice not found for this buyer }
 *       502: { description: Gateway unavailable }
 */
router.post("/checkout", PaymentController.checkout);
router.post("/:id/payment", PaymentController.refresh);

/**
 * @swagger
 * /v1/transactions:
 *   get:
 *     summary: List own transactions (administrators can see all)
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *       - in: query
 *         name: userId
 *         schema:
 *           type: integer
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [pending, processing, completed, cancelled]
 *       - in: query
 *         name: paymentStatus
 *         schema:
 *           type: string
 *           enum: [pending, paid, failed, refunded]
 *     responses:
 *       200:
 *         description: List of transactions
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 totalItems:
 *                   type: integer
 *                 totalPages:
 *                   type: integer
 *                 currentPage:
 *                   type: integer
 *                 items:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Transaction'
 */
router.get("/", TransactionController.listTransactions);

/**
 * @swagger
 * /v1/transactions/{id}:
 *   get:
 *     summary: Get transaction by ID
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Transaction details
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Transaction'
 *       404:
 *         description: Transaction not found
 */
router.get("/:id", TransactionController.getTransactionById);

/**
 * @swagger
 * /v1/transactions/number/{transactionNumber}:
 *   get:
 *     summary: Get transaction by transaction number
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: transactionNumber
 *         required: true
 *         schema:
 *           type: string
 *         description: Transaction number (e.g., TRX202601160001)
 *     responses:
 *       200:
 *         description: Transaction details
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Transaction'
 *       404:
 *         description: Transaction not found
 */
router.get(
  "/number/:transactionNumber",
  TransactionController.getTransactionByNumber
);

/**
 * @swagger
 * /v1/transactions:
 *   post:
 *     summary: Create a manual transaction (admin only)
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - items
 *               - subtotal
 *             properties:
 *               userId:
 *                 type: integer
 *                 example: 1
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     productId:
 *                       type: integer
 *                     name:
 *                       type: string
 *                     price:
 *                       type: number
 *                     quantity:
 *                       type: integer
 *                 example:
 *                   - productId: 1
 *                     name: Product A
 *                     price: 50000
 *                     quantity: 2
 *               subtotal:
 *                 type: number
 *                 example: 100000
 *               discountAmount:
 *                 type: number
 *                 example: 10000
 *               voucherCode:
 *                 type: string
 *                 example: SAVE20
 *               tax:
 *                 type: number
 *                 example: 11000
 *               paymentMethod:
 *                 type: string
 *                 enum: [cash, credit_card, debit_card, e_wallet, bank_transfer]
 *                 example: e_wallet
 *               notes:
 *                 type: string
 *     responses:
 *       201:
 *         description: Transaction created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Transaction'
 */
router.post("/", admin, TransactionController.createTransaction);

/**
 * @swagger
 * /v1/transactions/{id}:
 *   put:
 *     summary: Update fulfillment or manual transaction status (admin only)
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [pending, processing, completed, cancelled]
 *               paymentStatus:
 *                 type: string
 *                 enum: [pending, paid, failed, refunded]
 *               notes:
 *                 type: string
 *     responses:
 *       200:
 *         description: Transaction updated successfully
 *       404:
 *         description: Transaction not found
 */
router.put("/:id", admin, TransactionController.updateTransaction);

/**
 * @swagger
 * /v1/transactions/{id}:
 *   delete:
 *     summary: Delete a manual transaction (admin only)
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Transaction deleted successfully
 *       404:
 *         description: Transaction not found
 */
router.delete("/:id", admin, TransactionController.deleteTransaction);

module.exports = router;
