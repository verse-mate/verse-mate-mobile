const { withMainActivity } = require('@expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

function dropDeepLinkOnRestore(src) {
  return mergeContents({
    tag: 'drop-deep-link-on-restore',
    src,
    newSrc: '    if (savedInstanceState != null) intent.data = null',
    anchor: /super\.onCreate\(/,
    offset: 0,
    comment: '//',
  }).contents;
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
