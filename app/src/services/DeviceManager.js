const mqtt = require('mqtt');
const pool = require('../config/db');
const eventBus = require('./eventBus');
const { getTopicConfig } = require('../device-types/registry');
const deviceSettings = require('./deviceSettings');
const { handleIncubator } = require('../handlers/incubator');
const { handleEspcam } = require('../handlers/espcam');

class DeviceManager {
  constructor() {
    this.mqttClients = {};
    this.deviceBuffers = {};
    this.deviceInfo = {};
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
          if (this.mqttClients[uid]) this.mqttClients[uid].end();
          delete this.mqttClients[uid];
          delete this.deviceBuffers[uid];
          delete this.deviceInfo[uid];
        }
      }
    } catch (err) {
      console.error('[System] Sync Database Error:', err.message);
    }
  }

  connectDevice(device) {
    const uid = device.device_uid;
    const port = parseInt(device.broker_port, 10) || 1883;
    let brokerUrl;
    if (port === 1883) {
      brokerUrl = `mqtt://${device.broker_host}:${port}`;
    } else if (port === 8883) {
      brokerUrl = `mqtts://${device.broker_host}:${port}`;
    } else if (port === 8884) {
      brokerUrl = `wss://${device.broker_host}:${port}/mqtt`;
    } else if (port === 8000) {
      brokerUrl = `ws://${device.broker_host}:${port}/mqtt`;
    } else {
      brokerUrl = `wss://${device.broker_host}:${port}/mqtt`;
    }

    console.log(`[Device ${uid}] Connecting to ${brokerUrl}...`);

    const client = mqtt.connect(brokerUrl, {
      clientId: `worker_${uid}_${Math.random().toString(16).substr(2, 4)}`,
      username: device.mqtt_username || undefined,
      password: device.mqtt_password || undefined,
      reconnectPeriod: 5000,
    });

    this.mqttClients[uid] = client;
    this.deviceInfo[uid] = device;
    this.deviceBuffers[uid] = {
      type: device.device_type,
      temps: [],
      hums: [],
      lastPower: null,
      lastSave: Date.now()
    };

    client.on('connect', async () => {
      console.log(`[Device ${uid}] CONNECTED! Waiting for messages...`);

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
      if (!err.message.includes('Not authorized')) {
        console.log(`[Device ${uid}] Connection Error: ${err.message}`);
      }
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
