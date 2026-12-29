const express = require('express');
const router = express.Router();
const AuthController = require('../controllers/AuthController');
const DeviceController = require('../controllers/DeviceController');
const CameraController = require('../controllers/CameraController');
const deviceManager = require('../src/services/DeviceManager');
const { authenticateToken } = require('../middleware/auth');
const pool = require('../src/config/db');
const { encryptSecret } = require('../src/utils/crypto');
const batchPresets = require('../src/services/batchPresets');
const deviceSettings = require('../src/services/deviceSettings');
const notificationService = require('../src/services/notificationService');

// Public API
router.post('/login', AuthController.apiLogin);

// Camera Upload API from ESP32-S3 (Direct device endpoint or MAC endpoint)
router.post('/devices/:id/camera/upload', (req, res) => CameraController.uploadCapture(req, res));
router.post('/camera/:mac/upload', (req, res) => CameraController.uploadCapture(req, res));

// Protected Auth helper (Bearer Token or Web Session if present)
const optionalAuth = (req, res, next) => {
    if (req.headers.authorization) {
        return authenticateToken(req, res, next);
    }
    if (req.session && req.session.user_id) {
        return next();
    }
    return authenticateToken(req, res, next);
};

// Camera Captures list (memastikan pengguna terdaftar pada device_users)
router.get('/devices/:id/camera/captures', optionalAuth, (req, res) => CameraController.getCaptures(req, res));

// Camera Pairing API
router.post('/devices/:id/camera/pair', optionalAuth, (req, res) => CameraController.pairCamera(req, res));
router.delete('/devices/:id/camera/unpair', optionalAuth, (req, res) => CameraController.unpairCamera(req, res));

router.post('/devices/:id/camera/capture', optionalAuth, (req, res) => CameraController.triggerCapture(req, res));
router.post('/devices/:id/camera/web-upload', optionalAuth, (req, res) => CameraController.webUploadCapture(req, res));
router.delete('/devices/:id/camera/captures/:captureId', optionalAuth, (req, res) => CameraController.deleteCapture(req, res));
router.post('/devices/:id/camera/captures/:captureId/reanalyze', optionalAuth, (req, res) => CameraController.reanalyzeCapture(req, res));

// Protected API
router.get('/devices', authenticateToken, DeviceController.apiGetDevices);
router.get('/devices/broker-status', optionalAuth, (req, res) => DeviceController.apiGetBrokerStatus(req, res));

// API: Update Incubator Configuration
router.post('/devices/update', authenticateToken, async (req, res) => {
    const deviceUid = (req.body.device_uid || req.body.device_id || '').trim();
    const name = (req.body.name || req.body.device_name || '').trim();
    const brokerHost = (req.body.broker_host || req.body.broker_url || '').trim();
    const brokerPort = parseInt(req.body.broker_port, 10);
    const mqttUsername = (req.body.mqtt_username ?? req.body.mq_user ?? '').trim() || null;
    const mqttPassword = encryptSecret((req.body.mqtt_password ?? req.body.mq_pass ?? '').trim() || null);

    if (!deviceUid || !name || !brokerHost || !Number.isInteger(brokerPort) || brokerPort < 1 || brokerPort > 65535) {
        return res.status(400).json({ error: 'Invalid device configuration parameters' });
    }

    try {
        const [devRows] = await pool.query(`
            SELECT d.id
            FROM devices d
            JOIN device_types t ON t.id = d.device_type_id
            WHERE d.device_uid = ? AND t.code = 'esp32-inkubator'
            LIMIT 1
        `, [deviceUid]);
        if (devRows.length === 0) return res.status(404).json({ error: 'Device not found' });

        const numericId = devRows[0].id;
        const [ownerCheck] = await pool.query(
            "SELECT 1 FROM device_users WHERE device_id = ? AND user_id = ? AND role = 'owner'",
            [numericId, req.user.user_id]
        );
        if (ownerCheck.length === 0) return res.status(403).json({ error: 'Only owner can update device' });

        await pool.query(
            "UPDATE devices SET name = ?, broker_host = ?, broker_port = ?, mqtt_username = ?, mqtt_password = ? WHERE id = ?",
            [name, brokerHost, brokerPort, mqttUsername, mqttPassword, numericId]
        );
        await pool.query(
            "UPDATE devices SET broker_host = ?, broker_port = ?, mqtt_username = ?, mqtt_password = ? WHERE parent_device_id = ?",
            [brokerHost, brokerPort, mqttUsername, mqttPassword, numericId]
        );
        deviceManager.syncDevices();
        res.json({ message: 'Device updated' });
    } catch (e) {
        res.status(500).json({ error: 'Update failed' });
    }
});

// API: Get Logs for Charts (opsional filter ?date=YYYY-MM-DD)
router.get('/devices/:id/logs', optionalAuth, async (req, res) => {
    const deviceUid = req.params.id;
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    try {
        const [devRows] = await pool.query(`
            SELECT d.id
            FROM device_users du
            JOIN devices d ON d.id = du.device_id
            JOIN device_types t ON t.id = d.device_type_id
            WHERE d.device_uid = ? AND du.user_id = ? AND t.code = 'esp32-inkubator'
            LIMIT 1
        `, [deviceUid, userId]);
        if (devRows.length === 0) return res.status(403).json({ error: 'Access denied' });

        const numericId = devRows[0].id;

        // Filter tanggal opsional: gunakan range agar index (device_id, created_at) terpakai
        const dateFilter = (req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)) ? req.query.date : null;
        let sql = "SELECT payload, created_at FROM device_logs WHERE device_id = ? AND JSON_EXTRACT(payload, '$.temp.avg') IS NOT NULL";
        const params = [numericId];
        if (dateFilter) {
            sql += " AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)";
            params.push(dateFilter, dateFilter);
        }
        sql += " ORDER BY created_at DESC LIMIT 200";

        const [logs] = await pool.query(sql, params);
        const processedLogs = logs.map(row => ({
            created_at: row.created_at,
            data: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload
        }));
        res.json(processedLogs);
    } catch (e) {
        res.status(500).json({ error: 'Fetch logs failed' });
    }
});

// API: Batch Presets (bawaan sistem + manual milik user)
router.get('/batch-presets', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    try {
        const presets = await batchPresets.listPresetsForUser(userId);
        res.json({ presets });
    } catch (e) {
        res.status(500).json({ error: 'Gagal memuat konfigurasi batch' });
    }
});

router.post('/batch-presets', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
        const preset = await batchPresets.createPreset(userId, req.body);
        res.status(201).json({ preset });
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message || 'Gagal menambah batch manual' });
    }
});

router.put('/batch-presets/:id', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
        const preset = await batchPresets.updatePreset(userId, req.params.id, req.body);
        res.json({ preset });
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message || 'Gagal memperbarui batch' });
    }
});

router.delete('/batch-presets/:id', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
        await batchPresets.deletePreset(userId, req.params.id);
        res.json({ ok: true });
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message || 'Gagal menghapus batch manual' });
    }
});

// API: Start / Stop Siklus Inkubasi (Day Counter)
router.post('/devices/:id/incubation/start', optionalAuth, async (req, res) => {
    const deviceUid = req.params.id;
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    try {
        const [rows] = await pool.query(`
            SELECT d.id, d.name, du.role
            FROM device_users du
            JOIN devices d ON d.id = du.device_id
            JOIN device_types t ON t.id = d.device_type_id
            WHERE d.device_uid = ? AND du.user_id = ? AND t.code = 'esp32-inkubator'
            LIMIT 1
        `, [deviceUid, userId]);
        if (rows.length === 0) return res.status(403).json({ error: 'Access denied' });
        if (rows[0].role === 'viewer') return res.status(403).json({ error: 'Viewer tidak dapat memulai inkubasi' });

        const numericId = rows[0].id;
        const { started_at, incubation_days, batch_preset_id } = req.body || {};
        const result = await deviceSettings.startIncubation(numericId, {
            startedAt: started_at || new Date().toISOString(),
            incubationDays: incubation_days || 21,
            batchPresetId: batch_preset_id ? parseInt(batch_preset_id, 10) : undefined
        });
        const elapsedSec = Math.max(0, Math.floor((Date.now() - new Date(result.incubation_started_at).getTime()) / 1000));
        deviceManager.publish(deviceUid, {
            inc_days: result.incubation_days,
            inc_start: true,
            inc_elapsed_sec: elapsedSec
        });
        notificationService.notifyDeviceUsers(numericId, {
            type: 'success',
            title: `Inkubasi Dimulai - ${rows[0].name}`,
            message: `Siklus inkubasi (${result.incubation_days} hari) sedang berjalan.`,
            link: `/device/${deviceUid}`,
            dedupeKey: `inc-start:${numericId}`,
            cooldownMs: 30000
        }).catch(() => {});
        res.json({ ok: true, ...result });
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message || 'Gagal memulai inkubasi' });
    }
});

router.post('/devices/:id/incubation/stop', optionalAuth, async (req, res) => {
    const deviceUid = req.params.id;
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    try {
        const [rows] = await pool.query(`
            SELECT d.id, du.role
            FROM device_users du
            JOIN devices d ON d.id = du.device_id
            JOIN device_types t ON t.id = d.device_type_id
            WHERE d.device_uid = ? AND du.user_id = ? AND t.code = 'esp32-inkubator'
            LIMIT 1
        `, [deviceUid, userId]);
        if (rows.length === 0) return res.status(403).json({ error: 'Access denied' });
        if (rows[0].role === 'viewer') return res.status(403).json({ error: 'Viewer tidak dapat menghentikan inkubasi' });

        await deviceSettings.stopIncubation(rows[0].id);
        deviceManager.publish(deviceUid, { inc_start: false });
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: e.message || 'Gagal menghentikan inkubasi' });
    }
});

// API: Notifications (Web, PWA, Mobile PWA)
router.get('/notifications', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
        const unreadOnly = req.query.unread === '1' || req.query.unread === 'true';
        const limit = parseInt(req.query.limit, 10) || 50;
        const notifications = await notificationService.listForUser(userId, { limit, unreadOnly });
        const unread_count = await notificationService.getUnreadCount(userId);
        res.json({ notifications, unread_count });
    } catch (e) {
        res.status(500).json({ error: 'Gagal memuat notifikasi' });
    }
});

router.get('/notifications/unread-count', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
        const count = await notificationService.getUnreadCount(userId);
        const afterId = parseInt(req.query.after_id, 10) || 0;
        const latest = afterId > 0 ? await notificationService.getLatestUnread(userId, afterId) : [];
        res.json({ count, latest });
    } catch (e) {
        res.status(500).json({ error: 'Gagal mengambil jumlah notifikasi' });
    }
});

router.post('/notifications/test', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
        const notif = await notificationService.createNotification({
            userId,
            type: 'info',
            title: 'Tes Notifikasi UNIMQ',
            message: 'Notifikasi Web & PWA aktif dan siap menerima peringatan inkubator.',
            link: '/notifications'
        });
        res.status(201).json({ ok: true, notification: notif });
    } catch (e) {
        res.status(500).json({ error: 'Gagal mengirim notifikasi tes' });
    }
});

router.post('/notifications/read-all', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
        await notificationService.markAllRead(userId);
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: 'Gagal menandai semua dibaca' });
    }
});

router.post('/notifications/:id/read', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
        await notificationService.markRead(userId, req.params.id);
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: 'Gagal menandai dibaca' });
    }
});

router.delete('/notifications/:id', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
        await notificationService.deleteOne(userId, req.params.id);
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: 'Gagal menghapus notifikasi' });
    }
});

router.delete('/notifications', optionalAuth, async (req, res) => {
    const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
        await notificationService.clearAll(userId);
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: 'Gagal menghapus semua notifikasi' });
    }
});

// API: Share/Unshare
router.post('/devices/:id/share', authenticateToken, DeviceController.apiShareDevice);
router.delete('/devices/:id/share/:userId', authenticateToken, DeviceController.apiUnshareDevice);

module.exports = router;
