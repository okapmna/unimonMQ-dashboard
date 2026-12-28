const pool = require('../config/db');
const { matchDeviceConfig } = require('./registry');
const deviceSettings = require('../services/deviceSettings');
const fertilityService = require('../services/fertility');
const batchPresets = require('../services/batchPresets');

const loaders = {
  incubator: async (device, userId = null) => {
    const deviceId = typeof device === 'object' ? device.id : device;

    // Target tersimpan (terakhir diatur dari dashboard, walau perangkat offline)
    const saved_targets = await deviceSettings.getSettings(deviceId);
    const batch_presets = await batchPresets.listPresetsForUser(
      userId,
      saved_targets ? saved_targets.batch_preset_id : null
    );

    const [logs] = await pool.query(
      "SELECT payload, created_at FROM device_logs WHERE device_id = ? AND JSON_EXTRACT(payload, '$.temp.avg') IS NOT NULL ORDER BY created_at DESC LIMIT 15",
      [deviceId]
    );

    const chart_labels = [];
    const chart_temp_avg = [];
    const chart_temp_high = [];
    const chart_temp_low = [];
    const chart_hum_avg = [];
    const chart_hum_high = [];
    const chart_hum_low = [];

    logs.forEach(row => {
      try {
        const data = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
        if (data && data.temp && data.temp.avg !== undefined) {
          chart_labels.push(row.created_at);
          chart_temp_avg.push(data.temp.avg);
          chart_temp_high.push(data.temp.high);
          chart_temp_low.push(data.temp.low);
          chart_hum_avg.push(data.hum.avg);
          chart_hum_high.push(data.hum.high);
          chart_hum_low.push(data.hum.low);
        }
      } catch (e) {}
    });

    // Ambil riwayat foto kamera dan hasil fertilitas untuk inkubator ini
    let camPhotos = [];
    try {
      const [photos] = await pool.query(
        `SELECT id, device_id, incubator_device_id, file_name, file_path, file_size,
                trigger_source, captured_at, fertility_status, fertility_result,
                fertility_annotated_path, fertility_error
         FROM camera_captures
         WHERE incubator_device_id = ? OR (incubator_device_id IS NULL AND device_id = ?)
         ORDER BY captured_at DESC
         LIMIT 20`,
        [deviceId, deviceId]
      );
      camPhotos = photos.map((photo) => {
        let fertility = null;
        if (photo.fertility_result) {
          try {
            fertility = typeof photo.fertility_result === 'string'
              ? JSON.parse(photo.fertility_result)
              : photo.fertility_result;
          } catch (e) {}
        }
        if (fertility && !fertility.annotated_path && photo.fertility_annotated_path) {
          fertility.annotated_path = photo.fertility_annotated_path;
        }
        if (!fertility && photo.fertility_status === 'processing') {
          fertility = { status: 'processing' };
        }
        if (!fertility && photo.fertility_status === 'failed') {
          fertility = { status: 'failed', error: photo.fertility_error || 'Analisis gagal' };
        }
        return { ...photo, fertility };
      });
    } catch (err) {
      console.error('[Loader incubator camera photos error]:', err.message);
    }

    return {
      saved_targets,
      batch_presets,
      chart_labels: chart_labels.reverse(),
      chart_temp_avg: chart_temp_avg.reverse(),
      chart_temp_high: chart_temp_high.reverse(),
      chart_temp_low: chart_temp_low.reverse(),
      chart_hum_avg: chart_hum_avg.reverse(),
      chart_hum_high: chart_hum_high.reverse(),
      chart_hum_low: chart_hum_low.reverse(),
      latestCamPhoto: camPhotos.length > 0 ? camPhotos[0] : null,
      recentCamPhotos: camPhotos,
      totalCamPhotos: camPhotos.length,
      fertility_enabled: fertilityService.isEnabled()
    };
  },
};

async function loadDeviceViewData(device, userId = null) {
  const config = matchDeviceConfig(device.device_type || 'esp32-inkubator');
  if (!config) return {};
  const loader = loaders[config.key];
  if (!loader) return {};
  return loader(device, userId);
}

module.exports = { loadDeviceViewData, loaders };
