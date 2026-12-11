import path from 'node:path';

const projectRoot = path.resolve(__dirname, '../..');

const EAS_PROFILE_API_URL: Record<string, string> = {
  development: 'http://localhost:4000',
  'e2e-test': 'https://api.versemate.org',
  preview: 'https://api.versemate.org',
  production: 'https://api.versemate.org',
};

function setEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

async function iosInfoPlistFor(appEnv: string | undefined) {
  const previous = {
    APP_ENV: process.env.APP_ENV,
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
  };
  setEnv('APP_ENV', appEnv);
  setEnv('EXPO_PUBLIC_API_URL', appEnv ? EAS_PROFILE_API_URL[appEnv] : 'http://localhost:4000');
  try {
    let infoPlist: Record<string, unknown> = {};
    await jest.isolateModulesAsync(async () => {
      const { getPrebuildConfigAsync } = require('@expo/prebuild-config');
      const { compileModsAsync } = require('@expo/config-plugins');
      const { exp } = await getPrebuildConfigAsync(projectRoot, { platforms: ['ios'] });
      const compiled = await compileModsAsync(exp, {
        projectRoot,
        platforms: ['ios'],
        introspect: true,
        assertMissingModProviders: false,
      });
      infoPlist = compiled._internal?.modResults?.ios?.infoPlist ?? {};
    });
    return infoPlist;
  } finally {
    setEnv('APP_ENV', previous.APP_ENV);
    setEnv('EXPO_PUBLIC_API_URL', previous.EXPO_PUBLIC_API_URL);
  }
}

describe('the dev launcher local network keys in the iOS Info.plist', () => {
  jest.setTimeout(60000);

  it.each(['preview', 'production', 'e2e-test'])(
    'are left out of a %s build, which never runs the dev launcher',
    async (appEnv) => {
      const infoPlist = await iosInfoPlistFor(appEnv);

      expect(infoPlist.NSBonjourServices).toBeUndefined();
      expect(infoPlist.NSLocalNetworkUsageDescription).toBeUndefined();
      expect(infoPlist.NSAppTransportSecurity).toMatchObject({ NSAllowsLocalNetworking: true });
    }
  );

  it.each([
    ['development', 'development'],
    ['a local build with no APP_ENV', undefined],
  ])('stay in %s, where the dev client finds the dev server', async (_label, appEnv) => {
    const infoPlist = await iosInfoPlistFor(appEnv);

    expect(infoPlist.NSBonjourServices).toEqual(expect.arrayContaining(['_expo._tcp']));
    expect(infoPlist.NSLocalNetworkUsageDescription).toEqual(expect.any(String));
  });
});
