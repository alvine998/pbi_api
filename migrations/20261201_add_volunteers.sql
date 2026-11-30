-- MySQL Migration: Create VolunteerPrograms and VolunteerApplications tables
-- Database: pbi_dashboard

CREATE TABLE IF NOT EXISTS `VolunteerPrograms` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT NULL,
  `quota` INT NOT NULL DEFAULT 0,
  `location` VARCHAR(255) NOT NULL,
  `schedule` VARCHAR(255) NOT NULL,
  `status` ENUM('active', 'inactive', 'completed') NOT NULL DEFAULT 'active',
  `createdBy` INT NULL,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `VolunteerApplications` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `programId` INT NOT NULL,
  `userId` INT NOT NULL,
  `notes` TEXT NULL,
  `status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `reviewedBy` INT NULL,
  `reviewedAt` DATETIME NULL,
  `rejectionReason` TEXT NULL,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_volunteer_application_program_user` (`programId`, `userId`),
  CONSTRAINT `fk_volunteer_applications_program`
    FOREIGN KEY (`programId`) REFERENCES `VolunteerPrograms` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed default volunteer programs matching pbi_app
INSERT INTO `VolunteerPrograms` (`title`, `description`, `quota`, `location`, `schedule`, `status`)
SELECT 'Relawan Tanggap Cepat', 'Bantu tim lapangan mendistribusikan logistik dan koordinasi warga.', 20, 'Jakarta Timur', 'Setiap Sabtu, 08.00 - 15.00 WIB', 'active'
WHERE NOT EXISTS (SELECT 1 FROM `VolunteerPrograms` WHERE `title` = 'Relawan Tanggap Cepat');

INSERT INTO `VolunteerPrograms` (`title`, `description`, `quota`, `location`, `schedule`, `status`)
SELECT 'Mentor UMKM Lokal', 'Dampingi pelaku UMKM dalam digitalisasi dan pemasaran produk.', 15, 'Hybrid (Online & Onsite)', 'Rabu & Jumat malam', 'active'
WHERE NOT EXISTS (SELECT 1 FROM `VolunteerPrograms` WHERE `title` = 'Mentor UMKM Lokal');

INSERT INTO `VolunteerPrograms` (`title`, `description`, `quota`, `location`, `schedule`, `status`)
SELECT 'Sahabat Sekolah', 'Fasilitasi kelas kreatif dan literasi teknologi untuk siswa SMP.', 25, 'Kota Bandung', '10-12 April 2025', 'active'
WHERE NOT EXISTS (SELECT 1 FROM `VolunteerPrograms` WHERE `title` = 'Sahabat Sekolah');

-- ============================================================
-- Rollback (Down Migration) - run manually if reverting
-- ============================================================
-- DROP TABLE IF EXISTS `VolunteerApplications`;
-- DROP TABLE IF EXISTS `VolunteerPrograms`;
