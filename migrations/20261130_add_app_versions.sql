-- MySQL Migration: Create AppVersions table for Force Update and Optional Update
-- Database: pbi_dashboard

CREATE TABLE IF NOT EXISTS `AppVersions` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `platform` ENUM('android', 'ios', 'all') NOT NULL DEFAULT 'all',
  `latestVersion` VARCHAR(50) NOT NULL,
  `minSupportedVersion` VARCHAR(50) NOT NULL,
  `forceUpdate` TINYINT(1) NOT NULL DEFAULT 0,
  `updateTitle` VARCHAR(255) NOT NULL DEFAULT 'Pembaruan Tersedia',
  `updateMessage` TEXT NULL,
  `storeUrl` VARCHAR(500) NULL,
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_app_versions_platform` (`platform`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed default version configs matching pbi_app (1.4.0)
INSERT IGNORE INTO `AppVersions` (`platform`, `latestVersion`, `minSupportedVersion`, `forceUpdate`, `updateTitle`, `updateMessage`, `storeUrl`, `isActive`)
VALUES
  ('android', '1.4.0', '1.0.0', 0, 'Pembaruan Tersedia', 'Versi terbaru aplikasi PBI telah tersedia. Silakan perbarui aplikasi untuk mendapatkan fitur dan perbaikan terbaru.', 'https://play.google.com/store/apps/details?id=com.pbi.app', 1),
  ('ios', '1.4.0', '1.0.0', 0, 'Pembaruan Tersedia', 'Versi terbaru aplikasi PBI telah tersedia. Silakan perbarui aplikasi untuk mendapatkan fitur dan perbaikan terbaru.', 'https://apps.apple.com', 1);

-- ============================================================
-- Rollback (Down Migration) - run manually if reverting
-- ============================================================
-- DROP TABLE IF EXISTS `AppVersions`;
