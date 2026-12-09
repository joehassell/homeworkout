/**
 * Characterisation ("golden master") cases for the workout generator and the
 * other randomised builders. Each case resets every input the code reads,
 * seeds Math.random, runs the real code, and records the full output.
 *
 * Requires tests/harness.js to have been loaded first (it defines the app
 * globals and seedRandom).
 *
 * The recorded output is compared against golden.json by golden.test.js.
 * Regenerate deliberately with: npm run test:golden:update
 */
'use strict';

const crypto = require('crypto');
const { PROFILES, EQUIPMENT } = require('../../tools/workout-audit/profiles.js');

const TYPES = ['strength', 'hiit', 'isohiit', 'conditioning', 'functional'];
const DURATIONS = [15, 30, 45];
const SETS = [1, 2, 3];
const INTENSITIES = ['light', 'moderate', 'high'];
const YOGA_STYLES = ['vinyasa', 'hatha', 'yin', 'power', 'restorative'];
const YOGA_EXPERIENCE = ['new', 'some', 'confident', 'experienced'];
const YOGA_EQUIP = { mat: ['mat', 'wall'], props: ['mat', 'wall', 'block', 'strap', 'bolster', 'blanket'] };
const FOCUS_VARIANTS = {
  all: null,
  upperBoost: { upper: 'increase' },
  noLower: { lower: 'exclude' },
  coreOnly: { upper: 'exclude', upper_push: 'exclude', upper_pull: 'exclude', lower: 'exclude', full_body: 'exclude', posterior: 'exclude' },
};
const GOAL_VARIANTS = { none: [], weightLoss: ['weight-loss'], strengthMob: ['strength', 'mobility'] };

function seedFor(id) {
  return crypto.createHash('sha1').update(id).digest().readUInt32LE(0);
}

// Entry → plain data. The exercise object is replaced by its name; every
// other field is kept so any change to timing, labels or flags shows up.
function serialiseEntry(e) {
  const out = {};
  for (const k of Object.keys(e).sort()) {
    const v = e[k];
    if (k === 'exercise') out.exercise = v && v.name;
    else if (typeof v === 'function') continue;
    else out[k] = v;
  }
  return out;
}

function resetState(c) {
  App.state.config = {
    type: c.type, duration: c.duration, intensity: c.intensity || 'moderate',
    sets: c.sets || 1, yogaStyle: c.yogaStyle || 'vinyasa',
  };
  if (c.yogaExperience) App.state.config.yogaExperience = c.yogaExperience;
  App.state.selectedEquipment = new Set(c.equipment);
  App.state.yogaEquipment = new Set(c.yogaEquip || ['mat', 'wall']);
  App.state.userProfile = { ...window.capability.DEFAULT_PROFILE, ...c.profile };
  App.state.userWeightKg = 70;
  App.state.exerciseSettings = { ...window.capability.DEFAULT_EXERCISE_SETTINGS };
  App.state.focusState = { ...DEFAULT_FOCUS, ...(c.focus || {}) };
  App.state.userGoals = (c.goals || []).slice();
  App.state.workout = [];
  App.state.activeTemplateName = null;
}

function runGenerateCase(c) {
  resetState(c);
  let error = null;
  const origShowGenError = showGenError;
  showGenError = (msg) => { error = msg; };
  seedRandom(seedFor(c.id));
  try {
    generateWorkout();
  } catch (e) {
    error = 'THREW: ' + e.message;
  } finally {
    restoreRandom();
    showGenError = origShowGenError;
  }
  return { error, workout: App.state.workout.map(serialiseEntry) };
}

function generatorCases() {
  const cases = [];
  for (const [pn, profile] of Object.entries(PROFILES))
    for (const [en, equipment] of Object.entries(EQUIPMENT))
      for (const type of TYPES)
        for (const duration of DURATIONS)
          for (const sets of SETS)
            for (const intensity of INTENSITIES)
              cases.push({ id: `gen/${type}/${duration}m/${sets}s/${intensity}/${en}/${pn}`, type, duration, sets, intensity, equipment, profile });

  // Focus and goal variants on a smaller base.
  for (const [fn, focus] of Object.entries(FOCUS_VARIANTS))
    for (const [gn, goals] of Object.entries(GOAL_VARIANTS))
      for (const type of TYPES)
        for (const en of ['none', 'home'])
          cases.push({ id: `gen-focus/${type}/${fn}/${gn}/${en}`, type, duration: 30, sets: 2, intensity: 'moderate', equipment: EQUIPMENT[en], profile: PROFILES.intermediate, focus, goals });

  // Yoga.
  for (const [pn, profile] of Object.entries(PROFILES))
    for (const yogaStyle of YOGA_STYLES)
      for (const yogaExperience of YOGA_EXPERIENCE)
        for (const duration of [10, 20, 30, 45])
          for (const [qn, yogaEquip] of Object.entries(YOGA_EQUIP))
            cases.push({ id: `yoga/${yogaStyle}/${yogaExperience}/${duration}m/${qn}/${pn}`, type: 'yoga', duration, yogaStyle, yogaExperience, yogaEquip, equipment: ['mat'], profile });
  return cases;
}

function templateResults() {
  const out = {};
  window.templates.TEMPLATES.forEach((tpl, i) => {
    const id = `tpl/${i}/${tpl.name}`;
    seedRandom(seedFor(id));
    try {
      out[id] = JSON.stringify(window.templates.buildWorkoutFromTemplate(tpl).map(serialiseEntry));
    } catch (e) {
      out[id] = 'THREW: ' + e.message;
    } finally {
      restoreRandom();
    }
  });
  return out;
}

function resolverResults() {
  const out = {};
  window.programs.PROGRAMS.forEach(p => {
    p.weeks.forEach(w => {
      w.days.forEach(d => {
        for (const [pn, profile] of Object.entries(PROFILES))
          for (const [en, equipment] of Object.entries(EQUIPMENT)) {
            const id = `prog/${p.id}/w${w.week}/d${d.day}/${en}/${pn}`;
            seedRandom(seedFor(id));
            try {
              const snap = { ...window.capability.DEFAULT_PROFILE, ...profile };
              const r = window.ProgramResolver.resolveSlot(d.slot, snap, {}, {}, new Set(equipment));
              out[id] = JSON.stringify(r, (k, v) => (v instanceof Set ? [...v] : v));
            } catch (e) {
              out[id] = 'THREW: ' + e.message;
            } finally {
              restoreRandom();
            }
          }
      });
    });
  });
  return out;
}

function planResults() {
  const out = {};
  for (const goals of [[], ['strength'], ['cardio-fitness'], ['weight-loss'], ['mobility'], ['flexibility'], ['recovery'], ['general']]) {
    for (const recent of [[], ['hiit', 'hiit', 'strength'], ['yoga']]) {
      const id = `plan/${goals.join('+') || 'none'}/${recent.join('+') || 'fresh'}`;
      const dist = planDistribution(goals);
      const r = recent.slice();
      const days = [];
      for (let i = 0; i < 7; i++) days.push(pickTypeForDay(dist, r, i));
      out[id] = JSON.stringify({ dist, days });
    }
  }
  return out;
}

/** Returns { id: canonical JSON string } for every case. */
function runAll() {
  const results = {};
  for (const c of generatorCases()) results[c.id] = JSON.stringify(runGenerateCase(c));
  Object.assign(results, templateResults(), resolverResults(), planResults());
  return results;
}

function hash(s) {
  return crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
}

// A fixed, readable sample kept in full in golden.json so a failing hash
// can be inspected without re-running old code.
function isFullSnapshot(id) {
  return /^gen\/(strength|hiit|conditioning|functional|isohiit)\/30m\/2s\/moderate\/(none|full)\/(intermediate|elderly)$/.test(id) ||
    /^yoga\/(vinyasa|yin|restorative)\/confident\/30m\/mat\/(intermediate|limited)$/.test(id) ||
    /^tpl\/[0-4]\//.test(id);
}

module.exports = { runAll, hash, isFullSnapshot, serialiseEntry, seedFor };
