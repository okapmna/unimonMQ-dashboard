const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pool = require('../src/config/db');
const deviceManager = require('../src/services/DeviceManager');
const fertility = require('../src/services/fertility');

const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads', 'captures');
const SERVER_URL = process.env.SERVER_URL || 'http://10.10.10.30:8180';

function getUserId(req) {
    if (req.user && req.user.user_id) return req.user.user_id;
    if (req.session && req.session.user_id) return req.session.user_id;
    return null;
}

async function resolveIncubator(deviceUid) {
    const [rows] = await pool.query(`
        SELECT d.*, t.code AS device_type
        FROM devices d
        JOIN device_types t ON t.id = d.device_type_id
        WHERE d.device_uid = ? AND t.code = 'esp32-inkubator'
        LIMIT 1
    `, [deviceUid]);
    return rows[0] || null;
}

async function getChildCamera(incubatorNumericId) {
    const [rows] = await pool.query(
        'SELECT id, device_uid, name, mac_address FROM devices WHERE parent_device_id = ? ORDER BY id DESC LIMIT 1',
        [incubatorNumericId]
    );
    return rows[0] || null;
}

async function getEffectiveCameraMac(incubator) {
    const cam = await getChildCamera(incubator.id);
    if (cam) return cam.mac_address || cam.device_uid;
    return incubator.mac_address || null;
}

async function getDeviceAccess(numericDeviceId, userId) {
    const [rows] = await pool.query(
        'SELECT role FROM device_users WHERE device_id = ? AND user_id = ?',
        [numericDeviceId, userId]
    );
    return rows.length > 0 ? rows[0].role : null;
}

async function generateCameraUid(preferred) {
    if (preferred && /^[a-zA-Z0-9:._-]{3,64}$/.test(preferred)) {
        const [rows] = await pool.query('SELECT 1 FROM devices WHERE device_uid = ?', [preferred]);
        if (rows.length === 0) return preferred;
    }
    for (let i = 0; i < 10; i++) {
        const candidate = 'cam-' + crypto.randomBytes(3).toString('hex');
        const [rows] = await pool.query('SELECT 1 FROM devices WHERE device_uid = ?', [candidate]);
        if (rows.length === 0) return candidate;
    }
    return 'cam-' + crypto.randomBytes(8).toString('hex');
}

async function broadcast(req, roomUid, event, payload) {
    const io = req.app.get('io');
    if (io) io.to(`device:${roomUid}`).emit(event, payload);
}

async function processCaptureFertility(req, photo, buffer, filename, roomUid) {
    if (!fertility.isEnabled()) return;

    try {
        await pool.query('UPDATE camera_captures SET fertility_status = ? WHERE id = ?', ['processing', photo.id]);
        broadcast(req, roomUid, 'camera-fertility-result', { id: photo.id, status: 'processing' });

        const result = await fertility.analyzeImage(buffer, filename);
        const first = (result.results && result.results[0]) || result;
        const summary = result.summary || {};

        let annotatedPath = null;
        const annotatedBuffer = fertility.dataUrlToBuffer(first.annotated || result.annotated);
        if (annotatedBuffer) {
            const annotatedName = filename.replace(/\.jpg$/i, '') + '-annotated.jpg';
            fs.writeFileSync(path.join(UPLOAD_DIR, annotatedName), annotatedBuffer);
            annotatedPath = `/uploads/captures/${annotatedName}`;
        }

        const payload = {
            status: 'done',
            classifier_used: result.classifier_used || null,
            summary,
            counts: first.counts || result.counts || null,
            detections: first.detections || result.detections || [],
            timing: first.timing || result.timing || null,
            annotated_path: annotatedPath,
        };

        await pool.query(
            'UPDATE camera_captures SET fertility_status = ?, fertility_result = ?, fertility_annotated_path = ?, fertility_error = NULL WHERE id = ?',
            ['done', JSON.stringify(payload), annotatedPath, photo.id]
        );

        broadcast(req, roomUid, 'camera-fertility-result', { id: photo.id, ...payload });
        console.log(`[Fertility] Capture ${photo.id} analyzed: ${summary.fertile || 0} fertile / ${summary.total_detected || 0} detected`);
    } catch (e) {
        console.error(`[Fertility] Capture ${photo.id} failed:`, e.message);
        await pool.query(
            'UPDATE camera_captures SET fertility_status = ?, fertility_error = ? WHERE id = ?',
            ['failed', e.message.slice(0, 255), photo.id]
        ).catch(() => {});
        broadcast(req, roomUid, 'camera-fertility-result', { id: photo.id, status: 'failed', error: e.message });
    }
}

async function pairCamera(req, res) {
    const deviceUid = req.params.id;
    const userId = getUserId(req);
    const { camera_mac } = req.body || {};

    if (!camera_mac || !camera_mac.trim()) {
        return res.status(400).json({ success: false, error: 'camera_mac wajib diisi' });
    }

    try {
        const incubator = await resolveIncubator(deviceUid);
        if (!incubator) return res.status(404).json({ success: false, error: 'Inkubator tidak ditemukan' });

        const role = await getDeviceAccess(incubator.id, userId);
        if (!role) return res.status(403).json({ success: false, error: 'Access denied' });
        if (role === 'viewer') return res.status(403).json({ success: false, error: 'Viewer tidak dapat mengubah sandingan kamera' });

        const mac = camera_mac.trim();

        const [camTypes] = await pool.query("SELECT id FROM device_types WHERE code = 'esp32-cam' LIMIT 1");
        if (camTypes.length === 0) {
            return res.status(500).json({ success: false, error: 'Tipe esp32-cam belum tersedia di database' });
        }
        const camTypeId = camTypes[0].id;

        // Bersihkan mac_address warisan pada inkubator ini bila sama (dari migrasi unimq -> unimq_v2)
        if (incubator.mac_address === mac) {
            await pool.query('UPDATE devices SET mac_address = NULL WHERE id = ?', [incubator.id]);
        }

        // Cek apakah ada inkubator lain yang masih memegang mac_address ini (warisan migrasi)
        const [otherHolder] = await pool.query(
            'SELECT d.id, t.code AS device_type FROM devices d JOIN device_types t ON t.id = d.device_type_id WHERE d.mac_address = ? AND d.id != ? LIMIT 1',
            [mac, incubator.id]
        );
        if (otherHolder.length > 0 && otherHolder[0].device_type !== 'esp32-cam') {
            const otherRole = await getDeviceAccess(otherHolder[0].id, userId);
            if (!otherRole || otherRole === 'viewer') {
                return res.status(409).json({ success: false, error: 'MAC kamera sedang digunakan oleh inkubator lain' });
            }
            await pool.query('UPDATE devices SET mac_address = NULL WHERE id = ?', [otherHolder[0].id]);
        }

        // Cek apakah sudah ada baris esp32-cam dengan mac_address atau device_uid ini
        const [existingCam] = await pool.query(`
            SELECT d.id
            FROM devices d
            JOIN device_types t ON t.id = d.device_type_id
            WHERE t.code = 'esp32-cam' AND (d.mac_address = ? OR d.device_uid = ?)
            LIMIT 1
        `, [mac, mac]);

        // Lepas kamera lama milik inkubator ini bila diganti kamera lain
        await pool.query(
            'UPDATE devices SET parent_device_id = NULL WHERE parent_device_id = ?',
            [incubator.id]
        );
        await pool.query('UPDATE devices SET mac_address = NULL WHERE id = ?', [incubator.id]);

        if (existingCam.length > 0) {
            await pool.query(
                `UPDATE devices
                 SET parent_device_id = ?, mac_address = ?,
                     broker_host = ?, broker_port = ?, mqtt_username = ?, mqtt_password = ?
                 WHERE id = ?`,
                [
                    incubator.id, mac,
                    incubator.broker_host, incubator.broker_port,
                    incubator.mqtt_username, incubator.mqtt_password,
                    existingCam[0].id
                ]
            );
        } else {
            const camUid = await generateCameraUid(mac);
            await pool.query(
                `INSERT INTO devices
                 (device_uid, device_type_id, parent_device_id, name, mac_address, broker_host, broker_port, mqtt_username, mqtt_password)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    camUid, camTypeId, incubator.id,
                    `Kamera ${incubator.name}`, mac,
                    incubator.broker_host, incubator.broker_port,
                    incubator.mqtt_username, incubator.mqtt_password
                ]
            );
        }

        await deviceManager.syncDevices();
        broadcast(req, incubator.device_uid, 'camera-paired', { deviceId: incubator.device_uid, camera_mac: mac });
        deviceManager.requestCameraPing(incubator.device_uid);

        res.json({ success: true, message: 'Kamera berhasil disandingkan!', camera_mac: mac });
    } catch (e) {
        console.error('[CameraController pairCamera]', e.message);
        res.status(500).json({ success: false, error: 'Gagal menyandingkan kamera' });
    }
}

async function unpairCamera(req, res) {
    const deviceUid = req.params.id;
    const userId = getUserId(req);

    try {
        const incubator = await resolveIncubator(deviceUid);
        if (!incubator) return res.status(404).json({ success: false, error: 'Inkubator tidak ditemukan' });

        const role = await getDeviceAccess(incubator.id, userId);
        if (!role) return res.status(403).json({ success: false, error: 'Access denied' });
        if (role === 'viewer') return res.status(403).json({ success: false, error: 'Viewer tidak dapat mengubah sandingan kamera' });

        await pool.query('UPDATE devices SET parent_device_id = NULL WHERE parent_device_id = ?', [incubator.id]);
        await pool.query('UPDATE devices SET mac_address = NULL WHERE id = ?', [incubator.id]);

        await deviceManager.syncDevices();
        broadcast(req, incubator.device_uid, 'camera-unpaired', { deviceId: incubator.device_uid });

        res.json({ success: true, message: 'Kamera berhasil dilepas' });
    } catch (e) {
        console.error('[CameraController unpairCamera]', e.message);
        res.status(500).json({ success: false, error: 'Gagal melepas kamera' });
    }
}

async function triggerCapture(req, res) {
    const deviceUid = req.params.id;
    const userId = getUserId(req);

    try {
        const incubator = await resolveIncubator(deviceUid);
        if (!incubator) return res.status(404).json({ success: false, error: 'Inkubator tidak ditemukan' });

        const role = await getDeviceAccess(incubator.id, userId);
        if (!role) return res.status(403).json({ success: false, error: 'Access denied' });
        if (role === 'viewer') return res.status(403).json({ success: false, error: 'Akses viewer tidak dapat mengambil foto' });

        const camera_mac = await getEffectiveCameraMac(incubator);
        const cmd = JSON.stringify({
            action: 'capture',
            incubator_id: incubator.device_uid,
            camera_mac,
            server_url: SERVER_URL,
            upload_url: `${SERVER_URL}/api/devices/${incubator.device_uid}/camera/upload?cam_mac=${camera_mac || ''}`,
            timestamp: Date.now()
        });

        const published = deviceManager.publish(incubator.device_uid, cmd);
        if (camera_mac) {
            deviceManager.publish(incubator.device_uid, cmd, `camera/${camera_mac}/con`);
        }

        broadcast(req, incubator.device_uid, 'camera-status', { status: 'capturing', message: 'Trigger foto terkirim...' });

        res.json({ success: true, published });
    } catch (e) {
        console.error('[CameraController triggerCapture]', e.message);
        res.status(500).json({ success: false, error: 'Gagal memicu capture' });
    }
}

async function resolveCaptureTarget(req) {
    const camMac = (req.query.cam_mac || req.params.mac || '').trim();

    if (req.params.id) {
        const [rows] = await pool.query(`
            SELECT d.*, t.code AS device_type
            FROM devices d
            JOIN device_types t ON t.id = d.device_type_id
            WHERE d.device_uid = ?
            LIMIT 1
        `, [req.params.id]);
        if (rows.length === 0) return null;
        const dev = rows[0];

        if (dev.device_type === 'esp32-inkubator') {
            const childCam = await getChildCamera(dev.id);
            return {
                captureDeviceId: childCam ? childCam.id : dev.id,
                incubatorDeviceId: dev.id,
                roomUid: dev.device_uid,
                safeLabel: dev.device_uid,
            };
        }

        // Jika upload memakai device_uid kamera (esp32-cam)
        let parentUid = dev.device_uid;
        if (dev.parent_device_id) {
            const [parents] = await pool.query('SELECT device_uid FROM devices WHERE id = ? LIMIT 1', [dev.parent_device_id]);
            if (parents.length > 0) parentUid = parents[0].device_uid;
        }
        return {
            captureDeviceId: dev.id,
            incubatorDeviceId: dev.parent_device_id || null,
            roomUid: parentUid,
            safeLabel: dev.device_uid,
        };
    }

    if (camMac) {
        const [camRows] = await pool.query(`
            SELECT d.*, t.code AS device_type
            FROM devices d
            JOIN device_types t ON t.id = d.device_type_id
            WHERE d.mac_address = ? OR d.device_uid = ?
            ORDER BY (d.parent_device_id IS NOT NULL) DESC, d.id DESC
            LIMIT 1
        `, [camMac, camMac]);
        if (camRows.length === 0) return null;
        const dev = camRows[0];

        if (dev.device_type === 'esp32-inkubator') {
            return {
                captureDeviceId: dev.id,
                incubatorDeviceId: dev.id,
                roomUid: dev.device_uid,
                safeLabel: dev.device_uid,
            };
        }

        let parentUid = dev.device_uid;
        if (dev.parent_device_id) {
            const [parents] = await pool.query('SELECT device_uid FROM devices WHERE id = ? LIMIT 1', [dev.parent_device_id]);
            if (parents.length > 0) parentUid = parents[0].device_uid;
        }
        return {
            captureDeviceId: dev.id,
            incubatorDeviceId: dev.parent_device_id || null,
            roomUid: parentUid,
            safeLabel: dev.device_uid,
        };
    }

    return null;
}

async function uploadCapture(req, res) {
    try {
        const target = await resolveCaptureTarget(req);
        if (!target) return res.status(404).json({ success: false, error: 'Device/kamera tidak dikenal' });

        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || []);
        if (!buf || buf.length === 0) {
            return res.status(400).json({ success: false, error: 'Body gambar kosong' });
        }

        if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

        const safeId = String(target.safeLabel).replace(/[^a-zA-Z0-9_-]/g, '');
        const fileName = `${safeId}-${Date.now()}.jpg`;
        const fullPath = path.join(UPLOAD_DIR, fileName);
        fs.writeFileSync(fullPath, buf);

        const filePath = `/uploads/captures/${fileName}`;
        const [result] = await pool.query(
            'INSERT INTO camera_captures (device_id, incubator_device_id, file_name, file_path, file_size, trigger_source) VALUES (?, ?, ?, ?, ?, ?)',
            [target.captureDeviceId, target.incubatorDeviceId, fileName, filePath, buf.length, 'camera']
        );

        const [saved] = await pool.query('SELECT * FROM camera_captures WHERE id = ?', [result.insertId]);
        const photo = saved[0] || { id: result.insertId, file_name: fileName, file_path: filePath, captured_at: new Date() };

        broadcast(req, target.roomUid, 'camera-photo-received', photo);

        console.log(`[CameraController] Uploaded ${filePath} (${buf.length} bytes) for ${target.roomUid}`);
        res.json({ success: true, id: photo.id, file_name: fileName, file_path: filePath, file_size: buf.length });

        setImmediate(() => {
            processCaptureFertility(req, photo, buf, fileName, target.roomUid);
        });
    } catch (e) {
        console.error('[CameraController uploadCapture]', e.message);
        res.status(500).json({ success: false, error: 'Gagal menyimpan foto' });
    }
}

// Upload foto manual dari dashboard web (kamera perangkat / file upload)
async function webUploadCapture(req, res) {
    const deviceUid = req.params.id;
    const userId = getUserId(req);
    const triggerSource = req.query.source === 'upload' ? 'upload' : 'manual';

    try {
        const incubator = await resolveIncubator(deviceUid);
        if (!incubator) return res.status(404).json({ success: false, error: 'Inkubator tidak ditemukan' });

        const role = await getDeviceAccess(incubator.id, userId);
        if (!role) return res.status(403).json({ success: false, error: 'Access denied' });
        if (role === 'viewer') return res.status(403).json({ success: false, error: 'Viewer tidak dapat mengunggah foto' });

        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || []);
        if (!buf || buf.length === 0) {
            return res.status(400).json({ success: false, error: 'Body gambar kosong' });
        }

        if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

        const safeId = String(incubator.device_uid).replace(/[^a-zA-Z0-9_-]/g, '');
        const fileName = `${safeId}-${triggerSource}-${Date.now()}.jpg`;
        const fullPath = path.join(UPLOAD_DIR, fileName);
        fs.writeFileSync(fullPath, buf);

        const filePath = `/uploads/captures/${fileName}`;
        const [result] = await pool.query(
            'INSERT INTO camera_captures (device_id, incubator_device_id, file_name, file_path, file_size, trigger_source) VALUES (?, ?, ?, ?, ?, ?)',
            [incubator.id, incubator.id, fileName, filePath, buf.length, triggerSource]
        );

        const [saved] = await pool.query('SELECT * FROM camera_captures WHERE id = ?', [result.insertId]);
        const photo = saved[0] || { id: result.insertId, file_name: fileName, file_path: filePath, captured_at: new Date() };

        broadcast(req, incubator.device_uid, 'camera-photo-received', photo);

        console.log(`[CameraController] Web upload (${triggerSource}) ${filePath} (${buf.length} bytes) for ${incubator.device_uid}`);
        res.json({ success: true, id: photo.id, file_name: fileName, file_path: filePath, file_size: buf.length });

        setImmediate(() => {
            processCaptureFertility(req, photo, buf, fileName, incubator.device_uid);
        });
    } catch (e) {
        console.error('[CameraController webUploadCapture]', e.message);
        res.status(500).json({ success: false, error: 'Gagal menyimpan foto' });
    }
}

// Analisis ulang fertilitas untuk foto yang sebelumnya gagal
async function reanalyzeCapture(req, res) {
    const deviceUid = req.params.id;
    const captureId = req.params.captureId;
    const userId = getUserId(req);

    try {
        const incubator = await resolveIncubator(deviceUid);
        if (!incubator) return res.status(404).json({ success: false, error: 'Inkubator tidak ditemukan' });

        const role = await getDeviceAccess(incubator.id, userId);
        if (!role) return res.status(403).json({ success: false, error: 'Access denied' });
        if (role === 'viewer') return res.status(403).json({ success: false, error: 'Viewer tidak dapat menganalisis ulang' });

        const [rows] = await pool.query(
            'SELECT * FROM camera_captures WHERE id = ? AND (incubator_device_id = ? OR (incubator_device_id IS NULL AND device_id = ?))',
            [captureId, incubator.id, incubator.id]
        );
        if (rows.length === 0) return res.status(404).json({ success: false, error: 'Foto tidak ditemukan' });
        const capture = rows[0];

        if (!capture.file_path || !capture.file_path.startsWith('/uploads/')) {
            return res.status(400).json({ success: false, error: 'Path file foto tidak valid' });
        }
        const fullPath = path.join(UPLOAD_DIR, path.basename(capture.file_path));
        if (!fs.existsSync(fullPath)) {
            return res.status(404).json({ success: false, error: 'File foto tidak ditemukan di server' });
        }

        const buf = fs.readFileSync(fullPath);

        await pool.query(
            'UPDATE camera_captures SET fertility_status = ?, fertility_error = NULL WHERE id = ?',
            ['processing', captureId]
        );
        broadcast(req, incubator.device_uid, 'camera-fertility-result', { id: Number(captureId), status: 'processing' });

        res.json({ success: true, status: 'processing' });

        setImmediate(() => {
            processCaptureFertility(req, capture, buf, capture.file_name, incubator.device_uid);
        });
    } catch (e) {
        console.error('[CameraController reanalyzeCapture]', e.message);
        res.status(500).json({ success: false, error: 'Gagal memicu analisis ulang' });
    }
}

async function getCaptures(req, res) {
    const deviceUid = req.params.id;
    const userId = getUserId(req);
    try {
        const incubator = await resolveIncubator(deviceUid);
        if (!incubator) return res.status(404).json({ success: false, error: 'Inkubator tidak ditemukan' });

        const role = await getDeviceAccess(incubator.id, userId);
        if (!role) return res.status(403).json({ success: false, error: 'Access denied' });

        const [photos] = await pool.query(
            `SELECT id, device_id, incubator_device_id, file_name, file_path, file_size,
                    trigger_source, captured_at, fertility_status, fertility_result,
                    fertility_annotated_path, fertility_error
             FROM camera_captures
             WHERE incubator_device_id = ? OR (incubator_device_id IS NULL AND device_id = ?)
             ORDER BY captured_at DESC
             LIMIT 20`,
            [incubator.id, incubator.id]
        );
        res.json({ success: true, captures: photos });
    } catch (e) {
        console.error('[CameraController getCaptures]', e.message);
        res.status(500).json({ success: false, error: 'Gagal memuat foto' });
    }
}

async function deleteCapture(req, res) {
    const deviceUid = req.params.id;
    const captureId = req.params.captureId;
    const userId = getUserId(req);

    try {
        const incubator = await resolveIncubator(deviceUid);
        if (!incubator) return res.status(404).json({ success: false, error: 'Inkubator tidak ditemukan' });

        const role = await getDeviceAccess(incubator.id, userId);
        if (!role) return res.status(403).json({ success: false, error: 'Access denied' });
        if (role === 'viewer') return res.status(403).json({ success: false, error: 'Viewer tidak dapat menghapus foto' });

        const [rows] = await pool.query(
            'SELECT * FROM camera_captures WHERE id = ? AND (incubator_device_id = ? OR (incubator_device_id IS NULL AND device_id = ?))',
            [captureId, incubator.id, incubator.id]
        );
        if (rows.length === 0) return res.status(404).json({ success: false, error: 'Foto tidak ditemukan' });

        const capture = rows[0];
        const baseDir = path.dirname(path.join(UPLOAD_DIR, '..'));
        for (const filepath of [capture.file_path, capture.fertility_annotated_path]) {
            if (!filepath || !filepath.startsWith('/uploads/')) continue;
            const fullPath = path.join(baseDir, path.normalize(filepath).replace(/^([.][.][/\\])+/, ''));
            if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
        }

        await pool.query('DELETE FROM camera_captures WHERE id = ?', [captureId]);

        res.json({ success: true });
    } catch (e) {
        console.error('[CameraController deleteCapture]', e.message);
        res.status(500).json({ success: false, error: 'Gagal menghapus foto' });
    }
}

module.exports = {
    pairCamera,
    unpairCamera,
    triggerCapture,
    uploadCapture,
    webUploadCapture,
    getCaptures,
    deleteCapture,
    reanalyzeCapture
};
