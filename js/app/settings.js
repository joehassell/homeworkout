// Theme, font, app settings, backup, units and profile.
// Private to this file except the names exported as App.settings at the
// bottom. Shared mutable state lives on App.state.
(function () {
const THEMES = ['dark','midnight','forest','hc','light'];
const FONT_STEPS = [0.875, 1.0, 1.125, 1.25, 1.5];
App.state.currentTheme = 'dark';
App.state.currentFontIdx = 1; // 1.0×

function applyTheme(name) {
  if (!THEMES.includes(name)) name = 'dark';
  App.state.currentTheme = name;
  if (name === 'dark') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', name);
  document.querySelectorAll('#theme-row .theme-swatch').forEach(sw => {
    sw.classList.toggle('active', sw.dataset.theme === name);
    sw.classList.toggle('pro-lock', !Entitlement.canUseTheme(sw.dataset.theme));
  });
}

function setTheme(name) {
  if (!Entitlement.canUseTheme(name)) {
    Paywall.open('theme');
    return;
  }
  applyTheme(name);
  saveAppSettings();
}

function applyFontScale(idx) {
  if (idx < 0) idx = 0;
  if (idx >= FONT_STEPS.length) idx = FONT_STEPS.length - 1;
  App.state.currentFontIdx = idx;
  document.documentElement.style.setProperty('--font-scale', String(FONT_STEPS[idx]));
  const cur = document.getElementById('font-current');
  if (cur) cur.textContent = FONT_STEPS[idx].toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + '×';
}

function stepFont(delta) {
  if (!Entitlement.canUseFontScale()) {
    Paywall.open('settings');
    return;
  }
  setFollowSystemFont(false);
  applyFontScale(App.state.currentFontIdx + delta);
  saveAppSettings();
}

// ── Follow the iPhone's text size ─────────────────────
// Until the user picks a size with A−/A+, the app follows Settings >
// Display & Brightness > Text Size (Dynamic Type). Tapping the middle "A"
// goes back to following it. WebKit exposes the system size through the
// -apple-system-body font, whose default ("Large") is 17px.
const FONT_FOLLOW_KEY = 'wk_font_follows_system';
const SYSTEM_BODY_PX = 17;

function followsSystemFont() {
  const v = localStorage.getItem(FONT_FOLLOW_KEY);
  if (v === '1') return true;
  if (v === '0') return false;
  // No choice recorded: someone who already moved off 1.0× keeps their size.
  return App.state.currentFontIdx === 1;
}

function setFollowSystemFont(on) {
  try { localStorage.setItem(FONT_FOLLOW_KEY, on ? '1' : '0'); } catch (e) {}
}

function systemFontScale() {
  if (!App.native.isNative() || !document.body || !document.createElement) return null;
  const el = document.createElement('span');
  el.style.font = '-apple-system-body';
  if (!el.style.font) return null; // not WebKit
  el.style.position = 'absolute';
  el.style.visibility = 'hidden';
  el.textContent = 'A';
  document.body.appendChild(el);
  const px = parseFloat(getComputedStyle(el).fontSize);
  document.body.removeChild(el);
  return px > 0 ? px / SYSTEM_BODY_PX : null;
}

function nearestFontIdx(scale) {
  let best = 0;
  FONT_STEPS.forEach((s, i) => { if (Math.abs(s - scale) < Math.abs(FONT_STEPS[best] - scale)) best = i; });
  return best;
}

function followSystemFont() {
  if (!followsSystemFont()) return;
  const scale = systemFontScale();
  if (scale == null) return;
  applyFontScale(nearestFontIdx(scale));
}

function resetFontToSystem() {
  setFollowSystemFont(true);
  const scale = systemFontScale();
  applyFontScale(scale == null ? 1 : nearestFontIdx(scale));
  saveAppSettings();
  if (App.music && App.music.showToast) App.music.showToast('Text size follows your iPhone setting');
}

// The user may change Text Size in iOS Settings while the app is open.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') followSystemFont();
});


// Body weight and the profile (age band, height, pregnancy, mobility limits)
// are health information: they live in PROFILE_KEY, which is never synced to
// iCloud (App Review guideline 5.1.3(ii)). Everything in wk_settings syncs.
const PROFILE_KEY = 'wk_profile';

function applyProfile(p) {
  if (!p || typeof p !== 'object') return;
  if (typeof p.weightKg === 'number') App.state.userWeightKg = p.weightKg;
  if (p.userProfile && typeof p.userProfile === 'object') {
    App.state.userProfile = { ...window.capability.DEFAULT_PROFILE, height_cm: 170, ...p.userProfile };
  }
}

function loadAppSettings() {
  let legacyProfile = null;
  try {
    const raw = localStorage.getItem('wk_settings');
    if (raw) {
      const s = JSON.parse(raw);
      if (typeof s.soundEnabled === 'boolean') App.state.soundEnabled = s.soundEnabled;
      if (typeof s.voiceEnabled === 'boolean') App.state.voiceEnabled = s.voiceEnabled;
      if (typeof s.musicEnabled === 'boolean') App.state.musicEnabled = s.musicEnabled;
      if (typeof s.musicSource === 'string' && (s.musicSource === 'music' || s.musicSource === 'podcasts')) {
        App.state.musicSource = s.musicSource;
      }
      if (typeof s.theme === 'string') App.state.currentTheme = s.theme;
      if (typeof s.fontIdx === 'number') App.state.currentFontIdx = s.fontIdx;
      // Older builds kept body weight and the profile here (synced to iCloud).
      // Read them once, then move them to the local-only key below.
      if (typeof s.weightKg === 'number' || (s.userProfile && typeof s.userProfile === 'object')) {
        legacyProfile = { weightKg: s.weightKg, userProfile: s.userProfile };
      }
      if (s.exerciseSettings && typeof s.exerciseSettings === 'object') {
        App.state.exerciseSettings = { ...window.capability.DEFAULT_EXERCISE_SETTINGS, ...s.exerciseSettings };
      }
      if (Array.isArray(s.userGoals)) {
        App.state.userGoals = s.userGoals.slice(0, 3);
      }
      if (typeof s.yogaExperience === 'string') {
        App.state.config.yogaExperience = s.yogaExperience;
      }
      if (Array.isArray(s.yogaEquipment)) {
        App.state.yogaEquipment = new Set(s.yogaEquipment);
      }
      if (typeof s.yogaVoiceGender === 'string' && (s.yogaVoiceGender === 'female' || s.yogaVoiceGender === 'male')) {
        App.state.yogaVoiceGender = s.yogaVoiceGender;
      }
      if (typeof s.voiceEngine === 'string' && ['standard','siri','custom'].includes(s.voiceEngine)) {
        App.state.voiceEngine = s.voiceEngine;
      }
      if (typeof s.units === 'string' && (s.units === 'metric' || s.units === 'imperial')) {
        App.state.userUnits = s.units;
      }
    }
  } catch (e) {}
  let profile = null;
  try { profile = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); } catch (e) {}
  applyProfile(profile || legacyProfile);
  if (legacyProfile) {
    // Move the health fields out of the synced key and push the clean copy,
    // which replaces the old one in iCloud.
    writeSettings(!profile);
  }
  // Restore last custom duration
  try {
    const cd = localStorage.getItem('wk_custom_dur');
    if (cd) App.state.lastCustomDuration = Math.max(15, Math.min(180, parseInt(cd) || 40));
  } catch (e) {}
  App.speech.syncSoundUI();
  App.speech.syncVoiceUI();
  const musicBtn = document.getElementById('set-music');
  if (musicBtn) { musicBtn.textContent = App.state.musicEnabled ? 'On' : 'Off'; musicBtn.classList.toggle('on', App.state.musicEnabled); }
  App.music.applyMusicSourceUI();
  applyTheme(App.state.currentTheme);
  applyFontScale(App.state.currentFontIdx);
  syncUnitsUI();
  syncProfileUI();
  App.setupUi.syncGoalUI();
  App.setupUi.syncYogaExperienceUI();
  App.setupUi.syncYogaEquipmentUI();
  // Yoga voice gender
  document.querySelectorAll('#yoga-voice-pills .pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === App.state.yogaVoiceGender);
  });
  // Voice engine
  App.music.syncVoiceEngineUI();
}

function exportBackup() {
  if (!Entitlement.canUseBackup()) {
    Paywall.open('settings');
    return;
  }
  const data = window.storage.exportData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'homeworkout-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importBackup(file) {
  if (!Entitlement.canUseBackup()) {
    Paywall.open('settings');
    return;
  }
  const reader = new FileReader();
  reader.onload = e => {
    let data;
    try {
      data = JSON.parse(e.target.result);
    } catch (err) {
      alert('Could not parse file: ' + err.message);
      return;
    }
    const count = Array.isArray(data.sessions) ? data.sessions.length : 0;
    if (!confirm('Replace your current data with ' + count + ' session(s) from this file? This cannot be undone.')) return;
    try {
      window.storage.importData(data);
    } catch (err) {
      alert('Import failed: ' + err.message);
      return;
    }
    // Re-sync in-memory state and UI from disk
    App.setupUi.loadEquipmentSelection();
    loadAppSettings();
    if (window.history_view) window.history_view.refresh();
    alert('Imported ' + count + ' session(s).');
  };
  reader.readAsText(file);
}

// Writes wk_settings (synced) and, unless writeProfile is false, the
// local-only profile.
function writeSettings(writeProfile) {
  try {
    if (writeProfile !== false) {
      localStorage.setItem(PROFILE_KEY, JSON.stringify({
        weightKg: App.state.userWeightKg,
        userProfile: App.state.userProfile,
      }));
    }
    localStorage.setItem('wk_settings', JSON.stringify({
      soundEnabled: App.state.soundEnabled, voiceEnabled: App.state.voiceEnabled, musicEnabled: App.state.musicEnabled,
      musicSource: App.state.musicSource,
      theme: App.state.currentTheme, fontIdx: App.state.currentFontIdx,
      exerciseSettings: App.state.exerciseSettings,
      userGoals: App.state.userGoals,
      yogaExperience: App.state.config.yogaExperience,
      yogaEquipment: [...App.state.yogaEquipment],
      yogaVoiceGender: App.state.yogaVoiceGender,
      voiceEngine: App.state.voiceEngine,
      units: App.state.userUnits,
    }));
    App.watch.cloudPush('wk_settings');
  } catch (e) {}
}

function saveAppSettings() {
  writeSettings(true);
  updateProfileCount();
}

function saveWeightSetting() {
  const el = document.getElementById('set-weight');
  if (!el) return;
  const raw = parseFloat(el.value);
  const kg = App.state.userUnits === 'imperial' ? App.core.lbToKg(raw) : raw;
  if (kg >= 20 && kg <= 300) {
    App.state.userWeightKg = kg;
    saveAppSettings();
  }
}

function saveHeightSetting() {
  const el = document.getElementById('set-height');
  if (!el) return;
  const cm = App.core.parseHeightInput(el.value);
  if (cm >= 60 && cm <= 260) {
    App.state.userProfile.height_cm = Math.round(cm);
    saveAppSettings();
  }
}

function setUnits(unit) {
  App.state.userUnits = unit;
  saveAppSettings();
  syncUnitsUI();
}

function syncUnitsUI() {
  // Units pills
  document.querySelectorAll('#units-pills .pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === App.state.userUnits);
  });
  const wu = App.core.displayWeightUnit();
  // Settings weight label + value
  document.querySelectorAll('.units-label-weight').forEach(el => el.textContent = wu);
  const wEl = document.getElementById('set-weight');
  if (wEl) {
    const val = App.state.userUnits === 'imperial' ? App.core.kgToLb(App.state.userWeightKg) : App.state.userWeightKg;
    wEl.value = Math.round(val * 10) / 10;
    wEl.step = App.state.userUnits === 'imperial' ? '1' : '0.5';
  }
  // Settings height label + value
  document.querySelectorAll('.units-label-height').forEach(el => el.textContent = App.core.displayHeightUnit());
  const hEl = document.getElementById('set-height');
  if (hEl) {
    const cm = App.state.userProfile.height_cm || 170;
    hEl.value = App.state.userUnits === 'imperial' ? App.core.cmToFtIn(cm) : cm;
    hEl.placeholder = App.state.userUnits === 'imperial' ? '5\'10"' : '170';
  }
  // Timer weight label
  const twl = document.getElementById('t-weight-label');
  if (twl) twl.textContent = 'Weight (' + wu + ')';
  // Plate calculator labels
  const ptl = document.getElementById('plate-target-label');
  if (ptl) ptl.textContent = 'Target (' + wu + ')';
  const pbl = document.getElementById('plate-bar-label');
  if (pbl) pbl.textContent = 'Bar (' + wu + ')';
  // Plate bar default
  const barEl = document.getElementById('plate-bar');
  if (barEl && !barEl.dataset.userSet) barEl.value = App.state.userUnits === 'imperial' ? '45' : '20';
  // Done tonnage label
  const dtl = document.getElementById('d-tonnage-label');
  if (dtl) dtl.textContent = 'Tonnage (' + wu + ')';
  // 1RM calc placeholder
  const ormW = document.getElementById('orm-weight');
  if (ormW) ormW.placeholder = wu;
}

function selectProfilePill(el, field) {
  el.parentElement.querySelectorAll('.pill').forEach(p => p.classList.remove('selected'));
  el.classList.add('selected');
  App.state.userProfile[field] = el.dataset.value;
  saveAppSettings();
}

function toggleFloorWork() {
  App.state.userProfile.floor_work_ok = !App.state.userProfile.floor_work_ok;
  const btn = document.getElementById('floor-work-toggle');
  if (btn) {
    btn.textContent = App.state.userProfile.floor_work_ok ? 'On' : 'Off';
    btn.classList.toggle('on', App.state.userProfile.floor_work_ok);
  }
  saveAppSettings();
}

function toggleMobilityPill(el) {
  const val = el.dataset.value;
  const idx = App.state.userProfile.mobility_limits.indexOf(val);
  if (idx !== -1) {
    App.state.userProfile.mobility_limits.splice(idx, 1);
    el.classList.remove('selected');
  } else {
    App.state.userProfile.mobility_limits.push(val);
    el.classList.add('selected');
  }
  saveAppSettings();
}

function syncProfileUI() {
  // Age band
  const agePills = document.getElementById('age-band-pills');
  if (agePills && agePills.querySelectorAll) {
    agePills.querySelectorAll('.pill').forEach(p => {
      p.classList.toggle('selected', p.dataset.value === App.state.userProfile.age_band);
    });
  }
  // Fitness
  const fitPills = document.getElementById('fitness-pills');
  if (fitPills && fitPills.querySelectorAll) {
    fitPills.querySelectorAll('.pill').forEach(p => {
      p.classList.toggle('selected', p.dataset.value === App.state.userProfile.fitness_level);
    });
  }
  // Floor work
  const floorBtn = document.getElementById('floor-work-toggle');
  if (floorBtn && floorBtn.textContent !== undefined) {
    floorBtn.textContent = App.state.userProfile.floor_work_ok ? 'On' : 'Off';
    floorBtn.classList.toggle('on', App.state.userProfile.floor_work_ok);
  }
  // Mobility limits
  const mobPills = document.getElementById('mobility-pills');
  if (mobPills && mobPills.querySelectorAll) {
    mobPills.querySelectorAll('.pill').forEach(p => {
      p.classList.toggle('selected', App.state.userProfile.mobility_limits.indexOf(p.dataset.value) !== -1);
    });
  }
  // Height
  const hEl = document.getElementById('set-height');
  if (hEl) hEl.value = App.state.userProfile.height_cm || 170;

  updateProfileCount();
}

function updateProfileCount() {
  const el = document.getElementById('profile-count');
  if (!el) return;
  const bmi = window.capability.computeBmi(App.state.userWeightKg, App.state.userProfile.height_cm || 170);
  const profileForFilter = { ...App.state.userProfile, bmi: bmi };
  const caps = window.capability.deriveCaps(profileForFilter);
  const total = DB.length;
  const allowed = DB.filter(e => window.capability.isAllowed(e, caps, profileForFilter, App.state.exerciseSettings)).length;
  el.innerHTML = '<strong>' + allowed + '</strong> of ' + total + ' exercises available for your profile';
}


App.settings = {
  FONT_STEPS,
  followSystemFont,
  nearestFontIdx,
  resetFontToSystem,
  applyTheme,
  exportBackup,
  importBackup,
  loadAppSettings,
  saveAppSettings,
  saveHeightSetting,
  saveWeightSetting,
  selectProfilePill,
  setTheme,
  setUnits,
  stepFont,
  syncUnitsUI,
  toggleFloorWork,
  toggleMobilityPill
};
})();
