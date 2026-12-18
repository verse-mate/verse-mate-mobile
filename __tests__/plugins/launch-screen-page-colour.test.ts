const { withPageColour } = require('../../plugins/launch-screen-page-colour');

/** The launch screen expo-splash-screen writes when the config has no picture (`image: null`) */
const WITHOUT_PICTURE = `<document type="com.apple.InterfaceBuilder3.CocoaTouch.Storyboard.XIB">
    <scenes>
        <scene sceneID="EXPO-SCENE-1">
            <objects>
                <viewController storyboardIdentifier="SplashScreenViewController" id="EXPO-VIEWCONTROLLER-1">
                    <view key="view" id="EXPO-ContainerView" userLabel="ContainerView">
                        <subviews/>
                        <viewLayoutGuide key="safeArea" id="Rmq-lb-GrQ"/>
                        <constraints>
                            <constraint firstItem="EXPO-SplashScreen" firstAttribute="centerY" secondItem="EXPO-ContainerView" secondAttribute="centerY" id="a"/>
                            <constraint firstItem="EXPO-SplashScreen" firstAttribute="centerX" secondItem="EXPO-ContainerView" secondAttribute="centerX" id="b"/>
                        </constraints>
                        <color key="backgroundColor" systemColor="systemBackgroundColor"/>
                    </view>
                </viewController>
            </objects>
        </scene>
    </scenes>
    <resources>
        <image name="SplashScreenLogo" width="100" height="90.333335876464844"/>
        <systemColor name="systemBackgroundColor">
            <color white="1" alpha="1" colorSpace="custom" customColorSpace="genericGamma22GrayColorSpace"/>
        </systemColor>
    </resources>
</document>`;

/** The launch screen with a picture: expo-splash-screen already gives it the page colour */
const WITH_PICTURE = `<document>
    <view key="view" id="EXPO-ContainerView">
        <subviews>
            <imageView id="EXPO-SplashScreen" image="SplashScreenLogo"/>
        </subviews>
        <constraints>
            <constraint firstItem="EXPO-SplashScreen" firstAttribute="centerX" secondItem="EXPO-ContainerView" secondAttribute="centerX" id="b"/>
        </constraints>
        <color key="backgroundColor" name="SplashScreenBackground"/>
    </view>
    <resources>
        <image name="SplashScreenLogo" width="220" height="60"/>
        <namedColor name="SplashScreenBackground">
            <color alpha="1.000" blue="1.00000000000000" green="1.00000000000000" red="1.00000000000000" customColorSpace="sRGB" colorSpace="custom"/>
        </namedColor>
    </resources>
</document>`;

describe('launch-screen-page-colour plugin', () => {
  it('gives a picture-free launch screen the page colour in place of the system background', () => {
    const result = withPageColour(WITHOUT_PICTURE);

    expect(result).toContain('<color key="backgroundColor" name="SplashScreenBackground"/>');
    expect(result).not.toContain('<color key="backgroundColor" systemColor');
    expect(result.match(/<namedColor name="SplashScreenBackground">/g)).toHaveLength(1);
  });

  it('removes what is left of the picture: its placement rules and its resource', () => {
    const result = withPageColour(WITHOUT_PICTURE);

    expect(result).not.toContain('EXPO-SplashScreen"');
    expect(result).not.toContain('SplashScreenLogo');
    expect(result).toContain('<constraints>');
  });

  it('leaves a launch screen that has a picture as it is', () => {
    expect(withPageColour(WITH_PICTURE)).toBe(WITH_PICTURE);
  });

  it('changes nothing the second time it runs', () => {
    const once = withPageColour(WITHOUT_PICTURE);

    expect(withPageColour(once)).toBe(once);
  });

  it('is listed in the app config, and the iPhone launch screen has no picture', () => {
    const { plugins } = require('../../app.config.js').expo;
    const splash = plugins.find(
      (plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen'
    );

    expect(plugins).toContain('./plugins/launch-screen-page-colour.js');
    expect(splash[1].ios.image).toBeNull();
    expect(splash[1].ios.dark.image).toBeNull();
    expect(splash[1].ios.dark.backgroundColor).toBe('#121212');
  });
});
