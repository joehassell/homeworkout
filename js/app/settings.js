// Theme, font, app settings, backup, units and profile.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
const THEMES = ['dark','midnight','forest','hc','light'];
const FONT_STEPS = [0.875, 1.0, 1.125, 1.25, 1.5];
let currentTheme = 'dark';
let currentFontIdx = 1; // 1.0×

function applyTheme(name) {
  if (!THEMES.includes(name)) name = 'dark';
  currentTheme = name;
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
  currentFontIdx = idx;
  document.documentElement.style.setProperty('--font-scale', String(FONT_STEPS[idx]));
  const cur = document.getElementById('font-current');
  if (cur) cur.textContent = FONT_STEPS[idx].toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + '×';
}

function stepFont(delta) {
  if (!Entitlement.canUseFontScale()) {
    Paywall.open('settings');
    return;
  }
  applyFontScale(currentFontIdx + delta);
  saveAppSettings();
}

function loadAppSettings() {
  try {
    const raw = localStorage.getItem('wk_settings');
    if (raw) {
      const s = JSON.parse(raw);
      if (typeof s.soundEnabled === 'boolean') soundEnabled = s.soundEnabled;
      if (typeof s.voiceEnabled === 'boolean') voiceEnabled = s.voiceEnabled;
      if (typeof s.musicEnabled === 'boolean') musicEnabled = s.musicEnabled;
      if (typeof s.musicSource === 'string' && (s.musicSource === 'music' || s.musicSource === 'podcasts')) {
        musicSource = s.musicSource;
      }
      if (typeof s.theme === 'string') currentTheme = s.theme;
      if (typeof s.fontIdx === 'number') currentFontIdx = s.fontIdx;
      if (typeof s.weightKg === 'number') userWeightKg = s.weightKg;
      if (s.userProfile && typeof s.userProfile === 'object') {
        userProfile = { ...window.capability.DEFAULT_PROFILE, height_cm: 170, ...s.userProfile };
      }
      if (s.exerciseSettings && typeof s.exerciseSettings === 'object') {
        exerciseSettings = { ...window.capability.DEFAULT_EXERCISE_SETTINGS, ...s.exerciseSettings };
      }
      if (Array.isArray(s.userGoals)) {
        userGoals = s.userGoals.slice(0, 3);
      }
      if (typeof s.yogaExperience === 'string') {
        config.yogaExperience = s.yogaExperience;
      }
      if (Array.isArray(s.yogaEquipment)) {
        yogaEquipment = new Set(s.yogaEquipment);
      }
      if (typeof s.yogaVoiceGender === 'string' && (s.yogaVoiceGender === 'female' || s.yogaVoiceGender === 'male')) {
        yogaVoiceGender = s.yogaVoiceGender;
      }
      if (typeof s.voiceEngine === 'string' && ['standard','siri','custom'].includes(s.voiceEngine)) {
        voiceEngine = s.voiceEngine;
      }
      if (typeof s.units === 'string' && (s.units === 'metric' || s.units === 'imperial')) {
        userUnits = s.units;
      }
    }
  } catch (e) {}
  // Restore last custom duration
  try {
    const cd = localStorage.getItem('wk_custom_dur');
    if (cd) lastCustomDuration = Math.max(15, Math.min(180, parseInt(cd) || 40));
  } catch (e) {}
  syncSoundUI();
  syncVoiceUI();
  const musicBtn = document.getElementById('set-music');
  if (musicBtn) { musicBtn.textContent = musicEnabled ? 'On' : 'Off'; musicBtn.classList.toggle('on', musicEnabled); }
  applyMusicSourceUI();
  applyTheme(currentTheme);
  applyFontScale(currentFontIdx);
  syncUnitsUI();
  syncProfileUI();
  syncGoalUI();
  syncYogaExperienceUI();
  syncYogaEquipmentUI();
  // Yoga voice gender
  document.querySelectorAll('#yoga-voice-pills .pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === yogaVoiceGender);
  });
  // Voice engine
  syncVoiceEngineUI();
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
    loadEquipmentSelection();
    loadAppSettings();
    if (window.history_view) window.history_view.refresh();
    alert('Imported ' + count + ' session(s).');
  };
  reader.readAsText(file);
}

function saveAppSettings() {
  try {
    localStorage.setItem('wk_settings', JSON.stringify({
      soundEnabled, voiceEnabled, musicEnabled,
      musicSource,
      theme: currentTheme, fontIdx: currentFontIdx,
      weightKg: userWeightKg,
      userProfile: userProfile,
      exerciseSettings: exerciseSettings,
      userGoals: userGoals,
      yogaExperience: config.yogaExperience,
      yogaEquipment: [...yogaEquipment],
      yogaVoiceGender: yogaVoiceGender,
      voiceEngine: voiceEngine,
      units: userUnits,
    }));
    cloudPush('wk_settings');
  } catch (e) {}
  updateProfileCount();
}

function saveWeightSetting() {
  const el = document.getElementById('set-weight');
  if (!el) return;
  const raw = parseFloat(el.value);
  const kg = userUnits === 'imperial' ? lbToKg(raw) : raw;
  if (kg >= 20 && kg <= 300) {
    userWeightKg = kg;
    saveAppSettings();
  }
}

function saveHeightSetting() {
  const el = document.getElementById('set-height');
  if (!el) return;
  const cm = parseHeightInput(el.value);
  if (cm >= 60 && cm <= 260) {
    userProfile.height_cm = Math.round(cm);
    saveAppSettings();
  }
}

function setUnits(unit) {
  userUnits = unit;
  saveAppSettings();
  syncUnitsUI();
}

function syncUnitsUI() {
  // Units pills
  document.querySelectorAll('#units-pills .pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === userUnits);
  });
  const wu = displayWeightUnit();
  // Settings weight label + value
  document.querySelectorAll('.units-label-weight').forEach(el => el.textContent = wu);
  const wEl = document.getElementById('set-weight');
  if (wEl) {
    const val = userUnits === 'imperial' ? kgToLb(userWeightKg) : userWeightKg;
    wEl.value = Math.round(val * 10) / 10;
    wEl.step = userUnits === 'imperial' ? '1' : '0.5';
  }
  // Settings height label + value
  document.querySelectorAll('.units-label-height').forEach(el => el.textContent = displayHeightUnit());
  const hEl = document.getElementById('set-height');
  if (hEl) {
    const cm = userProfile.height_cm || 170;
    hEl.value = userUnits === 'imperial' ? cmToFtIn(cm) : cm;
    hEl.placeholder = userUnits === 'imperial' ? '5\'10"' : '170';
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
  if (barEl && !barEl.dataset.userSet) barEl.value = userUnits === 'imperial' ? '45' : '20';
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
  userProfile[field] = el.dataset.value;
  saveAppSettings();
}

function toggleFloorWork() {
  userProfile.floor_work_ok = !userProfile.floor_work_ok;
  const btn = document.getElementById('floor-work-toggle');
  if (btn) {
    btn.textContent = userProfile.floor_work_ok ? 'On' : 'Off';
    btn.classList.toggle('on', userProfile.floor_work_ok);
  }
  saveAppSettings();
}

function toggleMobilityPill(el) {
  const val = el.dataset.value;
  const idx = userProfile.mobility_limits.indexOf(val);
  if (idx !== -1) {
    userProfile.mobility_limits.splice(idx, 1);
    el.classList.remove('selected');
  } else {
    userProfile.mobility_limits.push(val);
    el.classList.add('selected');
  }
  saveAppSettings();
}

function syncProfileUI() {
  // Age band
  const agePills = document.getElementById('age-band-pills');
  if (agePills && agePills.querySelectorAll) {
    agePills.querySelectorAll('.pill').forEach(p => {
      p.classList.toggle('selected', p.dataset.value === userProfile.age_band);
    });
  }
  // Fitness
  const fitPills = document.getElementById('fitness-pills');
  if (fitPills && fitPills.querySelectorAll) {
    fitPills.querySelectorAll('.pill').forEach(p => {
      p.classList.toggle('selected', p.dataset.value === userProfile.fitness_level);
    });
  }
  // Floor work
  const floorBtn = document.getElementById('floor-work-toggle');
  if (floorBtn && floorBtn.textContent !== undefined) {
    floorBtn.textContent = userProfile.floor_work_ok ? 'On' : 'Off';
    floorBtn.classList.toggle('on', userProfile.floor_work_ok);
  }
  // Mobility limits
  const mobPills = document.getElementById('mobility-pills');
  if (mobPills && mobPills.querySelectorAll) {
    mobPills.querySelectorAll('.pill').forEach(p => {
      p.classList.toggle('selected', userProfile.mobility_limits.indexOf(p.dataset.value) !== -1);
    });
  }
  // Height
  const hEl = document.getElementById('set-height');
  if (hEl) hEl.value = userProfile.height_cm || 170;

  updateProfileCount();
}

function updateProfileCount() {
  const el = document.getElementById('profile-count');
  if (!el) return;
  const bmi = window.capability.computeBmi(userWeightKg, userProfile.height_cm || 170);
  const profileForFilter = { ...userProfile, bmi: bmi };
  const caps = window.capability.deriveCaps(profileForFilter);
  const total = DB.length;
  const allowed = DB.filter(e => window.capability.isAllowed(e, caps, profileForFilter, exerciseSettings)).length;
  el.innerHTML = '<strong>' + allowed + '</strong> of ' + total + ' exercises available for your profile';
}

