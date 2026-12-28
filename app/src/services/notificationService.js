const pool = require('../config/db');
const eventBus = require('./eventBus');

// Cooldown in-memory untuk mencegah spam notifikasi berulang
const cooldownMap = new Map();

function isOnCooldown(key, cooldownMs) {
    if (!key || !cooldownMs) return false;
    const last = cooldownMap.get(key);
    const now = Date.now();
    if (last && (now - last) < cooldownMs) return true;
    cooldownMap.set(key, now);
    return false;
}

async function createNotification({ userId, deviceId = null, type = 'info', title, message, link = null }) {
    const validType = ['info', 'warning', 'alert', 'success'].includes(type) ? type : 'info';
    const [result] = await pool.query(
        `INSERT INTO notifications (user_id, device_id, type, title, message, link)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, deviceId, validType, String(title || 'Notifikasi').slice(0, 150), String(message || ''), link]
    );
    const notif = {
        id: result.insertId,
        user_id: userId,
        device_id: deviceId,
        type: validType,
        title: String(title || 'Notifikasi').slice(0, 150),
        message: String(message || ''),
        link,
        is_read: 0,
        created_at: new Date().toISOString()
    };
    eventBus.emit('user-notification', notif);
    return notif;
}

async function notifyDeviceUsers(deviceNumericId, { type = 'info', title, message, link = null, dedupeKey = null, cooldownMs = 0 }) {
    if (!deviceNumericId) return [];
    if (dedupeKey && isOnCooldown(dedupeKey, cooldownMs)) return [];

    try {
        const [users] = await pool.query(
            'SELECT user_id FROM device_users WHERE device_id = ?',
            [deviceNumericId]
        );
        const created = [];
        for (const row of users) {
            const n = await createNotification({
                userId: row.user_id,
                deviceId: deviceNumericId,
                type,
                title,
                message,
                link
            });
            created.push(n);
        }
        return created;
    } catch (err) {
        console.error('[notificationService] notifyDeviceUsers error:', err.message);
        return [];
    }
}

async function listForUser(userId, { limit = 50, unreadOnly = false } = {}) {
    let sql = `
        SELECT n.id, n.user_id, n.device_id, n.type, n.title, n.message, n.link, n.is_read, n.created_at,
               d.name AS device_name, d.device_uid
        FROM notifications n
        LEFT JOIN devices d ON d.id = n.device_id
        WHERE n.user_id = ?
    `;
    const params = [userId];
    if (unreadOnly) {
        sql += ' AND n.is_read = 0';
    }
    sql += ' ORDER BY n.created_at DESC, n.id DESC LIMIT ?';
    params.push(Math.min(100, Math.max(1, parseInt(limit, 10) || 50)));

    const [rows] = await pool.query(sql, params);
    return rows;
}

async function getUnreadCount(userId) {
    const [rows] = await pool.query(
        'SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0',
        [userId]
    );
    return rows[0] ? Number(rows[0].cnt) : 0;
}

async function getLatestUnread(userId, afterId = 0) {
    const [rows] = await pool.query(
        `SELECT id, user_id, device_id, type, title, message, link, is_read, created_at
         FROM notifications
         WHERE user_id = ? AND is_read = 0 AND id > ?
         ORDER BY id DESC
         LIMIT 5`,
        [userId, parseInt(afterId, 10) || 0]
    );
    return rows;
}

async function markRead(userId, notifId) {
    const [res] = await pool.query(
        'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
        [notifId, userId]
    );
    return res.affectedRows > 0;
}

async function markAllRead(userId) {
    await pool.query('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [userId]);
    return true;
}

async function deleteOne(userId, notifId) {
    const [res] = await pool.query(
        'DELETE FROM notifications WHERE id = ? AND user_id = ?',
        [notifId, userId]
    );
    return res.affectedRows > 0;
}

async function clearAll(userId) {
    await pool.query('DELETE FROM notifications WHERE user_id = ?', [userId]);
    return true;
}

module.exports = {
    createNotification,
    notifyDeviceUsers,
    listForUser,
    getUnreadCount,
    getLatestUnread,
    markRead,
    markAllRead,
    deleteOne,
    clearAll
};
