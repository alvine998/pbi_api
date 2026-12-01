-- MySQL Migration: Live chat support (sender info + read receipts)
-- Database: pbi_dashboard

CREATE TABLE IF NOT EXISTS `ChatMessages` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `sessionId` VARCHAR(255) NOT NULL,
  `text` TEXT NOT NULL,
  `type` VARCHAR(255) DEFAULT 'text',
  `senderId` INT NULL,
  `senderRole` VARCHAR(255) NOT NULL DEFAULT 'user',
  `readAt` DATETIME NULL,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_chat_session` (`sessionId`, `createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- If ChatMessages already exists from the older schema, add the new columns
-- (run each once; ignore "duplicate column" errors):
-- ALTER TABLE `ChatMessages` ADD COLUMN `senderId` INT NULL;
-- ALTER TABLE `ChatMessages` ADD COLUMN `senderRole` VARCHAR(255) NOT NULL DEFAULT 'user';
-- ALTER TABLE `ChatMessages` ADD COLUMN `readAt` DATETIME NULL;
