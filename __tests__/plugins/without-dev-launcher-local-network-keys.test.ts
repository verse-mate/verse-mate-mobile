const {
  removeDevLauncherLocalNetworkKeys,
} = require('../../plugins/without-dev-launcher-local-network-keys');

describe('removing the dev launcher local network keys from a non-development build', () => {
  it('drops the dev launcher Bonjour service and its usage description', () => {
    const plist = removeDevLauncherLocalNetworkKeys({
      NSBonjourServices: ['_expo._tcp'],
      NSLocalNetworkUsageDescription:
        'Expo Dev Launcher uses the local network to discover and connect to development servers running on your computer.',
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    });

    expect(plist).toEqual({ NSAppTransportSecurity: { NSAllowsLocalNetworking: true } });
  });

  it('keeps Bonjour services and a usage description the app declares itself', () => {
    const plist = removeDevLauncherLocalNetworkKeys({
      NSBonjourServices: ['_expo._tcp', '_versemate._tcp'],
      NSLocalNetworkUsageDescription: 'VerseMate finds nearby devices to share a reading plan.',
    });

    expect(plist).toEqual({
      NSBonjourServices: ['_versemate._tcp'],
      NSLocalNetworkUsageDescription: 'VerseMate finds nearby devices to share a reading plan.',
    });
  });
});
