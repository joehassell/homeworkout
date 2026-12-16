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

describe('iOS — UI tests are wired up and run on the newest iOS', () => {
  const root = path.join(__dirname, '..', '..');
  const pbx = fs.readFileSync(path.join(root, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj'), 'utf8');

  it('AppUITests is a UI-testing target that tests App', () => {
    assert(/productType = "com\.apple\.product-type\.bundle\.ui-testing"/.test(pbx), 'no UI-testing target');
    assert(/name = AppUITests;/.test(pbx), 'AppUITests target missing');
    assert(/TEST_TARGET_NAME = App;/.test(pbx), 'AppUITests must target App');
    const uiConfigs = pbx.split('PRODUCT_BUNDLE_IDENTIFIER = com.nomaen.homeworkout.uitests;').length - 1;
    const named = (pbx.match(/uitests;\s*PRODUCT_NAME = "\$\(TARGET_NAME\)";/g) || []).length;
    assert(uiConfigs === 2 && named === 2, 'AppUITests Debug and Release need PRODUCT_NAME, or the build makes "-Runner.app"');
  });

  it('every Swift file in ios/App/AppUITests is compiled into the target', () => {
    const dir = path.join(root, 'ios', 'App', 'AppUITests');
    const files = [];
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) walk(path.join(d, e.name));
        else if (e.name.endsWith('.swift')) files.push(e.name);
      }
    })(dir);
    assert(files.length >= 5, 'expected the UI test files');
    for (const f of files) {
      assert(pbx.includes(`/* ${f} in Sources */`), `${f} is not in a Sources build phase, so it never runs`);
    }
  });

  it('the shared App scheme runs AppUITests', () => {
    const scheme = fs.readFileSync(path.join(root, 'ios', 'App', 'App.xcodeproj', 'xcshareddata', 'xcschemes', 'App.xcscheme'), 'utf8');
    const testable = scheme.match(/<TestableReference[\s\S]*?<\/TestableReference>/);
    assert(testable, 'scheme has no testables');
    assert(testable[0].includes('BlueprintName = "AppUITests"'), 'AppUITests not in the scheme');
    assert(testable[0].includes('skipped = "NO"'), 'AppUITests is skipped in the scheme');
  });

  it('CI never pins an Xcode, iOS or iPhone version', () => {
    const wf = fs.readFileSync(path.join(root, '.github', 'workflows', 'ios.yml'), 'utf8')
      .split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
    for (const re of [/runs-on:\s*macos-\d/, /runs-on:\s*xcode-\d/, /Xcode_\d/, /iPhone \d/, /\bOS=\d/]) {
      assert(!re.test(wf), `ios.yml pins a version (${re}); the newest must be discovered`);
    }
    assert(wf.includes('scripts/ios-ui-test.sh'), 'ios.yml must run scripts/ios-ui-test.sh');
    assert(/schedule:/.test(wf), 'ios.yml needs a scheduled run to catch new iOS releases');
  });

  it('release.sh runs the launch gate before archiving', () => {
    const rel = fs.readFileSync(path.join(root, 'scripts', 'release.sh'), 'utf8');
    const body = rel.slice(rel.indexOf('cmd_release() {'));
    const gate = body.indexOf('launch_gate');
    assert(gate > 0, 'cmd_release does not call launch_gate');
    assert(gate < body.indexOf('archive_and_export'), 'launch_gate must run before archive_and_export');
  });
});
