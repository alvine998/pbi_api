-- Apply once to an existing PBI MySQL database before deploying the API.
ALTER TABLE Transactions
  MODIFY paymentMethod ENUM('cash','credit_card','debit_card','e_wallet','bank_transfer','poketo') DEFAULT 'cash',
  ADD checkoutKey VARCHAR(64) UNIQUE,
  ADD checkoutHash VARCHAR(64),
  ADD shipping JSON,
  ADD shippingCost INT,
  ADD environment VARCHAR(10),
  ADD invoiceId VARCHAR(255) UNIQUE,
  ADD invoiceStatus VARCHAR(20),
  ADD paymentUrl TEXT,
  ADD paymentChannel VARCHAR(40),
  ADD totalAmount DECIMAL(15,2),
  ADD expiresAt DATETIME,
  ADD paidAt DATETIME,
  ADD INDEX pending_invoices (environment, paymentStatus, expiresAt);

CREATE TABLE IF NOT EXISTS PoketoEvents (
  id VARCHAR(255) NOT NULL PRIMARY KEY,
  transactionId INT NOT NULL,
  type VARCHAR(255) NOT NULL,
  createdAt DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
