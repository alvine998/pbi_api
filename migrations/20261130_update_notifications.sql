-- MySQL Migration: Add metadata columns and indexes to Notifications table
-- Database: pbi_dashboard

ALTER TABLE `Notifications`
  ADD COLUMN `type` VARCHAR(50) NOT NULL DEFAULT 'info' AFTER `status`,
  ADD COLUMN `category` VARCHAR(100) NOT NULL DEFAULT 'Sistem' AFTER `type`,
  ADD COLUMN `referenceType` VARCHAR(100) NULL AFTER `category`,
  ADD COLUMN `referenceId` INT NULL AFTER `referenceType`,
  ADD COLUMN `sender` VARCHAR(255) NOT NULL DEFAULT 'System' AFTER `referenceId`,
  ADD INDEX `idx_notifications_user_id` (`userId`),
  ADD INDEX `idx_notifications_status` (`status`);

-- ============================================================
-- Rollback (Down Migration) - run manually if reverting
-- ============================================================
-- ALTER TABLE `Notifications`
--   DROP INDEX `idx_notifications_status`,
--   DROP INDEX `idx_notifications_user_id`,
--   DROP COLUMN `sender`,
--   DROP COLUMN `referenceId`,
--   DROP COLUMN `referenceType`,
--   DROP COLUMN `category`,
--   DROP COLUMN `type`;
