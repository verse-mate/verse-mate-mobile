const { withInfoPlist } = require('@expo/config-plugins');

const DEV_LAUNCHER_BONJOUR_SERVICE = '_expo._tcp';
const DEV_LAUNCHER_DESCRIPTION_MARK = 'Expo Dev Launcher';

function removeDevLauncherLocalNetworkKeys(infoPlist) {
  const services = (infoPlist.NSBonjourServices ?? []).filter(
    (service) => service !== DEV_LAUNCHER_BONJOUR_SERVICE
  );
  if (services.length > 0) infoPlist.NSBonjourServices = services;
  else delete infoPlist.NSBonjourServices;
  if (String(infoPlist.NSLocalNetworkUsageDescription ?? '').includes(DEV_LAUNCHER_DESCRIPTION_MARK)) {
    delete infoPlist.NSLocalNetworkUsageDescription;
  }
  return infoPlist;
}

function withoutDevLauncherLocalNetworkKeys(config) {
  return withInfoPlist(config, (config) => {
    removeDevLauncherLocalNetworkKeys(config.modResults);
    return config;
  });
}

module.exports = withoutDevLauncherLocalNetworkKeys;
module.exports.removeDevLauncherLocalNetworkKeys = removeDevLauncherLocalNetworkKeys;
