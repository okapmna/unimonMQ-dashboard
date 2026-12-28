-- ============================================================================
-- unimq_v2 : Skema final + data dummy (tanpa kredensial penting)
-- ============================================================================
-- MariaDB 10.10+ / utf8mb4 / utf8mb4_unicode_ci
--
-- Berisi:
--   - Seluruh tabel skema unimq_v2 (users, user_tokens, device_types, devices,
--     device_users, device_settings, device_logs, camera_captures)
--   - 1 user default awal  : admin / admin123  (ganti password setelah login)
--   - 1 device dummy       : Inkubator Dummy (inc-dummy1), tanpa kredensial MQTT
--
-- Data lain (log, foto kamera, pengaturan) sengaja kosong.
-- Import ke database kosong, atau hapus dulu database `unimq_v2` yang lama.
-- ============================================================================

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS `unimq_v2`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE `unimq_v2`;

-- ----------------------------------------------------------------------------
-- Struktur tabel
-- ----------------------------------------------------------------------------

CREATE TABLE users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username      VARCHAR(50)  NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT current_timestamp(),
  updated_at    TIMESTAMP    NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_tokens (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id        INT UNSIGNED NOT NULL,
  selector       CHAR(12)     NOT NULL,
  validator_hash CHAR(64)     NOT NULL,
  expires_at     DATETIME     NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_tokens_selector (selector),
  KEY idx_user_tokens_user (user_id),
  KEY idx_user_tokens_expires (expires_at),
  CONSTRAINT fk_user_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE device_types (
  id   SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(50)  NOT NULL,
  name VARCHAR(100) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_device_types_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE devices (
  id               INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  device_uid       VARCHAR(64)       NOT NULL,        -- contoh: inc-312fb4
  device_type_id   SMALLINT UNSIGNED NOT NULL,
  parent_device_id INT UNSIGNED      DEFAULT NULL,    -- diisi pada kamera: inkubator induknya
  name             VARCHAR(100)      NOT NULL,
  mac_address      VARCHAR(64)       DEFAULT NULL,
  broker_host      VARCHAR(255)      NOT NULL,
  broker_port      SMALLINT UNSIGNED NOT NULL,
  mqtt_username    VARCHAR(100)      DEFAULT NULL,
  mqtt_password    VARCHAR(255)      DEFAULT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT current_timestamp(),
  updated_at       TIMESTAMP NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (id),
  UNIQUE KEY uq_devices_uid (device_uid),
  UNIQUE KEY uq_devices_mac (mac_address),
  KEY idx_devices_parent (parent_device_id, id),
  CONSTRAINT fk_devices_type   FOREIGN KEY (device_type_id)   REFERENCES device_types (id),
  CONSTRAINT fk_devices_parent FOREIGN KEY (parent_device_id) REFERENCES devices (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE device_users (
  device_id  INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  role       ENUM('owner','operator','viewer') NOT NULL DEFAULT 'viewer',
  shared_by  INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (device_id, user_id),
  KEY idx_device_users_user (user_id, device_id),
  CONSTRAINT fk_device_users_device FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE CASCADE,
  CONSTRAINT fk_device_users_user   FOREIGN KEY (user_id)   REFERENCES users (id)   ON DELETE CASCADE,
  CONSTRAINT fk_device_users_sharer FOREIGN KEY (shared_by) REFERENCES users (id)   ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE batch_presets (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         INT UNSIGNED DEFAULT NULL,              -- NULL = bawaan sistem, terisi = batch manual milik user
  name            VARCHAR(100) NOT NULL,
  target_temp     DECIMAL(4,1) NOT NULL,                  -- derajat C
  target_hum      DECIMAL(4,1) NOT NULL,                  -- %RH
  temp_min        DECIMAL(4,1) DEFAULT NULL,
  temp_max        DECIMAL(4,1) DEFAULT NULL,
  hum_min         DECIMAL(4,1) DEFAULT NULL,
  hum_max         DECIMAL(4,1) DEFAULT NULL,
  incubation_days SMALLINT UNSIGNED NOT NULL DEFAULT 21,  -- lama inkubasi (hari)
  created_at      TIMESTAMP    NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (id),
  KEY idx_batch_presets_user (user_id),
  CONSTRAINT chk_batch_temp CHECK (target_temp BETWEEN 30 AND 40),
  CONSTRAINT chk_batch_hum  CHECK (target_hum BETWEEN 0 AND 100),
  CONSTRAINT chk_batch_days CHECK (incubation_days BETWEEN 1 AND 60),
  CONSTRAINT fk_batch_presets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE device_settings (
  device_id             INT UNSIGNED NOT NULL,
  batch_preset_id       INT UNSIGNED DEFAULT NULL,
  target_temp           DECIMAL(4,1) DEFAULT NULL,          -- derajat C
  target_hum            DECIMAL(4,1) DEFAULT NULL,          -- %RH
  fan_speed             SMALLINT UNSIGNED DEFAULT NULL,
  servo_mode            TINYINT UNSIGNED  DEFAULT NULL,
  servo_interval        INT UNSIGNED      DEFAULT NULL,
  incubation_started_at DATETIME          DEFAULT NULL,     -- waktu mulai siklus inkubasi
  incubation_days       SMALLINT UNSIGNED DEFAULT NULL,     -- target durasi siklus berjalan (hari)
  updated_at            TIMESTAMP NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (device_id),
  CONSTRAINT chk_settings_temp CHECK (target_temp BETWEEN 30 AND 40),
  CONSTRAINT chk_settings_hum  CHECK (target_hum BETWEEN 0 AND 100),
  CONSTRAINT chk_settings_fan  CHECK (fan_speed <= 100),
  CONSTRAINT fk_device_settings_device FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE CASCADE,
  CONSTRAINT fk_device_settings_batch  FOREIGN KEY (batch_preset_id) REFERENCES batch_presets (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE device_logs (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  device_id  INT UNSIGNED    NOT NULL,
  payload    LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(payload)),
  created_at TIMESTAMP NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (id),
  KEY idx_device_logs_device_time (device_id, created_at),
  CONSTRAINT fk_device_logs_device FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE camera_captures (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  device_id           INT UNSIGNED NOT NULL,          -- kamera
  incubator_device_id INT UNSIGNED DEFAULT NULL,      -- inkubator saat foto diambil
  file_name           VARCHAR(255) NOT NULL,
  file_path           VARCHAR(255) NOT NULL,
  file_size           INT UNSIGNED NOT NULL DEFAULT 0,
  trigger_source      VARCHAR(50)  NOT NULL DEFAULT 'dashboard',
  captured_at         TIMESTAMP    NOT NULL DEFAULT current_timestamp(),
  fertility_status    ENUM('pending','processing','done','failed') DEFAULT NULL,
  fertility_result    LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (fertility_result IS NULL OR json_valid(fertility_result)),
  fertility_annotated_path VARCHAR(255) DEFAULT NULL,
  fertility_error     VARCHAR(255) DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_captures_device_time (device_id, captured_at),
  KEY idx_captures_incubator_time (incubator_device_id, captured_at),
  CONSTRAINT fk_captures_device    FOREIGN KEY (device_id)           REFERENCES devices (id) ON DELETE CASCADE,
  CONSTRAINT fk_captures_incubator FOREIGN KEY (incubator_device_id) REFERENCES devices (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  device_id  INT UNSIGNED DEFAULT NULL,
  type       ENUM('info','warning','alert','success') NOT NULL DEFAULT 'info',
  title      VARCHAR(150) NOT NULL,
  message    TEXT         NOT NULL,
  link       VARCHAR(255) DEFAULT NULL,
  is_read    TINYINT(1)   NOT NULL DEFAULT 0,
  created_at TIMESTAMP    NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (id),
  KEY idx_notifications_user_read (user_id, is_read, created_at),
  CONSTRAINT fk_notifications_user   FOREIGN KEY (user_id)   REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_device FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Seed / data dummy
-- ----------------------------------------------------------------------------

-- Tipe perangkat bawaan
INSERT INTO device_types (code, name) VALUES
  ('esp32-inkubator', 'Pengendali Inkubator'),
  ('esp32-cam', 'Kamera Inkubator');

-- Preset batch bawaan sistem
INSERT INTO batch_presets (user_id, name, target_temp, target_hum, temp_min, temp_max, hum_min, hum_max, incubation_days) VALUES
  (NULL, 'Chicken (Ayam)', 37.5, 55.0, 37.2, 37.8, 55.0, 60.0, 21),
  (NULL, 'Duck (Bebek)',   37.8, 60.0, 37.5, 38.0, 60.0, 65.0, 28),
  (NULL, 'Quail (Puyuh)',  37.7, 50.0, 37.5, 37.8, 45.0, 55.0, 17);

-- User default awal: admin / admin123 (hash bcrypt)
INSERT INTO users (id, username, password_hash) VALUES
  (1, 'admin', '$2b$10$ZN.MojS3Kvx1RseAiY8gdO30WjaDkYnXp4cLrhWHavN54UUq2myFO');

-- Device inkubator dummy (tanpa kredensial MQTT)
INSERT INTO devices
  (id, device_uid, device_type_id, name, mac_address, broker_host, broker_port, mqtt_username, mqtt_password)
SELECT
  1, 'inc-dummy1', id, 'Inkubator Dummy', NULL, 'broker.example.com', 8080, NULL, NULL
FROM device_types WHERE code = 'esp32-inkubator';

-- Jadikan user default sebagai owner device dummy
INSERT INTO device_users (device_id, user_id, role, shared_by) VALUES
  (1, 1, 'owner', NULL);
