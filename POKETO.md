# PBI Mart payments

Cart and Buy Now use the authenticated Mart checkout. Poketo hosts method selection and payment in the browser. The app checks the order on return and lets the buyer resume from **Akun → Riwayat Transaksi**. Cash on delivery uses the same price and inventory checks and skips Poketo.

## Deployment

1. Back up the existing MySQL database and apply [20261223_add_poketo.sql](migrations/20261223_add_poketo.sql) once **before** the updated API starts. Fresh databases get the fields from Sequelize. Existing databases need the migration because sync does not alter existing columns.
2. Use a separate test database and API deployment for sandbox. Simulations update that database's inventory, orders, and revenue. Set a private JWT_SECRET and the following server environment variables. Keep both Poketo secrets out of the app, browser, logs, and Git.
3. In the [Poketo merchant settings](https://poketo.id/docs), configure the HTTPS webhook on the matching API deployment. The app currently targets https://hello.pbi.web.id/v1 so the production webhook would be `https://hello.pbi.web.id/v1/payments/poketo/webhook`. For staging use the staging host and point the test app there. Preserve the original JSON body and Poketo headers through any reverse proxy.
4. Restart the API, use **Kirim tes** in Poketo to check for HTTP 200, then run the sandbox steps below. Use the live merchant key and matching signing secret only on the live deployment.

| API environment variable | Value |
| --- | --- |
| POKETO_SECRET_KEY | Merchant key starting with `sk_test_` for sandbox or `sk_live_` for live |
| POKETO_WEBHOOK_SECRET | Merchant webhook signing secret starting with `whsec_` |
| POKETO_REDIRECT_URL | Optional HTTPS return page. Leave blank to stay on the Poketo receipt page. |

## App and API contract

POST `/v1/transactions/checkout` with a bearer token, JSON and an `Idempotency-Key` of 8 to 120 letters, digits, dots, underscores or hyphens. Use a distinct key per checkout and reuse it with the same body after a timeout. The mobile client uses its checkout route key. This example assumes product 7 costs Rp25,000 and is in stock.

```json
{
  "items": [{ "productId": 7, "quantity": 2 }],
  "expectedTotal": 65000,
  "paymentMethod": "poketo",
  "shipping": { "name": "Ari", "phone": "081234567890", "address": "Jl. Melati 12" },
  "fromCart": false,
  "notes": ""
}
```

The API loads product prices, locks inventory and applies Rp15,000 shipping. It compares the result against expectedTotal before reserving stock. Up to 49 distinct products leave one Poketo line for shipping. Set fromCart to true to verify and remove matching cart rows after settlement. Buy Now leaves the cart alone. With paymentMethod cash the order starts processing and matching rows are removed at placement.

The response is the transaction object, HTTP 201 for a new order or 200 for a replay. Open paymentUrl only for a pending Poketo payment. The transactionNumber is also Poketo's referenceId. The order total excludes buyer-paid fees. The paid totalAmount includes them. Treat decimal fields as numeric strings or numbers.

- GET `/v1/transactions?page=1&limit=20` returns totalItems, totalPages, currentPage and items. Buyers only see their orders. Admins can filter by userId.
- POST `/v1/transactions/{id}/payment` with the buyer token checks Poketo from the server and returns the current order. If the original invoice creation timed out, this checks by reference before retrying with the same reference. Never infer success from a redirect.
- POST `/v1/payments/poketo/webhook` accepts a signed raw JSON event. The API verifies the timestamp, HMAC, event ID, project environment, invoice identity, currency and order amount. Duplicate events and stale transitions do not repeat inventory changes. Check delivery history in Poketo and resend a missed event.
- Admins manage product and user records and legacy manual transaction writes. Self-service account updates use `/v1/auth/profile`. Mart orders cannot be deleted or marked paid manually through the Poketo flow. The existing dashboard feed returns summary fields only.

## Inventory and recovery

Pending invoices reserve inventory for the 30-minute payment window. Expired and cancelled invoices release it once. A periodic worker reconciles overdue pending orders against Poketo in batches of 20. An interrupted creation with no provider invoice is released on a confirmed lookup miss after the deadline. During a provider outage, the reservation remains until confirmation. Refunds after settlement require a separate decision on returned goods.

A late payment can arrive after the reservation is released. If inventory is insufficient, the order stays paid with fulfillment pending. Replenish stock, then as admin PUT `/v1/transactions/{id}` with `{"status":"processing"}` to reserve it. Mark a fulfilled order completed with `{"status":"completed"}`. For COD, set paymentStatus to paid when collected. Cancelling an unpaid COD order restores inventory.

## Verification

1. In sandbox, place an order and confirm the amount, shipping line, invoice reference and fee display on Poketo.
2. Simulate a paid invoice using the sandbox checkout page. Return to PBI and check that the order shows **Lunas**, the correct cart rows disappear, and the dashboard shows the channel.
3. Redeliver the event, test an expired invoice, and verify stock is adjusted only once. Check **Cek Status** and **Lanjutkan Pembayaran** from history with a pending order.
4. Run `npm test` in pbi_api for signature and Swagger tests. To include the HTTP integration suite, use a disposable local MySQL instance with an empty `pbi_poketo_test` database and local root socket access. Run `PBI_TEST_MYSQL_SOCKET=/path/to/test.sock npm test`. The suite recreates test tables and mocks outgoing Poketo requests.
5. In pbi_app run `npm test -- --runInBand --watchman=false __tests__/MartPayment.test.tsx` for the checkout and history tests.
