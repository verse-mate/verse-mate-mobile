/**
 * Expo config plugin: the iPhone and iPad launch screen takes the page colour.
 *
 * The launch screen has no picture (`ios.image: null` under expo-splash-screen in app.config.js):
 * it is a plain page that the app then draws the wordmark onto (components/launch/
 * LaunchAnimation.tsx). Without a picture, expo-splash-screen leaves the launch screen on the
 * system background colour, which is pure black in dark mode, and ignores `backgroundColor`. The
 * page is #121212, so the launch screen would be visibly darker than the app that follows it.
 *
 * expo-splash-screen still writes the colour into the asset catalogue, as the named colour
 * `SplashScreenBackground` (light and dark). This plugin points the launch screen at it, and
 * removes what expo-splash-screen leaves behind of the picture it no longer has.
 *
 * It runs after the native project has been written. If the launch screen file is not there, or
 * no longer reads as expected (a future SDK), it changes nothing rather than fail the build.
 */
const fs = require('node:fs');
const path = require('node:path');
const { withFinalizedMod } = require('expo/config-plugins');

const SYSTEM_BACKGROUND = '<color key="backgroundColor" systemColor="systemBackgroundColor"/>';
const PAGE_COLOUR = '<color key="backgroundColor" name="SplashScreenBackground"/>';
/** What Xcode shows for the named colour before it reads the asset catalogue: white */
const NAMED_COLOUR = `<namedColor name="SplashScreenBackground">
            <color alpha="1.000" blue="1.00000000000000" green="1.00000000000000" red="1.00000000000000" customColorSpace="sRGB" colorSpace="custom"/>
        </namedColor>`;

function withPageColour(storyboard) {
  if (!storyboard.includes(SYSTEM_BACKGROUND)) return storyboard;
  let next = storyboard.replace(SYSTEM_BACKGROUND, PAGE_COLOUR);
  if (!next.includes('<namedColor name="SplashScreenBackground">')) {
    next = next.replace('</resources>', `    ${NAMED_COLOUR}\n    </resources>`);
  }
  // The picture is gone; so are the rules that placed it and its entry in the resources
  if (!next.includes('<imageView')) {
    next = next
      .replace(/^\s*<constraint firstItem="EXPO-SplashScreen"[^\n]*\n/gm, '')
      .replace(/^\s*<image name="SplashScreenLogo"[^\n]*\n/gm, '');
  }
  return next;
}

module.exports = function launchScreenPageColour(config) {
  return withFinalizedMod(config, [
    'ios',
    (config) => {
      const { platformProjectRoot, projectName } = config.modRequest;
      const file = path.join(platformProjectRoot, projectName ?? '', 'SplashScreen.storyboard');
      if (!fs.existsSync(file)) return config;
      const before = fs.readFileSync(file, 'utf8');
      const after = withPageColour(before);
      if (after !== before) fs.writeFileSync(file, after);
      return config;
    },
  ]);
};

module.exports.withPageColour = withPageColour;
