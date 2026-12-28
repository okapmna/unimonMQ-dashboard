const mysql = require('mysql2/promise');

const DB_CONFIG = {
  host: process.env.DB_HOST || 'db',
  user: process.env.DB_USER || 'user_app',
  password: process.env.DB_PASS || 'password_app',
  database: process.env.DB_NAME || 'unimq_v2',
};

const pool = mysql.createPool({
  ...DB_CONFIG,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000
});

// Verifikasi koneksi dan pastikan tipe perangkat + index penting tersedia di unimq_v2
async function initDatabase() {
  try {
    await pool.query(`
      INSERT IGNORE INTO device_types (code, name) VALUES
        ('esp32-inkubator', 'Pengendali Inkubator'),
        ('esp32-cam', 'Kamera Inkubator')
    `);

    const ensureIndexes = [
      'CREATE INDEX IF NOT EXISTS idx_user_tokens_user ON user_tokens (user_id)',
      'CREATE INDEX IF NOT EXISTS idx_user_tokens_expires ON user_tokens (expires_at)',
      'CREATE INDEX IF NOT EXISTS idx_devices_parent ON devices (parent_device_id, id)',
      'CREATE INDEX IF NOT EXISTS idx_device_users_user ON device_users (user_id, device_id)'
    ];
    for (const sql of ensureIndexes) {
      await pool.query(sql).catch(() => {});
    }

    // Pastikan tabel batch_presets & kolom batch_preset_id + inkubasi di device_settings tersedia
    await pool.query(`
      CREATE TABLE IF NOT EXISTS batch_presets (
        id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id         INT UNSIGNED DEFAULT NULL,
        name            VARCHAR(100) NOT NULL,
        target_temp     DECIMAL(4,1) NOT NULL,
        target_hum      DECIMAL(4,1) NOT NULL,
        temp_min        DECIMAL(4,1) DEFAULT NULL,
        temp_max        DECIMAL(4,1) DEFAULT NULL,
        hum_min         DECIMAL(4,1) DEFAULT NULL,
        hum_max         DECIMAL(4,1) DEFAULT NULL,
        incubation_days SMALLINT UNSIGNED NOT NULL DEFAULT 21,
        created_at      TIMESTAMP    NOT NULL DEFAULT current_timestamp(),
        PRIMARY KEY (id),
        KEY idx_batch_presets_user (user_id),
        CONSTRAINT chk_batch_temp CHECK (target_temp BETWEEN 30 AND 40),
        CONSTRAINT chk_batch_hum  CHECK (target_hum BETWEEN 0 AND 100),
        CONSTRAINT chk_batch_days CHECK (incubation_days BETWEEN 1 AND 60),
        CONSTRAINT fk_batch_presets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `).catch(() => {});

    await pool.query(
      'ALTER TABLE batch_presets ADD COLUMN IF NOT EXISTS incubation_days SMALLINT UNSIGNED NOT NULL DEFAULT 21 AFTER hum_max'
    ).catch(() => {});

    const [sysPresets] = await pool.query('SELECT COUNT(*) AS cnt FROM batch_presets WHERE user_id IS NULL');
    if (sysPresets[0] && sysPresets[0].cnt === 0) {
      await pool.query(`
        INSERT INTO batch_presets (user_id, name, target_temp, target_hum, temp_min, temp_max, hum_min, hum_max, incubation_days) VALUES
          (NULL, 'Chicken (Ayam)', 37.5, 55.0, 37.2, 37.8, 55.0, 60.0, 21),
          (NULL, 'Duck (Bebek)',   37.8, 60.0, 37.5, 38.0, 60.0, 65.0, 28),
          (NULL, 'Quail (Puyuh)',  37.7, 50.0, 37.5, 37.8, 45.0, 55.0, 17)
      `).catch(() => {});
    } else {
      await pool.query("UPDATE batch_presets SET incubation_days = 28 WHERE user_id IS NULL AND name LIKE 'Duck%' AND incubation_days = 21").catch(() => {});
      await pool.query("UPDATE batch_presets SET incubation_days = 17 WHERE user_id IS NULL AND name LIKE 'Quail%' AND incubation_days = 21").catch(() => {});
    }

    await pool.query(
      'ALTER TABLE device_settings ADD COLUMN IF NOT EXISTS batch_preset_id INT UNSIGNED DEFAULT NULL AFTER device_id'
    ).catch(() => {});
    await pool.query(
      'ALTER TABLE device_settings ADD COLUMN IF NOT EXISTS incubation_started_at DATETIME DEFAULT NULL AFTER servo_interval'
    ).catch(() => {});
    await pool.query(
      'ALTER TABLE device_settings ADD COLUMN IF NOT EXISTS incubation_days SMALLINT UNSIGNED DEFAULT NULL AFTER incubation_started_at'
    ).catch(() => {});
    await pool.query(
      'ALTER TABLE device_settings ADD CONSTRAINT fk_device_settings_batch FOREIGN KEY (batch_preset_id) REFERENCES batch_presets (id) ON DELETE SET NULL'
    ).catch(() => {});

    // Hapus tabel sessions lama yang tidak terpakai (express-session memakai MemoryStore + user_tokens)
    await pool.query('DROP TABLE IF EXISTS sessions').catch(() => {});

    // Pastikan tabel notifications tersedia
    await pool.query(`
      CREATE TABLE IF NOT EXISTS notifications (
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `).catch(() => {});
  } catch (err) {
    console.error('[DB Init] Check error (pastikan skema unimq_v2 sudah diimport):', err.message);
  }
}

const dbReady = initDatabase();

module.exports = pool;
module.exports.ready = dbReady;
