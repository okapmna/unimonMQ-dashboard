const registry = {
  incubator: {
    match: (deviceType) => typeof deviceType === 'string' && deviceType.includes('inkubator'),
    key: 'incubator',
    views: {
      main: {
        template: 'iot-dashboard/incubator32/incubator',
        body_class: 'p-6 md:p-12 min-h-screen flex flex-col font-sans text-gray-800',
      },
      servo: {
        template: 'iot-dashboard/incubator32/servo',
        body_class: 'p-6 md:p-12 min-h-screen flex flex-col font-sans text-gray-800',
      },
    },
    topics: {
      subscribe: (device) => {
        const uid = (device && typeof device === 'object') ? (device.device_uid || device.device_id) : device;
        const mac = (device && typeof device === 'object') ? (device.camera_mac || device.mac_address) : null;
        const list = [
          `incubator/${uid}/data`,
          `incubator/${uid}/camera/data`
        ];
        if (mac) {
          list.push(`camera/${mac}/data`);
          list.push(`camera/${mac}/status`);
        }
        return list;
      },
      publish: (device) => {
        const uid = (device && typeof device === 'object') ? (device.device_uid || device.device_id) : device;
        return `incubator/${uid}/con`;
      },
    },
    dashboard: {
      link: (deviceUid) => `/device/${deviceUid}`,
      icon: '<svg xmlns="http://www.w3.org/2000/svg" class="h-8 w-8 text-accent-brown" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9a4 4 0 0 0-2 7.5M12 3v2M6.6 18.4l-1.4 1.4M18.8 4.2l-1.4 1.4M2 12h2M20 12h2M6.6 5.6l-1.4-1.4M18.8 19.8l-1.4-1.4"/></svg>',
      badge_color: 'bg-[#FFF8EC] text-accent-brown border border-accent-brown/20',
    },
    defaultName: 'Inkubator',
    hasChart: true,
    filterType: 'inkubator',
  },
};

function matchDeviceConfig(deviceType) {
  for (const config of Object.values(registry)) {
    if (config.match(deviceType)) return config;
  }
  return null;
}

function getTopicConfig(device) {
  const config = matchDeviceConfig(device.device_type || 'esp32-inkubator');
  if (!config) return null;
  return {
    subscribe: config.topics.subscribe(device),
    publish: config.topics.publish(device),
  };
}

function getDashboardConfig(device) {
  const config = matchDeviceConfig(device.device_type || 'esp32-inkubator');
  if (!config) return null;
  const uid = device.device_uid || device.device_id;
  return {
    link: config.dashboard.link(uid),
    icon: config.dashboard.icon,
    badge_color: config.dashboard.badge_color,
  };
}

function getDeviceTypesForFilter() {
  return Object.values(registry).map(c => ({
    type: c.filterType,
    label: c.defaultName,
  }));
}

function getDeviceTypeOptions() {
  return [{
    value: 'esp32-inkubator',
    label: 'Pengendali Inkubator (esp32-inkubator)',
  }];
}

module.exports = {
  registry,
  matchDeviceConfig,
  getTopicConfig,
  getDashboardConfig,
  getDeviceTypesForFilter,
  getDeviceTypeOptions,
};
