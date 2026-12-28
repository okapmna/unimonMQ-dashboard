const pool = require('../config/db');
const deviceSettings = require('../services/deviceSettings');
const notificationService = require('../services/notificationService');

async function checkSensorAlerts(device, data) {
  try {
    const devName = device.name || device.device_uid;
    const link = `/device/${device.device_uid}`;

    if (data.sensor_ok === false) {
      await notificationService.notifyDeviceUsers(device.id, {
        type: 'alert',
        title: `Sensor Bermasalah — ${devName}`,
        message: 'Sensor suhu/kelembapan inkubator melaporkan gangguan.',
        link,
        dedupeKey: `sensor-err:${device.id}`,
        cooldownMs: 15 * 60 * 1000
      });
      return;
    }

    const temp = data.temperature !== undefined ? parseFloat(data.temperature) : NaN;
    const hum = data.humidity !== undefined ? parseFloat(data.humidity) : NaN;
    if (Number.isNaN(temp) && Number.isNaN(hum)) return;

    const settings = await deviceSettings.getSettings(device.id);
    const targetTemp = (settings && settings.target_temp !== null) ? parseFloat(settings.target_temp) : 37.5;
    const targetHum = (settings && settings.target_hum !== null) ? parseFloat(settings.target_hum) : 55;

    if (!Number.isNaN(temp) && Math.abs(temp - targetTemp) >= 1.5) {
      const high = temp > targetTemp;
      await notificationService.notifyDeviceUsers(device.id, {
        type: 'alert',
        title: `Suhu ${high ? 'Terlalu Tinggi' : 'Terlalu Rendah'} — ${devName}`,
        message: `Suhu saat ini ${temp.toFixed(1)}°C (target ${targetTemp.toFixed(1)}°C).`,
        link,
        dedupeKey: `temp-alert:${device.id}:${high ? 'high' : 'low'}`,
        cooldownMs: 15 * 60 * 1000
      });
    }

    if (!Number.isNaN(hum) && Math.abs(hum - targetHum) >= 12) {
      const high = hum > targetHum;
      await notificationService.notifyDeviceUsers(device.id, {
        type: 'warning',
        title: `Kelembapan ${high ? 'Terlalu Tinggi' : 'Terlalu Rendah'} — ${devName}`,
        message: `Kelembapan saat ini ${Math.round(hum)}% (target ${Math.round(targetHum)}%).`,
        link,
        dedupeKey: `hum-alert:${device.id}:${high ? 'high' : 'low'}`,
        cooldownMs: 15 * 60 * 1000
      });
    }
  } catch (err) {
    console.error('[incubator alert check]', err.message);
  }
}

async function handleIncubator(device, data, buffer) {
  const logUid = device.device_uid || device.id;

  if (buffer.lastTemp === undefined) {
    buffer.lastTemp = parseFloat(data.temperature) || 0;
  }
  if (buffer.lastHum === undefined) {
    buffer.lastHum = parseFloat(data.humidity) || 0;
  }

  let hasData = false;

  if (data.temperature !== undefined) {
    buffer.temps.push(parseFloat(data.temperature));
    hasData = true;
  }

  if (data.humidity !== undefined) {
    buffer.hums.push(parseFloat(data.humidity));
    hasData = true;
  }

  if (!hasData) {
    // Heartbeat dari perangkat (sensor bermasalah / status online): bukan error
    if (data.sensor_ok === false) {
      checkSensorAlerts(device, data);
      return;
    }
    if (data.status === 'online') return;
    console.log(`[Device ${logUid}] Warning: Received data but 'temperature' or 'humidity' keys are missing!`);
    return;
  }

  checkSensorAlerts(device, data);

  console.log(`[Device ${logUid}] Sample added. Total samples: ${buffer.temps.length}`);

  const now = Date.now();
  if (now - buffer.lastSave < 300000) return;

  const getStats = (arr) => {
    if (arr.length === 0) return { avg: 0, median: 0, high: 0, low: 0 };
    const sorted = [...arr].sort((a, b) => a - b);
    const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
    const median = sorted[Math.floor(sorted.length / 2)];
    return {
      avg: parseFloat(avg.toFixed(2)),
      median: parseFloat(median.toFixed(2)),
      high: parseFloat(sorted[sorted.length - 1].toFixed(2)),
      low: parseFloat(sorted[0].toFixed(2))
    };
  };

  const tempStats = getStats(buffer.temps);
  const humStats = getStats(buffer.hums);

  const tempDiff = Math.abs(tempStats.avg - buffer.lastTemp);
  const humDiff = Math.abs(humStats.avg - buffer.lastHum);
  const drastic = tempDiff >= 1 || humDiff >= 10;

  // Simpan ringkasan tiap 5 menit. Penanda 'drastic_change' dipertahankan agar
  // lonjakan bisa dibedakan dari data rutin, tapi data stabil tetap tersimpan
  // sebagai sejarah grafik.
  const summary = {
    temp: tempStats,
    hum: humStats,
    samples: buffer.temps.length,
    reason: drastic ? 'drastic_change' : 'interval_5min'
  };

  await pool.query('INSERT INTO device_logs (device_id, payload) VALUES (?, ?)',
    [device.id, JSON.stringify(summary)]);

  console.log(`[Device ${logUid}] LOG SAVED (${summary.reason}):`, JSON.stringify(summary));

  buffer.lastTemp = tempStats.avg;
  buffer.lastHum = humStats.avg;
  buffer.temps = [];
  buffer.hums = [];
  buffer.lastSave = now;
}

module.exports = {
  handleIncubator
};
