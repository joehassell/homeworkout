// HealthKit bridge and heart-rate zone coaching.
// Private to this file except the names exported as App.health at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ── HealthKit bridge ──────────────────────────────────
App.state.healthKitReady = false;
let healthKitSessionId = null;
App.state.userWeightKg = 70;
App.state.userProfile = { ...window.capability.DEFAULT_PROFILE, height_cm: 170 };
App.state.exerciseSettings = { ...window.capability.DEFAULT_EXERCISE_SETTINGS };

async function initHealthKit() {
  if (!App.native.isNative()) return;
  const statusEl = document.getElementById('health-status');
  const actionEl = document.getElementById('set-health-action');
  try {
    const hk = window.Capacitor.Plugins.HealthKitPlugin;
    if (!hk) {
      if (statusEl) { statusEl.textContent = 'Not available'; statusEl.classList.add('disconnected'); }
      return;
    }
    // Step 1: Check availability
    const avail = await hk.isAvailable();
    if (!avail || !avail.available) {
      if (statusEl) { statusEl.textContent = 'Not available on this device'; statusEl.classList.add('disconnected'); }
      if (actionEl) actionEl.style.display = 'none';
      return;
    }
    // Step 2: Check authorization status without prompting
    const auth = await hk.checkAuthorizationStatus();
    if (auth.status === 'authorized') {
      // Already connected — proceed to read data
      App.state.healthKitReady = true;
      if (statusEl) { statusEl.textContent = 'Connected — workouts auto-save'; statusEl.classList.add('connected'); statusEl.classList.remove('disconnected'); }
      if (actionEl) actionEl.style.display = 'none';
      await fetchHealthKitData(hk);
    } else if (auth.status === 'not_determined') {
      // First time — request authorization (shows iOS prompt)
      const { granted } = await hk.requestAuthorization();
      App.state.healthKitReady = granted;
      if (statusEl) {
        statusEl.textContent = granted ? 'Connected — workouts auto-save' : 'Not connected — tap Connect to enable';
        statusEl.classList.toggle('connected', granted);
        statusEl.classList.toggle('disconnected', !granted);
      }
      if (actionEl) actionEl.style.display = granted ? 'none' : '';
      if (granted) await fetchHealthKitData(hk);
    } else {
      // Denied or unknown — show "Not connected" with Connect button
      App.state.healthKitReady = false;
      if (statusEl) { statusEl.textContent = 'Not connected — tap Connect to enable'; statusEl.classList.add('disconnected'); statusEl.classList.remove('connected'); }
      if (actionEl) { actionEl.style.display = ''; actionEl.textContent = 'Connect'; }
    }
  } catch (e) {
    if (statusEl) { statusEl.textContent = 'Error: ' + (e.message || e); statusEl.classList.add('disconnected'); }
    if (actionEl) actionEl.style.display = '';
  }
}

async function fetchHealthKitData(hk) {
  try {
    const w = await hk.getBodyWeight();
    if (w.available) {
      App.state.userWeightKg = Math.round(w.weightKg * 10) / 10;
      const wEl = document.getElementById('set-weight');
      if (wEl) wEl.value = App.state.userWeightKg;
      App.settings.saveAppSettings();
    }
    // Auto-detect age from HealthKit
    const dob = await hk.getDateOfBirth();
    if (dob.available && dob.age > 0) {
      const age = dob.age;
      if (age < 18) App.state.userProfile.age_band = 'under_18';
      else if (age <= 39) App.state.userProfile.age_band = '18-39';
      else if (age <= 54) App.state.userProfile.age_band = '40-54';
      else if (age <= 69) App.state.userProfile.age_band = '55-69';
      else App.state.userProfile.age_band = '70+';
      const ageBandGroup = document.getElementById('age-band-group');
      const ageHkDisplay = document.getElementById('age-hk-display');
      if (ageBandGroup) ageBandGroup.style.display = 'none';
      if (ageHkDisplay) { ageHkDisplay.style.display = ''; ageHkDisplay.textContent = 'Age: ' + age + ' (from Apple Health)'; }
      App.settings.saveAppSettings();
    }
  } catch (e) {}
}

async function reconnectHealthKit() {
  if (!App.native.isNative()) return;
  try {
    const hk = window.Capacitor.Plugins.HealthKitPlugin;
    // Always request authorization — iOS will show the prompt if not yet asked,
    // or silently succeed if already granted. If the user previously denied,
    // requestAuthorization still resolves (Apple won't re-prompt) but we detect
    // it via the granted flag and open Settings as fallback.
    const { granted } = await hk.requestAuthorization();
    if (granted) {
      App.state.healthKitReady = true;
      const statusEl = document.getElementById('health-status');
      const actionEl = document.getElementById('set-health-action');
      if (statusEl) { statusEl.textContent = 'Connected — workouts auto-save'; statusEl.classList.add('connected'); statusEl.classList.remove('disconnected'); }
      if (actionEl) actionEl.style.display = 'none';
      await fetchHealthKitData(hk);
    } else {
      // Access was turned off. iOS has no public link to the Health access
      // screen, so say where it is.
      const statusEl = document.getElementById('health-status');
      if (statusEl) statusEl.textContent = 'To allow access: Health app > Profile > Apps > SimpleWorkoutGen';
    }
  } catch (e) {
    await initHealthKit();
  }
}

async function hkStartWorkout(exerciseName, remaining, phase, exerciseIndex, exerciseCount) {
  if (!App.state.healthKitReady) return;
  try {
    const hk = window.Capacitor.Plugins.HealthKitPlugin;
    const res = await hk.startWorkout({
      type: App.state.config.type,
      exerciseName: exerciseName || '',
      remaining: remaining || 0,
      phase: phase || 'warmup',
      exerciseIndex: exerciseIndex || 0,
      exerciseCount: exerciseCount || 0,
      isPro: Entitlement.isPro(),
    });
    healthKitSessionId = res.sessionId;
    // Auto-launch Watch app when workout starts
    try {
      const wc = window.Capacitor.Plugins.WatchConnectivityPlugin;
      if (wc) wc.launchWatchApp({ type: App.state.config.type });
    } catch (e) {}
  } catch (e) { /* degrade silently */ }
}

async function hkEndWorkout(exerciseCount) {
  if (!App.state.healthKitReady || !healthKitSessionId) return;
  try {
    const hk = window.Capacitor.Plugins.HealthKitPlugin;
    await hk.endWorkout({
      sessionId: healthKitSessionId,
      weightKg: App.state.userWeightKg,
      exerciseCount: exerciseCount || 0,
    });
  } finally {
    healthKitSessionId = null;
  }
}

async function hkDiscardWorkout() {
  if (!App.state.healthKitReady || !healthKitSessionId) return;
  try {
    await window.Capacitor.Plugins.HealthKitPlugin.discardWorkout({ sessionId: healthKitSessionId });
  } catch (e) {}
  healthKitSessionId = null;
}

function hkUpdateLiveActivity() {
  if (App.state.silentCatchUp) return; // timer catching up after background
  if (!App.state.healthKitReady || !healthKitSessionId || !App.native.isNative()) return;
  if (!Entitlement.isPro()) return; // Live Activity is Pro-only
  const w = App.state.workout[App.state.timerState.idx];
  if (!w) return;
  try {
    window.Capacitor.Plugins.HealthKitPlugin.updateLiveActivity({
      exerciseName: w.exercise.name,
      remaining: App.state.timerState.remaining,
      phase: App.state.timerState.phase,
      elapsed: App.state.timerState.elapsed || 0,
      exerciseIndex: App.state.timerState.idx,
      exerciseCount: App.state.workout.length,
      paused: !!App.state.timerState.paused,
    });
  } catch (e) {}
}

// ── HR Zone Coaching ──────────────────────────────────
const HR_ZONES = [
  { zone: 1, name: 'Recovery', min: 0.50, max: 0.60, color: '#94a3b8' },
  { zone: 2, name: 'Fat Burn', min: 0.60, max: 0.70, color: '#22c55e' },
  { zone: 3, name: 'Cardio', min: 0.70, max: 0.80, color: '#eab308' },
  { zone: 4, name: 'Hard', min: 0.80, max: 0.90, color: '#f97316' },
  { zone: 5, name: 'Max', min: 0.90, max: 1.00, color: '#ef4444' },
];

const WORKOUT_TARGET_ZONE = {
  strength: 2, hiit: 4, conditioning: 3, functional: 3, yoga: 1, groundflow: 2,
};

function getHRMax() {
  const ageBand = App.state.userProfile.age_band;
  const ageMap = { 'under_18': 16, '18-39': 30, '40-54': 47, '55-69': 62, '70+': 75 };
  return Math.round(208 - 0.7 * (ageMap[ageBand] || 30));
}

function getCurrentZone(bpm) {
  const max = getHRMax();
  const pct = bpm / max;
  for (let i = HR_ZONES.length - 1; i >= 0; i--) {
    if (pct >= HR_ZONES[i].min) return HR_ZONES[i];
  }
  return HR_ZONES[0];
}

let hrZoneCoachState = {
  lastCueTime: 0,           // timestamp of last coaching cue
  outOfZoneSince: 0,         // timestamp when went out of target zone
  outOfZoneDirection: null,  // 'above' or 'below'
  highHRSince: 0,            // timestamp when HR > 90% HRmax started
  recoverActive: false,      // safety override active
};

function resetHRZoneCoachState() {
  hrZoneCoachState = {
    lastCueTime: 0, outOfZoneSince: 0, outOfZoneDirection: null,
    highHRSince: 0, recoverActive: false,
  };
  const banner = document.getElementById('t-hr-recover');
  if (banner) banner.style.display = 'none';
}

function updateHRZoneDisplay(bpm) {
  const zoneEl = document.getElementById('t-hr-zone');
  if (!zoneEl || bpm <= 0) return;
  const zone = getCurrentZone(bpm);
  zoneEl.style.display = '';
  zoneEl.style.color = zone.color;
  zoneEl.textContent = '\u00B7 Z' + zone.zone + ' ' + zone.name;
}

function checkHRZoneCoaching(bpm) {
  if (!App.state.timerState.running || App.state.timerState.paused || bpm <= 0) return;
  if (App.state.timerState.phase !== 'work') return;

  const now = Date.now();
  const hrMax = getHRMax();
  const pct = bpm / hrMax;
  const banner = document.getElementById('t-hr-recover');

  // Safety override: HR > 90% HRmax for 10+ seconds
  if (pct > 0.90) {
    if (!hrZoneCoachState.highHRSince) hrZoneCoachState.highHRSince = now;
    if (now - hrZoneCoachState.highHRSince >= 10000) {
      if (!hrZoneCoachState.recoverActive) {
        hrZoneCoachState.recoverActive = true;
        if (banner) banner.style.display = '';
      }
      return; // suppress coaching while in safety override
    }
  } else {
    hrZoneCoachState.highHRSince = 0;
    if (hrZoneCoachState.recoverActive) {
      hrZoneCoachState.recoverActive = false;
      if (banner) banner.style.display = 'none';
    }
  }

  // Zone coaching cue (throttled to 1 per 60s)
  const targetZoneNum = WORKOUT_TARGET_ZONE[App.state.config.type] || 3;
  const currentZone = getCurrentZone(bpm);
  const direction = currentZone.zone < targetZoneNum ? 'below'
                  : currentZone.zone > targetZoneNum ? 'above' : null;

  if (!direction) {
    // In target zone — reset tracking
    hrZoneCoachState.outOfZoneSince = 0;
    hrZoneCoachState.outOfZoneDirection = null;
    return;
  }

  if (hrZoneCoachState.outOfZoneDirection !== direction) {
    hrZoneCoachState.outOfZoneSince = now;
    hrZoneCoachState.outOfZoneDirection = direction;
  }

  if (now - hrZoneCoachState.outOfZoneSince >= 20000 &&
      now - hrZoneCoachState.lastCueTime >= 60000) {
    hrZoneCoachState.lastCueTime = now;
    if (direction === 'below') {
      App.speech.speak('Push a little harder to stay in zone ' + targetZoneNum);
    } else {
      App.speech.speak('Ease off slightly to stay in zone ' + targetZoneNum);
    }
  }
}


App.health = {
  checkHRZoneCoaching,
  hkDiscardWorkout,
  hkEndWorkout,
  hkStartWorkout,
  hkUpdateLiveActivity,
  initHealthKit,
  reconnectHealthKit,
  resetHRZoneCoachState,
  updateHRZoneDisplay
};
})();
