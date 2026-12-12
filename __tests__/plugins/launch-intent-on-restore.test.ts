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

function linesOf(src: string) {
  return src.split('\n');
}

function blockAfter(lines: string[], header: string) {
  const start = lines.indexOf(header);
  return lines.slice(start, lines.indexOf('  }', start) + 1);
}

describe('launch-intent-on-restore', () => {
  it('drops the old launch link and push before React reads them when Android restores the activity', () => {
    const lines = linesOf(launchIntentOnRestore(MAIN_ACTIVITY));
    const onCreate = blockAfter(lines, '  override fun onCreate(savedInstanceState: Bundle?) {');
    const guard = onCreate.findIndex((line) => line.includes('savedInstanceState != null'));
    const guarded = onCreate.slice(guard, onCreate.indexOf('    super.onCreate(null)')).join('\n');

    expect(guard).toBeGreaterThan(0);
    expect(guarded).toContain('intent.data = null');
    expect(guarded).toContain('intent.replaceExtras(');
  });

  it('keeps a link or push that arrives while the app restarts, and resends the push once React is ready', () => {
    const lines = linesOf(launchIntentOnRestore(MAIN_ACTIVITY));
    const onNewIntent = blockAfter(lines, '  override fun onNewIntent(intent: Intent) {');
    const superCall = onNewIntent.indexOf('    super.onNewIntent(intent)');
    const resend = onNewIntent.findIndex((line) =>
      line.includes('reactActivityDelegate.onNewIntent(intent)')
    );

    expect(onNewIntent[1]).toBe('    setIntent(intent)');
    expect(superCall).toBeGreaterThan(1);
    expect(resend).toBeGreaterThan(superCall);
  });

  it('adds each block once when prebuild runs again', () => {
    const once = launchIntentOnRestore(MAIN_ACTIVITY);
    expect(launchIntentOnRestore(once)).toBe(once);
  });

  it('fails the build when MainActivity has no super.onCreate call', () => {
    expect(() => launchIntentOnRestore('class MainActivity : ReactActivity()\n')).toThrow();
  });
});
