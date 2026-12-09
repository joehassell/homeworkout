// App state, units and timer element cache.
// Private to this file except the names exported as App.core at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ═══════════════════════════════════════════════════
// EXERCISE DATABASE WITH INSTRUCTIONS
// ═══════════════════════════════════════════════════
// Exercise database loaded from js/exercises.js


// ═══════════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════════
// Mutable state shared between the js/app files lives on App.state.
App.state = {};
App.state.config = { type:'hiit', duration:30, intensity:'moderate', sets:3, yogaStyle:'vinyasa', yogaExperience:'confident' };
App.state.yogaEquipment = new Set(['mat', 'wall']);

// ── Units (metric/imperial) ──────────────────────────
// Internal storage is always metric (kg, cm). Display converts as needed.
const IMPERIAL_LOCALES = ['en-US', 'en-LR', 'my-MM'];
function detectLocaleUnits() {
  try {
    const lang = navigator.language || navigator.languages?.[0] || 'en';
    return IMPERIAL_LOCALES.some(l => lang === l || lang.startsWith(l + '-')) ? 'imperial' : 'metric';
  } catch (e) { return 'metric'; }
}
App.state.userUnits = detectLocaleUnits();
// Conversion helpers
function kgToLb(kg) { return kg * 2.20462; }
function lbToKg(lb) { return lb / 2.20462; }
function cmToFtIn(cm) { const totalIn = cm / 2.54; const ft = Math.floor(totalIn / 12); const inches = Math.round(totalIn % 12); return ft + "'" + inches + '"'; }
function ftInToCm(ft, inches) { return (ft * 12 + inches) * 2.54; }
function displayWeightUnit() { return App.state.userUnits === 'imperial' ? 'lb' : 'kg'; }
function displayHeightUnit() { return App.state.userUnits === 'imperial' ? '' : 'cm'; }
function parseHeightInput(val) {
  if (App.state.userUnits === 'imperial') {
    // Parse ft'in" or just a number (treated as inches)
    const match = String(val).match(/(\d+)'?\s*(\d*)/);
    if (match) return ftInToCm(parseInt(match[1]) || 0, parseInt(match[2]) || 0);
    return parseFloat(val) * 2.54; // fallback: treat as inches
  }
  return parseFloat(val);
}
App.state.userGoals = [];
App.state.lastCustomDuration = 40;
const ALL_EQUIPMENT = ['bodyweight','mat','resistance band','skipping rope','dumbbell','kettlebell','barbell','bench','chinup bar','medicine ball'];
const DEFAULT_EQUIPMENT = ['bodyweight','mat'];
App.state.selectedEquipment = new Set(DEFAULT_EQUIPMENT);
App.state.workout = [];
App.state.pendingSessionId = null;
App.state.pendingRpe = null;
App.state.savedWorkouts = JSON.parse(localStorage.getItem('wk_saved_workouts') || '[]');
App.state.timerState = { running:false, paused:false, idx:0, phase:'work', remaining:0, intervalId:null, startedAt:null };
App.state.timerEls = {};
function cacheTimerEls() {
  App.state.timerEls = {
    timer: document.getElementById('timer'),
    phase: document.getElementById('t-phase'),
    name: document.getElementById('t-name'),
    detail: document.getElementById('t-detail'),
    time: document.getElementById('t-time'),
    total: document.getElementById('t-total'),
    bar: document.getElementById('t-bar'),
    exProgress: document.getElementById('t-ex-progress'),
    setProgress: document.getElementById('t-set-progress'),
    repTarget: document.getElementById('t-rep-target'),
    addRest: document.getElementById('t-add-rest'),
    restReason: document.getElementById('t-rest-reason'),
    strengthDone: document.getElementById('t-strength-done'),
    weightInput: document.getElementById('t-weight-input'),
    pauseLabel: document.getElementById('t-pause-label'),
    pauseIcon: document.getElementById('t-pause-icon'),
    hr: document.getElementById('t-hr'),
    hrVal: document.getElementById('t-hr-val'),
    prBadge: document.getElementById('t-pr-badge'),
    setTypeRow: document.getElementById('t-set-type-row'),
    next: document.getElementById('t-next'),
    nextInfo: document.getElementById('t-next-info'),
    prev: document.getElementById('t-prev'),
    weightVal: document.getElementById('t-weight-val'),
    weightSaved: document.getElementById('t-weight-saved'),
    sound: document.getElementById('t-sound'),
    voice: document.getElementById('t-voice'),
    hrZone: document.getElementById('t-hr-zone'),
    exerciseImg: document.getElementById('t-exercise-img'),
  };
}
const YOGA_PHASE_LABELS = { centering:'CENTERING', 'sun-sal':'SUN SALUTATION', standing:'STANDING', balance:'BALANCE', floor:'FLOOR', seated:'SEATED', 'core-flow':'CORE FLOW', supported:'SUPPORTED', savasana:'SAVASANA' };
const POST_WARMUP_LABEL = App.generator.POST_WARMUP_LABEL;
App.state.currentSetType = 'normal';          // set type for strength mode
App.state.strengthSetLog = [];                // per-set log for current workout [{name, type, reps, weight_kg, rpe}]
App.state.wasPausedBeforeInfo = false;
App.state.soundEnabled = true;
App.state.voiceEnabled = true;


App.core = {
  POST_WARMUP_LABEL,
  YOGA_PHASE_LABELS,
  cacheTimerEls,
  cmToFtIn,
  displayHeightUnit,
  displayWeightUnit,
  kgToLb,
  lbToKg,
  parseHeightInput
};
})();
