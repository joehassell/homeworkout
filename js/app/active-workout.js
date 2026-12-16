// Keeps the running workout in localStorage so it survives the app being
// killed in the background, and offers to resume it on the next launch.
// Private to this file except the names exported as App.activeWorkout at
// the bottom. Shared mutable state lives on App.state.
(function () {
const KEY = 'wk_active_workout';
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

function save() {
  const ts = App.state.timerState;
  if (!ts || !ts.running || !App.state.workout || App.state.workout.length === 0) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({
      v: 1,
      savedAt: Date.now(),
      config: App.state.config,
      workout: App.state.workout,
      strengthSetLog: App.state.strengthSetLog || [],
      timerState: Object.assign({}, ts, { intervalId: null }),
    }));
  } catch (e) { /* storage full or unavailable: resume just won't be offered */ }
  // A new workout replaces any older unfinished one.
  hideBanner();
}

function clear() {
  try { localStorage.removeItem(KEY); } catch (e) {}
}

// Returns the saved workout if it is recent and well formed, else null
// (and drops anything unusable).
function load(now) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (!saved) return null;
  const t = now || Date.now();
  const ok = saved.v === 1 && Array.isArray(saved.workout) && saved.workout.length > 0 &&
    saved.timerState && saved.config && saved.timerState.idx < saved.workout.length &&
    typeof saved.savedAt === 'number' && t - saved.savedAt < MAX_AGE_MS && t >= saved.savedAt;
  if (!ok) { clear(); return null; }
  return saved;
}

// Puts a saved workout back on the timer screen, paused. Time the app was
// closed counts as paused time, so the logged duration stays honest.
function restore(saved) {
  App.state.config = saved.config;
  App.state.workout = saved.workout;
  App.state.strengthSetLog = saved.strengthSetLog || [];
  const ts = Object.assign({}, saved.timerState, { intervalId: null, running: true });
  if (!ts.paused) {
    ts.paused = true;
    ts.pausedAt = saved.savedAt;
  }
  ts.lastTickAt = null;
  App.state.timerState = ts;
  App.setupUi.showScreen('timer');
  App.core.cacheTimerEls();
  App.state.timerEls.sound.classList.toggle('active', App.state.soundEnabled);
  App.state.timerEls.voice.classList.toggle('active', App.state.voiceEnabled);
  App.timer.startTicking();
  App.timerUi.updateTimerUI();
  App.timer.requestWakeLock();
  const w = App.state.workout[ts.idx];
  Promise.resolve(App.health.hkStartWorkout(w.exercise.name, ts.remaining, ts.phase, ts.idx, ts.mainCount))
    .then(() => App.health.hkUpdateLiveActivity());
  App.watch.watchSendCommand('workoutStart', { workoutType: App.state.config.type });
  save();
}

// A banner on the builder rather than a dialog: a dialog at launch blocks
// the whole app until answered, and the saved workout can wait.
function offerResume() {
  const banner = document.getElementById('resume-banner');
  if (!banner) return;
  const saved = (App.state.timerState && App.state.timerState.running) ? null : load();
  banner.classList.toggle('visible', !!saved);
  if (!saved) return;
  const label = App.generator.typeTag ? App.generator.typeTag(saved.config.type) : saved.config.type;
  const at = new Date(saved.timerState.startedAt || saved.savedAt)
    .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const text = document.getElementById('resume-banner-text');
  if (text) text.textContent = 'You have an unfinished ' + label + ' workout from ' + at + '.';
}

function hideBanner() {
  const banner = document.getElementById('resume-banner');
  if (banner) banner.classList.remove('visible');
}

function resumeSaved() {
  const saved = load();
  hideBanner();
  if (saved) restore(saved);
}

function discardSaved() {
  clear();
  hideBanner();
}

App.activeWorkout = {
  KEY,
  MAX_AGE_MS,
  clear,
  discardSaved,
  load,
  offerResume,
  restore,
  resumeSaved,
  save
};
})();
