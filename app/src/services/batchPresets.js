const pool = require('../config/db');

const DEFAULT_PRESETS = [
    { name: 'Chicken (Ayam)', target_temp: 37.5, target_hum: 55.0, temp_min: 37.2, temp_max: 37.8, hum_min: 55.0, hum_max: 60.0, incubation_days: 21 },
    { name: 'Duck (Bebek)', target_temp: 37.8, target_hum: 60.0, temp_min: 37.5, temp_max: 38.0, hum_min: 60.0, hum_max: 65.0, incubation_days: 28 },
    { name: 'Quail (Puyuh)', target_temp: 37.7, target_hum: 50.0, temp_min: 37.5, temp_max: 37.8, hum_min: 45.0, hum_max: 55.0, incubation_days: 17 }
];

function formatPreset(row) {
    const t = parseFloat(row.target_temp);
    const h = parseFloat(row.target_hum);
    const tMin = row.temp_min !== null && row.temp_min !== undefined ? parseFloat(row.temp_min) : parseFloat(Math.max(30, t - 0.3).toFixed(1));
    const tMax = row.temp_max !== null && row.temp_max !== undefined ? parseFloat(row.temp_max) : parseFloat(Math.min(40, t + 0.3).toFixed(1));
    const hMin = row.hum_min !== null && row.hum_min !== undefined ? parseFloat(row.hum_min) : parseFloat(Math.max(0, h - 5).toFixed(1));
    const hMax = row.hum_max !== null && row.hum_max !== undefined ? parseFloat(row.hum_max) : parseFloat(Math.min(100, h + 5).toFixed(1));
    const days = parseInt(row.incubation_days, 10) || 21;

    return {
        id: row.id,
        name: row.name,
        is_custom: row.user_id !== null && row.user_id !== undefined,
        user_id: row.user_id || null,
        target_temp: t,
        target_hum: h,
        temp_min: tMin,
        temp_max: tMax,
        hum_min: hMin,
        hum_max: hMax,
        incubation_days: days,
        info_temp: `Optimal: ${tMin.toFixed(1)}°C - ${tMax.toFixed(1)}°C`,
        info_hum: `Optimal: ${Math.round(hMin)}% - ${Math.round(hMax)}%`
    };
}

async function listPresetsForUser(userId, includePresetId = null) {
    try {
        let sql = `
            SELECT id, user_id, name, target_temp, target_hum, temp_min, temp_max, hum_min, hum_max, incubation_days
            FROM batch_presets
            WHERE user_id IS NULL OR user_id = ?
        `;
        const params = [userId || 0];
        if (includePresetId) {
            sql += ' OR id = ?';
            params.push(includePresetId);
        }
        sql += ' ORDER BY (user_id IS NOT NULL) ASC, id ASC';

        const [rows] = await pool.query(sql, params);
        return rows.map(formatPreset);
    } catch (err) {
        console.error('[batchPresets] list error:', err.message);
        return DEFAULT_PRESETS.map((p, idx) => formatPreset({ id: idx + 1, user_id: null, ...p }));
    }
}

function validatePresetPayload(payload) {
    const name = String(payload.name || '').trim();
    const targetTemp = parseFloat(payload.target_temp);
    const targetHum = parseFloat(payload.target_hum);

    if (!name || name.length > 100) {
        throw Object.assign(new Error('Nama batch wajib diisi (maks 100 karakter)'), { statusCode: 400 });
    }
    if (Number.isNaN(targetTemp) || targetTemp < 30 || targetTemp > 40) {
        throw Object.assign(new Error('Target suhu harus antara 30°C - 40°C'), { statusCode: 400 });
    }
    if (Number.isNaN(targetHum) || targetHum < 0 || targetHum > 100) {
        throw Object.assign(new Error('Target kelembapan harus antara 0% - 100%'), { statusCode: 400 });
    }

    const round1 = (n) => parseFloat(n.toFixed(1));
    const optNum = (raw, min, max) => {
        if (raw === undefined || raw === null || String(raw).trim() === '') return null;
        const v = parseFloat(raw);
        if (Number.isNaN(v) || v < min || v > max) return null;
        return round1(v);
    };

    const t = round1(targetTemp);
    const h = round1(targetHum);
    const tempMin = optNum(payload.temp_min, 30, 40) ?? round1(Math.max(30, t - 0.3));
    const tempMax = optNum(payload.temp_max, 30, 40) ?? round1(Math.min(40, t + 0.3));
    const humMin = optNum(payload.hum_min, 0, 100) ?? round1(Math.max(0, h - 5));
    const humMax = optNum(payload.hum_max, 0, 100) ?? round1(Math.min(100, h + 5));

    if (tempMin > tempMax) {
        throw Object.assign(new Error('Suhu minimal tidak boleh lebih besar dari suhu maksimal'), { statusCode: 400 });
    }
    if (humMin > humMax) {
        throw Object.assign(new Error('Kelembapan minimal tidak boleh lebih besar dari kelembapan maksimal'), { statusCode: 400 });
    }

    const rawDays = payload.incubation_days !== undefined && String(payload.incubation_days).trim() !== ''
        ? parseInt(payload.incubation_days, 10)
        : 21;
    if (!Number.isInteger(rawDays) || rawDays < 1 || rawDays > 60) {
        throw Object.assign(new Error('Durasi inkubasi harus antara 1 - 60 hari'), { statusCode: 400 });
    }

    return { name, t, h, tempMin, tempMax, humMin, humMax, incubationDays: rawDays };
}

async function createPreset(userId, payload) {
    const { name, t, h, tempMin, tempMax, humMin, humMax, incubationDays } = validatePresetPayload(payload);

    const [result] = await pool.query(
        `INSERT INTO batch_presets (user_id, name, target_temp, target_hum, temp_min, temp_max, hum_min, hum_max, incubation_days)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, name, t, h, tempMin, tempMax, humMin, humMax, incubationDays]
    );

    const [rows] = await pool.query(
        'SELECT id, user_id, name, target_temp, target_hum, temp_min, temp_max, hum_min, hum_max, incubation_days FROM batch_presets WHERE id = ?',
        [result.insertId]
    );
    return formatPreset(rows[0]);
}

async function updatePreset(userId, presetId, payload) {
    const id = parseInt(presetId, 10);
    if (!Number.isInteger(id) || id < 1) {
        throw Object.assign(new Error('ID preset tidak valid'), { statusCode: 400 });
    }
    const { name, t, h, tempMin, tempMax, humMin, humMax, incubationDays } = validatePresetPayload(payload);

    const [result] = await pool.query(
        `UPDATE batch_presets
         SET name = ?, target_temp = ?, target_hum = ?, temp_min = ?, temp_max = ?, hum_min = ?, hum_max = ?, incubation_days = ?
         WHERE id = ? AND (user_id = ? OR user_id IS NULL)`,
        [name, t, h, tempMin, tempMax, humMin, humMax, incubationDays, id, userId]
    );
    if (result.affectedRows === 0) {
        throw Object.assign(new Error('Batch tidak ditemukan atau tidak memiliki akses untuk mengubah'), { statusCode: 404 });
    }

    const [rows] = await pool.query(
        'SELECT id, user_id, name, target_temp, target_hum, temp_min, temp_max, hum_min, hum_max, incubation_days FROM batch_presets WHERE id = ?',
        [id]
    );
    return formatPreset(rows[0]);
}

async function deletePreset(userId, presetId) {
    const id = parseInt(presetId, 10);
    if (!Number.isInteger(id) || id < 1) {
        throw Object.assign(new Error('ID preset tidak valid'), { statusCode: 400 });
    }
    const [result] = await pool.query(
        'DELETE FROM batch_presets WHERE id = ? AND (user_id = ? OR user_id IS NULL)',
        [id, userId]
    );
    if (result.affectedRows === 0) {
        throw Object.assign(new Error('Batch tidak ditemukan atau tidak bisa dihapus'), { statusCode: 404 });
    }
    return true;
}

module.exports = {
    DEFAULT_PRESETS,
    listPresetsForUser,
    createPreset,
    updatePreset,
    deletePreset
};
