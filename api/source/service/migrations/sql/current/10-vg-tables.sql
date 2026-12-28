-- MySQL dump 10.13  Distrib 8.4.10, for Linux (x86_64)
--
-- Host: 127.0.0.1    Database: vg_test
-- ------------------------------------------------------
-- Server version	8.4.10

/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `_migrations`
--

DROP TABLE IF EXISTS `_migrations`;
CREATE TABLE `_migrations` (
  `createdAt` datetime DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` datetime DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `name` varchar(128) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Temporary view structure for view `active_member`
--

DROP TABLE IF EXISTS `active_member`;
/*!50001 DROP VIEW IF EXISTS `active_member`*/;
/*!50001 CREATE VIEW `active_member` AS SELECT 
 1 AS `id`,
 1 AS `personId`,
 1 AS `memberNumber`,
 1 AS `memberLevel`,
 1 AS `memberType`,
 1 AS `primaryPersonId`,
 1 AS `secondaryType`,
 1 AS `serviceNotes`,
 1 AS `joinDate`,
 1 AS `createdDate`,
 1 AS `status`,
 1 AS `dropReason`,
 1 AS `dropReasonId`,
 1 AS `householdSize`,
 1 AS `duesLevel`,
 1 AS `householdDues`,
 1 AS `quickbooksKey`,
 1 AS `printedNewsletter`,
 1 AS `scNotes`,
 1 AS `statusChangeNotes`,
 1 AS `miscNotes`,
 1 AS `application`*/;

--
-- Temporary view structure for view `active_volunteer`
--

DROP TABLE IF EXISTS `active_volunteer`;
/*!50001 DROP VIEW IF EXISTS `active_volunteer`*/;
/*!50001 CREATE VIEW `active_volunteer` AS SELECT 
 1 AS `id`,
 1 AS `personId`,
 1 AS `providerType`,
 1 AS `status`,
 1 AS `dropReasonId`,
 1 AS `statusChangeNotes`,
 1 AS `notes`,
 1 AS `application`*/;

--
-- Table structure for table `analytics_events`
--

DROP TABLE IF EXISTS `analytics_events`;
CREATE TABLE `analytics_events` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `userId` int unsigned NOT NULL,
  `eventType` varchar(32) NOT NULL,
  `routeName` varchar(64) DEFAULT NULL,
  `path` varchar(512) DEFAULT NULL,
  `eventName` varchar(64) DEFAULT NULL,
  `metadata` json DEFAULT NULL,
  `deviceClass` varchar(16) DEFAULT NULL,
  `createdAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_analytics_user_time` (`userId`,`createdAt`),
  KEY `idx_analytics_route_time` (`eventType`,`routeName`,`deviceClass`,`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `audit_event`
--

DROP TABLE IF EXISTS `audit_event`;
CREATE TABLE `audit_event` (
  `auditId` bigint unsigned NOT NULL AUTO_INCREMENT,
  `entityType` varchar(45) NOT NULL,
  `entityId` int NOT NULL,
  `action` varchar(45) NOT NULL,
  `userId` int NOT NULL,
  `changes` json NOT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`auditId`),
  KEY `idx_entity` (`entityType`,`entityId`,`createdAt`),
  KEY `idx_actor` (`userId`,`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `capability`
--

DROP TABLE IF EXISTS `capability`;
CREATE TABLE `capability` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `ce_dump`
--

DROP TABLE IF EXISTS `ce_dump`;
CREATE TABLE `ce_dump` (
  `ceDumpTime` datetime NOT NULL,
  PRIMARY KEY (`ceDumpTime`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `circle`
--

DROP TABLE IF EXISTS `circle`;
CREATE TABLE `circle` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `contact_method`
--

DROP TABLE IF EXISTS `contact_method`;
CREATE TABLE `contact_method` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `disability`
--

DROP TABLE IF EXISTS `disability`;
CREATE TABLE `disability` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `donor`
--

DROP TABLE IF EXISTS `donor`;
CREATE TABLE `donor` (
  `id` int NOT NULL AUTO_INCREMENT,
  `personId` int NOT NULL,
  `lglConstituentId` varchar(50) NOT NULL,
  `lastGiftDate` date DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `donor_person_id` (`personId`),
  KEY `donor_lgl_constituent_id` (`lglConstituentId`),
  CONSTRAINT `donor_person_fk` FOREIGN KEY (`personId`) REFERENCES `person` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `enrollment_request`
--

DROP TABLE IF EXISTS `enrollment_request`;
CREATE TABLE `enrollment_request` (
  `id` int NOT NULL AUTO_INCREMENT,
  `email` varchar(200) NOT NULL,
  `personId` int DEFAULT NULL,
  `pinHash` char(60) DEFAULT NULL,
  `kind` varchar(32) DEFAULT NULL COMMENT 'new | existing_account',
  `outcome` varchar(32) NOT NULL COMMENT 'pin_sent | superseded | ineligible_member | not_found | kc_unavailable',
  `attempts` int NOT NULL DEFAULT '0',
  `resetAttempts` int NOT NULL DEFAULT '0',
  `expiresAt` datetime DEFAULT NULL,
  `consumedAt` datetime DEFAULT NULL,
  `resetAt` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `INDEX_er_email` (`email`),
  KEY `fk_enrollment_request_person` (`personId`),
  CONSTRAINT `fk_enrollment_request_person` FOREIGN KEY (`personId`) REFERENCES `person` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `ethnicity`
--

DROP TABLE IF EXISTS `ethnicity`;
CREATE TABLE `ethnicity` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `fcv_hold`
--

DROP TABLE IF EXISTS `fcv_hold`;
CREATE TABLE `fcv_hold` (
  `holdId` int NOT NULL AUTO_INCREMENT,
  `kind` varchar(16) NOT NULL,
  `role` varchar(16) DEFAULT NULL,
  `nameKey` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `villageId` int DEFAULT NULL,
  `rawName` varchar(200) DEFAULT NULL,
  `submissionId` bigint unsigned DEFAULT NULL,
  `detail` json DEFAULT NULL,
  `state` varchar(8) NOT NULL DEFAULT 'open',
  `firstSeenAt` datetime(3) DEFAULT CURRENT_TIMESTAMP(3),
  `lastSeenAt` datetime(3) DEFAULT CURRENT_TIMESTAMP(3),
  `closedAt` datetime(3) DEFAULT NULL,
  `subjectKey` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `openKey` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin GENERATED ALWAYS AS (if((`state` = _utf8mb4'open'),`subjectKey`,NULL)) STORED,
  PRIMARY KEY (`holdId`),
  UNIQUE KEY `fcv_hold_open` (`openKey`),
  KEY `fcv_hold_subject` (`subjectKey`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `fcv_name_match`
--

DROP TABLE IF EXISTS `fcv_name_match`;
CREATE TABLE `fcv_name_match` (
  `role` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `nameKey` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `villageId` int NOT NULL DEFAULT '0',
  `personId` int DEFAULT NULL,
  `ignore` tinyint(1) NOT NULL DEFAULT '0',
  `createdAt` datetime(3) DEFAULT CURRENT_TIMESTAMP(3),
  `createdUserId` int DEFAULT NULL,
  `personIds` json DEFAULT NULL,
  PRIMARY KEY (`role`,`nameKey`,`villageId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `fcv_submission`
--

DROP TABLE IF EXISTS `fcv_submission`;
CREATE TABLE `fcv_submission` (
  `id` bigint unsigned NOT NULL,
  `villageId` int DEFAULT NULL,
  `villageName` varchar(200) DEFAULT NULL,
  `volunteerPersonId` int DEFAULT NULL,
  `rawVolunteerName` varchar(200) DEFAULT NULL,
  `rawMemberName` varchar(200) DEFAULT NULL,
  `visitDate` date DEFAULT NULL,
  `timeSpentMinutes` int DEFAULT NULL,
  `contactType` varchar(50) DEFAULT NULL,
  `activityTypes` json DEFAULT NULL,
  `activityOther` varchar(500) DEFAULT NULL,
  `notes` text,
  `submittedAt` datetime NOT NULL,
  `jotformUpdatedAt` datetime DEFAULT NULL,
  `volunteerFirst` varchar(100) DEFAULT NULL,
  `volunteerLast` varchar(100) DEFAULT NULL,
  `volunteerEmail` varchar(254) DEFAULT NULL,
  `memberFirst` varchar(100) DEFAULT NULL,
  `memberLast` varchar(100) DEFAULT NULL,
  `reportingTag` date DEFAULT NULL,
  `volunteerMatch` varchar(16) DEFAULT NULL,
  `memberMatch` varchar(16) DEFAULT NULL,
  `held` varchar(16) DEFAULT NULL,
  `decision` varchar(8) DEFAULT NULL,
  `decidedAt` datetime(3) DEFAULT NULL,
  `decidedUserId` int DEFAULT NULL,
  `source` varchar(8) NOT NULL DEFAULT 'jotform',
  PRIMARY KEY (`id`),
  KEY `idx_village` (`villageId`),
  KEY `idx_volunteer` (`volunteerPersonId`),
  KEY `idx_held` (`held`),
  KEY `idx_source` (`source`),
  CONSTRAINT `fk_fcv_village` FOREIGN KEY (`villageId`) REFERENCES `village` (`id`),
  CONSTRAINT `fk_fcv_volunteer` FOREIGN KEY (`volunteerPersonId`) REFERENCES `person` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `fcv_submission_member`
--

DROP TABLE IF EXISTS `fcv_submission_member`;
CREATE TABLE `fcv_submission_member` (
  `submissionId` bigint unsigned NOT NULL,
  `memberPersonId` int NOT NULL,
  PRIMARY KEY (`submissionId`,`memberPersonId`),
  KEY `idx_member` (`memberPersonId`),
  CONSTRAINT `fk_fcv_sm_member` FOREIGN KEY (`memberPersonId`) REFERENCES `person` (`id`),
  CONSTRAINT `fk_fcv_sm_submission` FOREIGN KEY (`submissionId`) REFERENCES `fcv_submission` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `gender`
--

DROP TABLE IF EXISTS `gender`;
CREATE TABLE `gender` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `language`
--

DROP TABLE IF EXISTS `language`;
CREATE TABLE `language` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `tag` varchar(10) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`),
  UNIQUE KEY `tag` (`tag`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `member`
--

DROP TABLE IF EXISTS `member`;
CREATE TABLE `member` (
  `id` int NOT NULL AUTO_INCREMENT,
  `personId` int NOT NULL,
  `memberNumber` varchar(50) DEFAULT NULL,
  `memberLevel` varchar(100) DEFAULT NULL,
  `memberType` varchar(50) DEFAULT NULL,
  `primaryPersonId` int DEFAULT NULL,
  `secondaryType` varchar(50) DEFAULT NULL,
  `serviceNotes` text,
  `joinDate` date DEFAULT NULL,
  `createdDate` date DEFAULT NULL,
  `status` varchar(50) NOT NULL DEFAULT 'Pending',
  `dropReason` varchar(100) DEFAULT NULL,
  `dropReasonId` int DEFAULT NULL,
  `householdSize` tinyint DEFAULT NULL,
  `duesLevel` varchar(50) DEFAULT NULL,
  `householdDues` decimal(10,2) DEFAULT NULL,
  `quickbooksKey` varchar(50) DEFAULT NULL,
  `printedNewsletter` bit(1) DEFAULT NULL,
  `scNotes` text,
  `statusChangeNotes` text,
  `miscNotes` text,
  `application` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `person_id` (`personId`),
  KEY `member_primary_person_fk` (`primaryPersonId`),
  KEY `member_drop_reason_fk` (`dropReasonId`),
  CONSTRAINT `member_drop_reason_fk` FOREIGN KEY (`dropReasonId`) REFERENCES `member_drop_reason` (`id`),
  CONSTRAINT `member_ibfk_1` FOREIGN KEY (`personId`) REFERENCES `person` (`id`),
  CONSTRAINT `member_primary_person_fk` FOREIGN KEY (`primaryPersonId`) REFERENCES `person` (`id`),
  CONSTRAINT `chk_member_drop_reason_status` CHECK (((`dropReasonId` is null) or (`status` = _utf8mb4'Dropped')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `member_circle_preference`
--

DROP TABLE IF EXISTS `member_circle_preference`;
CREATE TABLE `member_circle_preference` (
  `id` int NOT NULL AUTO_INCREMENT,
  `memberId` int NOT NULL,
  `circleId` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `member_circle_preference` (`memberId`,`circleId`),
  KEY `mcp_circle_fk` (`circleId`),
  CONSTRAINT `mcp_circle_fk` FOREIGN KEY (`circleId`) REFERENCES `circle` (`id`),
  CONSTRAINT `mcp_member_fk` FOREIGN KEY (`memberId`) REFERENCES `member` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `member_drop_reason`
--

DROP TABLE IF EXISTS `member_drop_reason`;
CREATE TABLE `member_drop_reason` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  `retired` bit(1) NOT NULL DEFAULT b'0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `member_drop_reason_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `notification_event`
--

DROP TABLE IF EXISTS `notification_event`;
CREATE TABLE `notification_event` (
  `id` int NOT NULL AUTO_INCREMENT,
  `eventType` varchar(32) NOT NULL COMMENT 'open | confirmed | cancelled | reminder | two_week_nudge | one_week_nudge | last_chance | member_welcome | enroll_ineligible',
  `serviceRequestId` int DEFAULT NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `sentAt` timestamp NULL DEFAULT NULL,
  `recipients` json DEFAULT NULL COMMENT 'Array of person ids notified, written by sidecar on send',
  `failedAt` timestamp NULL DEFAULT NULL,
  `payload` json DEFAULT NULL COMMENT 'Event-type-specific data for events not tied to a service request',
  `createdUserId` int DEFAULT NULL COMMENT 'Who caused the email; a task user for automatic ones',
  PRIMARY KEY (`id`),
  KEY `fk_email_event_sr` (`serviceRequestId`),
  KEY `idx_email_event_pending` (`sentAt`,`createdAt`),
  KEY `fk_notification_event_created_user` (`createdUserId`),
  CONSTRAINT `fk_email_event_sr` FOREIGN KEY (`serviceRequestId`) REFERENCES `service_request` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notification_event_created_user` FOREIGN KEY (`createdUserId`) REFERENCES `user_data` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `person`
--

DROP TABLE IF EXISTS `person`;
CREATE TABLE `person` (
  `id` int NOT NULL AUTO_INCREMENT,
  `villageId` int DEFAULT NULL,
  `fullName` varchar(200) GENERATED ALWAYS AS (concat_ws(_utf8mb4', ',`lastName`,`firstName`,`suffix`)) STORED,
  `displayName` varchar(300) GENERATED ALWAYS AS (concat_ws(_utf8mb4' ',`firstName`,`lastName`,`suffix`)) STORED,
  `lastName` varchar(100) NOT NULL,
  `firstName` varchar(100) DEFAULT NULL,
  `middleInitial` varchar(10) DEFAULT NULL,
  `suffix` varchar(20) DEFAULT NULL,
  `salutation` varchar(20) DEFAULT NULL,
  `nickname` varchar(100) DEFAULT NULL,
  `pronouns` varchar(30) DEFAULT NULL,
  `street` varchar(200) DEFAULT NULL,
  `unit` varchar(100) DEFAULT NULL,
  `address` varchar(300) GENERATED ALWAYS AS (concat_ws(_utf8mb4', ',`street`,`unit`)) STORED,
  `city` varchar(100) DEFAULT NULL,
  `state` varchar(50) DEFAULT NULL,
  `zip` varchar(20) DEFAULT NULL,
  `town` varchar(50) DEFAULT NULL,
  `email` varchar(200) DEFAULT NULL,
  `emailStatus` varchar(50) DEFAULT NULL,
  `phone` varchar(50) DEFAULT NULL,
  `cell` varchar(50) DEFAULT NULL,
  `computerUse` bit(1) DEFAULT NULL,
  `smartphone` bit(1) DEFAULT NULL,
  `birthDate` date DEFAULT NULL,
  `deceasedDate` date DEFAULT NULL,
  `deceased` bit(1) NOT NULL DEFAULT b'0',
  `emergencyContactName` varchar(200) DEFAULT NULL,
  `emergencyContactRelationship` varchar(100) DEFAULT NULL,
  `emergencyContactPhone` varchar(50) DEFAULT NULL,
  `emergencyContactEmail` varchar(200) DEFAULT NULL,
  `comments` text,
  `genderId` int DEFAULT NULL,
  `ethnicityId` int DEFAULT NULL,
  `isVeteran` bit(1) DEFAULT NULL,
  `preferredContactMethodId` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `person_ibfk_1` (`villageId`),
  KEY `INDEX_email` (`email`),
  KEY `person_gender_fk` (`genderId`),
  KEY `person_ethnicity_fk` (`ethnicityId`),
  KEY `person_contact_method_fk` (`preferredContactMethodId`),
  CONSTRAINT `person_contact_method_fk` FOREIGN KEY (`preferredContactMethodId`) REFERENCES `contact_method` (`id`),
  CONSTRAINT `person_ethnicity_fk` FOREIGN KEY (`ethnicityId`) REFERENCES `ethnicity` (`id`),
  CONSTRAINT `person_gender_fk` FOREIGN KEY (`genderId`) REFERENCES `gender` (`id`),
  CONSTRAINT `person_ibfk_1` FOREIGN KEY (`villageId`) REFERENCES `village` (`id`),
  CONSTRAINT `chk_person_deceased_date` CHECK (((`deceasedDate` is null) or (`deceased` = 1))),
  CONSTRAINT `person_first_name_not_blank` CHECK (((`firstName` is null) or (`firstName` <> _utf8mb4''))),
  CONSTRAINT `person_last_name_non_empty` CHECK ((`lastName` <> _utf8mb4''))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `person_circle`
--

DROP TABLE IF EXISTS `person_circle`;
CREATE TABLE `person_circle` (
  `id` int NOT NULL AUTO_INCREMENT,
  `personId` int NOT NULL,
  `circleId` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `person_circle` (`personId`,`circleId`),
  KEY `person_circle_circle_fk` (`circleId`),
  CONSTRAINT `person_circle_circle_fk` FOREIGN KEY (`circleId`) REFERENCES `circle` (`id`),
  CONSTRAINT `person_circle_person_fk` FOREIGN KEY (`personId`) REFERENCES `person` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `person_contact`
--

DROP TABLE IF EXISTS `person_contact`;
CREATE TABLE `person_contact` (
  `id` int NOT NULL AUTO_INCREMENT,
  `personId` int NOT NULL,
  `name` varchar(200) NOT NULL,
  `relationship` varchar(100) DEFAULT NULL,
  `phone` varchar(50) DEFAULT NULL,
  `email` varchar(200) DEFAULT NULL,
  `isPrimary` bit(1) NOT NULL DEFAULT b'0',
  `sequence` tinyint NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `person_contact_person` (`personId`),
  CONSTRAINT `person_contact_person_fk` FOREIGN KEY (`personId`) REFERENCES `person` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `person_disability`
--

DROP TABLE IF EXISTS `person_disability`;
CREATE TABLE `person_disability` (
  `id` int NOT NULL AUTO_INCREMENT,
  `personId` int NOT NULL,
  `disabilityId` int NOT NULL,
  `note` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `person_disability` (`personId`,`disabilityId`),
  KEY `disability_id` (`disabilityId`),
  CONSTRAINT `person_disability_ibfk_1` FOREIGN KEY (`personId`) REFERENCES `person` (`id`),
  CONSTRAINT `person_disability_ibfk_2` FOREIGN KEY (`disabilityId`) REFERENCES `disability` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `person_image`
--

DROP TABLE IF EXISTS `person_image`;
CREATE TABLE `person_image` (
  `id` int NOT NULL AUTO_INCREMENT,
  `personId` int NOT NULL,
  `kind` varchar(10) NOT NULL,
  `mimeType` varchar(50) NOT NULL,
  `width` smallint unsigned DEFAULT NULL,
  `height` smallint unsigned DEFAULT NULL,
  `bytes` mediumblob NOT NULL,
  `thumbnail` blob,
  `updatedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `person_image` (`personId`,`kind`),
  CONSTRAINT `person_image_person_fk` FOREIGN KEY (`personId`) REFERENCES `person` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `person_language`
--

DROP TABLE IF EXISTS `person_language`;
CREATE TABLE `person_language` (
  `id` int NOT NULL AUTO_INCREMENT,
  `personId` int NOT NULL,
  `languageId` int NOT NULL,
  `isPreferred` bit(1) NOT NULL DEFAULT b'0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `person_language` (`personId`,`languageId`),
  KEY `person_language_language_fk` (`languageId`),
  CONSTRAINT `person_language_language_fk` FOREIGN KEY (`languageId`) REFERENCES `language` (`id`),
  CONSTRAINT `person_language_person_fk` FOREIGN KEY (`personId`) REFERENCES `person` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `person_race`
--

DROP TABLE IF EXISTS `person_race`;
CREATE TABLE `person_race` (
  `id` int NOT NULL AUTO_INCREMENT,
  `personId` int NOT NULL,
  `raceId` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `person_race` (`personId`,`raceId`),
  KEY `person_race_race_fk` (`raceId`),
  CONSTRAINT `person_race_person_fk` FOREIGN KEY (`personId`) REFERENCES `person` (`id`) ON DELETE CASCADE,
  CONSTRAINT `person_race_race_fk` FOREIGN KEY (`raceId`) REFERENCES `race` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `position`
--

DROP TABLE IF EXISTS `position`;
CREATE TABLE `position` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  `scope` enum('federation','village','circle') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `position_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `position_training`
--

DROP TABLE IF EXISTS `position_training`;
CREATE TABLE `position_training` (
  `positionId` int NOT NULL,
  `trainingId` int NOT NULL,
  PRIMARY KEY (`positionId`,`trainingId`),
  KEY `pt_training_fk` (`trainingId`),
  CONSTRAINT `pt_position_fk` FOREIGN KEY (`positionId`) REFERENCES `position` (`id`) ON DELETE CASCADE,
  CONSTRAINT `pt_training_fk` FOREIGN KEY (`trainingId`) REFERENCES `training` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `privacy_acknowledgement`
--

DROP TABLE IF EXISTS `privacy_acknowledgement`;
CREATE TABLE `privacy_acknowledgement` (
  `id` int NOT NULL AUTO_INCREMENT,
  `userId` int NOT NULL,
  `rulesId` int NOT NULL,
  `acknowledgedAt` datetime NOT NULL,
  `tokenClaims` json NOT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_privacy_ack_user` (`userId`),
  KEY `fk_privacy_ack_rules` (`rulesId`),
  CONSTRAINT `fk_privacy_ack_rules` FOREIGN KEY (`rulesId`) REFERENCES `privacy_rules` (`id`),
  CONSTRAINT `fk_privacy_ack_user` FOREIGN KEY (`userId`) REFERENCES `user_data` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `privacy_rules`
--

DROP TABLE IF EXISTS `privacy_rules`;
CREATE TABLE `privacy_rules` (
  `id` int NOT NULL AUTO_INCREMENT,
  `content` mediumtext NOT NULL,
  `publishedAt` datetime NOT NULL,
  `publishedByUserId` int NOT NULL,
  `modifiedAt` datetime DEFAULT NULL,
  `modifiedByUserId` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_privacy_rules_publisher` (`publishedByUserId`),
  KEY `fk_privacy_rules_modifier` (`modifiedByUserId`),
  CONSTRAINT `fk_privacy_rules_modifier` FOREIGN KEY (`modifiedByUserId`) REFERENCES `user_data` (`userId`),
  CONSTRAINT `fk_privacy_rules_publisher` FOREIGN KEY (`publishedByUserId`) REFERENCES `user_data` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `race`
--

DROP TABLE IF EXISTS `race`;
CREATE TABLE `race` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `role`
--

DROP TABLE IF EXISTS `role`;
CREATE TABLE `role` (
  `roleId` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `scope` enum('federation','village') NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  `isSystem` tinyint NOT NULL DEFAULT '0',
  PRIMARY KEY (`roleId`),
  UNIQUE KEY `idx_role_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `role_grant`
--

DROP TABLE IF EXISTS `role_grant`;
CREATE TABLE `role_grant` (
  `grantId` int NOT NULL AUTO_INCREMENT,
  `userId` int DEFAULT NULL,
  `userGroupId` int DEFAULT NULL,
  `roleId` int NOT NULL,
  `villageId` int DEFAULT NULL,
  `villageKey` int GENERATED ALWAYS AS (ifnull(`villageId`,0)) VIRTUAL,
  PRIMARY KEY (`grantId`),
  UNIQUE KEY `idx_rg_user` (`userId`,`roleId`,`villageKey`),
  UNIQUE KEY `idx_rg_group` (`userGroupId`,`roleId`,`villageKey`),
  KEY `idx_rg_village` (`villageId`,`roleId`),
  KEY `fk_role_grant_role` (`roleId`),
  CONSTRAINT `fk_role_grant_group` FOREIGN KEY (`userGroupId`) REFERENCES `user_group` (`userGroupId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_role_grant_role` FOREIGN KEY (`roleId`) REFERENCES `role` (`roleId`),
  CONSTRAINT `fk_role_grant_user` FOREIGN KEY (`userId`) REFERENCES `user_data` (`userId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_role_grant_village` FOREIGN KEY (`villageId`) REFERENCES `village` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `role_permission`
--

DROP TABLE IF EXISTS `role_permission`;
CREATE TABLE `role_permission` (
  `roleId` int NOT NULL,
  `permission` varchar(100) NOT NULL,
  PRIMARY KEY (`roleId`,`permission`),
  CONSTRAINT `fk_role_permission_role` FOREIGN KEY (`roleId`) REFERENCES `role` (`roleId`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `service_request`
--

DROP TABLE IF EXISTS `service_request`;
CREATE TABLE `service_request` (
  `id` int NOT NULL AUTO_INCREMENT,
  `requestNumber` int DEFAULT NULL,
  `villageId` int NOT NULL,
  `memberPersonId` int DEFAULT NULL,
  `volunteerPersonId` int DEFAULT NULL,
  `status` varchar(50) NOT NULL,
  `serviceName` varchar(200) DEFAULT NULL,
  `transportationType` varchar(100) DEFAULT NULL,
  `createdAt` datetime DEFAULT NULL,
  `serviceDate` date NOT NULL,
  `timesFlexible` tinyint(1) NOT NULL DEFAULT '0',
  `startTime` time DEFAULT NULL,
  `finishTime` time DEFAULT NULL,
  `apptTime` time DEFAULT NULL,
  `returnTime` time DEFAULT NULL,
  `instructions` text,
  `description` text,
  `destination` text,
  `address` text,
  `city` varchar(100) DEFAULT NULL,
  `phone` varchar(50) DEFAULT NULL,
  `state` varchar(50) DEFAULT NULL,
  `zip` varchar(20) DEFAULT NULL,
  `createdUserId` int DEFAULT NULL,
  `modifiedUserId` int DEFAULT NULL,
  `modifiedAt` datetime DEFAULT NULL,
  `start` text,
  `startAddress` text,
  `startCity` varchar(100) DEFAULT NULL,
  `startState` varchar(50) DEFAULT NULL,
  `startZip` varchar(20) DEFAULT NULL,
  `startPhone` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `village_id` (`villageId`),
  KEY `member_person_id` (`memberPersonId`),
  KEY `volunteer_person_id` (`volunteerPersonId`),
  KEY `fk_service_request_created_user` (`createdUserId`),
  KEY `idx_sr_village_date_status` (`villageId`,`serviceDate`,`status`),
  KEY `fk_service_request_modified_user` (`modifiedUserId`),
  CONSTRAINT `fk_service_request_created_user` FOREIGN KEY (`createdUserId`) REFERENCES `user_data` (`userId`),
  CONSTRAINT `fk_service_request_modified_user` FOREIGN KEY (`modifiedUserId`) REFERENCES `user_data` (`userId`),
  CONSTRAINT `service_request_ibfk_1` FOREIGN KEY (`villageId`) REFERENCES `village` (`id`),
  CONSTRAINT `service_request_ibfk_2` FOREIGN KEY (`memberPersonId`) REFERENCES `person` (`id`),
  CONSTRAINT `service_request_ibfk_3` FOREIGN KEY (`volunteerPersonId`) REFERENCES `person` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `service_request_destination`
--

DROP TABLE IF EXISTS `service_request_destination`;
CREATE TABLE `service_request_destination` (
  `id` int NOT NULL AUTO_INCREMENT,
  `serviceRequestId` int NOT NULL,
  `destination` text,
  `address` text,
  `city` varchar(100) DEFAULT NULL,
  `state` varchar(50) DEFAULT NULL,
  `zip` varchar(20) DEFAULT NULL,
  `phone` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `service_request_destination_sr_idx` (`serviceRequestId`),
  CONSTRAINT `service_request_destination_sr_fk` FOREIGN KEY (`serviceRequestId`) REFERENCES `service_request` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `sync_field`
--

DROP TABLE IF EXISTS `sync_field`;
CREATE TABLE `sync_field` (
  `personId` int NOT NULL,
  `field` varchar(32) NOT NULL,
  `lglConstituentId` varchar(50) NOT NULL,
  `value` json DEFAULT NULL,
  `lglEntryId` varchar(50) DEFAULT NULL,
  `agreedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`personId`,`field`),
  KEY `sync_field_constituent` (`lglConstituentId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `sync_hold`
--

DROP TABLE IF EXISTS `sync_hold`;
CREATE TABLE `sync_hold` (
  `holdId` int NOT NULL AUTO_INCREMENT,
  `lglConstituentId` varchar(50) NOT NULL,
  `personId` int DEFAULT NULL,
  `field` varchar(32) DEFAULT NULL,
  `reason` varchar(64) NOT NULL,
  `detail` json DEFAULT NULL,
  `fingerprint` varchar(64) NOT NULL,
  `state` enum('open','closed','dismissed') NOT NULL DEFAULT 'open',
  `dismissalKind` enum('staff','rule') DEFAULT NULL,
  `firstSeenAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lastSeenAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `closedAt` datetime(3) DEFAULT NULL,
  `dismissedAt` datetime(3) DEFAULT NULL,
  `dismissedUserId` int DEFAULT NULL,
  `note` varchar(500) DEFAULT NULL,
  `resolution` json DEFAULT NULL,
  `resolvedAt` datetime(3) DEFAULT NULL,
  `resolvedUserId` int DEFAULT NULL,
  `closedUserId` int DEFAULT NULL,
  `personKey` int GENERATED ALWAYS AS (ifnull(`personId`,0)) VIRTUAL,
  `fieldKey` varchar(32) GENERATED ALWAYS AS (ifnull(`field`,_utf8mb4'')) VIRTUAL,
  `openKey` tinyint GENERATED ALWAYS AS (if((`state` = _utf8mb4'open'),1,NULL)) VIRTUAL,
  PRIMARY KEY (`holdId`),
  UNIQUE KEY `sync_hold_open` (`lglConstituentId`,`personKey`,`fieldKey`,`reason`,`openKey`),
  KEY `sync_hold_state` (`state`),
  KEY `sync_hold_person` (`personId`),
  KEY `sync_hold_constituent` (`lglConstituentId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `sync_log`
--

DROP TABLE IF EXISTS `sync_log`;
CREATE TABLE `sync_log` (
  `logId` bigint unsigned NOT NULL AUTO_INCREMENT,
  `runId` int DEFAULT NULL,
  `loggedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lglConstituentId` varchar(50) NOT NULL,
  `personId` int DEFAULT NULL,
  `field` varchar(32) DEFAULT NULL,
  `compareCase` varchar(32) DEFAULT NULL,
  `request` json NOT NULL,
  `lglEntryId` varchar(50) DEFAULT NULL,
  `oldValue` json DEFAULT NULL,
  `newValue` json DEFAULT NULL,
  `outcome` varchar(32) NOT NULL,
  `responseStatus` smallint DEFAULT NULL,
  `note` varchar(1000) DEFAULT NULL,
  PRIMARY KEY (`logId`),
  KEY `sync_log_person` (`personId`,`loggedAt`),
  KEY `sync_log_constituent` (`lglConstituentId`,`loggedAt`),
  KEY `sync_log_run` (`runId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `sync_run`
--

DROP TABLE IF EXISTS `sync_run`;
CREATE TABLE `sync_run` (
  `runId` int NOT NULL AUTO_INCREMENT,
  `kind` enum('full','vg-check','lgl-check') NOT NULL,
  `startedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `finishedAt` datetime(3) DEFAULT NULL,
  `result` enum('running','ok','failed') NOT NULL DEFAULT 'running',
  `switches` json NOT NULL,
  `imageRevision` varchar(64) DEFAULT NULL,
  `policyHash` varchar(64) DEFAULT NULL,
  `counts` json DEFAULT NULL,
  `lglCursor` datetime(3) DEFAULT NULL,
  `vgCursor` bigint unsigned DEFAULT NULL,
  `error` varchar(1000) DEFAULT NULL,
  PRIMARY KEY (`runId`),
  KEY `sync_run_kind_started` (`kind`,`startedAt`),
  KEY `sync_run_started` (`startedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `training`
--

DROP TABLE IF EXISTS `training`;
CREATE TABLE `training` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `training_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `user_data`
--

DROP TABLE IF EXISTS `user_data`;
CREATE TABLE `user_data` (
  `userId` int NOT NULL AUTO_INCREMENT,
  `username` varchar(255) NOT NULL,
  `created` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `lastAccess` int DEFAULT NULL,
  `lastClaims` json DEFAULT (_utf8mb4'{}'),
  `status` enum('available','unavailable') NOT NULL DEFAULT 'available',
  `statusDate` datetime NOT NULL DEFAULT (`created`),
  `statusUser` int DEFAULT NULL,
  `webPreferences` json NOT NULL DEFAULT (_utf8mb4'{"darkMode": true, "lastWhatsNew": "2000-01-01"}'),
  `taskName` varchar(45) DEFAULT NULL COMMENT 'Names the system task this account acts as; NULL for human users',
  PRIMARY KEY (`userId`),
  UNIQUE KEY `INDEX_username` (`username`),
  KEY `INDEX_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `user_group`
--

DROP TABLE IF EXISTS `user_group`;
CREATE TABLE `user_group` (
  `userGroupId` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  `createdUserId` int NOT NULL,
  `createdDate` datetime DEFAULT CURRENT_TIMESTAMP,
  `modifiedUserId` int NOT NULL,
  `modifiedDate` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`userGroupId`),
  UNIQUE KEY `idx_name` (`name`),
  KEY `fk_user_group_1_idx` (`createdUserId`),
  KEY `fk_user_group_2_idx` (`modifiedUserId`),
  CONSTRAINT `fk_user_group_1` FOREIGN KEY (`createdUserId`) REFERENCES `user_data` (`userId`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_user_group_2` FOREIGN KEY (`modifiedUserId`) REFERENCES `user_data` (`userId`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `user_group_user_map`
--

DROP TABLE IF EXISTS `user_group_user_map`;
CREATE TABLE `user_group_user_map` (
  `ugumId` int NOT NULL AUTO_INCREMENT,
  `userGroupId` int NOT NULL,
  `userId` int NOT NULL,
  PRIMARY KEY (`ugumId`),
  UNIQUE KEY `INDEX_UG_USER` (`userGroupId`,`userId`),
  KEY `fk_user_group_map_2_idx` (`userId`),
  CONSTRAINT `fk_user_group_map_1` FOREIGN KEY (`userGroupId`) REFERENCES `user_group` (`userGroupId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_user_group_map_2` FOREIGN KEY (`userId`) REFERENCES `user_data` (`userId`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `vetting_type`
--

DROP TABLE IF EXISTS `vetting_type`;
CREATE TABLE `vetting_type` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `village`
--

DROP TABLE IF EXISTS `village`;
CREATE TABLE `village` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(200) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `volunteer`
--

DROP TABLE IF EXISTS `volunteer`;
CREATE TABLE `volunteer` (
  `id` int NOT NULL AUTO_INCREMENT,
  `personId` int NOT NULL,
  `providerType` varchar(50) DEFAULT NULL,
  `status` varchar(50) NOT NULL DEFAULT 'Pending',
  `dropReasonId` int DEFAULT NULL,
  `statusChangeNotes` text,
  `notes` text,
  `application` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `person_id` (`personId`),
  KEY `volunteer_drop_reason_fk` (`dropReasonId`),
  CONSTRAINT `volunteer_drop_reason_fk` FOREIGN KEY (`dropReasonId`) REFERENCES `volunteer_drop_reason` (`id`),
  CONSTRAINT `volunteer_ibfk_1` FOREIGN KEY (`personId`) REFERENCES `person` (`id`),
  CONSTRAINT `chk_volunteer_drop_reason_status` CHECK (((`dropReasonId` is null) or (`status` = _utf8mb4'Dropped')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `volunteer_capability`
--

DROP TABLE IF EXISTS `volunteer_capability`;
CREATE TABLE `volunteer_capability` (
  `id` int NOT NULL AUTO_INCREMENT,
  `volunteerId` int NOT NULL,
  `capabilityId` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `volunteer_capability_natural` (`volunteerId`,`capabilityId`),
  KEY `capability_id` (`capabilityId`),
  CONSTRAINT `volunteer_capability_ibfk_1` FOREIGN KEY (`volunteerId`) REFERENCES `volunteer` (`id`),
  CONSTRAINT `volunteer_capability_ibfk_2` FOREIGN KEY (`capabilityId`) REFERENCES `capability` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `volunteer_drop_reason`
--

DROP TABLE IF EXISTS `volunteer_drop_reason`;
CREATE TABLE `volunteer_drop_reason` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  `retired` bit(1) NOT NULL DEFAULT b'0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `volunteer_drop_reason_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `volunteer_pause`
--

DROP TABLE IF EXISTS `volunteer_pause`;
CREATE TABLE `volunteer_pause` (
  `volunteerId` int NOT NULL,
  `startDate` date DEFAULT NULL,
  `endDate` date DEFAULT NULL,
  `scope` varchar(20) NOT NULL,
  PRIMARY KEY (`volunteerId`),
  CONSTRAINT `volunteer_pause_volunteer_fk` FOREIGN KEY (`volunteerId`) REFERENCES `volunteer` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_volunteer_pause_order` CHECK (((`startDate` is null) or (`endDate` is null) or (`startDate` <= `endDate`))),
  CONSTRAINT `chk_volunteer_pause_scope` CHECK ((`scope` in (_utf8mb4'all',_utf8mb4'window'))),
  CONSTRAINT `chk_volunteer_pause_window` CHECK (((`scope` <> _utf8mb4'window') or ((`startDate` is not null) and (`endDate` is not null))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `volunteer_position`
--

DROP TABLE IF EXISTS `volunteer_position`;
CREATE TABLE `volunteer_position` (
  `id` int NOT NULL AUTO_INCREMENT,
  `volunteerId` int NOT NULL,
  `positionId` int NOT NULL,
  `villageId` int DEFAULT NULL,
  `circleId` int DEFAULT NULL,
  `villageKey` int GENERATED ALWAYS AS (ifnull(`villageId`,0)) VIRTUAL,
  `circleKey` int GENERATED ALWAYS AS (ifnull(`circleId`,0)) VIRTUAL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `volunteer_position_natural` (`volunteerId`,`positionId`,`villageKey`,`circleKey`),
  KEY `vp_position_fk` (`positionId`),
  KEY `vp_village_fk` (`villageId`),
  KEY `vp_circle_fk` (`circleId`),
  CONSTRAINT `vp_circle_fk` FOREIGN KEY (`circleId`) REFERENCES `circle` (`id`),
  CONSTRAINT `vp_position_fk` FOREIGN KEY (`positionId`) REFERENCES `position` (`id`),
  CONSTRAINT `vp_village_fk` FOREIGN KEY (`villageId`) REFERENCES `village` (`id`),
  CONSTRAINT `vp_volunteer_fk` FOREIGN KEY (`volunteerId`) REFERENCES `volunteer` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `volunteer_training`
--

DROP TABLE IF EXISTS `volunteer_training`;
CREATE TABLE `volunteer_training` (
  `id` int NOT NULL AUTO_INCREMENT,
  `volunteerId` int NOT NULL,
  `trainingId` int NOT NULL,
  `completedDate` date DEFAULT NULL,
  `completedKey` date GENERATED ALWAYS AS (ifnull(`completedDate`,_utf8mb4'1000-01-01')) VIRTUAL,
  `notes` text,
  PRIMARY KEY (`id`),
  UNIQUE KEY `volunteer_training_natural` (`volunteerId`,`trainingId`,`completedKey`),
  KEY `vt_training_fk` (`trainingId`),
  CONSTRAINT `vt_training_fk` FOREIGN KEY (`trainingId`) REFERENCES `training` (`id`),
  CONSTRAINT `vt_volunteer_fk` FOREIGN KEY (`volunteerId`) REFERENCES `volunteer` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `volunteer_vetting`
--

DROP TABLE IF EXISTS `volunteer_vetting`;
CREATE TABLE `volunteer_vetting` (
  `id` int NOT NULL AUTO_INCREMENT,
  `volunteerId` int NOT NULL,
  `vettingTypeId` int NOT NULL,
  `dateEntered` date DEFAULT NULL,
  `dateExpired` date DEFAULT NULL,
  `additionalData` varchar(100) DEFAULT NULL,
  `notes` text,
  PRIMARY KEY (`id`),
  UNIQUE KEY `volunteer_vetting_natural` (`volunteerId`,`vettingTypeId`,`dateEntered`),
  KEY `vetting_type_id` (`vettingTypeId`),
  CONSTRAINT `volunteer_vetting_ibfk_1` FOREIGN KEY (`volunteerId`) REFERENCES `volunteer` (`id`),
  CONSTRAINT `volunteer_vetting_ibfk_2` FOREIGN KEY (`vettingTypeId`) REFERENCES `vetting_type` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Table structure for table `volunteer_village_associate`
--

DROP TABLE IF EXISTS `volunteer_village_associate`;
CREATE TABLE `volunteer_village_associate` (
  `id` int NOT NULL AUTO_INCREMENT,
  `volunteerId` int NOT NULL,
  `villageId` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `volunteer_village` (`volunteerId`,`villageId`),
  KEY `vva_village_fk` (`villageId`),
  CONSTRAINT `vva_village_fk` FOREIGN KEY (`villageId`) REFERENCES `village` (`id`),
  CONSTRAINT `vva_volunteer_fk` FOREIGN KEY (`volunteerId`) REFERENCES `volunteer` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Dumping events for database 'vg_test'
--
/*!50106 SET @save_time_zone= @@TIME_ZONE */ ;
/*!50106 DROP EVENT IF EXISTS `evt_auto_complete_service_requests` */;
DELIMITER $
/*!50003 SET @saved_col_connection = @@collation_connection */ $
/*!50003 SET collation_connection  = utf8mb4_0900_ai_ci */ $
/*!50003 SET @saved_sql_mode       = @@sql_mode */ $
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ $
/*!50003 SET @saved_time_zone      = @@time_zone */ $
/*!50003 SET time_zone             = 'SYSTEM' */ $
/*!50106 CREATE*/ /*!50117 */ /*!50106 EVENT `evt_auto_complete_service_requests` ON SCHEDULE EVERY 1 DAY STARTS '2026-07-07 05:01:00' ON COMPLETION NOT PRESERVE ENABLE DO BEGIN
    DECLARE v_taskUserId INT;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
      ROLLBACK;
      RESIGNAL;
    END;

    SELECT userId INTO v_taskUserId FROM user_data WHERE taskName = 'auto_complete';

    -- No task user row: transition nothing rather than write an unattributed
    -- trail. Silence here is a seeding bug, and losing a day of aging is
    -- recoverable; an audit gap is not.
    IF v_taskUserId IS NOT NULL THEN

      START TRANSACTION;

      INSERT INTO audit_event (entityType, entityId, action, userId, changes)
      SELECT 'serviceRequest', id, 'update', v_taskUserId,
             JSON_OBJECT('diff', JSON_OBJECT('status',
               JSON_OBJECT('old', 'Confirmed', 'new', 'Completed')))
      FROM service_request
      WHERE `status` = 'Confirmed' AND serviceDate <= CURDATE() - INTERVAL 1 DAY;

      UPDATE service_request SET `status` = 'Completed'
      WHERE `status` = 'Confirmed' AND serviceDate <= CURDATE() - INTERVAL 1 DAY;

      INSERT INTO audit_event (entityType, entityId, action, userId, changes)
      SELECT 'serviceRequest', id, 'update', v_taskUserId,
             JSON_OBJECT('diff', JSON_OBJECT('status',
               JSON_OBJECT('old', 'Open', 'new', 'Unmatched')))
      FROM service_request
      WHERE `status` = 'Open' AND serviceDate <= CURDATE() - INTERVAL 1 DAY;

      UPDATE service_request SET `status` = 'Unmatched'
      WHERE `status` = 'Open' AND serviceDate <= CURDATE() - INTERVAL 1 DAY;

      COMMIT;

    END IF;
  END */ $
/*!50003 SET time_zone             = @saved_time_zone */ $
/*!50003 SET sql_mode              = @saved_sql_mode */ $
/*!50003 SET collation_connection  = @saved_col_connection */ $
/*!50106 DROP EVENT IF EXISTS `evt_queue_open_ride_nudges` */$
DELIMITER $
/*!50003 SET @saved_col_connection = @@collation_connection */ $
/*!50003 SET collation_connection  = utf8mb4_0900_ai_ci */ $
/*!50003 SET @saved_sql_mode       = @@sql_mode */ $
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ $
/*!50003 SET @saved_time_zone      = @@time_zone */ $
/*!50003 SET time_zone             = 'SYSTEM' */ $
/*!50106 CREATE*/ /*!50117 */ /*!50106 EVENT `evt_queue_open_ride_nudges` ON SCHEDULE EVERY 10 MINUTE STARTS '2026-12-22 00:00:00' ON COMPLETION PRESERVE DISABLE DO BEGIN
    DECLARE v_now DATETIME DEFAULT CONVERT_TZ(UTC_TIMESTAMP(), 'UTC', 'America/New_York');
    DECLARE v_today DATE DEFAULT DATE(v_now);
    DECLARE v_taskUserId INT;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
      ROLLBACK;
      RESIGNAL;
    END;

    IF v_now IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'open ride nudges: MySQL time zone tables are not loaded';
    END IF;

    IF HOUR(v_now) = 5 THEN

      SELECT userId INTO v_taskUserId FROM user_data WHERE taskName = 'open_request_nudge';
      IF v_taskUserId IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'open ride nudges: task user open_request_nudge is missing';
      END IF;

      START TRANSACTION;

      INSERT INTO notification_event (eventType, serviceRequestId, createdUserId, payload)
      WITH RECURSIVE day (d) AS (
        SELECT v_today
        UNION ALL
        SELECT d + INTERVAL 1 DAY FROM day WHERE d < v_today + INTERVAL 14 DAY
      ),
      business (d) AS (
        SELECT d FROM day
        WHERE DAYOFWEEK(d) BETWEEN 2 AND 6
          AND NOT (
            -- New Years Day, Juneteenth, Independence, Veterans, Christmas
            DATE_FORMAT(d, '%m-%d') IN ('01-01', '06-19', '07-04', '11-11', '12-25')
            OR (DAYOFWEEK(d) = 2 AND (
              -- Martin Luther King Jr. (3rd Mon Jan), Presidents (3rd Mon Feb)
              (MONTH(d) IN (1, 2) AND DAY(d) BETWEEN 15 AND 21)
              -- Memorial (last Mon May)
              OR (MONTH(d) = 5 AND DAY(d) >= 25)
              -- Victory (2nd Mon Aug), Columbus/Indigenous Peoples (2nd Mon Oct)
              OR (MONTH(d) IN (8, 10) AND DAY(d) BETWEEN 8 AND 14)
              -- Labor (1st Mon Sep)
              OR (MONTH(d) = 9 AND DAY(d) <= 7)
            ))
            -- Thanksgiving (4th Thu Nov)
            OR (DAYOFWEEK(d) = 5 AND MONTH(d) = 11 AND DAY(d) BETWEEN 22 AND 28)
          )
      ),
      emailed AS (
        SELECT serviceRequestId,
               MIN(DATE(CONVERT_TZ(COALESCE(sentAt, createdAt), 'UTC', 'America/New_York'))) AS firstDate,
               MAX(DATE(CONVERT_TZ(COALESCE(sentAt, createdAt), 'UTC', 'America/New_York'))) AS lastDate
        FROM notification_event
        WHERE eventType IN ('open', 'two_week_nudge', 'one_week_nudge', 'last_chance')
          AND failedAt IS NULL
          AND COALESCE(JSON_LENGTH(recipients), 1) > 0
        GROUP BY serviceRequestId
      ),
      due AS (
        SELECT sr.id,
               CASE
                 WHEN EXISTS (SELECT 1 FROM business WHERE d = v_today)
                   AND (SELECT COUNT(*) FROM business WHERE d < sr.serviceDate) = 3
                   THEN 'last_chance'
                 WHEN sr.serviceDate = v_today + INTERVAL 7 DAY
                   AND e.lastDate < v_today - INTERVAL 1 DAY
                   THEN 'one_week_nudge'
                 WHEN sr.serviceDate = v_today + INTERVAL 14 DAY
                   AND e.lastDate <= v_today - INTERVAL 7 DAY
                   THEN 'two_week_nudge'
               END AS eventType
        FROM service_request sr
        JOIN emailed e ON e.serviceRequestId = sr.id
        WHERE sr.`status` = 'Open'
          AND sr.serviceName LIKE 'Ride:%'
          AND sr.serviceDate BETWEEN v_today AND v_today + INTERVAL 14 DAY
          AND e.firstDate < v_today
      )
      SELECT due.eventType, due.id, v_taskUserId,
             JSON_OBJECT('sendBefore', DATE_FORMAT(
               IF(due.eventType = 'last_chance',
                  (SELECT MIN(d) FROM business WHERE d > v_today),
                  v_today + INTERVAL 1 DAY), '%Y-%m-%d'))
      FROM due
      WHERE due.eventType IS NOT NULL
        -- Already queued this morning, sent or not. A ride whose service date
        -- moves is due again on its new day.
        AND NOT EXISTS (
          SELECT 1 FROM notification_event ne
          WHERE ne.serviceRequestId = due.id
            AND ne.eventType = due.eventType
            AND DATE(CONVERT_TZ(ne.createdAt, 'UTC', 'America/New_York')) = v_today
        );

      COMMIT;

    END IF;
  END */ $
/*!50003 SET time_zone             = @saved_time_zone */ $
/*!50003 SET sql_mode              = @saved_sql_mode */ $
/*!50003 SET collation_connection  = @saved_col_connection */ $
/*!50106 DROP EVENT IF EXISTS `vg_reminder_enqueue` */$
DELIMITER $
/*!50003 SET @saved_col_connection = @@collation_connection */ $
/*!50003 SET collation_connection  = utf8mb4_0900_ai_ci */ $
/*!50003 SET @saved_sql_mode       = @@sql_mode */ $
/*!50003 SET sql_mode              = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ $
/*!50003 SET @saved_time_zone      = @@time_zone */ $
/*!50003 SET time_zone             = 'SYSTEM' */ $
/*!50106 CREATE*/ /*!50117 */ /*!50106 EVENT `vg_reminder_enqueue` ON SCHEDULE EVERY 1 DAY STARTS '2026-07-24 11:00:00' ON COMPLETION NOT PRESERVE ENABLE DO INSERT INTO notification_event (eventType, serviceRequestId)
  SELECT 'reminder', sr.id
  FROM service_request sr
  WHERE sr.status = 'Confirmed'
    AND sr.volunteerPersonId IS NOT NULL
    AND sr.serviceDate = DATE(NOW()) + INTERVAL 2 DAY
    AND NOT EXISTS (
      SELECT 1 FROM notification_event ne
      WHERE ne.serviceRequestId = sr.id
        AND ne.eventType = 'reminder') */ $
/*!50003 SET time_zone             = @saved_time_zone */ $
/*!50003 SET sql_mode              = @saved_sql_mode */ $
/*!50003 SET collation_connection  = @saved_col_connection */ $
DELIMITER ;
/*!50106 SET TIME_ZONE= @save_time_zone */ ;

--
-- Dumping routines for database 'vg_test'
--

--
-- Final view structure for view `active_member`
--

/*!50001 DROP VIEW IF EXISTS `active_member`*/;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50001 VIEW `active_member` AS select `m`.`id` AS `id`,`m`.`personId` AS `personId`,`m`.`memberNumber` AS `memberNumber`,`m`.`memberLevel` AS `memberLevel`,`m`.`memberType` AS `memberType`,`m`.`primaryPersonId` AS `primaryPersonId`,`m`.`secondaryType` AS `secondaryType`,`m`.`serviceNotes` AS `serviceNotes`,`m`.`joinDate` AS `joinDate`,`m`.`createdDate` AS `createdDate`,`m`.`status` AS `status`,`m`.`dropReason` AS `dropReason`,`m`.`dropReasonId` AS `dropReasonId`,`m`.`householdSize` AS `householdSize`,`m`.`duesLevel` AS `duesLevel`,`m`.`householdDues` AS `householdDues`,`m`.`quickbooksKey` AS `quickbooksKey`,`m`.`printedNewsletter` AS `printedNewsletter`,`m`.`scNotes` AS `scNotes`,`m`.`statusChangeNotes` AS `statusChangeNotes`,`m`.`miscNotes` AS `miscNotes`,`m`.`application` AS `application` from (`member` `m` join `person` `p` on((`p`.`id` = `m`.`personId`))) where ((`m`.`status` = 'Active') and (`p`.`deceased` = 0)) */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `active_volunteer`
--

/*!50001 DROP VIEW IF EXISTS `active_volunteer`*/;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50001 VIEW `active_volunteer` AS select `v`.`id` AS `id`,`v`.`personId` AS `personId`,`v`.`providerType` AS `providerType`,`v`.`status` AS `status`,`v`.`dropReasonId` AS `dropReasonId`,`v`.`statusChangeNotes` AS `statusChangeNotes`,`v`.`notes` AS `notes`,`v`.`application` AS `application` from (`volunteer` `v` join `person` `p` on((`p`.`id` = `v`.`personId`))) where ((`v`.`status` = 'Active') and (`p`.`deceased` = 0)) */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-21 21:07:31
