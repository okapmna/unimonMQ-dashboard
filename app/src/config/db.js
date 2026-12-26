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

// Verifikasi koneksi dan pastikan tipe perangkat inkubator + kamera tersedia di unimq_v2
async function initDatabase() {
  try {
    await pool.query(`
      INSERT IGNORE INTO device_types (code, name) VALUES
        ('esp32-inkubator', 'Pengendali Inkubator'),
        ('esp32-cam', 'Kamera Inkubator')
    `);
  } catch (err) {
    console.error('[DB Init] Check error (pastikan skema unimq_v2 sudah diimport):', err.message);
  }
}

const dbReady = initDatabase();

module.exports = pool;
module.exports.ready = dbReady;
