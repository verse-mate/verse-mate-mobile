const { withMainActivity } = require('@expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

function merge(src, tag, newSrc, anchor) {
  return mergeContents({ tag, src, newSrc, anchor, offset: 0, comment: '//' }).contents;
}

function launchIntentOnRestore(src) {
  let out = merge(
    src,
    'launch-intent-on-restore',
    [
      '    if (savedInstanceState != null) {',
      '      intent.data = null',
      '      intent.replaceExtras(null as Bundle?)',
      '    }',
    ].join('\n'),
    /super\.onCreate\(/
  );
  out = merge(
    out,
    'launch-intent-on-restore-imports',
    [
      'import android.content.Intent',
      'import com.facebook.react.ReactApplication',
      'import com.facebook.react.ReactInstanceEventListener',
      'import com.facebook.react.bridge.ReactContext',
    ].join('\n'),
    /^import android\.os\.Bundle$/m
  );
  return merge(
    out,
    'launch-intent-on-restore-new-intent',
    [
      '  override fun onNewIntent(intent: Intent) {',
      '    setIntent(intent)',
      '    super.onNewIntent(intent)',
      '    val host = (application as ReactApplication).reactHost ?: return',
      '    if (intent.hasExtra("google.message_id") && host.currentReactContext == null) {',
      '      host.addReactInstanceEventListener(object : ReactInstanceEventListener {',
      '        override fun onReactContextInitialized(context: ReactContext) {',
      '          host.removeReactInstanceEventListener(this)',
      '          if (!isFinishing && !isDestroyed) reactActivityDelegate.onNewIntent(intent)',
      '        }',
      '      })',
      '    }',
      '  }',
      '',
    ].join('\n'),
    /override fun getMainComponentName\(/
  );
}

function withLaunchIntentOnRestore(config) {
  return withMainActivity(config, (config) => {
    if (config.modResults.language !== 'kt') {
      throw new Error('launch-intent-on-restore: MainActivity is not Kotlin');
    }
    config.modResults.contents = launchIntentOnRestore(config.modResults.contents);
    return config;
  });
}

module.exports = withLaunchIntentOnRestore;
module.exports.launchIntentOnRestore = launchIntentOnRestore;
