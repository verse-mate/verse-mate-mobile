const { launchIntentOnRestore } = require('../../plugins/launch-intent-on-restore');

const MAIN_ACTIVITY = `package org.versemate.app

import android.os.Build
import android.os.Bundle

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    SplashScreenManager.registerOnActivity(this)
    super.onCreate(null)
  }

  override fun getMainComponentName(): String = "main"
}
`;

describe('launch-intent-on-restore', () => {
  it('clears the launch link before React reads it when Android restores the activity', () => {
    const lines = launchIntentOnRestore(MAIN_ACTIVITY).split('\n');
    const guard = lines.indexOf('    if (savedInstanceState != null) intent.data = null');

    expect(guard).toBeGreaterThan(
      lines.indexOf('  override fun onCreate(savedInstanceState: Bundle?) {')
    );
    expect(guard).toBeLessThan(lines.indexOf('    super.onCreate(null)'));
  });

  it('keeps a link that arrives while the app restarts as the one React reads', () => {
    const lines = launchIntentOnRestore(MAIN_ACTIVITY).split('\n');
    const override = lines.indexOf('  override fun onNewIntent(intent: Intent) {');

    expect(lines).toContain('import android.content.Intent');
    expect(lines[override + 1]).toBe('    setIntent(intent)');
    expect(lines[override + 2]).toBe('    super.onNewIntent(intent)');
  });

  it('hands a notification tap that arrives while React starts to the activity once React is ready', () => {
    const src = launchIntentOnRestore(MAIN_ACTIVITY);
    const lines = src.split('\n');
    const override = lines.indexOf('  override fun onNewIntent(intent: Intent) {');
    const body = lines.slice(override, lines.indexOf('  }', override) + 1).join('\n');

    expect(lines).toContain('import com.facebook.react.ReactInstanceEventListener');
    expect(body).toContain('intent.data == null && intent.extras != null');
    expect(body).toContain('host.currentReactContext == null');
    expect(body).toContain('host.addReactInstanceEventListener(');
    expect(src).toContain('reactActivityDelegate.onNewIntent(intent)');
  });

  it('adds each block once when prebuild runs again', () => {
    const once = launchIntentOnRestore(MAIN_ACTIVITY);
    expect(launchIntentOnRestore(once)).toBe(once);
  });

  it('fails the build when MainActivity has no super.onCreate call', () => {
    expect(() => launchIntentOnRestore('class MainActivity : ReactActivity()\n')).toThrow();
  });
});
