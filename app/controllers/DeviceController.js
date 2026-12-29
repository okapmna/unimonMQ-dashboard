const pool = require('../src/config/db');
const crypto = require('crypto');
const deviceManager = require('../src/services/DeviceManager');
const { getDashboardConfig, matchDeviceConfig } = require('../src/device-types/registry');
const { encryptSecret, decryptSecret } = require('../src/utils/crypto');

/**
 * Normalisasi input Device ID / MAC Address dari form tambah inkubator.
 * Menerima format:
 *   - "inc-d4e5f6"              -> "inc-d4e5f6"
 *   - "d4e5f6"                  -> "inc-d4e5f6"
 *   - "AA:BB:CC:D4:E5:F6"       -> "inc-d4e5f6" (ambil 3 byte terakhir MAC eFuse ESP32)
 *   - "AABBCCD4E5F6"            -> "inc-d4e5f6"
 * Mengembalikan { uid, error }. Jika input kosong, uid = null (akan digenerate otomatis).
 */
function normalizeDeviceUidInput(raw) {
    const cleaned = String(raw || '').trim().toLowerCase();
    if (!cleaned) return { uid: null, error: null };

    // Format MAC address penuh (dengan atau tanpa ':' / '-')
    const hexOnly = cleaned.replace(/[:-]/g, '');
    if (/^[0-9a-f]{12}$/.test(hexOnly)) {
        return { uid: 'inc-' + hexOnly.slice(-6), error: null };
    }

    // Format 6 digit hex langsung (3 byte terakhir MAC)
    if (/^[0-9a-f]{6}$/.test(cleaned)) {
        return { uid: 'inc-' + cleaned, error: null };
    }

    // Format device_uid langsung (mis. inc-d4e5f6 atau custom alfanumerik aman)
    if (/^[a-z0-9][a-z0-9_-]{2,63}$/.test(cleaned)) {
        return { uid: cleaned, error: null };
    }

    return {
        uid: null,
        error: 'Format Device ID tidak valid! Gunakan contoh: inc-d4e5f6, d4e5f6, atau MAC AA:BB:CC:D4:E5:F6.'
    };
}

async function generateDeviceUid() {
    for (let i = 0; i < 10; i++) {
        const candidate = 'inc-' + crypto.randomBytes(3).toString('hex');
        const [rows] = await pool.query('SELECT 1 FROM devices WHERE device_uid = ?', [candidate]);
        if (rows.length === 0) return candidate;
    }
    return 'inc-' + crypto.randomBytes(8).toString('hex');
}

async function resolveIncubatorByUid(deviceUid) {
    const [rows] = await pool.query(`
        SELECT d.id, d.device_uid, d.name
        FROM devices d
        JOIN device_types t ON t.id = d.device_type_id
        WHERE d.device_uid = ? AND t.code = 'esp32-inkubator'
        LIMIT 1
    `, [deviceUid]);
    return rows[0] || null;
}

class DeviceController {
    async getUserDevicesProcessed(userId) {
        const [devices] = await pool.query(`
            SELECT d.id, d.device_uid, d.name, du.role,
                   d.broker_host, d.broker_port, d.mqtt_username, d.mqtt_password,
                   d.mac_address, d.created_at, d.updated_at,
                   t.code AS device_type,
                   COALESCE(cam.mac_address, cam.device_uid, d.mac_address) AS camera_mac
            FROM device_users du
            JOIN devices d ON d.id = du.device_id
            JOIN device_types t ON t.id = d.device_type_id
            LEFT JOIN devices cam ON cam.id = (
                SELECT c.id FROM devices c
                WHERE c.parent_device_id = d.id
                ORDER BY c.id DESC LIMIT 1
            )
            WHERE du.user_id = ? AND t.code = 'esp32-inkubator'
            ORDER BY d.id DESC
        `, [userId]);

        const fallbackIcon = '<svg xmlns="http://www.w3.org/2000/svg" class="h-8 w-8 text-accent-brown" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9a4 4 0 0 0-2 7.5M12 3v2M6.6 18.4l-1.4 1.4M18.8 4.2l-1.4 1.4M2 12h2M20 12h2M6.6 5.6l-1.4-1.4M18.8 19.8l-1.4-1.4"/></svg>';

        return devices.map(device => {
            const dashConfig = getDashboardConfig(device);
            const typeConfig = matchDeviceConfig(device.device_type);

            return {
                ...device,
                mqtt_password: decryptSecret(device.mqtt_password),
                id_val: device.device_uid,
                primary_key: 'device_uid',
                displayName: device.name || 'Inkubator',
                link: dashConfig ? dashConfig.link : `/device/${device.device_uid}`,
                badge_color: dashConfig ? dashConfig.badge_color : 'bg-[#FFF8EC] text-accent-brown border border-accent-brown/20',
                current_icon: dashConfig ? dashConfig.icon : fallbackIcon,
                filterType: typeConfig ? typeConfig.filterType : 'inkubator',
                broker_status: deviceManager.getBrokerStatus(device.device_uid),
            };
        });
    }

    async getDashboard(req, res) {
        try {
            const processedDevices = await this.getUserDevicesProcessed(req.session.user_id);

            res.render('dashboard', {
                page_title: 'UNIMQ - Dashboard Inkubator',
                body_class: 'bg-cream-bg text-dark-text min-h-screen font-sans selection:bg-accent-green selection:text-white pb-20',
                username: req.session.username,
                devices: processedDevices,
            });
        } catch (e) {
            console.error(e);
            res.send('Error loading dashboard');
        }
    }

    async getManageDevices(req, res) {
        try {
            const processedDevices = await this.getUserDevicesProcessed(req.session.user_id);

            res.render('devices', {
                page_title: 'UNIMQ - Kelola Inkubator',
                body_class: 'bg-cream-bg text-dark-text min-h-screen font-sans selection:bg-accent-green selection:text-white pb-20',
                username: req.session.username,
                devices: processedDevices,
            });
        } catch (e) {
            console.error(e);
            res.send('Error loading devices page');
        }
    }

    async handleDashboardPost(req, res, defaultRedirect = '/dashboard') {
        const redirectTo = req.body.redirect_to === '/devices' ? '/devices' : defaultRedirect;
        const wantsJson = req.get('X-Requested-With') === 'fetch-json';
        const viewName = redirectTo === '/devices' ? 'devices' : 'dashboard';
        const pageTitle = redirectTo === '/devices' ? 'UNIMQ - Kelola Inkubator' : 'UNIMQ - Dashboard Inkubator';

        const sendResult = async (toast, statusCode = 200) => {
            if (!wantsJson) {
                req.session.toast = toast;
                return res.redirect(redirectTo);
            }
            if (statusCode >= 400 || toast.type === 'error') {
                return res.status(statusCode >= 400 ? statusCode : 400).json({ ok: false, toast });
            }
            try {
                const processedDevices = await this.getUserDevicesProcessed(req.session.user_id);
                return res.render(viewName, {
                    page_title: pageTitle,
                    body_class: 'bg-cream-bg text-dark-text min-h-screen font-sans selection:bg-accent-green selection:text-white pb-20',
                    username: req.session.username,
                    devices: processedDevices,
                    toast: null,
                }, (err, html) => {
                    if (err) {
                        console.error('[handleDashboardPost render error]', err);
                        return res.json({ ok: true, toast, html: null });
                    }
                    return res.json({ ok: true, toast, html });
                });
            } catch (renderErr) {
                console.error('[handleDashboardPost fetch error]', renderErr);
                return res.json({ ok: true, toast, html: null });
            }
        };

        try {
            const ownerId = req.session.user_id;

            if (req.body.add_device !== undefined) {
                const name = (req.body.name || req.body.device_name || '').trim();
                const brokerHost = (req.body.broker_host || req.body.broker_url || '').trim();
                const brokerPort = parseInt(req.body.broker_port, 10);
                const mqttUsername = (req.body.mqtt_username ?? req.body.mq_user ?? '').trim() || null;
                const mqttPassword = encryptSecret((req.body.mqtt_password ?? req.body.mq_pass ?? '').trim() || null);

                if (!name || !brokerHost || !Number.isInteger(brokerPort) || brokerPort < 1 || brokerPort > 65535) {
                    return sendResult({ type: 'error', message: 'Nama, Broker Host, dan Port valid (1-65535) wajib diisi!' }, 400);
                }

                const [typeRows] = await pool.query(
                    "SELECT id FROM device_types WHERE code = 'esp32-inkubator' LIMIT 1"
                );
                if (typeRows.length === 0) {
                    return sendResult({ type: 'error', message: 'Tipe perangkat esp32-inkubator belum terdaftar di database!' }, 500);
                }

                const rawDeviceUid = (req.body.device_uid || req.body.device_id || '').trim();
                const { uid: parsedUid, error: uidErr } = normalizeDeviceUidInput(rawDeviceUid);
                if (uidErr) {
                    return sendResult({ type: 'error', message: uidErr }, 400);
                }

                let newDeviceUid = parsedUid;
                if (newDeviceUid) {
                    const [dupRows] = await pool.query('SELECT 1 FROM devices WHERE device_uid = ? LIMIT 1', [newDeviceUid]);
                    if (dupRows.length > 0) {
                        return sendResult({ type: 'error', message: `Device ID "${newDeviceUid}" sudah terdaftar!` }, 409);
                    }
                } else {
                    newDeviceUid = await generateDeviceUid();
                }
                const [insertResult] = await pool.query(
                    `INSERT INTO devices (device_uid, device_type_id, name, broker_host, broker_port, mqtt_username, mqtt_password)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [newDeviceUid, typeRows[0].id, name, brokerHost, brokerPort, mqttUsername, mqttPassword]
                );
                await pool.query(
                    "INSERT INTO device_users (device_id, user_id, role, shared_by) VALUES (?, ?, 'owner', NULL)",
                    [insertResult.insertId, ownerId]
                );
                await deviceManager.syncDevices();
                return sendResult({ type: 'success', message: 'Berhasil menambah inkubator!' }, 200);
            } else if (req.body.edit_device !== undefined) {
                const deviceUid = (req.body.edit_device_uid || req.body.edit_device_id || '').trim();
                const name = (req.body.edit_name || req.body.edit_device_name || '').trim();
                const brokerHost = (req.body.edit_broker_host || req.body.edit_broker_url || '').trim();
                const brokerPort = parseInt(req.body.edit_broker_port, 10);
                const mqttUsername = (req.body.edit_mqtt_username ?? req.body.edit_mq_user ?? '').trim() || null;
                const mqttPassword = encryptSecret((req.body.edit_mqtt_password ?? req.body.edit_mq_pass ?? '').trim() || null);

                if (!name || !brokerHost || !Number.isInteger(brokerPort) || brokerPort < 1 || brokerPort > 65535) {
                    return sendResult({ type: 'error', message: 'Nama, Broker Host, dan Port valid (1-65535) wajib diisi!' }, 400);
                }

                const device = await resolveIncubatorByUid(deviceUid);
                if (!device) {
                    return sendResult({ type: 'error', message: 'Inkubator tidak ditemukan!' }, 404);
                }

                const [ownerCheck] = await pool.query(
                    "SELECT 1 FROM device_users WHERE device_id = ? AND user_id = ? AND role = 'owner'",
                    [device.id, ownerId]
                );
                if (ownerCheck.length === 0) {
                    return sendResult({ type: 'error', message: 'Hanya owner yang bisa edit inkubator!' }, 403);
                }

                await pool.query(
                    "UPDATE devices SET name = ?, broker_host = ?, broker_port = ?, mqtt_username = ?, mqtt_password = ? WHERE id = ?",
                    [name, brokerHost, brokerPort, mqttUsername, mqttPassword, device.id]
                );
                await pool.query(
                    "UPDATE devices SET broker_host = ?, broker_port = ?, mqtt_username = ?, mqtt_password = ? WHERE parent_device_id = ?",
                    [brokerHost, brokerPort, mqttUsername, mqttPassword, device.id]
                );
                await deviceManager.syncDevices();
                return sendResult({ type: 'success', message: 'Berhasil memperbarui inkubator!' }, 200);
            } else if (req.body.btn_hapus_pintar !== undefined) {
                const { id_hapus_target, nama_kolom_target } = req.body;
                if (nama_kolom_target === 'device_uid' || nama_kolom_target === 'device_id') {
                    const device = await resolveIncubatorByUid(id_hapus_target);
                    if (!device) {
                        return sendResult({ type: 'error', message: 'Inkubator tidak ditemukan!' }, 404);
                    }
                    const [ownerCheck] = await pool.query(
                        "SELECT 1 FROM device_users WHERE device_id = ? AND user_id = ? AND role = 'owner'",
                        [device.id, ownerId]
                    );
                    if (ownerCheck.length === 0) {
                        return sendResult({ type: 'error', message: 'Hanya owner yang bisa hapus inkubator!' }, 403);
                    }
                    await pool.query("DELETE FROM devices WHERE id = ?", [device.id]);
                    await deviceManager.syncDevices();
                    return sendResult({ type: 'success', message: 'Berhasil! Inkubator terhapus.' }, 200);
                }
            }
        } catch (e) {
            return sendResult({ type: 'error', message: 'Action failed: ' + e.message }, 500);
        }
        return sendResult({ type: 'error', message: 'Aksi tidak dikenali.' }, 400);
    }

    async apiGetBrokerStatus(req, res) {
        try {
            const userId = (req.user && req.user.user_id) || (req.session && req.session.user_id);
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });

            const [rows] = await pool.query(`
                SELECT d.device_uid
                FROM device_users du
                JOIN devices d ON d.id = du.device_id
                JOIN device_types t ON t.id = d.device_type_id
                WHERE du.user_id = ? AND t.code = 'esp32-inkubator'
            `, [userId]);

            const uids = rows.map(r => r.device_uid);
            res.json({ statuses: deviceManager.getBrokerStatuses(uids) });
        } catch (e) {
            res.status(500).json({ error: 'Failed to fetch broker statuses' });
        }
    }

    async apiGetDevices(req, res) {
        try {
            const [devices] = await pool.query(`
                SELECT d.id, d.device_uid, d.name, du.role,
                       d.broker_host, d.broker_port, d.mqtt_username, d.mqtt_password,
                       COALESCE(cam.mac_address, cam.device_uid, d.mac_address) AS camera_mac
                FROM device_users du
                JOIN devices d ON d.id = du.device_id
                JOIN device_types t ON t.id = d.device_type_id
                LEFT JOIN devices cam ON cam.id = (
                    SELECT c.id FROM devices c
                    WHERE c.parent_device_id = d.id
                    ORDER BY c.id DESC LIMIT 1
                )
                WHERE du.user_id = ? AND t.code = 'esp32-inkubator'
            `, [req.user.user_id]);
            res.json(devices.map(d => ({ ...d, mqtt_password: decryptSecret(d.mqtt_password) })));
        } catch (e) {
            res.status(500).json({ error: 'Failed to fetch devices' });
        }
    }

    async shareDevice(req, res) {
        const redirectTo = (req.body.return_to === '/devices' || req.query.return_to === 'devices') ? '/devices' : '/dashboard';
        try {
            const deviceUid = req.params.id;
            const ownerId = req.session.user_id;
            const { username, role } = req.body;

            const device = await resolveIncubatorByUid(deviceUid);
            if (!device) {
                req.session.toast = { type: 'error', message: 'Inkubator tidak ditemukan!' };
                return res.redirect(redirectTo);
            }

            const [ownerCheck] = await pool.query(
                "SELECT 1 FROM device_users WHERE device_id = ? AND user_id = ? AND role = 'owner'",
                [device.id, ownerId]
            );
            if (ownerCheck.length === 0) {
                req.session.toast = { type: 'error', message: 'Hanya owner yang bisa share inkubator!' };
                return res.redirect(redirectTo);
            }

            const [targetUser] = await pool.query(
                "SELECT id FROM users WHERE username = ?",
                [username]
            );
            if (targetUser.length === 0) {
                req.session.toast = { type: 'error', message: 'User tidak ditemukan!' };
                return res.redirect(redirectTo);
            }

            const targetUserId = targetUser[0].id;
            if (targetUserId === ownerId) {
                req.session.toast = { type: 'error', message: 'Tidak bisa share ke diri sendiri!' };
                return res.redirect(redirectTo);
            }

            const [existing] = await pool.query(
                "SELECT 1 FROM device_users WHERE device_id = ? AND user_id = ?",
                [device.id, targetUserId]
            );
            if (existing.length > 0) {
                req.session.toast = { type: 'error', message: 'Inkubator sudah dibagikan ke user ini!' };
                return res.redirect(redirectTo);
            }

            const validRole = ['viewer', 'operator'].includes(role) ? role : 'viewer';
            await pool.query(
                "INSERT INTO device_users (device_id, user_id, role, shared_by) VALUES (?, ?, ?, ?)",
                [device.id, targetUserId, validRole, ownerId]
            );

            req.session.toast = { type: 'success', message: `Inkubator berhasil dibagikan ke ${username} sebagai ${validRole}!` };
            res.redirect(redirectTo);
        } catch (e) {
            req.session.toast = { type: 'error', message: 'Share failed: ' + e.message };
            res.redirect(redirectTo);
        }
    }

    async unshareDevice(req, res) {
        const redirectTo = (req.body.return_to === '/devices' || req.query.return_to === 'devices') ? '/devices' : '/dashboard';
        try {
            const deviceUid = req.params.id;
            const targetUserId = req.params.userId;
            const ownerId = req.session.user_id;

            const device = await resolveIncubatorByUid(deviceUid);
            if (!device) {
                req.session.toast = { type: 'error', message: 'Inkubator tidak ditemukan!' };
                return res.redirect(redirectTo);
            }

            const [ownerCheck] = await pool.query(
                "SELECT 1 FROM device_users WHERE device_id = ? AND user_id = ? AND role = 'owner'",
                [device.id, ownerId]
            );
            if (ownerCheck.length === 0) {
                req.session.toast = { type: 'error', message: 'Hanya owner yang bisa cabut akses!' };
                return res.redirect(redirectTo);
            }

            await pool.query(
                "DELETE FROM device_users WHERE device_id = ? AND user_id = ? AND role != 'owner'",
                [device.id, targetUserId]
            );

            req.session.toast = { type: 'success', message: 'Akses user berhasil dicabut!' };
            res.redirect(redirectTo);
        } catch (e) {
            req.session.toast = { type: 'error', message: 'Unshare failed: ' + e.message };
            res.redirect(redirectTo);
        }
    }

    async getDeviceUsers(req, res) {
        try {
            const deviceUid = req.params.id;
            const userId = req.session.user_id;

            const device = await resolveIncubatorByUid(deviceUid);
            if (!device) return res.status(404).json({ error: 'Device not found' });

            const [accessCheck] = await pool.query(
                "SELECT 1 FROM device_users WHERE device_id = ? AND user_id = ? AND role = 'owner'",
                [device.id, userId]
            );
            if (accessCheck.length === 0) {
                return res.status(403).json({ error: 'Forbidden' });
            }

            const [users] = await pool.query(`
                SELECT u.id, u.username, du.role, du.created_at,
                       su.username AS shared_by_name
                FROM device_users du
                JOIN users u ON du.user_id = u.id
                LEFT JOIN users su ON du.shared_by = su.id
                WHERE du.device_id = ?
                ORDER BY du.role ASC, du.created_at DESC
            `, [device.id]);

            res.json(users);
        } catch (e) {
            res.status(500).json({ error: 'Failed to fetch users' });
        }
    }

    async apiShareDevice(req, res) {
        try {
            const deviceUid = req.params.id;
            const ownerId = req.user.user_id;
            const { username, role } = req.body;

            const device = await resolveIncubatorByUid(deviceUid);
            if (!device) return res.status(404).json({ error: 'Device not found' });

            const [ownerCheck] = await pool.query(
                "SELECT 1 FROM device_users WHERE device_id = ? AND user_id = ? AND role = 'owner'",
                [device.id, ownerId]
            );
            if (ownerCheck.length === 0) {
                return res.status(403).json({ error: 'Only owner can share device' });
            }

            const [targetUser] = await pool.query(
                "SELECT id FROM users WHERE username = ?",
                [username]
            );
            if (targetUser.length === 0) {
                return res.status(404).json({ error: 'User not found' });
            }

            const targetUserId = targetUser[0].id;
            if (targetUserId === ownerId) {
                return res.status(400).json({ error: 'Cannot share to yourself' });
            }

            const [existing] = await pool.query(
                "SELECT 1 FROM device_users WHERE device_id = ? AND user_id = ?",
                [device.id, targetUserId]
            );
            if (existing.length > 0) {
                return res.status(409).json({ error: 'Device already shared to this user' });
            }

            const validRole = ['viewer', 'operator'].includes(role) ? role : 'viewer';
            await pool.query(
                "INSERT INTO device_users (device_id, user_id, role, shared_by) VALUES (?, ?, ?, ?)",
                [device.id, targetUserId, validRole, ownerId]
            );

            res.json({ message: `Device shared to ${username} as ${validRole}` });
        } catch (e) {
            res.status(500).json({ error: 'Share failed: ' + e.message });
        }
    }

    async apiUnshareDevice(req, res) {
        try {
            const deviceUid = req.params.id;
            const targetUserId = req.params.userId;
            const ownerId = req.user.user_id;

            const device = await resolveIncubatorByUid(deviceUid);
            if (!device) return res.status(404).json({ error: 'Device not found' });

            const [ownerCheck] = await pool.query(
                "SELECT 1 FROM device_users WHERE device_id = ? AND user_id = ? AND role = 'owner'",
                [device.id, ownerId]
            );
            if (ownerCheck.length === 0) {
                return res.status(403).json({ error: 'Only owner can unshare device' });
            }

            await pool.query(
                "DELETE FROM device_users WHERE device_id = ? AND user_id = ? AND role != 'owner'",
                [device.id, targetUserId]
            );

            res.json({ message: 'User access revoked' });
        } catch (e) {
            res.status(500).json({ error: 'Unshare failed: ' + e.message });
        }
    }
}

module.exports = new DeviceController();
