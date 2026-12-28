const pool = require('../config/db');

// Field perintah hardware yang dikirim ke MQTT inkubator
const ALLOWED = ['target_temp', 'target_hum', 'fan_speed', 'servo_mode', 'servo_interval'];
// Field yang juga boleh disimpan ke DB device_settings
const DB_ALLOWED = [...ALLOWED, 'batch_preset_id'];

function sanitizeValue(key, raw) {
  if (key === 'batch_preset_id') {
    if (raw === null || raw === '') return null;
    const idVal = parseInt(raw, 10);
    return (Number.isInteger(idVal) && idVal >= 1) ? idVal : undefined;
  }

  const v = parseFloat(raw);
  if (Number.isNaN(v)) return null;

  switch (key) {
    case 'target_temp': {
      const rounded = parseFloat(v.toFixed(1));
      return (rounded >= 30 && rounded <= 40) ? rounded : null;
    }
    case 'target_hum': {
      const rounded = parseFloat(v.toFixed(1));
      return (rounded >= 0 && rounded <= 100) ? rounded : null;
    }
    case 'fan_speed': {
      const intVal = Math.round(v);
      return (intVal >= 0 && intVal <= 100) ? intVal : null;
    }
    case 'servo_mode': {
      const intVal = Math.round(v);
      return (intVal >= 0 && intVal <= 255) ? intVal : null;
    }
    case 'servo_interval': {
      const intVal = Math.round(v);
      return intVal >= 1 ? intVal : null;
    }
    default:
      return null;
  }
}

/**
 * Simpan target dari perintah dashboard. Hanya field yang dikirim dan valid yang di-update
 * (partial update), sehingga field lain tidak tertimpa.
 */
async function saveSettings(deviceId, command) {
  if (!command || typeof command !== 'object') return false;
  const updates = {};
  for (const key of DB_ALLOWED) {
    if (command[key] === undefined) continue;
    if (key === 'batch_preset_id') {
      const clean = sanitizeValue(key, command[key]);
      if (clean !== undefined) updates[key] = clean;
      continue;
    }
    if (command[key] === null) continue;
    const clean = sanitizeValue(key, command[key]);
    if (clean === null) continue;
    updates[key] = clean;
  }
  if (Object.keys(updates).length === 0) return false;

  const cols = Object.keys(updates);
  const placeholders = cols.map(() => '?').join(', ');
  const setSql = cols.map(c => `\`${c}\` = VALUES(\`${c}\`)`).join(', ');
  await pool.query(
    `INSERT INTO device_settings (device_id, ${cols.map(c => `\`${c}\``).join(', ')})
     VALUES (?, ${placeholders})
     ON DUPLICATE KEY UPDATE ${setSql}`,
    [deviceId, ...cols.map(c => updates[c])]
  );
  return true;
}

/** Ambil target & status inkubasi tersimpan untuk sebuah device (null bila belum ada) */
async function getSettings(deviceId) {
  try {
    const [rows] = await pool.query(
      'SELECT batch_preset_id, target_temp, target_hum, fan_speed, servo_mode, servo_interval, incubation_started_at, incubation_days FROM device_settings WHERE device_id = ?',
      [deviceId]
    );
    return rows[0] || null;
  } catch (e) {
    return null;
  }
}

/** Mulai atau atur ulang siklus inkubasi untuk sebuah device */
async function startIncubation(deviceId, { startedAt, incubationDays, batchPresetId = undefined }) {
  const days = parseInt(incubationDays, 10);
  if (!Number.isInteger(days) || days < 1 || days > 60) {
    throw Object.assign(new Error('Durasi inkubasi harus antara 1 - 60 hari'), { statusCode: 400 });
  }
  const startDate = startedAt ? new Date(startedAt) : new Date();
  if (Number.isNaN(startDate.getTime())) {
    throw Object.assign(new Error('Tanggal mulai inkubasi tidak valid'), { statusCode: 400 });
  }
  const mysqlDatetime = startDate.toISOString().slice(0, 19).replace('T', ' ');

  if (batchPresetId !== undefined && batchPresetId !== null) {
    await pool.query(
      `INSERT INTO device_settings (device_id, batch_preset_id, incubation_started_at, incubation_days)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         batch_preset_id = VALUES(batch_preset_id),
         incubation_started_at = VALUES(incubation_started_at),
         incubation_days = VALUES(incubation_days)`,
      [deviceId, batchPresetId, mysqlDatetime, days]
    );
  } else {
    await pool.query(
      `INSERT INTO device_settings (device_id, incubation_started_at, incubation_days)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE
         incubation_started_at = VALUES(incubation_started_at),
         incubation_days = VALUES(incubation_days)`,
      [deviceId, mysqlDatetime, days]
    );
  }
  return { incubation_started_at: startDate.toISOString(), incubation_days: days };
}

/** Hentikan / selesaikan siklus inkubasi */
async function stopIncubation(deviceId) {
  await pool.query(
    `INSERT INTO device_settings (device_id, incubation_started_at, incubation_days)
     VALUES (?, NULL, NULL)
     ON DUPLICATE KEY UPDATE
       incubation_started_at = NULL,
       incubation_days = NULL`,
    [deviceId]
  );
  return true;
}

/** Susun objek perintah MQTT dari baris tersimpan atau payload (skip kolom non-MQTT / NULL) */
function toCommand(row) {
  if (!row) return null;
  const cmd = {};
  for (const key of ALLOWED) {
    if (row[key] !== null && row[key] !== undefined) cmd[key] = row[key];
  }
  return Object.keys(cmd).length > 0 ? cmd : null;
}

module.exports = { saveSettings, getSettings, startIncubation, stopIncubation, toCommand, ALLOWED, DB_ALLOWED };
