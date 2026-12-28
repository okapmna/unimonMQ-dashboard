-- ============================================================================
-- UNIMONMQ - Full database migration (schema + existing data)
-- ----------------------------------------------------------------------------
-- Import via phpMyAdmin: pilih database tujuan, lalu tab Import > file ini.
-- Import via CLI:
--   mysql -u USER -p NAMA_DATABASE < unimq_full_migration.sql
--
-- CATATAN HOSTING:
-- - Jika hosting tidak mengizinkan CREATE DATABASE, hapus/comment baris
--   CREATE DATABASE dan USE di bawah, lalu pilih database di phpMyAdmin.
-- - Jika nama database di hosting berbeda, ubah baris USE di bawah.
-- ============================================================================

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;

CREATE DATABASE /*!32312 IF NOT EXISTS*/ `unimq` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci */;

USE `unimq`;

--
-- Table structure for table `camera_captures`
--

DROP TABLE IF EXISTS `camera_captures`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `camera_captures` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `device_id` varchar(32) NOT NULL,
  `incubator_id` varchar(32) DEFAULT NULL,
  `filename` varchar(255) NOT NULL,
  `filepath` varchar(255) NOT NULL,
  `filesize` int(11) DEFAULT 0,
  `trigger_source` varchar(50) DEFAULT 'dashboard',
  `captured_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `incubator_id` (`incubator_id`),
  KEY `device_id` (`device_id`),
  CONSTRAINT `camera_captures_ibfk_1` FOREIGN KEY (`device_id`) REFERENCES `device` (`device_id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=67 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `camera_captures`
--

SET @OLD_AUTOCOMMIT=@@AUTOCOMMIT, @@AUTOCOMMIT=0;
LOCK TABLES `camera_captures` WRITE;
/*!40000 ALTER TABLE `camera_captures` DISABLE KEYS */;
INSERT INTO `camera_captures` VALUES
(55,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794416912868.jpg','/uploads/captures/cam_inc-312fb4_1794416912868.jpg',27142,'incubator-dashboard','2026-11-11 17:08:32'),
(56,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794416913373.jpg','/uploads/captures/cam_inc-312fb4_1794416913373.jpg',27384,'incubator-dashboard','2026-11-11 17:08:33'),
(57,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794416919132.jpg','/uploads/captures/cam_inc-312fb4_1794416919132.jpg',34744,'incubator-dashboard','2026-11-11 17:08:39'),
(58,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794416919580.jpg','/uploads/captures/cam_inc-312fb4_1794416919580.jpg',34776,'incubator-dashboard','2026-11-11 17:08:39'),
(59,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794417108099.jpg','/uploads/captures/cam_inc-312fb4_1794417108099.jpg',26489,'incubator-dashboard','2026-11-11 17:11:48'),
(61,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794417111343.jpg','/uploads/captures/cam_inc-312fb4_1794417111343.jpg',34600,'incubator-dashboard','2026-11-11 17:11:51'),
(62,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794417111513.jpg','/uploads/captures/cam_inc-312fb4_1794417111513.jpg',34584,'incubator-dashboard','2026-11-11 17:11:51'),
(63,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794417586420.jpg','/uploads/captures/cam_inc-312fb4_1794417586420.jpg',29779,'incubator-dashboard','2026-11-11 17:19:46'),
(64,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794417586989.jpg','/uploads/captures/cam_inc-312fb4_1794417586989.jpg',29853,'incubator-dashboard','2026-11-11 17:19:46'),
(65,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794417589541.jpg','/uploads/captures/cam_inc-312fb4_1794417589541.jpg',34903,'incubator-dashboard','2026-11-11 17:19:49'),
(66,'inc-312fb4','inc-312fb4','cam_inc-312fb4_1794417589706.jpg','/uploads/captures/cam_inc-312fb4_1794417589706.jpg',34888,'incubator-dashboard','2026-11-11 17:19:49');
/*!40000 ALTER TABLE `camera_captures` ENABLE KEYS */;
UNLOCK TABLES;
COMMIT;
SET AUTOCOMMIT=@OLD_AUTOCOMMIT;

--
-- Table structure for table `device`
--

DROP TABLE IF EXISTS `device`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `device` (
  `device_id` varchar(32) NOT NULL,
  `broker_url` varchar(500) NOT NULL,
  `mq_pass` varchar(20) DEFAULT NULL,
  `mq_user` varchar(20) DEFAULT NULL,
  `device_type` varchar(50) NOT NULL,
  `device_name` varchar(50) NOT NULL,
  `broker_port` varchar(5) NOT NULL,
  `camera_mac` varchar(64) DEFAULT NULL,
  `linked_incubator_id` varchar(32) DEFAULT NULL,
  PRIMARY KEY (`device_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `device`
--

SET @OLD_AUTOCOMMIT=@@AUTOCOMMIT, @@AUTOCOMMIT=0;
LOCK TABLES `device` WRITE;
/*!40000 ALTER TABLE `device` DISABLE KEYS */;
INSERT INTO `device` VALUES
('inc-000013','broker.hivemq.com',NULL,NULL,'esp32-inkubator','Inkubator burung','8000',NULL,NULL),
('inc-000014','broker.hivemq.com','','','esp32-inkubator','Inkubator burung 3','1884',NULL,NULL),
('inc-312fb4','95333704ff2f4bac8ba55735fe25e51d.s1.eu.hivemq.cloud','everynyan','hello','esp32-inkubator','Inkubator Ayam 1','8884','cam-4d0598',NULL);
/*!40000 ALTER TABLE `device` ENABLE KEYS */;
UNLOCK TABLES;
COMMIT;
SET AUTOCOMMIT=@OLD_AUTOCOMMIT;

--
-- Table structure for table `device_logs`
--

DROP TABLE IF EXISTS `device_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `device_logs` (
  `log_id` bigint(20) NOT NULL AUTO_INCREMENT,
  `device_id` varchar(32) NOT NULL,
  `data` longtext NOT NULL CHECK (json_valid(`data`)),
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`log_id`),
  KEY `device_id` (`device_id`),
  CONSTRAINT `device_logs_ibfk_1` FOREIGN KEY (`device_id`) REFERENCES `device` (`device_id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=161 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `device_logs`
--

SET @OLD_AUTOCOMMIT=@@AUTOCOMMIT, @@AUTOCOMMIT=0;
LOCK TABLES `device_logs` WRITE;
/*!40000 ALTER TABLE `device_logs` DISABLE KEYS */;
INSERT INTO `device_logs` VALUES
(1,'inc-312fb4','{\"temp\":{\"avg\":37.42,\"median\":37.40,\"high\":37.71,\"low\":37.12},\"hum\":{\"avg\":54.8,\"median\":55.0,\"high\":58.2,\"low\":51.3},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 03:30:12'),
(2,'inc-312fb4','{\"temp\":{\"avg\":37.55,\"median\":37.54,\"high\":37.83,\"low\":37.26},\"hum\":{\"avg\":55.4,\"median\":55.5,\"high\":58.9,\"low\":52.1},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 04:00:12'),
(3,'inc-312fb4','{\"temp\":{\"avg\":37.31,\"median\":37.30,\"high\":37.62,\"low\":37.02},\"hum\":{\"avg\":54.1,\"median\":54.0,\"high\":57.4,\"low\":50.8},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 04:30:12'),
(4,'inc-312fb4','{\"temp\":{\"avg\":37.68,\"median\":37.66,\"high\":37.98,\"low\":37.39},\"hum\":{\"avg\":56.2,\"median\":56.1,\"high\":59.5,\"low\":52.9},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 05:00:12'),
(5,'inc-312fb4','{\"temp\":{\"avg\":37.49,\"median\":37.48,\"high\":37.80,\"low\":37.18},\"hum\":{\"avg\":55.0,\"median\":55.0,\"high\":58.3,\"low\":51.7},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 05:30:12'),
(6,'inc-312fb4','{\"temp\":{\"avg\":37.22,\"median\":37.21,\"high\":37.51,\"low\":36.93},\"hum\":{\"avg\":53.6,\"median\":53.5,\"high\":56.7,\"low\":50.4},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 06:00:12'),
(7,'inc-312fb4','{\"temp\":{\"avg\":37.77,\"median\":37.75,\"high\":38.06,\"low\":37.48},\"hum\":{\"avg\":56.9,\"median\":57.0,\"high\":60.1,\"low\":53.5},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 06:30:12'),
(8,'inc-312fb4','{\"temp\":{\"avg\":37.58,\"median\":37.57,\"high\":37.90,\"low\":37.27},\"hum\":{\"avg\":55.7,\"median\":55.6,\"high\":59.0,\"low\":52.4},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 07:00:12'),
(9,'inc-312fb4','{\"temp\":{\"avg\":37.36,\"median\":37.35,\"high\":37.67,\"low\":37.05},\"hum\":{\"avg\":54.3,\"median\":54.2,\"high\":57.6,\"low\":51.0},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 07:30:12'),
(10,'inc-312fb4','{\"temp\":{\"avg\":37.63,\"median\":37.62,\"high\":37.94,\"low\":37.32},\"hum\":{\"avg\":55.9,\"median\":55.8,\"high\":59.2,\"low\":52.6},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 08:00:12'),
(11,'inc-312fb4','{\"temp\":{\"avg\":37.45,\"median\":37.44,\"high\":37.76,\"low\":37.14},\"hum\":{\"avg\":54.9,\"median\":54.8,\"high\":58.1,\"low\":51.5},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 08:30:12'),
(12,'inc-312fb4','{\"temp\":{\"avg\":37.52,\"median\":37.51,\"high\":37.82,\"low\":37.23},\"hum\":{\"avg\":55.3,\"median\":55.2,\"high\":58.6,\"low\":52.0},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 09:00:12'),
(13,'inc-312fb4','{\"temp\":{\"avg\":36.23,\"median\":36.12,\"high\":38.72,\"low\":35},\"hum\":{\"avg\":60.38,\"median\":59.49,\"high\":67.44,\"low\":55.83},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 09:50:21'),
(14,'inc-312fb4','{\"temp\":{\"avg\":37.49,\"median\":36.94,\"high\":40,\"low\":35},\"hum\":{\"avg\":60.31,\"median\":57.83,\"high\":65,\"low\":54.25},\"samples\":61,\"reason\":\"drastic_change\"}','2026-10-19 09:56:06'),
(15,'inc-312fb4','{\"temp\":{\"avg\":36.09,\"median\":36.01,\"high\":36.72,\"low\":35},\"hum\":{\"avg\":57.43,\"median\":56.08,\"high\":65,\"low\":49.04},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 10:01:06'),
(16,'inc-312fb4','{\"temp\":{\"avg\":37.02,\"median\":36.36,\"high\":38.83,\"low\":36},\"hum\":{\"avg\":53.21,\"median\":53.19,\"high\":60.74,\"low\":46.87},\"samples\":31,\"reason\":\"drastic_change\"}','2026-10-19 11:23:36'),
(17,'inc-312fb4','{\"temp\":{\"avg\":38.74,\"median\":38.61,\"high\":40,\"low\":38.42},\"hum\":{\"avg\":58.69,\"median\":57.39,\"high\":65,\"low\":56.49},\"samples\":10,\"reason\":\"drastic_change\"}','2026-10-19 12:00:12'),
(18,'inc-312fb4','{\"temp\":{\"avg\":36.06,\"median\":36.11,\"high\":36.49,\"low\":35},\"hum\":{\"avg\":49.03,\"median\":47.3,\"high\":54.02,\"low\":45},\"samples\":43,\"reason\":\"drastic_change\"}','2026-10-19 14:18:20'),
(19,'inc-312fb4','{\"temp\":{\"avg\":37.86,\"median\":38.29,\"high\":40,\"low\":36},\"hum\":{\"avg\":55.57,\"median\":57.81,\"high\":65,\"low\":40},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 14:28:20'),
(20,'inc-312fb4','{\"temp\":{\"avg\":36.82,\"median\":36.4,\"high\":38.48,\"low\":35},\"hum\":{\"avg\":56.81,\"median\":56.07,\"high\":64.97,\"low\":45.74},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 14:58:22'),
(21,'inc-312fb4','{\"temp\":{\"avg\":38.04,\"median\":38.67,\"high\":40,\"low\":36.18},\"hum\":{\"avg\":50.52,\"median\":52.38,\"high\":60.04,\"low\":45},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 15:08:22'),
(22,'inc-312fb4','{\"temp\":{\"avg\":36.89,\"median\":36.24,\"high\":38.67,\"low\":35.81},\"hum\":{\"avg\":45.79,\"median\":46.11,\"high\":47.47,\"low\":40},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 15:18:23'),
(23,'inc-312fb4','{\"temp\":{\"avg\":37.25,\"median\":36.89,\"high\":38.94,\"low\":35},\"hum\":{\"avg\":61.4,\"median\":63.9,\"high\":70,\"low\":53.8},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 15:28:24'),
(24,'inc-312fb4','{\"temp\":{\"avg\":37.08,\"median\":36.66,\"high\":38.84,\"low\":35},\"hum\":{\"avg\":49.14,\"median\":47.37,\"high\":55.52,\"low\":45},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 15:53:25'),
(25,'inc-312fb4','{\"temp\":{\"avg\":38.15,\"median\":38.8,\"high\":40,\"low\":36.43},\"hum\":{\"avg\":60.36,\"median\":61.54,\"high\":65,\"low\":54.6},\"samples\":51,\"reason\":\"drastic_change\"}','2026-10-19 22:38:47'),
(26,'inc-312fb4','{\"temp\":{\"avg\":36.6,\"median\":36.54,\"high\":38.97,\"low\":35},\"hum\":{\"avg\":50.89,\"median\":48.81,\"high\":56.54,\"low\":45.68},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 22:48:48'),
(27,'inc-312fb4','{\"temp\":{\"avg\":38.82,\"median\":38.96,\"high\":40,\"low\":36.58},\"hum\":{\"avg\":57.5,\"median\":56.4,\"high\":65,\"low\":47.35},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-19 22:53:48'),
(28,'inc-312fb4','{\"temp\":{\"avg\":38.58,\"median\":38.81,\"high\":40,\"low\":37.18},\"hum\":{\"avg\":53.21,\"median\":56.03,\"high\":58.63,\"low\":46.49},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 09:37:57'),
(29,'inc-312fb4','{\"temp\":{\"avg\":36.82,\"median\":36.22,\"high\":39,\"low\":35},\"hum\":{\"avg\":48.74,\"median\":47.22,\"high\":54.32,\"low\":43.81},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 09:42:57'),
(30,'inc-312fb4','{\"temp\":{\"avg\":37.23,\"median\":36.57,\"high\":40,\"low\":35},\"hum\":{\"avg\":61.62,\"median\":62.65,\"high\":67.89,\"low\":55.99},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 09:57:58'),
(31,'inc-312fb4','{\"temp\":{\"avg\":38.79,\"median\":38.74,\"high\":40,\"low\":38.45},\"hum\":{\"avg\":63.42,\"median\":64.41,\"high\":70,\"low\":58.3},\"samples\":48,\"reason\":\"drastic_change\"}','2026-10-23 13:28:53'),
(32,'inc-312fb4','{\"temp\":{\"avg\":37.78,\"median\":38.66,\"high\":39,\"low\":36},\"hum\":{\"avg\":59.57,\"median\":60.38,\"high\":66.6,\"low\":49.75},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 13:33:54'),
(33,'inc-312fb4','{\"temp\":{\"avg\":37.39,\"median\":36.8,\"high\":39.01,\"low\":36},\"hum\":{\"avg\":49.55,\"median\":50.91,\"high\":54.31,\"low\":44.48},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 13:38:54'),
(34,'inc-312fb4','{\"temp\":{\"avg\":37.86,\"median\":38.59,\"high\":39,\"low\":36.24},\"hum\":{\"avg\":59.79,\"median\":62.62,\"high\":70,\"low\":47.55},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 13:43:54'),
(35,'inc-312fb4','{\"temp\":{\"avg\":36.23,\"median\":36.1,\"high\":37.49,\"low\":35},\"hum\":{\"avg\":63.78,\"median\":64.02,\"high\":70,\"low\":60.86},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 13:58:55'),
(36,'inc-312fb4','{\"temp\":{\"avg\":37.99,\"median\":38.2,\"high\":40,\"low\":36},\"hum\":{\"avg\":64.79,\"median\":64.92,\"high\":70,\"low\":62.43},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 14:03:55'),
(37,'inc-312fb4','{\"temp\":{\"avg\":37.81,\"median\":38.56,\"high\":40,\"low\":35.02},\"hum\":{\"avg\":53.03,\"median\":54.34,\"high\":65,\"low\":40.95},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 14:08:56'),
(38,'inc-312fb4','{\"temp\":{\"avg\":36.64,\"median\":36.27,\"high\":38.63,\"low\":35},\"hum\":{\"avg\":63.81,\"median\":63.76,\"high\":70,\"low\":59.85},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 14:34:02'),
(39,'inc-312fb4','{\"temp\":{\"avg\":38.54,\"median\":38.91,\"high\":40,\"low\":36.3},\"hum\":{\"avg\":57.88,\"median\":57.97,\"high\":65,\"low\":50.67},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 14:44:03'),
(40,'inc-312fb4','{\"temp\":{\"avg\":37.1,\"median\":36.51,\"high\":39,\"low\":35},\"hum\":{\"avg\":47.28,\"median\":46.29,\"high\":53.06,\"low\":40},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 14:49:03'),
(41,'inc-312fb4','{\"temp\":{\"avg\":38.39,\"median\":38.65,\"high\":40,\"low\":36},\"hum\":{\"avg\":51.05,\"median\":52.05,\"high\":59.86,\"low\":44.77},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 14:59:03'),
(42,'inc-312fb4','{\"temp\":{\"avg\":37.16,\"median\":36.64,\"high\":39,\"low\":35},\"hum\":{\"avg\":59.93,\"median\":61.52,\"high\":70,\"low\":52.35},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 15:09:04'),
(43,'inc-312fb4','{\"temp\":{\"avg\":37.46,\"median\":36.79,\"high\":38.92,\"low\":36},\"hum\":{\"avg\":48.94,\"median\":48.33,\"high\":58.39,\"low\":40},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-23 15:14:04'),
(44,'inc-312fb4','{\"temp\":{\"avg\":37.9,\"median\":38.34,\"high\":40,\"low\":36.31},\"hum\":{\"avg\":59.34,\"median\":61.16,\"high\":64.86,\"low\":53.69},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-24 08:40:12'),
(45,'inc-312fb4','{\"temp\":{\"avg\":36.69,\"median\":36.15,\"high\":38.37,\"low\":35},\"hum\":{\"avg\":59.92,\"median\":60.77,\"high\":64.98,\"low\":54.02},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-24 08:45:13'),
(46,'inc-312fb4','{\"temp\":{\"avg\":37.43,\"median\":36.63,\"high\":40,\"low\":35},\"hum\":{\"avg\":58.33,\"median\":60.77,\"high\":67.05,\"low\":48.68},\"samples\":60,\"reason\":\"drastic_change\"}','2026-10-24 09:08:24'),
(47,'inc-312fb4','{\"temp\":{\"avg\":37.57,\"median\":37.44,\"high\":39,\"low\":37.05},\"hum\":{\"avg\":60.64,\"median\":60.97,\"high\":61.98,\"low\":56.78},\"samples\":50,\"reason\":\"drastic_change\"}','2026-10-27 15:27:01'),
(48,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":14451,\"time\":\"2026-11-11T09:41:51.788Z\"}','2026-11-11 09:41:51'),
(49,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":14462,\"time\":\"2026-11-11T09:41:53.717Z\"}','2026-11-11 09:41:53'),
(50,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":25777,\"time\":\"2026-11-11T09:42:16.158Z\"}','2026-11-11 09:42:16'),
(51,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":28056,\"time\":\"2026-11-11T09:51:30.121Z\"}','2026-11-11 09:51:30'),
(52,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":28072,\"time\":\"2026-11-11T09:51:30.941Z\"}','2026-11-11 09:51:30'),
(53,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29492,\"time\":\"2026-11-11T09:51:43.835Z\"}','2026-11-11 09:51:43'),
(54,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29525,\"time\":\"2026-11-11T09:51:44.869Z\"}','2026-11-11 09:51:44'),
(55,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":30212,\"time\":\"2026-11-11T09:51:53.978Z\"}','2026-11-11 09:51:53'),
(56,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":30214,\"time\":\"2026-11-11T09:51:56.840Z\"}','2026-11-11 09:51:56'),
(57,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29359,\"time\":\"2026-11-11T09:52:21.385Z\"}','2026-11-11 09:52:21'),
(58,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29381,\"time\":\"2026-11-11T09:52:23.365Z\"}','2026-11-11 09:52:23'),
(59,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":28587,\"time\":\"2026-11-11T09:52:43.165Z\"}','2026-11-11 09:52:43'),
(60,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":28475,\"time\":\"2026-11-11T09:52:44.049Z\"}','2026-11-11 09:52:44'),
(61,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":27354,\"time\":\"2026-11-11T09:53:03.189Z\"}','2026-11-11 09:53:03'),
(62,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":27295,\"time\":\"2026-11-11T09:53:04.129Z\"}','2026-11-11 09:53:04'),
(63,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":26807,\"time\":\"2026-11-11T09:53:36.066Z\"}','2026-11-11 09:53:36'),
(64,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":26825,\"time\":\"2026-11-11T09:53:36.475Z\"}','2026-11-11 09:53:36'),
(65,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":31067,\"time\":\"2026-11-11T09:54:13.146Z\"}','2026-11-11 09:54:13'),
(66,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":31114,\"time\":\"2026-11-11T09:54:15.598Z\"}','2026-11-11 09:54:15'),
(67,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":31836,\"time\":\"2026-11-11T09:54:25.026Z\"}','2026-11-11 09:54:25'),
(68,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":31635,\"time\":\"2026-11-11T09:54:26.564Z\"}','2026-11-11 09:54:26'),
(69,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":31519,\"time\":\"2026-11-11T09:57:36.208Z\"}','2026-11-11 09:57:36'),
(70,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":31533,\"time\":\"2026-11-11T09:57:37.240Z\"}','2026-11-11 09:57:37'),
(71,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":19428,\"time\":\"2026-11-11T16:07:05.371Z\"}','2026-11-11 16:07:05'),
(72,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":19428,\"time\":\"2026-11-11T16:07:05.878Z\"}','2026-11-11 16:07:05'),
(73,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":19498,\"time\":\"2026-11-11T16:07:06.334Z\"}','2026-11-11 16:07:06'),
(74,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":19498,\"time\":\"2026-11-11T16:07:06.635Z\"}','2026-11-11 16:07:06'),
(75,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":33536,\"time\":\"2026-11-11T16:07:47.211Z\"}','2026-11-11 16:07:47'),
(76,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":33536,\"time\":\"2026-11-11T16:07:47.460Z\"}','2026-11-11 16:07:47'),
(77,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":33516,\"time\":\"2026-11-11T16:07:52.167Z\"}','2026-11-11 16:07:52'),
(78,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":33516,\"time\":\"2026-11-11T16:07:52.511Z\"}','2026-11-11 16:07:52'),
(79,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":33602,\"time\":\"2026-11-11T16:08:27.739Z\"}','2026-11-11 16:08:27'),
(80,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":33602,\"time\":\"2026-11-11T16:08:27.999Z\"}','2026-11-11 16:08:28'),
(81,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":33551,\"time\":\"2026-11-11T16:08:28.662Z\"}','2026-11-11 16:08:28'),
(82,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":33551,\"time\":\"2026-11-11T16:08:28.932Z\"}','2026-11-11 16:08:28'),
(83,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":31776,\"time\":\"2026-11-11T16:08:35.684Z\"}','2026-11-11 16:08:35'),
(84,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":31776,\"time\":\"2026-11-11T16:08:36.002Z\"}','2026-11-11 16:08:36'),
(85,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":31803,\"time\":\"2026-11-11T16:08:36.292Z\"}','2026-11-11 16:08:36'),
(86,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":31803,\"time\":\"2026-11-11T16:08:36.544Z\"}','2026-11-11 16:08:36'),
(87,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":22265,\"time\":\"2026-11-11T16:08:40.119Z\"}','2026-11-11 16:08:40'),
(88,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":22265,\"time\":\"2026-11-11T16:08:40.324Z\"}','2026-11-11 16:08:40'),
(89,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":22330,\"time\":\"2026-11-11T16:08:40.640Z\"}','2026-11-11 16:08:40'),
(90,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":22330,\"time\":\"2026-11-11T16:08:40.641Z\"}','2026-11-11 16:08:40'),
(91,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":30090,\"time\":\"2026-11-11T16:09:48.180Z\"}','2026-11-11 16:09:48'),
(92,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":30090,\"time\":\"2026-11-11T16:09:48.408Z\"}','2026-11-11 16:09:48'),
(93,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":30132,\"time\":\"2026-11-11T16:09:48.692Z\"}','2026-11-11 16:09:48'),
(94,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":30132,\"time\":\"2026-11-11T16:09:48.694Z\"}','2026-11-11 16:09:48'),
(95,'inc-312fb4','{\"temp\":{\"avg\":31.69,\"median\":31.69,\"high\":31.69,\"low\":31.69},\"hum\":{\"avg\":72.54,\"median\":72.54,\"high\":72.54,\"low\":72.54},\"samples\":1,\"reason\":\"drastic_change\"}','2026-11-11 16:33:24'),
(96,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":21511,\"time\":\"2026-11-11T16:36:37.186Z\"}','2026-11-11 16:36:37'),
(97,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":21511,\"time\":\"2026-11-11T16:36:37.599Z\"}','2026-11-11 16:36:37'),
(98,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":19621,\"time\":\"2026-11-11T16:36:48.790Z\"}','2026-11-11 16:36:48'),
(99,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":19621,\"time\":\"2026-11-11T16:36:49.475Z\"}','2026-11-11 16:36:49'),
(100,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":18788,\"time\":\"2026-11-11T16:36:59.090Z\"}','2026-11-11 16:36:59'),
(101,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":18788,\"time\":\"2026-11-11T16:36:59.867Z\"}','2026-11-11 16:36:59'),
(102,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":18609,\"time\":\"2026-11-11T16:37:05.246Z\"}','2026-11-11 16:37:05'),
(103,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":18609,\"time\":\"2026-11-11T16:37:05.655Z\"}','2026-11-11 16:37:05'),
(104,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":18484,\"time\":\"2026-11-11T16:37:06.402Z\"}','2026-11-11 16:37:06'),
(105,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":18484,\"time\":\"2026-11-11T16:37:06.882Z\"}','2026-11-11 16:37:06'),
(106,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":18416,\"time\":\"2026-11-11T16:37:10.693Z\"}','2026-11-11 16:37:10'),
(107,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":18416,\"time\":\"2026-11-11T16:37:11.071Z\"}','2026-11-11 16:37:11'),
(108,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":18338,\"time\":\"2026-11-11T16:37:17.696Z\"}','2026-11-11 16:37:17'),
(109,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":18338,\"time\":\"2026-11-11T16:37:18.044Z\"}','2026-11-11 16:37:18'),
(110,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":32889,\"time\":\"2026-11-11T16:37:43.696Z\"}','2026-11-11 16:37:43'),
(111,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":32889,\"time\":\"2026-11-11T16:37:43.937Z\"}','2026-11-11 16:37:43'),
(112,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":32928,\"time\":\"2026-11-11T16:37:44.229Z\"}','2026-11-11 16:37:44'),
(113,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":32928,\"time\":\"2026-11-11T16:37:44.481Z\"}','2026-11-11 16:37:44'),
(114,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":32907,\"time\":\"2026-11-11T16:37:50.545Z\"}','2026-11-11 16:37:50'),
(115,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":32907,\"time\":\"2026-11-11T16:37:50.797Z\"}','2026-11-11 16:37:50'),
(116,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":32944,\"time\":\"2026-11-11T16:37:51.019Z\"}','2026-11-11 16:37:51'),
(117,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":32944,\"time\":\"2026-11-11T16:37:51.021Z\"}','2026-11-11 16:37:51'),
(118,'inc-312fb4','{\"temp\":{\"avg\":31.62,\"median\":31.62,\"high\":31.7,\"low\":31.58},\"hum\":{\"avg\":71.97,\"median\":71.92,\"high\":72.55,\"low\":71.69},\"samples\":54,\"reason\":\"drastic_change\"}','2026-11-11 17:05:17'),
(119,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":30294,\"time\":\"2026-11-11T17:05:43.163Z\"}','2026-11-11 17:05:43'),
(120,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":30294,\"time\":\"2026-11-11T17:05:44.203Z\"}','2026-11-11 17:05:44'),
(121,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":30263,\"time\":\"2026-11-11T17:05:52.339Z\"}','2026-11-11 17:05:52'),
(122,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":30263,\"time\":\"2026-11-11T17:05:52.812Z\"}','2026-11-11 17:05:52'),
(123,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29608,\"time\":\"2026-11-11T17:05:55.386Z\"}','2026-11-11 17:05:55'),
(124,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29608,\"time\":\"2026-11-11T17:05:55.706Z\"}','2026-11-11 17:05:55'),
(125,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29715,\"time\":\"2026-11-11T17:06:03.516Z\"}','2026-11-11 17:06:03'),
(126,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29715,\"time\":\"2026-11-11T17:06:03.885Z\"}','2026-11-11 17:06:03'),
(127,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34842,\"time\":\"2026-11-11T17:06:14.255Z\"}','2026-11-11 17:06:14'),
(128,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34842,\"time\":\"2026-11-11T17:06:14.528Z\"}','2026-11-11 17:06:14'),
(129,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34842,\"time\":\"2026-11-11T17:06:15.065Z\"}','2026-11-11 17:06:15'),
(130,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34842,\"time\":\"2026-11-11T17:06:15.457Z\"}','2026-11-11 17:06:15'),
(131,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":27142,\"time\":\"2026-11-11T17:08:33.205Z\"}','2026-11-11 17:08:33'),
(132,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":27142,\"time\":\"2026-11-11T17:08:33.470Z\"}','2026-11-11 17:08:33'),
(133,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":27384,\"time\":\"2026-11-11T17:08:33.766Z\"}','2026-11-11 17:08:33'),
(134,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":27384,\"time\":\"2026-11-11T17:08:33.767Z\"}','2026-11-11 17:08:33'),
(135,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34744,\"time\":\"2026-11-11T17:08:39.352Z\"}','2026-11-11 17:08:39'),
(136,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34744,\"time\":\"2026-11-11T17:08:39.571Z\"}','2026-11-11 17:08:39'),
(137,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34776,\"time\":\"2026-11-11T17:08:39.856Z\"}','2026-11-11 17:08:39'),
(138,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34776,\"time\":\"2026-11-11T17:08:40.150Z\"}','2026-11-11 17:08:40'),
(139,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":26489,\"time\":\"2026-11-11T17:11:48.315Z\"}','2026-11-11 17:11:48'),
(140,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":26489,\"time\":\"2026-11-11T17:11:48.719Z\"}','2026-11-11 17:11:48'),
(141,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":12667,\"time\":\"2026-11-11T17:11:48.719Z\"}','2026-11-11 17:11:48'),
(142,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":12667,\"time\":\"2026-11-11T17:11:48.720Z\"}','2026-11-11 17:11:48'),
(143,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34600,\"time\":\"2026-11-11T17:11:51.562Z\"}','2026-11-11 17:11:51'),
(144,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34600,\"time\":\"2026-11-11T17:11:51.775Z\"}','2026-11-11 17:11:51'),
(145,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34584,\"time\":\"2026-11-11T17:11:51.776Z\"}','2026-11-11 17:11:51'),
(146,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34584,\"time\":\"2026-11-11T17:11:51.776Z\"}','2026-11-11 17:11:51'),
(147,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29779,\"time\":\"2026-11-11T17:19:46.811Z\"}','2026-11-11 17:19:46'),
(148,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29779,\"time\":\"2026-11-11T17:19:47.038Z\"}','2026-11-11 17:19:47'),
(149,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29853,\"time\":\"2026-11-11T17:19:47.250Z\"}','2026-11-11 17:19:47'),
(150,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":29853,\"time\":\"2026-11-11T17:19:47.251Z\"}','2026-11-11 17:19:47'),
(151,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34903,\"time\":\"2026-11-11T17:19:49.766Z\"}','2026-11-11 17:19:49'),
(152,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34903,\"time\":\"2026-11-11T17:19:49.971Z\"}','2026-11-11 17:19:49'),
(153,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34888,\"time\":\"2026-11-11T17:19:49.972Z\"}','2026-11-11 17:19:49'),
(154,'inc-312fb4','{\"event\":\"Photo Captured\",\"filename\":\"unknown.jpg\",\"size\":34888,\"time\":\"2026-11-11T17:19:49.972Z\"}','2026-11-11 17:19:49'),
(155,'inc-312fb4','{\"temp\":{\"avg\":37.42,\"median\":37.42,\"high\":37.42,\"low\":37.42},\"hum\":{\"avg\":55.5,\"median\":55.5,\"high\":55.5,\"low\":55.5},\"samples\":1,\"reason\":\"interval_5min\"}','2026-11-12 06:48:05'),
(156,'inc-312fb4','{\"temp\":{\"avg\":29.16,\"median\":28.87,\"high\":31.19,\"low\":27.54},\"hum\":{\"avg\":60.25,\"median\":62.38,\"high\":67.42,\"low\":53.16},\"samples\":48,\"reason\":\"drastic_change\"}','2026-11-12 07:02:28'),
(157,'inc-312fb4','{\"temp\":{\"avg\":31.49,\"median\":31.73,\"high\":31.93,\"low\":30.63},\"hum\":{\"avg\":56.43,\"median\":56.17,\"high\":57.45,\"low\":55.54},\"samples\":45,\"reason\":\"drastic_change\"}','2026-11-12 07:07:28'),
(158,'inc-312fb4','{\"temp\":{\"avg\":31.05,\"median\":32.1,\"high\":32.53,\"low\":27.02},\"hum\":{\"avg\":54.02,\"median\":57.63,\"high\":58.15,\"low\":45.21},\"samples\":60,\"reason\":\"interval_5min\"}','2026-11-12 07:12:28'),
(159,'inc-312fb4','{\"temp\":{\"avg\":25.97,\"median\":25.79,\"high\":27,\"low\":25.44},\"hum\":{\"avg\":53.27,\"median\":53.56,\"high\":54.5,\"low\":51.48},\"samples\":60,\"reason\":\"drastic_change\"}','2026-11-12 07:17:28'),
(160,'inc-312fb4','{\"temp\":{\"avg\":25.55,\"median\":25.62,\"high\":25.72,\"low\":25.19},\"hum\":{\"avg\":53.85,\"median\":53.8,\"high\":54.57,\"low\":53.43},\"samples\":60,\"reason\":\"interval_5min\"}','2026-11-12 07:22:29');
/*!40000 ALTER TABLE `device_logs` ENABLE KEYS */;
UNLOCK TABLES;
COMMIT;
SET AUTOCOMMIT=@OLD_AUTOCOMMIT;

--
-- Table structure for table `device_settings`
--

DROP TABLE IF EXISTS `device_settings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `device_settings` (
  `device_id` varchar(32) NOT NULL,
  `target_temp` double DEFAULT NULL,
  `target_hum` double DEFAULT NULL,
  `fan_speed` int(11) DEFAULT NULL,
  `servo_mode` int(11) DEFAULT NULL,
  `servo_interval` int(11) DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`device_id`),
  CONSTRAINT `fk_settings_device` FOREIGN KEY (`device_id`) REFERENCES `device` (`device_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `device_settings`
--

SET @OLD_AUTOCOMMIT=@@AUTOCOMMIT, @@AUTOCOMMIT=0;
LOCK TABLES `device_settings` WRITE;
/*!40000 ALTER TABLE `device_settings` DISABLE KEYS */;
INSERT INTO `device_settings` VALUES
('inc-000013',NULL,NULL,NULL,0,6,'2026-11-12 04:46:33'),
('inc-312fb4',37.6,60,50,NULL,NULL,'2026-11-13 08:42:59');
/*!40000 ALTER TABLE `device_settings` ENABLE KEYS */;
UNLOCK TABLES;
COMMIT;
SET AUTOCOMMIT=@OLD_AUTOCOMMIT;

--
-- Table structure for table `device_user`
--

DROP TABLE IF EXISTS `device_user`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `device_user` (
  `device_id` varchar(32) NOT NULL,
  `user_id` int(10) NOT NULL,
  `role` enum('owner','viewer','operator') NOT NULL DEFAULT 'viewer',
  `shared_by` int(10) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`device_id`,`user_id`),
  KEY `user_id` (`user_id`),
  KEY `shared_by` (`shared_by`),
  CONSTRAINT `device_user_ibfk_1` FOREIGN KEY (`device_id`) REFERENCES `device` (`device_id`) ON DELETE CASCADE,
  CONSTRAINT `device_user_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `user` (`user_id`) ON DELETE CASCADE,
  CONSTRAINT `device_user_ibfk_3` FOREIGN KEY (`shared_by`) REFERENCES `user` (`user_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `device_user`
--

SET @OLD_AUTOCOMMIT=@@AUTOCOMMIT, @@AUTOCOMMIT=0;
LOCK TABLES `device_user` WRITE;
/*!40000 ALTER TABLE `device_user` DISABLE KEYS */;
INSERT INTO `device_user` VALUES
('inc-312fb4',11,'owner',NULL,'2026-10-19 09:30:12'),
('inc-000013',11,'owner',NULL,'2026-10-19 09:30:12'),
('inc-000014',11,'owner',NULL,'2026-10-19 09:30:12');
/*!40000 ALTER TABLE `device_user` ENABLE KEYS */;
UNLOCK TABLES;
COMMIT;
SET AUTOCOMMIT=@OLD_AUTOCOMMIT;

--
-- Table structure for table `user`
--

DROP TABLE IF EXISTS `user`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `user` (
  `user_id` int(10) NOT NULL AUTO_INCREMENT,
  `user_name` varchar(20) NOT NULL,
  `password` varchar(225) NOT NULL,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `user`
--

SET @OLD_AUTOCOMMIT=@@AUTOCOMMIT, @@AUTOCOMMIT=0;
LOCK TABLES `user` WRITE;
/*!40000 ALTER TABLE `user` DISABLE KEYS */;
INSERT INTO `user` VALUES
(11,'peternak2','$2y$10$mAlEsUu84Iio1NRM8RmRnuc/SWCe1Yy5aNimQ28JKrUKeYTHAmiL.');
/*!40000 ALTER TABLE `user` ENABLE KEYS */;
UNLOCK TABLES;
COMMIT;
SET AUTOCOMMIT=@OLD_AUTOCOMMIT;

--
-- Table structure for table `user_tokens`
--

DROP TABLE IF EXISTS `user_tokens`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_tokens` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(10) NOT NULL,
  `selector` char(12) NOT NULL,
  `hashed_validator` char(64) NOT NULL,
  `expiry` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `user_tokens_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `user` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `user_tokens`
--

SET @OLD_AUTOCOMMIT=@@AUTOCOMMIT, @@AUTOCOMMIT=0;
LOCK TABLES `user_tokens` WRITE;
/*!40000 ALTER TABLE `user_tokens` DISABLE KEYS */;
/*!40000 ALTER TABLE `user_tokens` ENABLE KEYS */;
UNLOCK TABLES;
COMMIT;
SET AUTOCOMMIT=@OLD_AUTOCOMMIT;

--
-- Dumping events for database 'unimq'
--

--
-- Dumping routines for database 'unimq'
--
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;

-- Dump completed on 2026-11-13  8:58:39
