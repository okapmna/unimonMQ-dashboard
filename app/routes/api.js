const express = require('express');
const router = express.Router();
const AuthController = require('../controllers/AuthController');
const DeviceController = require('../controllers/DeviceController');
const CameraController = require('../controllers/CameraController');
const deviceManager = require('../src/services/DeviceManager');
const { authenticateToken } = require('../middleware/auth');
const pool = require('../src/config/db');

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

// API: Update Incubator Configuration
router.post('/devices/update', authenticateToken, async (req, res) => {
    const deviceUid = (req.body.device_uid || req.body.device_id || '').trim();
    const name = (req.body.name || req.body.device_name || '').trim();
    const brokerHost = (req.body.broker_host || req.body.broker_url || '').trim();
    const brokerPort = parseInt(req.body.broker_port, 10);
    const mqttUsername = (req.body.mqtt_username ?? req.body.mq_user ?? '').trim() || null;
    const mqttPassword = (req.body.mqtt_password ?? req.body.mq_pass ?? '').trim() || null;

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

        // Filter tanggal opsional: hanya log pada hari yang dipilih
        const dateFilter = (req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)) ? req.query.date : null;
        let sql = "SELECT payload, created_at FROM device_logs WHERE device_id = ? AND JSON_EXTRACT(payload, '$.temp.avg') IS NOT NULL";
        const params = [numericId];
        if (dateFilter) {
            sql += " AND DATE(created_at) = ?";
            params.push(dateFilter);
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

// API: Share/Unshare
router.post('/devices/:id/share', authenticateToken, DeviceController.apiShareDevice);
router.delete('/devices/:id/share/:userId', authenticateToken, DeviceController.apiUnshareDevice);

module.exports = router;
