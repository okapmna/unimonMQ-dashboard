const express = require('express');
const router = express.Router();
const AuthController = require('../controllers/AuthController');
const DeviceController = require('../controllers/DeviceController');
const CameraController = require('../controllers/CameraController');
const { checkWebAuth } = require('../middleware/auth');
const pool = require('../src/config/db');
const { matchDeviceConfig, getDashboardConfig } = require('../src/device-types/registry');
const { loadDeviceViewData } = require('../src/device-types/loaders');

// Sidebar: daftar inkubator milik pengguna untuk panel navigasi
router.use(async (req, res, next) => {
    res.locals.is_device_page = req.path.startsWith('/device/');
    if (!req.session || !req.session.user_id) return next();
    try {
        const [rows] = await pool.query(`
            SELECT d.id, d.device_uid, d.name, t.code AS device_type
            FROM device_users du
            JOIN devices d ON d.id = du.device_id
            JOIN device_types t ON t.id = d.device_type_id
            WHERE du.user_id = ? AND t.code = 'esp32-inkubator'
            ORDER BY d.name
        `, [req.session.user_id]);
        res.locals.sidebar_devices = rows.map(d => {
            const dash = getDashboardConfig(d);
            return {
                device_uid: d.device_uid,
                name: d.name,
                link: dash ? dash.link : '/device/' + d.device_uid
            };
        });
    } catch (e) {
        res.locals.sidebar_devices = [];
    }
    next();
});

// Public Routes
router.get('/', AuthController.renderLogin);
router.get('/login', (req, res) => res.redirect('/'));
router.post('/login', AuthController.handleLogin);
router.get('/logout', AuthController.logout);

// Protected Routes (Web)
router.get('/dashboard', checkWebAuth, (req, res) => DeviceController.getDashboard(req, res));
router.post('/dashboard', checkWebAuth, (req, res) => DeviceController.handleDashboardPost(req, res, '/dashboard'));
router.get('/devices', checkWebAuth, (req, res) => DeviceController.getManageDevices(req, res));
router.post('/devices', checkWebAuth, (req, res) => DeviceController.handleDashboardPost(req, res, '/devices'));
router.post('/devices/:id/share', checkWebAuth, DeviceController.shareDevice);
router.delete('/devices/:id/share/:userId', checkWebAuth, DeviceController.unshareDevice);
router.get('/devices/:id/users', checkWebAuth, DeviceController.getDeviceUsers);
router.post('/devices/:id/camera/capture', checkWebAuth, (req, res) => CameraController.triggerCapture(req, res));
router.delete('/devices/:id/camera/captures/:captureId', checkWebAuth, (req, res) => CameraController.deleteCapture(req, res));
router.post('/devices/:id/camera/pair', checkWebAuth, (req, res) => CameraController.pairCamera(req, res));
router.delete('/devices/:id/camera/unpair', checkWebAuth, (req, res) => CameraController.unpairCamera(req, res));

// Dynamic Incubator Routing
async function renderDeviceView(req, res, viewName) {
    try {
        const deviceUid = req.params.id;
        const [rows] = await pool.query(`
            SELECT d.*, du.role, t.code AS device_type,
                   COALESCE(cam.mac_address, cam.device_uid, d.mac_address) AS camera_mac
            FROM device_users du
            JOIN devices d ON d.id = du.device_id
            JOIN device_types t ON t.id = d.device_type_id
            LEFT JOIN devices cam ON cam.id = (
                SELECT c.id FROM devices c
                WHERE c.parent_device_id = d.id
                ORDER BY c.id DESC LIMIT 1
            )
            WHERE d.device_uid = ? AND du.user_id = ? AND t.code = 'esp32-inkubator'
            LIMIT 1
        `, [deviceUid, req.session.user_id]);
        if (rows.length === 0) return res.redirect('/dashboard');

        const device_data = rows[0];
        const typeConfig = matchDeviceConfig(device_data.device_type);
        const viewConfig = typeConfig ? typeConfig.views[viewName] : null;
        if (!viewConfig) return res.redirect('/dashboard');

        const extraData = await loadDeviceViewData(device_data);

        res.render(viewConfig.template, {
            page_title: device_data.name + ' - Control',
            body_class: viewConfig.body_class,
            device_data,
            role: device_data.role,
            username: req.session.username,
            userId: req.session.user_id,
            ...extraData
        });
    } catch (e) {
        console.error('[renderDeviceView]', e.message);
        res.redirect('/dashboard');
    }
}

router.get('/device/:id', checkWebAuth, (req, res) => renderDeviceView(req, res, 'main'));
router.get('/device/:id/:view', checkWebAuth, (req, res) => renderDeviceView(req, res, req.params.view));

router.get('/profile', checkWebAuth, (req, res) => {
    res.render('profile', {
        page_title: 'User Profile - UNIMQ',
        body_class: 'bg-cream-bg text-dark-text min-h-screen font-sans selection:bg-accent-green selection:text-white pb-20',
        username: req.session.username,
        user_id: req.session.user_id
    });
});

module.exports = router;
