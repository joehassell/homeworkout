// Static checks on the iOS shell config. iOS 27 terminates apps built with
// the iOS 27 SDK at launch unless they adopt the UIScene lifecycle (build 48
// crashed this way), so guard the pieces that make that work.

const fs = require('fs');
const path = require('path');

const iosApp = path.join(__dirname, '..', '..', 'ios', 'App', 'App');
const read = (f) => fs.readFileSync(path.join(iosApp, f), 'utf8');

describe('iOS — UIScene lifecycle (iOS 27 launch crash)', () => {
  it('Info.plist declares a scene manifest with SceneDelegate', () => {
    const plist = read('Info.plist');
    assert(plist.includes('<key>UIApplicationSceneManifest</key>'), 'UIApplicationSceneManifest missing');
    assert(plist.includes('<key>UIWindowSceneSessionRoleApplication</key>'), 'no application scene role');
    assert(plist.includes('$(PRODUCT_MODULE_NAME).SceneDelegate'), 'scene delegate class not set');
    assert(!plist.includes('<key>UIMainStoryboardFile</key>'), 'UIMainStoryboardFile should be replaced by the scene storyboard');
  });

  it('SceneDelegate exists, forwards to Capacitor and is in the App target', () => {
    const src = read('SceneDelegate.swift');
    assert(/class SceneDelegate\b[^{]*UIWindowSceneDelegate/.test(src), 'SceneDelegate must adopt UIWindowSceneDelegate');
    assert(src.includes('SceneDelegateProxy.shared'), 'SceneDelegate must forward to SceneDelegateProxy');
    const pbx = fs.readFileSync(path.join(iosApp, '..', 'App.xcodeproj', 'project.pbxproj'), 'utf8');
    assert(/SceneDelegate\.swift in Sources/.test(pbx), 'SceneDelegate.swift not in a Sources build phase');
  });

  it('Capacitor iOS is 8.5+ (SceneDelegateProxy)', () => {
    const pkg = fs.readFileSync(path.join(iosApp, '..', 'CapApp-SPM', 'Package.swift'), 'utf8');
    const m = pkg.match(/capacitor-swift-pm\.git", exact: "(\d+)\.(\d+)/);
    assert(m, 'capacitor-swift-pm version not found');
    const [maj, min] = [Number(m[1]), Number(m[2])];
    assert(maj > 8 || (maj === 8 && min >= 5), `capacitor-swift-pm ${m[1]}.${m[2]} lacks SceneDelegateProxy`);
  });
});
