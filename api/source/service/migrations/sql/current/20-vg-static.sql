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
-- Dumping data for table `capability`
--

LOCK TABLES `capability` WRITE;
/*!40000 ALTER TABLE `capability` DISABLE KEYS */;
INSERT INTO `capability` VALUES (1,'Errands'),(2,'Friends'),(3,'Home Help'),(5,'Rides'),(4,'Tech Support');
/*!40000 ALTER TABLE `capability` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `role`
--

LOCK TABLES `role` WRITE;
/*!40000 ALTER TABLE `role` DISABLE KEYS */;
INSERT INTO `role` VALUES (1,'Local Service Coordinator','village','Coordinates services within a village',1),(2,'Steering Committee','village','Village governance; read access',1),(3,'Village Lead','village','Leads a village; read access now, writes planned',1),(4,'Admin','federation','Application administrator',1),(5,'Staff','federation','Hub staff; full operational read/write',1),(6,'Board','federation','Board member; federation-wide redacted visibility',1),(7,'Service Coordinator','federation','Federation-wide service request coordination',1),(8,'Sync Service','federation','The LGL sync service account: persons, donors and sync records',1),(9,'Mailchimp Sync','federation','The Mailchimp sync service account: reads persons and donors',1),(10,'JotForm Sync','federation','The JotForm sync service account: reads persons and writes Friendly Calls & Visits reports',1),(11,'FC&V Coordinator','village','Coordinates Friendly Calls & Visits within a village; reads report notes',1);
/*!40000 ALTER TABLE `role` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `role_permission`
--

LOCK TABLES `role_permission` WRITE;
/*!40000 ALTER TABLE `role_permission` DISABLE KEYS */;
INSERT INTO `role_permission` VALUES (1,'friend:read'),(1,'member:read'),(1,'person:read'),(1,'person:read_birth_month'),(1,'sr:read'),(1,'village:read'),(1,'volunteer:read'),(2,'friend:read'),(2,'member:read'),(2,'person:read'),(2,'person:read_birth_month'),(2,'sr:read'),(2,'village:read'),(2,'volunteer:read'),(3,'friend:read'),(3,'friend:read_note'),(3,'member:read'),(3,'member:read_financial'),(3,'person:read'),(3,'person:read_birth_month'),(3,'sr:read'),(3,'village:read'),(3,'volunteer:read'),(4,'*'),(5,'donor:read'),(5,'friend:read'),(5,'friend:read_note'),(5,'friend:write'),(5,'member:read'),(5,'member:read_application'),(5,'member:read_financial'),(5,'member:read_inactive'),(5,'member:read_sc_note'),(5,'member:write'),(5,'person:read'),(5,'person:read_birth_date'),(5,'person:read_demographics'),(5,'person:write'),(5,'sr:read'),(5,'sr:write'),(5,'village:read'),(5,'village:write'),(5,'volunteer:read'),(5,'volunteer:read_application'),(5,'volunteer:read_inactive'),(5,'volunteer:write'),(6,'friend:read'),(6,'member:read'),(6,'person:read'),(6,'person:read_birth_month'),(6,'sr:read'),(6,'village:read'),(6,'volunteer:read'),(7,'friend:read'),(7,'friend:read_note'),(7,'member:read'),(7,'member:read_sc_note'),(7,'person:read'),(7,'person:read_birth_month'),(7,'sr:read'),(7,'sr:write'),(7,'village:read'),(7,'volunteer:read'),(8,'donor:read'),(8,'donor:write'),(8,'member:read'),(8,'person:read'),(8,'person:write'),(8,'sync:read'),(8,'sync:write'),(8,'volunteer:read'),(9,'donor:read'),(9,'member:read'),(9,'person:read'),(9,'volunteer:read'),(10,'fcv_hold:read'),(10,'fcv_hold:write'),(10,'member:read'),(10,'member:read_inactive'),(10,'person:read'),(10,'village:read'),(10,'volunteer:read'),(10,'volunteer:read_inactive'),(11,'friend:read'),(11,'friend:read_note'),(11,'member:read'),(11,'person:read'),(11,'person:read_birth_month'),(11,'sr:read'),(11,'village:read'),(11,'volunteer:read');
/*!40000 ALTER TABLE `role_permission` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `_migrations`
--

LOCK TABLES `_migrations` WRITE;
/*!40000 ALTER TABLE `_migrations` DISABLE KEYS */;
INSERT INTO `_migrations` VALUES ('2026-06-16 17:43:42',NULL,'0001-analytics.js'),('2026-06-22 01:13:42',NULL,'0002-fcv-submission.js'),('2026-06-23 06:26:22',NULL,'0003-service-request-times.js'),('2026-06-23 20:15:07',NULL,'0004-service-request-status-not-null.js'),('2026-06-29 01:59:50',NULL,'0005-notification-event.js'),('2026-06-29 17:19:50',NULL,'0006-ce-member-volunteer-fields.js'),('2026-07-02 20:07:56',NULL,'0007-service-request-attribution.js'),('2026-07-04 02:23:43',NULL,'0008-privacy-acknowledgement.js'),('2026-07-05 15:28:31',NULL,'0009-camelcase-columns.js'),('2026-07-06 14:36:41',NULL,'0010-person-management.js'),('2026-07-06 14:36:41',NULL,'0011-person-disability-note.js'),('2026-07-06 14:36:41',NULL,'0012-volunteer-notes.js'),('2026-07-12 17:23:03',NULL,'0013-rbac-roles.js'),('2026-07-13 11:32:58',NULL,'0014-sr-wallclock-times.js'),('2026-07-13 16:44:26',NULL,'0015-sr-village-date-status-index.js'),('2026-07-20 12:40:51',NULL,'0016-vss-identity.js'),('2026-07-20 12:40:52',NULL,'0017-enrollment.js'),('2026-07-23 01:15:24',NULL,'0018-sr-starting-address.js'),('2026-07-26 16:15:58',NULL,'0019-analytics-device-class.js'),('2026-07-27 01:26:03',NULL,'0020-errand-spelling.js'),('2026-07-28 02:12:30',NULL,'0021-service-date-not-null.js'),('2026-08-08 23:10:23',NULL,'0022-person-town.js'),('2026-08-20 21:48:29',NULL,'0023-audit-event.js'),('2026-08-23 00:57:10',NULL,'0024-task-user-attribution.js'),('2026-08-28 20:42:54',NULL,'0025-sc-notes-rename.js'),('2026-09-20 23:03:55',NULL,'0026-birth-date-permission.js'),('2026-09-23 02:49:03',NULL,'0027-person-record.js'),('2026-10-06 19:27:35',NULL,'0028-volunteer-trainings-positions.js'),('2026-10-26 23:23:40',NULL,'0029-member-status.js'),('2026-10-27 18:22:46',NULL,'0030-volunteer-status.js'),('2026-10-27 22:24:16',NULL,'0031-volunteer-pause.js'),('2026-11-08 01:15:49',NULL,'0032-donor.js'),('2026-11-12 03:40:32',NULL,'0033-sync.js'),('2026-11-14 23:24:13',NULL,'0034-service-request-destination.js'),('2026-11-19 16:13:46',NULL,'0035-sync-hold-resolution.js'),('2026-11-22 00:30:41',NULL,'0036-mailchimp-sync-role.js'),('2026-11-29 21:02:33',NULL,'0037-fcv-sync.js'),('2026-11-30 23:21:08',NULL,'0038-person-birth-month-permission.js'),('2026-12-02 18:24:52',NULL,'0039-fcv-submission-member.js'),('2026-12-11 02:43:19',NULL,'0040-member-dues-level.js'),('2026-12-17 13:51:58',NULL,'0041-friend-read-note.js'),('2026-12-21 21:06:23',NULL,'0042-open-ride-nudges.js');
/*!40000 ALTER TABLE `_migrations` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `circle`
--

LOCK TABLES `circle` WRITE;
/*!40000 ALTER TABLE `circle` DISABLE KEYS */;
INSERT INTO `circle` VALUES (1,'Circle of Pride'),(3,'DownCity'),(4,'OakHill'),(2,'Veteran\'s Circle');
/*!40000 ALTER TABLE `circle` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `gender`
--

LOCK TABLES `gender` WRITE;
/*!40000 ALTER TABLE `gender` DISABLE KEYS */;
INSERT INTO `gender` VALUES (1,'Female'),(2,'Male'),(3,'Other');
/*!40000 ALTER TABLE `gender` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `ethnicity`
--

LOCK TABLES `ethnicity` WRITE;
/*!40000 ALTER TABLE `ethnicity` DISABLE KEYS */;
INSERT INTO `ethnicity` VALUES (1,'Hispanic or Latino'),(2,'Not Hispanic or Latino');
/*!40000 ALTER TABLE `ethnicity` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `race`
--

LOCK TABLES `race` WRITE;
/*!40000 ALTER TABLE `race` DISABLE KEYS */;
INSERT INTO `race` VALUES (1,'American Indian or Alaska Native'),(2,'Asian'),(3,'Black or African American'),(4,'Native Hawaiian or Other Pacific Islander'),(5,'White');
/*!40000 ALTER TABLE `race` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `contact_method`
--

LOCK TABLES `contact_method` WRITE;
/*!40000 ALTER TABLE `contact_method` DISABLE KEYS */;
INSERT INTO `contact_method` VALUES (2,'Cell'),(3,'Email'),(4,'Mail'),(1,'Phone');
/*!40000 ALTER TABLE `contact_method` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `language`
--

LOCK TABLES `language` WRITE;
/*!40000 ALTER TABLE `language` DISABLE KEYS */;
INSERT INTO `language` VALUES (1,'English','en'),(2,'Spanish','es'),(3,'Portuguese','pt'),(4,'Italian','it');
/*!40000 ALTER TABLE `language` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-21 21:07:31

INSERT INTO user_data (username, taskName, status) VALUES ('_task_auto_complete', 'auto_complete', 'unavailable');
INSERT INTO user_data (username, taskName, status) VALUES ('_task_open_request_nudge', 'open_request_nudge', 'unavailable');
