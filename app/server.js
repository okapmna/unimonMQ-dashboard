require('dotenv').config({ quiet: true });

const express = require('express');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const deviceManager = require('./src/services/DeviceManager');
const eventBus = require('./src/services/eventBus');
const deviceSettings = require('./src/services/deviceSettings');
const rememberMe = require('./src/services/rememberMe');
const pool = require('./src/config/db');
const webRouter = require('./routes/web');
const apiRouter = require('./routes/api');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 8080;

app.set('io', io);

// View Engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Global Middleware
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.raw({ type: ['image/jpeg', 'image/png', 'application/octet-stream'], limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(express.json({ limit: '15mb' }));
app.use(cookieParser());
app.use(session({
    secret: process.env.SESSION_SECRET || 'unimq-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.COOKIE_SECURE === 'true'
    }
}));

// Auto-login via Remember Me cookie (user_tokens)
app.use(async (req, res, next) => {
    if (!req.session.user_id && req.cookies && req.cookies[rememberMe.COOKIE_NAME]) {
        await rememberMe.restoreSessionFromRememberCookie(req, res);
    }
    next();
});

// Trace Middleware (Optional)
app.use((req, res, next) => {
    console.log(`${req.method} ${req.url}`);
    if (
        req.get('X-Requested-With') === 'pjax' ||
        req.get('X-Requested-With') === 'fetch-json' ||
        req.path === '/dashboard' ||
        req.path === '/devices' ||
        req.path === '/notifications' ||
        req.path === '/profile' ||
        req.path.startsWith('/device/')
    ) {
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.set('Pragma', 'no-cache');
        res.set('Expires', '0');
    }
    if (req.get('X-Requested-With') === 'pjax') {
        res.locals.toast = null;
    } else {
        res.locals.toast = req.session.toast || null;
        delete req.session.toast;
    }
    res.locals.error = null;
    res.locals.page_title = 'Unimon Dashboard';
    res.locals.body_class = 'font-sans min-h-screen p-6';
    res.locals.base_url = '/';
    next();
});

// Routing
app.use('/', webRouter);
app.use('/api', apiRouter);

// Socket.IO: Authentication & Real-Time Bridge
io.use((socket, next) => {
    const username = socket.handshake.auth.username;
    const userId = socket.handshake.auth.userId;
    if (!username || !userId) return next(new Error('Authentication required'));
    socket.username = username;
    socket.userId = userId;
    socket.deviceNumericIds = {};
    socket.deviceRoles = {};
    next();
});

io.on('connection', (socket) => {
    console.log(`[WS] User connected: ${socket.username}`);
    socket.join(`user:${socket.userId}`);

    socket.on('join-device', async (deviceUid) => {
        try {
            const [rows] = await pool.query(`
                SELECT d.id, d.device_uid, du.role
                FROM device_users du
                JOIN devices d ON d.id = du.device_id
                JOIN device_types t ON t.id = d.device_type_id
                WHERE d.device_uid = ? AND du.user_id = ? AND t.code = 'esp32-inkubator'
                LIMIT 1
            `, [deviceUid, socket.userId]);
            if (rows.length > 0) {
                socket.deviceNumericIds[deviceUid] = rows[0].id;
                socket.deviceRoles[deviceUid] = rows[0].role;
                socket.join(`device:${deviceUid}`);
                socket.emit('joined', deviceUid);
                socket.emit('broker-status', {
                    deviceId: deviceUid,
                    ...deviceManager.getBrokerStatus(deviceUid)
                });
                console.log(`[WS] ${socket.username} joined device:${deviceUid} (${rows[0].role})`);
            } else {
                socket.emit('error', 'Access denied to device ' + deviceUid);
            }
        } catch (err) {
            socket.emit('error', 'Failed to join device');
        }
    });

    socket.on('leave-device', (deviceUid) => {
        socket.leave(`device:${deviceUid}`);
        delete socket.deviceNumericIds[deviceUid];
        delete socket.deviceRoles[deviceUid];
    });

    socket.on('request-info', (deviceUid) => {
        if (!socket.rooms.has(`device:${deviceUid}`)) return;
        socket.emit('broker-status', {
            deviceId: deviceUid,
            ...deviceManager.getBrokerStatus(deviceUid)
        });
        deviceManager.publish(deviceUid, 'dev_getinfo');
        deviceManager.requestCameraPing(deviceUid);
    });

    socket.on('request-broker-status', (deviceUid) => {
        if (!socket.rooms.has(`device:${deviceUid}`)) return;
        socket.emit('broker-status', {
            deviceId: deviceUid,
            ...deviceManager.getBrokerStatus(deviceUid)
        });
    });

    socket.on('camera-ping', (payload) => {
        const deviceUid = typeof payload === 'object' ? payload.deviceId : payload;
        if (!socket.rooms.has(`device:${deviceUid}`)) return;
        deviceManager.requestCameraPing(deviceUid);
    });

    socket.on('device-control', async (payload) => {
        const { deviceId: deviceUid, command } = payload;
        if (!socket.rooms.has(`device:${deviceUid}`)) {
            return socket.emit('error', 'Access denied');
        }
        if (socket.deviceRoles[deviceUid] === 'viewer') {
            return socket.emit('error', 'Viewer hanya dapat membaca data');
        }
        const mqttPayload = deviceSettings.toCommand(command) || command;
        const published = deviceManager.publish(deviceUid, mqttPayload);
        // Simpan target & batch_preset_id ke DB walau perangkat offline agar bisa diterapkan saat online kembali
        let saved = false;
        try {
            const numericId = socket.deviceNumericIds[deviceUid];
            if (numericId) {
                saved = await deviceSettings.saveSettings(numericId, command);
            }
        } catch (e) {
            console.error('[WS device-control save error]', e.message);
        }
        socket.emit('control-ack', { deviceId: deviceUid, published, saved });
    });

    socket.on('camera-capture', async (payload) => {
        const deviceUid = typeof payload === 'object' ? payload.deviceId : payload;
        if (!socket.rooms.has(`device:${deviceUid}`)) {
            return socket.emit('error', 'Access denied to camera ' + deviceUid);
        }
        if (socket.deviceRoles[deviceUid] === 'viewer') {
            return socket.emit('error', 'Viewer tidak dapat mengambil foto');
        }
        try {
            const numericId = socket.deviceNumericIds[deviceUid];
            let camera_mac = null;
            if (numericId) {
                const [camRows] = await pool.query(
                    'SELECT id, device_uid, mac_address FROM devices WHERE parent_device_id = ? ORDER BY id DESC LIMIT 1',
                    [numericId]
                );
                if (camRows.length > 0) {
                    camera_mac = camRows[0].mac_address || camRows[0].device_uid;
                } else {
                    const [incRows] = await pool.query('SELECT mac_address FROM devices WHERE id = ? LIMIT 1', [numericId]);
                    camera_mac = incRows.length > 0 ? incRows[0].mac_address : null;
                }
            }
            const serverUrl = process.env.SERVER_URL || 'http://10.10.10.30:8180';
            const cmd = JSON.stringify({
                action: 'capture',
                incubator_id: deviceUid,
                camera_mac,
                server_url: serverUrl,
                upload_url: `${serverUrl}/api/devices/${deviceUid}/camera/upload?cam_mac=${camera_mac || ''}`,
                timestamp: Date.now()
            });
            deviceManager.publish(deviceUid, cmd);
            if (camera_mac) {
                deviceManager.publish(deviceUid, cmd, `camera/${camera_mac}/con`);
            }
            io.to(`device:${deviceUid}`).emit('camera-status', { status: 'capturing', message: 'Trigger foto terkirim...' });
        } catch (e) {
            console.error('[WS camera-capture error]', e.message);
        }
    });

    socket.on('disconnect', () => {
        console.log(`[WS] User disconnected: ${socket.username}`);
    });
});

// Event Bus: Forward broker connection status to Socket.IO clients
eventBus.on('broker-status', (payload) => {
    io.to(`device:${payload.deviceId}`).emit('broker-status', payload);
});

// Event Bus: Forward user notifications to Socket.IO clients
eventBus.on('user-notification', (notif) => {
    if (notif && notif.user_id) {
        io.to(`user:${notif.user_id}`).emit('notification', notif);
    }
});

// Event Bus: Forward MQTT data to Socket.IO clients
eventBus.on('device-data', ({ deviceId, topic, data }) => {
    io.to(`device:${deviceId}`).emit('mqtt-message', { topic, data });

    // Jika pesan status dari kamera (balasan ping on-demand atau saat pertama boot)
    if (data.status === 'cam_online' || topic.includes('camera') || data.camera_mac) {
        io.to(`device:${deviceId}`).emit('camera-online-status', {
            online: true,
            ip: data.ip || null,
            rssi: data.rssi || null,
            camera_mac: data.camera_mac || null,
            time: Date.now()
        });
    }
});

// Start MQTT Worker
(async () => {
    console.log('--- MQTT BACKGROUND WORKER STARTED ---');
    await pool.ready;
    await deviceManager.syncDevices();
    setInterval(() => deviceManager.syncDevices(), 20000);
})();

server.listen(PORT, () => {
    console.log(`Express App listening on port ${PORT}`);
});
