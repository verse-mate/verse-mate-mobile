import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const modulesDir = join(__dirname, '..', '..', 'modules');
const androidBuilds = readdirSync(modulesDir)
  .map((name) => ({ name, path: join(modulesDir, name, 'android', 'build.gradle') }))
  .filter(({ path }) => existsSync(path));

describe('local Expo modules on Android', () => {
  it('has modules to check', () => {
    expect(androidBuilds.length).toBeGreaterThan(0);
  });

  it.each(androidBuilds)(
    '$name builds with the expo module plugin in v2 mode, so its definition() calls are compiled rather than reaching Kotlin reified stubs at runtime',
    ({ path }) => {
      const gradle = readFileSync(path, 'utf8');
      expect(gradle).toMatch(/id\s+['"]expo-module-gradle-plugin['"]/);
      expect(gradle).toMatch(/expoModule\s*\{[^}]*\bv2\s+true/);
      expect(gradle).not.toMatch(/applyKotlinExpoModulesCorePlugin|kotlin-android/);
    }
  );
});
