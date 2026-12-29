const mqtt = require('mqtt');
const pool = require('../config/db');
const eventBus = require('./eventBus');
const { getTopicConfig } = require('../device-types/registry');
const deviceSettings = require('./deviceSettings');
const { handleIncubator } = require('../handlers/incubator');
const { handleEspcam } = require('../handlers/espcam');
const { decryptSecret } = require('../utils/crypto');
const notificationService = require('./notificationService');

class DeviceManager {
  constructor() {
    this.mqttClients = {};
    this.deviceBuffers = {};
    this.deviceInfo = {};
    this.brokerStatus = {};
    this.connectTimers = {};
  }

  formatBrokerError(err) {
    if (!err) return 'Gagal terhubung ke broker';
    const msg = String(err.message || err);
    const code = err.code ? String(err.code) : '';
    const combined = `${code} ${msg}`.toLowerCase();

    if (combined.includes('enotfound') || combined.includes('eai_again')) {
      return 'Host broker tidak ditemukan';
    }
    if (combined.includes('econnrefused')) {
      return 'Koneksi ke broker ditolak';
    }
    if (combined.includes('etimedout') || combined.includes('timeout')) {
      return 'Koneksi ke broker timeout';
    }
    if (combined.includes('ehostunreach') || combined.includes('enetunreach')) {
      return 'Host broker tidak dapat dijangkau';
    }
    if (combined.includes('not authorized') || combined.includes('bad username') || combined.includes('connection refused: not authorized') || combined.includes('connection refused: bad')) {
      return 'Autentikasi broker gagal';
    }
    if (combined.includes('econnreset') || combined.includes('socket hang up')) {
      return 'Koneksi broker terputus';
    }
    if (combined.includes('certificate') || combined.includes('wrong_version_number') || combined.includes('tls') || combined.includes('ssl')) {
      return 'Kesalahan TLS/SSL broker';
    }
    return msg || 'Gagal terhubung ke broker';
  }

  setBrokerStatus(uid, patch) {
    const prev = this.brokerStatus[uid] || {};
    const next = {
      online: Boolean(patch.online),
      status: patch.status || (patch.online ? 'online' : 'offline'),
      error: patch.online ? null : (patch.error !== undefined ? patch.error : (prev.error || null)),
      broker: patch.broker !== undefined ? patch.broker : (prev.broker || null),
      updatedAt: Date.now()
    };

    const changed =
      prev.online !== next.online ||
      prev.status !== next.status ||
      prev.error !== next.error ||
      prev.broker !== next.broker;

    this.brokerStatus[uid] = next;
    if (changed) {
      eventBus.emit('broker-status', { deviceId: uid, ...next });

      // Kirim notifikasi ketika status broker berubah dari online -> offline atau offline -> online
      const dev = this.deviceInfo[uid];
      if (dev && dev.id) {
        if (prev.online === true && !next.online && next.status === 'offline') {
          notificationService.notifyDeviceUsers(dev.id, {
            type: 'warning',
            title: `Broker Offline - ${dev.name || uid}`,
            message: next.error || 'Koneksi ke broker MQTT terputus.',
            link: `/device/${uid}`,
            dedupeKey: `broker-offline:${uid}`,
            cooldownMs: 5 * 60 * 1000
          }).catch(() => {});
        } else if (prev.status === 'offline' && next.online === true) {
          notificationService.notifyDeviceUsers(dev.id, {
            type: 'success',
            title: `Broker Online - ${dev.name || uid}`,
            message: 'Koneksi ke broker MQTT kembali terhubung.',
            link: `/device/${uid}`,
            dedupeKey: `broker-online:${uid}`,
            cooldownMs: 5 * 60 * 1000
          }).catch(() => {});
        }
      }
    }
    return next;
  }

  getBrokerStatus(uid) {
    const client = this.mqttClients[uid];
    const stored = this.brokerStatus[uid];
    const isConnected = Boolean(client && client.connected);

    if (isConnected) {
      return {
        online: true,
        status: 'online',
        error: null,
        broker: stored ? stored.broker : null,
        updatedAt: stored ? stored.updatedAt : Date.now()
      };
    }

    if (stored) {
      return {
        online: false,
        status: stored.status === 'online' ? 'offline' : stored.status,
        error: stored.error || (stored.status === 'connecting' ? null : 'Broker tidak terhubung'),
        broker: stored.broker || null,
        updatedAt: stored.updatedAt
      };
    }

    return {
      online: false,
      status: 'offline',
      error: 'Broker belum terhubung',
      broker: null,
      updatedAt: Date.now()
    };
  }

  getBrokerStatuses(uids) {
    const result = {};
    for (const uid of uids) {
      result[uid] = this.getBrokerStatus(uid);
    }
    return result;
  }

  clearConnectTimer(uid) {
    if (this.connectTimers[uid]) {
      clearTimeout(this.connectTimers[uid]);
      delete this.connectTimers[uid];
    }
  }

  async syncDevices() {
    try {
      const [incubators] = await pool.query(`
        SELECT d.id, d.device_uid, d.name, d.mac_address,
               d.broker_host, d.broker_port, d.mqtt_username, d.mqtt_password,
               t.code AS device_type
        FROM devices d
        JOIN device_types t ON t.id = d.device_type_id
        WHERE t.code = 'esp32-inkubator'
      `);

      const [cameras] = await pool.query(`
        SELECT id, parent_device_id, device_uid, mac_address
        FROM devices
        WHERE parent_device_id IS NOT NULL
        ORDER BY id DESC
      `);

      const camByParent = {};
      for (const cam of cameras) {
        if (!camByParent[cam.parent_device_id]) {
          camByParent[cam.parent_device_id] = cam.mac_address || cam.device_uid || null;
        }
      }

      const rows = incubators.map((d) => ({
        ...d,
        mqtt_password: decryptSecret(d.mqtt_password),
        camera_mac: camByParent[d.id] || d.mac_address || null,
      }));

      const currentDeviceUids = rows.map((r) => r.device_uid);

      for (const device of rows) {
        const uid = device.device_uid;
        const prev = this.deviceInfo[uid];
        const existingClient = this.mqttClients[uid];

        if (!existingClient) {
          this.connectDevice(device);
          continue;
        }

        const brokerChanged = prev && (
          prev.broker_host !== device.broker_host ||
          Number(prev.broker_port) !== Number(device.broker_port) ||
          (prev.mqtt_username || '') !== (device.mqtt_username || '') ||
          (prev.mqtt_password || '') !== (device.mqtt_password || '')
        );

        if (brokerChanged) {
          console.log(`[Device ${uid}] Broker config changed, reconnecting...`);
          this.clearConnectTimer(uid);
          existingClient.removeAllListeners();
          existingClient.end(true);
          delete this.mqttClients[uid];
          this.connectDevice(device);
          continue;
        }

        const oldMac = prev ? prev.camera_mac : null;
        const newMac = device.camera_mac;
        this.deviceInfo[uid] = device;

        if (oldMac !== newMac && existingClient.connected) {
          if (oldMac) {
            existingClient.unsubscribe([`camera/${oldMac}/data`, `camera/${oldMac}/status`]);
          }
          if (newMac) {
            existingClient.subscribe([`camera/${newMac}/data`, `camera/${newMac}/status`]);
            console.log(`[Device ${uid}] Subscribed paired camera topics for ${newMac}`);
          }
        }
      }

      for (const uid in this.mqttClients) {
        if (!currentDeviceUids.includes(uid)) {
          console.log(`[System] Removing device ${uid}`);
          this.clearConnectTimer(uid);
          if (this.mqttClients[uid]) {
            this.mqttClients[uid].removeAllListeners();
            this.mqttClients[uid].end(true);
          }
          delete this.mqttClients[uid];
          delete this.deviceBuffers[uid];
          delete this.deviceInfo[uid];
          delete this.brokerStatus[uid];
        }
      }
    } catch (err) {
      console.error('[System] Sync Database Error:', err.message);
    }
  }

  connectDevice(device) {
    const uid = device.device_uid;
    const rawHost = (device.broker_host || '').trim();
    const cleanHost = rawHost.replace(/^[a-zA-Z]+:\/\//, '').replace(/\/.*$/, '');
    const port = parseInt(device.broker_port, 10);
    const brokerLabel = cleanHost && Number.isInteger(port) ? `${cleanHost}:${port}` : (rawHost || '-');

    this.deviceInfo[uid] = device;
    this.clearConnectTimer(uid);

    if (!cleanHost || /\s/.test(cleanHost) || !Number.isInteger(port) || port < 1 || port > 65535) {
      console.log(`[Device ${uid}] Invalid broker config: host="${rawHost}", port="${device.broker_port}"`);
      this.setBrokerStatus(uid, {
        online: false,
        status: 'offline',
        error: 'Konfigurasi host atau port broker tidak valid',
        broker: brokerLabel
      });
      return;
    }

    let brokerUrl;
    if (port === 1883) {
      brokerUrl = `mqtt://${cleanHost}:${port}`;
    } else if (port === 8883) {
      brokerUrl = `mqtts://${cleanHost}:${port}`;
    } else if (port === 8884) {
      brokerUrl = `wss://${cleanHost}:${port}/mqtt`;
    } else if (port === 8000) {
      brokerUrl = `ws://${cleanHost}:${port}/mqtt`;
    } else {
      brokerUrl = `wss://${cleanHost}:${port}/mqtt`;
    }

    console.log(`[Device ${uid}] Connecting to ${brokerUrl}...`);
    this.setBrokerStatus(uid, {
      online: false,
      status: 'connecting',
      error: null,
      broker: brokerLabel
    });

    let client;
    try {
      client = mqtt.connect(brokerUrl, {
        clientId: `worker_${uid}_${Math.random().toString(16).substr(2, 4)}`,
        username: device.mqtt_username || undefined,
        password: device.mqtt_password || undefined,
        connectTimeout: 5000,
        keepalive: 30,
        reconnectPeriod: 5000,
      });
    } catch (err) {
      console.error(`[Device ${uid}] Failed to initialize MQTT client:`, err.message);
      this.setBrokerStatus(uid, {
        online: false,
        status: 'offline',
        error: this.formatBrokerError(err),
        broker: brokerLabel
      });
      return;
    }

    this.mqttClients[uid] = client;
    this.deviceBuffers[uid] = {
      type: device.device_type,
      temps: [],
      hums: [],
      lastPower: null,
      lastSave: Date.now()
    };

    // Jika broker tidak merespons dalam 6 detik saat inisialisasi, tandai Offline
    this.connectTimers[uid] = setTimeout(() => {
      if (this.mqttClients[uid] === client && !client.connected) {
        const cur = this.brokerStatus[uid];
        if (cur && cur.status === 'connecting') {
          this.setBrokerStatus(uid, {
            online: false,
            status: 'offline',
            error: 'Koneksi ke broker timeout',
            broker: brokerLabel
          });
        }
      }
    }, 6000);

    client.on('connect', async () => {
      if (this.mqttClients[uid] !== client) return;
      this.clearConnectTimer(uid);
      console.log(`[Device ${uid}] CONNECTED! Waiting for messages...`);
      this.setBrokerStatus(uid, {
        online: true,
        status: 'online',
        error: null,
        broker: brokerLabel
      });

      const currentDevice = this.deviceInfo[uid] || device;
      const topicConfig = getTopicConfig(currentDevice);
      if (topicConfig) {
        const topics = Array.isArray(topicConfig.subscribe) ? topicConfig.subscribe : [topicConfig.subscribe];
        topics.forEach(t => client.subscribe(t));
        console.log(`[Device ${uid}] Subscribed to: ${topics.join(', ')}`);
      }

      // Terapkan target yang disimpan saat dashboard (mis. diubah ketika inkubator offline)
      // begitu perangkat tersambung kembali ke broker.
      try {
        const savedCmd = deviceSettings.toCommand(await deviceSettings.getSettings(currentDevice.id));
        if (savedCmd && topicConfig) {
          client.publish(topicConfig.publish, JSON.stringify(savedCmd));
          console.log(`[Device ${uid}] Saved targets pushed on connect: ${JSON.stringify(savedCmd)}`);
        }
      } catch (e) {
        console.error(`[Device ${uid}] Push saved targets error:`, e.message);
      }
    });

    client.on('message', async (topic, message) => {
      const rawMsg = message.toString();
      console.log(`[Device ${uid}] Received message on [${topic}]: ${rawMsg}`);

      try {
        const data = JSON.parse(rawMsg);
        const buffer = this.deviceBuffers[uid];
        const currentDevice = this.deviceInfo[uid] || device;
        if (!buffer) return;

        // Broadcast to Socket.IO clients via event bus
        eventBus.emit('device-data', {
          deviceId: uid,
          topic,
          data
        });

        // Jika pesan datang dari kamera (topik camera/... atau data status kamera)
        if (topic.includes('camera') || data.status === 'cam_online' || data.camera_mac || (currentDevice.camera_mac && topic.includes(currentDevice.camera_mac))) {
          await handleEspcam(currentDevice, data, buffer);
        } else {
          await handleIncubator(currentDevice, data, buffer);
        }
      } catch (e) {
        console.error(`[Device ${uid}] JSON Parse/Process Error:`, e.message);
      }
    });

    client.on('error', (err) => {
      if (this.mqttClients[uid] !== client) return;
      this.clearConnectTimer(uid);
      const reason = this.formatBrokerError(err);
      if (!err.message.includes('Not authorized')) {
        console.log(`[Device ${uid}] Connection Error: ${err.message}`);
      }
      this.setBrokerStatus(uid, {
        online: false,
        status: 'offline',
        error: reason,
        broker: brokerLabel
      });
    });

    client.on('offline', () => {
      if (this.mqttClients[uid] !== client) return;
      this.clearConnectTimer(uid);
      const cur = this.brokerStatus[uid];
      this.setBrokerStatus(uid, {
        online: false,
        status: 'offline',
        error: (cur && cur.error) || 'Broker tidak dapat dijangkau',
        broker: brokerLabel
      });
    });

    client.on('close', () => {
      if (this.mqttClients[uid] !== client) return;
      if (!client.connected) {
        const cur = this.brokerStatus[uid];
        if (!cur || cur.status !== 'connecting') {
          this.setBrokerStatus(uid, {
            online: false,
            status: 'offline',
            error: (cur && cur.error) || 'Koneksi broker terputus',
            broker: brokerLabel
          });
        }
      }
    });

    client.on('disconnect', () => {
      if (this.mqttClients[uid] !== client) return;
      this.clearConnectTimer(uid);
      this.setBrokerStatus(uid, {
        online: false,
        status: 'offline',
        error: 'Broker memutus koneksi',
        broker: brokerLabel
      });
    });
  }

  publish(deviceUid, payload, topicOverride = null) {
    const client = this.mqttClients[deviceUid];
    const device = this.deviceInfo[deviceUid];
    if (!client || !client.connected || !device) return false;

    const topicConfig = getTopicConfig(device);
    if (!topicConfig) return false;

    const targetTopic = topicOverride || topicConfig.publish;
    const msg = typeof payload === 'string' ? payload : JSON.stringify(payload);
    client.publish(targetTopic, msg);
    console.log(`[Device ${deviceUid}] Published to [${targetTopic}]: ${msg}`);
    return true;
  }

  requestCameraPing(deviceUid) {
    const device = this.deviceInfo[deviceUid];
    if (!device) return false;

    const pingPayload = JSON.stringify({
      action: 'ping',
      incubator_id: deviceUid,
      timestamp: Date.now()
    });

    if (device.camera_mac) {
      this.publish(deviceUid, pingPayload, `camera/${device.camera_mac}/con`);
    }
    this.publish(deviceUid, pingPayload, `incubator/${deviceUid}/con`);
    console.log(`[Device ${deviceUid}] Ping sent to camera (MAC: ${device.camera_mac || 'none'})`);
    return true;
  }

  gracefulShutdown() {
    console.log('[System] Shutting down MQTT clients...');
    for (const id in this.mqttClients) {
      if (this.mqttClients[id]) {
        this.mqttClients[id].end();
      }
    }
  }
}

module.exports = new DeviceManager();
