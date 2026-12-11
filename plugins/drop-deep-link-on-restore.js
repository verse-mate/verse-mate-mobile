const { withMainActivity } = require('@expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

function merge(src, tag, newSrc, anchor) {
  return mergeContents({ tag, src, newSrc, anchor, offset: 0, comment: '//' }).contents;
}

function dropDeepLinkOnRestore(src) {
  let out = merge(
    src,
    'drop-deep-link-on-restore',
    '    if (savedInstanceState != null) intent.data = null',
    /super\.onCreate\(/
  );
  out = merge(
    out,
    'drop-deep-link-on-restore-import',
    'import android.content.Intent',
    /^import android\.os\.Bundle$/m
  );
  return merge(
    out,
    'drop-deep-link-on-restore-new-intent',
    [
      '  override fun onNewIntent(intent: Intent) {',
      '    setIntent(intent)',
      '    super.onNewIntent(intent)',
      '  }',
      '',
    ].join('\n'),
    /override fun getMainComponentName\(/
  );
}

function withDropDeepLinkOnRestore(config) {
  return withMainActivity(config, (config) => {
    if (config.modResults.language !== 'kt') {
      throw new Error('drop-deep-link-on-restore: MainActivity is not Kotlin');
    }
    config.modResults.contents = dropDeepLinkOnRestore(config.modResults.contents);
    return config;
  });
}

module.exports = withDropDeepLinkOnRestore;
module.exports.dropDeepLinkOnRestore = dropDeepLinkOnRestore;
