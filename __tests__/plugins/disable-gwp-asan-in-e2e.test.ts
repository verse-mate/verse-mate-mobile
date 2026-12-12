import path from 'node:path';

const projectRoot = path.resolve(__dirname, '../..');

function setEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

async function androidApplicationFor(appEnv: string) {
  const previous = {
    APP_ENV: process.env.APP_ENV,
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
  };
  setEnv('APP_ENV', appEnv);
  setEnv('EXPO_PUBLIC_API_URL', 'https://api.versemate.org');
  try {
    let application: Record<string, string> = {};
    await jest.isolateModulesAsync(async () => {
      const { getPrebuildConfigAsync } = require('@expo/prebuild-config');
      const { compileModsAsync } = require('@expo/config-plugins');
      const { exp } = await getPrebuildConfigAsync(projectRoot, { platforms: ['android'] });
      const compiled = await compileModsAsync(exp, {
        projectRoot,
        platforms: ['android'],
        introspect: true,
        assertMissingModProviders: false,
      });
      application =
        compiled._internal?.modResults?.android?.manifest?.manifest?.application?.[0]?.$ ?? {};
    });
    return application;
  } finally {
    setEnv('APP_ENV', previous.APP_ENV);
    setEnv('EXPO_PUBLIC_API_URL', previous.EXPO_PUBLIC_API_URL);
  }
}

describe('GWP-ASan in the Android manifest', () => {
  jest.setTimeout(60000);

  it('is off in an e2e-test build, where sampled launches crash Hermes on x86_64 emulators', async () => {
    const application = await androidApplicationFor('e2e-test');

    expect(application['android:gwpAsanMode']).toBe('never');
  });

  it.each(['preview', 'production'])('keeps the platform default in a %s build', async (appEnv) => {
    const application = await androidApplicationFor(appEnv);

    expect(application['android:name']).toEqual(expect.any(String));
    expect(application['android:gwpAsanMode']).toBeUndefined();
  });
});
