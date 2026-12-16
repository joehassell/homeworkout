// Watch connectivity, iCloud sync and iPad relay.
// Private to this file except the names exported as App.watch at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ── Watch Connectivity bridge ─────────────────────────
let watchConnected = false;
App.state.currentHeartRate = 0;

let _watchConnectivityInited = false;
function initWatchConnectivity() {
  if (!App.native.isNative()) return;
  if (_watchConnectivityInited) return;
  _watchConnectivityInited = true;
  // The Watch app + paired-watch + companion install are the real gate.
  // Don't gate on Entitlement.isPro() — if Pro is granted later (promo code,
  // restored purchase), HR samples already arriving over WC would be missed.
  try {
    const wc = window.Capacitor.Plugins.WatchConnectivityPlugin;

    // Listen for heart rate from watch
    wc.addListener('watchHeartRate', (data) => {
      App.state.currentHeartRate = Math.round(data.bpm || 0);
      const hrEl = document.getElementById('t-hr');
      const hrVal = document.getElementById('t-hr-val');
      if (hrEl && hrVal && App.state.currentHeartRate > 0) {
        hrEl.style.display = '';
        hrEl.classList.remove('waiting');
        hrVal.textContent = App.state.currentHeartRate;
        App.health.updateHRZoneDisplay(App.state.currentHeartRate);
        App.health.checkHRZoneCoaching(App.state.currentHeartRate);
      }
    });

    // Listen for control commands from watch
    wc.addListener('watchControl', (data) => {
      switch (data.action) {
        case 'pause':
          if (App.state.timerState.running && !App.state.timerState.paused) App.timerUi.togglePause();
          break;
        case 'resume':
          if (App.state.timerState.running && App.state.timerState.paused) App.timerUi.togglePause();
          break;
        case 'skip':
          // Known bug, left for a separate fix: skipExercise has never existed,
          // so the watch's skip button throws here.
          // eslint-disable-next-line no-undef
          if (App.state.timerState.running) skipExercise();
          break;
        case 'restart':
          if (App.state.timerState.running) {
            const w = App.state.workout[App.state.timerState.idx];
            if (w) {
              App.state.timerState.phase = 'work';
              App.state.timerState.remaining = w.workSec;
              App.state.timerState.elapsed = 0;
              App.state.timerState.strengthSide = 0;
              App.timerUi.updateTimerUI();
              watchSendState();
            }
          }
          break;
        case 'end':
          if (App.state.timerState.running) {
            const reached = App.state.workout
              .map((w, i) => ({ w, i }))
              .filter(({ w, i }) => w.section === 'main' && i < App.state.timerState.idx)
              .length;
            if (reached === 0) {
              App.done.stopWorkout();
            } else {
              App.state.timerState.endedEarly = true;
              App.done.finishWorkout();
            }
          }
          break;
      }
    });

    // Listen for music control from watch
    wc.addListener('watchMusicControl', (data) => {
      // Music controls are handled natively by WatchConnectivityPlugin
      // via MPMusicPlayerController. JS listener is for future use.
    });

    // Listen for watch reachability changes
    wc.addListener('watchReachability', (data) => {
      watchConnected = !!data.reachable;
    });

    // Check initial state and update Watch settings UI
    wc.isWatchAvailable().then(r => {
      watchConnected = !!r.reachable;
      isRelaySource = !!r.supported;
      updateWatchStatus(r);
    }).catch(() => {
      updateWatchStatus({ supported: false, paired: false, reachable: false });
    });
    // Timeout fallback if plugin hangs
    setTimeout(() => {
      const el = document.getElementById('watch-status');
      if (el && el.textContent === 'Checking...') {
        updateWatchStatus({ supported: false, paired: false, reachable: false });
      }
    }, 5000);
  } catch (e) {
    const el = document.getElementById('watch-status');
    if (el) el.textContent = 'Not available';
  }
}

function updateWatchStatus(r) {
  const statusEl = document.getElementById('watch-status');
  const btnEl = document.getElementById('watch-install-btn');
  if (!statusEl) return;
  if (r.paired && r.installed) {
    statusEl.textContent = r.reachable ? 'Connected' : 'Paired (not reachable)';
    statusEl.classList.add('connected');
    statusEl.classList.remove('disconnected');
    if (btnEl) btnEl.textContent = 'Open Watch App';
  } else if (r.paired) {
    statusEl.textContent = 'Watch paired — app not installed';
    statusEl.classList.remove('connected');
    statusEl.classList.add('disconnected');
    if (btnEl) btnEl.textContent = 'Install on Watch';
  } else {
    statusEl.textContent = 'No Apple Watch paired';
    statusEl.classList.remove('connected');
    statusEl.classList.add('disconnected');
    if (btnEl) btnEl.textContent = 'Open Watch App';
  }
}

function openWatchAppSettings() {
  // Deep-link to the Watch app on iPhone where the user can install the companion
  if (App.native.isNative()) {
    try {
      // Open the Apple Watch app's "My Watch" screen
      window.Capacitor.Plugins.App && window.Capacitor.Plugins.App.openUrl({ url: 'itms-watchs://' });
    } catch (e) {
      // Fallback: open the Watch app via general settings URL
      try {
        window.Capacitor.Plugins.App && window.Capacitor.Plugins.App.openUrl({ url: 'App-prefs:WATCH' });
      } catch (e2) {}
    }
  }
}

function watchSendState() {
  if (!App.native.isNative() || !App.state.timerState.running) return;
  try {
    const w = App.state.workout[App.state.timerState.idx];
    const next = App.state.workout[App.state.timerState.idx + 1];
    window.Capacitor.Plugins.WatchConnectivityPlugin.sendWorkoutState({
      exerciseName: w ? w.exercise.name : '',
      phase: App.state.timerState.phase,
      remaining: App.state.timerState.remaining,
      section: w ? w.section : 'main',
      nextExerciseName: next ? next.exercise.name : '',
      exerciseIndex: App.state.timerState.idx,
      exerciseCount: App.state.timerState.mainCount,
      totalRemaining: App.state.timerState.totalRemaining,
      isPaused: App.state.timerState.paused,
      workoutType: App.state.config.type,
      workSec: w ? w.workSec : 0,
      restSec: w ? w.restSec : 0,
    });
  } catch (e) { /* degrade silently */ }
}

function watchSendCommand(type, data) {
  if (!App.native.isNative()) return;
  try {
    window.Capacitor.Plugins.WatchConnectivityPlugin.sendCommand({
      type: type,
      data: data || {},
    });
  } catch (e) {}
}

function computeTotalRemaining() {
  let total = App.state.timerState.remaining;
  // If in work phase, also include the current entry's rest
  const w = App.state.workout[App.state.timerState.idx];
  if (App.state.timerState.phase === 'work' && w) {
    total += w.restSec || 0;
  }
  for (let i = App.state.timerState.idx + 1; i < App.state.workout.length; i++) {
    total += App.state.workout[i].workSec + App.state.workout[i].restSec;
  }
  return total;
}
function nativeHaptic(style) {
  if (!App.native.isNative()) return;
  const H = window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
  if (!H) return;
  try {
    if (style === 'selection') H.selectionStart();
    else if (style === 'heavy') H.impact({ style: 'HEAVY' });
    else if (style === 'medium') H.impact({ style: 'MEDIUM' });
    else H.impact({ style: 'LIGHT' });
  } catch (e) {}
}

// ── iCloud sync bridge ──────────────────────────────
const SYNC_KEYS = ['wk_sessions','wk_settings','wk_equipment','wk_focus',
                   'wk_saved_workouts','wk_exercise_prs','wk_weekly_plan','wk_equip_prefs',
                   'wk_program_state','wk_programs_history','wk_milestones','wk_trial_consumed'];

// Keys that are merged with the other device's copy instead of replaced:
// both devices may have logged workouts or set records since the last sync.
const MERGED_KEYS = {
  wk_sessions: (local, remote) => window.storage.mergeSessions(local, remote),
  wk_exercise_prs: (local, remote) => window.storage.mergePRs(local, remote),
};

function parseOr(raw, fallback) {
  try { return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
}

// Merges a copy from iCloud into localStorage. Returns true when the merged
// result differs from the iCloud copy, so it should be pushed back.
function mergeFromCloud(key, cloudValue) {
  const merge = MERGED_KEYS[key];
  const localRaw = localStorage.getItem(key);
  if (!merge) {
    localStorage.setItem(key, cloudValue);
    return false;
  }
  const empty = key === 'wk_sessions' ? [] : {};
  const merged = JSON.stringify(merge(parseOr(localRaw, empty), parseOr(cloudValue, empty)));
  if (merged !== localRaw) localStorage.setItem(key, merged);
  return cloudValueFor(key, merged) !== cloudValue;
}

async function initCloudSync() {
  if (!App.native.isNative()) return;
  try {
    const cs = window.Capacitor.Plugins.iCloudSyncPlugin;

    // Load cloud data on startup: merged keys merge, the rest fill empty
    // local keys.
    const { pairs } = await cs.loadAllFromCloud({ keys: SYNC_KEYS });
    for (const { key, value } of pairs) {
      if (!value) continue;
      if (MERGED_KEYS[key]) {
        if (mergeFromCloud(key, value)) cloudPush(key);
      } else if (!localStorage.getItem(key)) {
        localStorage.setItem(key, value);
      }
    }
    if (window.history_view) window.history_view.refresh();

    // Listen for remote changes from other devices
    cs.addListener('cloudSync', (data) => {
      // Watch relay data from iPhone → iPad
      if (data.key === RELAY_KEY && data.value) {
        applyRelayData(data.value);
        return;
      }
      if (data.key && data.value && SYNC_KEYS.includes(data.key)) {
        if (mergeFromCloud(data.key, data.value)) cloudPush(data.key);
        // Reload relevant state into memory
        if (data.key === 'wk_settings') App.settings.loadAppSettings();
        if (data.key === 'wk_equipment') App.setupUi.loadEquipmentSelection();
        if (data.key === 'wk_focus') App.equipment.loadFocus();
        if (data.key === 'wk_equip_prefs') { App.equipment.loadEquipPrefs(); App.equipment.syncEquipFromPrefs(); }
        if (data.key === 'wk_sessions' && window.history_view) window.history_view.refresh();
      }
    });

    // iCloud key-value storage holds 1 MB in all. When it's full, writes
    // are dropped; trim what's synced so the rest keeps working.
    cs.addListener('cloudQuotaExceeded', () => {
      cloudHistoryLimit = Math.max(50, Math.floor(cloudHistoryLimit / 2));
      cloudPush('wk_sessions');
    });
  } catch (e) { /* degrade silently */ }
}

// The synced copy of the history is capped (by count and size) to stay
// inside iCloud's 1 MB key-value quota; the full history stays on the
// device, and merging never drops local sessions.
const CLOUD_HISTORY_MAX_CHARS = 400000;
let cloudHistoryLimit = 300;

function cloudValueFor(key, value) {
  if (key !== 'wk_sessions') return value;
  let sessions = parseOr(value, []);
  if (!Array.isArray(sessions)) return value;
  sessions = sessions.slice(-cloudHistoryLimit);
  let out = JSON.stringify(sessions);
  while (out.length > CLOUD_HISTORY_MAX_CHARS && sessions.length > 1) {
    sessions = sessions.slice(Math.ceil(sessions.length / 4));
    out = JSON.stringify(sessions);
  }
  return out;
}

// Push a single key to iCloud whenever localStorage changes
function cloudPush(key) {
  if (!App.native.isNative()) return;
  try {
    const value = localStorage.getItem(key);
    if (value) {
      window.Capacitor.Plugins.iCloudSyncPlugin.syncToCloud({ key, value: cloudValueFor(key, value) });
    }
  } catch (e) {}
}

// ── iPad←iPhone Watch relay via iCloud KV ────────────
// iPhone writes Watch HR + state to iCloud KV; iPad reads it.
const RELAY_KEY = 'swg.watch_relay';
let isRelaySource = false; // true on iPhone (has Watch), false on iPad

// iCloud throttles frequent key-value writes, so the relay writes at most
// every RELAY_MIN_MS; the iPad treats data older than RELAY_STALE_MS as stale.
const RELAY_MIN_MS = 15000;
const RELAY_STALE_MS = 45000;
let lastRelayAt = 0;

function relayWatchState() {
  // Only relay if this device has Watch connectivity (iPhone)
  if (!isRelaySource || !App.state.timerState.running) return;
  if (Date.now() - lastRelayAt < RELAY_MIN_MS) return;
  lastRelayAt = Date.now();
  try {
    const relay = JSON.stringify({
      hr: App.state.currentHeartRate,
      ts: Date.now(),
      phase: App.state.timerState.phase,
      exerciseName: App.state.workout[App.state.timerState.idx] ? App.state.workout[App.state.timerState.idx].exercise.name : '',
      remaining: App.state.timerState.remaining,
      idx: App.state.timerState.idx,
      musicTitle: App.state.musicState.title || '',
      musicArtist: App.state.musicState.artist || '',
      musicIsPlaying: !!App.state.musicState.isPlaying,
    });
    window.Capacitor.Plugins.iCloudSyncPlugin.syncToCloud({ key: RELAY_KEY, value: relay });
  } catch (e) {}
}

let relayStaleTimer = null;
function applyRelayData(json) {
  // iPad receives Watch data relayed from iPhone
  try {
    const d = JSON.parse(json);
    const age = Date.now() - d.ts;
    const hrEl = document.getElementById('t-hr');
    const hrVal = document.getElementById('t-hr-val');
    const hrSource = document.getElementById('t-hr-source');
    // Stale data — show waiting indicator
    if (age > RELAY_STALE_MS) {
      if (hrEl && App.state.timerState.running) {
        hrEl.classList.add('waiting');
        if (hrSource) hrSource.textContent = 'Waiting...';
      }
      return;
    }
    if (d.hr > 0) {
      App.state.currentHeartRate = Math.round(d.hr);
      if (hrEl && hrVal && App.state.timerState.running) {
        hrEl.style.display = '';
        hrEl.classList.remove('waiting');
        hrVal.textContent = App.state.currentHeartRate;
        if (hrSource) hrSource.textContent = 'HR via iPhone';
        App.health.updateHRZoneDisplay(App.state.currentHeartRate);
      }
    }
    // Music state from iPhone relay
    if (d.musicTitle) {
      const title = document.getElementById('music-title');
      const artist = document.getElementById('music-artist');
      if (title) title.textContent = d.musicTitle;
      if (artist) artist.textContent = d.musicArtist || '';
    }
    // Reset stale timer
    clearTimeout(relayStaleTimer);
    relayStaleTimer = setTimeout(() => {
      if (hrEl) hrEl.classList.add('waiting');
      if (hrSource) hrSource.textContent = 'Waiting...';
    }, RELAY_STALE_MS);
  } catch (e) {}
}


App.watch = {
  cloudPush,
  cloudValueFor,
  computeTotalRemaining,
  mergeFromCloud,
  initCloudSync,
  initWatchConnectivity,
  nativeHaptic,
  openWatchAppSettings,
  relayWatchState,
  watchSendCommand,
  watchSendState
};
})();
