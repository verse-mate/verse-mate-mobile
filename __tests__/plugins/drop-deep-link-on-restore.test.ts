const { dropDeepLinkOnRestore } = require('../../plugins/drop-deep-link-on-restore');

const MAIN_ACTIVITY = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    SplashScreenManager.registerOnActivity(this)
    super.onCreate(null)
  }
}
`;

describe('drop-deep-link-on-restore', () => {
  it('clears the launch link before React reads it when Android restores the activity', () => {
    const lines = dropDeepLinkOnRestore(MAIN_ACTIVITY).split('\n');
    const guard = lines.indexOf('    if (savedInstanceState != null) intent.data = null');
    const superCall = lines.indexOf('    super.onCreate(null)');

    expect(guard).toBeGreaterThan(
      lines.indexOf('  override fun onCreate(savedInstanceState: Bundle?) {')
    );
    expect(guard).toBeLessThan(superCall);
  });

  it('adds the guard once when prebuild runs again', () => {
    const once = dropDeepLinkOnRestore(MAIN_ACTIVITY);
    expect(dropDeepLinkOnRestore(once)).toBe(once);
  });

  it('fails the build when MainActivity has no super.onCreate call', () => {
    expect(() => dropDeepLinkOnRestore('class MainActivity : ReactActivity()\n')).toThrow();
  });
});
