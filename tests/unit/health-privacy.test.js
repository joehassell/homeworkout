// Health information must not reach iCloud (App Review guideline 5.1.3(ii)),
// HealthKit must ask only for what the app reads, and the privacy documents
// must match.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

describe('Health privacy — profile stays out of iCloud', () => {
  it('saveAppSettings keeps weight and profile out of the synced key', () => {
    localStorage.clear();
    App.state.userWeightKg = 81;
    App.state.userProfile = { ...window.capability.DEFAULT_PROFILE, age_band: '40-54', pregnancy_safe_only: true };
    App.settings.saveAppSettings();
    const synced = JSON.parse(localStorage.getItem('wk_settings'));
    assert(!('weightKg' in synced), 'weightKg must not be in wk_settings');
    assert(!('userProfile' in synced), 'userProfile must not be in wk_settings');
    const local = JSON.parse(localStorage.getItem('wk_profile'));
    assertEqual(local.weightKg, 81, 'weight not saved locally');
    assertEqual(local.userProfile.age_band, '40-54', 'profile not saved locally');
  });

  it('round-trips weight and profile through wk_profile', () => {
    App.state.userWeightKg = 70;
    App.state.userProfile = { ...window.capability.DEFAULT_PROFILE };
    App.settings.loadAppSettings();
    assertEqual(App.state.userWeightKg, 81, 'weight not restored');
    assertEqual(App.state.userProfile.age_band, '40-54', 'profile not restored');
  });

  it('moves health fields out of wk_settings written by older builds', () => {
    localStorage.clear();
    localStorage.setItem('wk_settings', JSON.stringify({
      soundEnabled: false, weightKg: 64, userProfile: { age_band: '55-69' },
    }));
    App.settings.loadAppSettings();
    assertEqual(App.state.userWeightKg, 64, 'legacy weight not applied');
    assertEqual(App.state.userProfile.age_band, '55-69', 'legacy profile not applied');
    const synced = JSON.parse(localStorage.getItem('wk_settings'));
    assert(!('weightKg' in synced) && !('userProfile' in synced), 'legacy health fields left in wk_settings');
    assertEqual(synced.soundEnabled, false, 'other settings lost in migration');
    assertEqual(JSON.parse(localStorage.getItem('wk_profile')).weightKg, 64, 'legacy weight not moved to wk_profile');
  });

  it('a local profile wins over health fields arriving in an old synced copy', () => {
    localStorage.clear();
    localStorage.setItem('wk_profile', JSON.stringify({ weightKg: 90, userProfile: { age_band: '18-39' } }));
    localStorage.setItem('wk_settings', JSON.stringify({ weightKg: 50, userProfile: { age_band: '70+' } }));
    App.settings.loadAppSettings();
    assertEqual(App.state.userWeightKg, 90, 'synced copy overrode local weight');
    assertEqual(JSON.parse(localStorage.getItem('wk_profile')).weightKg, 90, 'local profile overwritten');
  });

  it('the profile key is not in the iCloud sync list', () => {
    const src = read('js', 'app', 'watch.js');
    const keys = src.match(/const SYNC_KEYS = \[([\s\S]*?)\]/)[1];
    assert(!keys.includes('wk_profile'), 'wk_profile must not sync');
  });
});

describe('Health privacy — HealthKit and privacy documents', () => {
  it('the phone reads only body mass and date of birth', () => {
    const src = read('ios', 'App', 'App', 'Plugins', 'HealthKitPlugin.swift');
    const reads = src.match(/let readTypes: Set<HKObjectType> = \[([\s\S]*?)\]/)[1];
    assert(reads.includes('.bodyMass') && reads.includes('.dateOfBirth'), 'missing a read type the app uses');
    assert(!/heartRate|workoutType|activeEnergyBurned/.test(reads), 'reads a type the phone does not use');
  });

  it('the Health usage string mentions date of birth', () => {
    const plist = read('ios', 'App', 'App', 'Info.plist');
    const m = plist.match(/<key>NSHealthShareUsageDescription<\/key>\s*<string>([^<]*)</);
    assert(m && /date of birth/.test(m[1]), 'NSHealthShareUsageDescription must mention date of birth');
  });

  it('the app has a privacy manifest in its resources', () => {
    const manifest = read('ios', 'App', 'App', 'PrivacyInfo.xcprivacy');
    assert(/<key>NSPrivacyTracking<\/key>\s*<false\/>/.test(manifest), 'NSPrivacyTracking must be false');
    const pbx = read('ios', 'App', 'App.xcodeproj', 'project.pbxproj');
    assert(/PrivacyInfo\.xcprivacy in Resources \*\/,/.test(pbx), 'PrivacyInfo.xcprivacy not in a Resources phase');
  });

  it('the privacy policy covers iCloud sync and Health date of birth', () => {
    const html = read('privacy.html');
    assert(/iCloud/.test(html), 'policy must describe iCloud sync');
    assert(/date of birth/.test(html), 'policy must list date of birth');
    assert(!/does not communicate with any server/.test(html), 'policy still claims no server use');
  });
});
