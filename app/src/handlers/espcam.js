async function handleEspcam(device, data, buffer) {
  const logUid = device.device_uid || device.id;
  try {
    if (!buffer) return;

    buffer.lastSeen = Date.now();

    if (data.ip) {
      buffer.ip = data.ip;
    }

    if (data.status) {
      buffer.status = data.status;
    }

    if (data.flash !== undefined) {
      buffer.flash = data.flash;
    }

    // Jika kamera melaporkan event capture via MQTT
    if (data.status === 'captured') {
      // Foto sudah tercatat di tabel camera_captures (via upload HTTP).
      // Jangan tulis ke device_logs agar tidak mengotori riwayat suhu/kelembapan.
      console.log(`[Device ${logUid}] ESP32-CAM captured photo:`, data.filename || data.file_name || '');
    }
  } catch (err) {
    console.error(`[Device ${logUid}] handleEspcam error:`, err.message);
  }
}

module.exports = {
  handleEspcam
};
