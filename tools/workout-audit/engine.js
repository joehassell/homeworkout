'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');

// ── Load app modules into a sandboxed context ────────────
function loadAppModules(rootDir) {
  // Create a single shared sandbox context for all modules. It gets its own
  // Math object so each engine can seed Math.random without touching Node's.
  const sandbox = vm.createContext({
    window: {},
    console,
    Math: Object.create(Math), Date, Set, Map, Array, Object, String, Number, JSON, Error,
    parseInt, parseFloat, Infinity, NaN, isNaN, isFinite,
    setTimeout: () => {}, clearTimeout: () => {},
    setInterval: () => {}, clearInterval: () => {},
    crypto: { randomUUID: () => Date.now().toString(36) + Math.random().toString(36).slice(2) },
  });
  sandbox.window.Capacitor = null;
  sandbox.window.Entitlement = { isPro: () => true, canStartProgram: () => true };
  sandbox.window.ProgramState = { isTrialConsumed: () => false };

  const files = [
    'js/exercises.js', 'js/exercises-extended.js', 'js/exercises-groundflow.js', 'js/builder.js', 'js/capability.js',
    'js/templates-training.js', 'js/templates-yoga.js', 'js/templates.js', 'js/yoga-data.js', 'js/yoga.js',
    'js/programs.js', 'js/program-state.js', 'js/program-resolver.js',
    // The app's real workout generator (pure; reads no app globals).
    'js/app/generator/constants.js', 'js/app/generator/focus.js', 'js/app/generator/timing.js',
    'js/app/generator/blocks.js', 'js/app/generator/main-pool.js', 'js/app/generator/groundflow.js',
    'js/app/generator/generate.js',
  ];
  for (const f of files) {
    const filePath = path.join(rootDir, f);
    if (!fs.existsSync(filePath)) { console.warn('  Skipping missing: ' + f); continue; }
    let code = fs.readFileSync(filePath, 'utf8');
    // Hoist top-level const/let declarations to the sandbox by wrapping in a function
    // that assigns to the sandbox. For exercises.js, DB is a top-level const.
    // We wrap each file so its top-level declarations are captured.
    code = `(function(__sandbox) { ${code}\n; if (typeof DB !== 'undefined') { __sandbox.DB = DB; __sandbox.window.DB = DB; } if (typeof TEMPLATES !== 'undefined') __sandbox.TEMPLATES = TEMPLATES; })(this);`;
    vm.runInContext(code, sandbox, { filename: f });
  }

  return {
    sandboxMath: sandbox.Math,
    DB: sandbox.DB || sandbox.window.DB,
    builder: sandbox.window.builder,
    capability: sandbox.window.capability,
    yoga: sandbox.window.yoga,
    programs: sandbox.window.programs,
    ProgramResolver: sandbox.window.ProgramResolver,
    TEMPLATES: sandbox.TEMPLATES || sandbox.window.TEMPLATES,
    generator: sandbox.window.App.generator,
  };
}

// Same values as App.generator.DEFAULT_FOCUS (kept here so callers can build
// a focus map before loading the app).
const DEFAULT_FOCUS = { upper: 'include', upper_push: 'include', upper_pull: 'include', lower: 'include', core: 'include', full_body: 'include', posterior: 'include' };

// ── Seeded PRNG ──────────────────────────────────────────
function mulberry32(seed) {
  let s = seed | 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Generation engine ────────────────────────────────────
// Runs the app's own generator (App.generator.generate) with a seeded RNG.
function createEngine(app, seed) {
  const { DB, capability, generator } = app;
  const rng = seed != null ? mulberry32(seed) : Math.random.bind(Math);

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // Returns the workout entries, or null when the app would show an error.
  function generateWorkout(config, equipmentArr, profile, goals, focusState) {
    const heightCm = profile.height_cm || 170;
    // Audit profiles give a BMI; the app derives BMI from body weight.
    const weightKg = profile.bmi ? profile.bmi * (heightCm / 100) ** 2 : 70;
    const yogaConfig = config.type === 'yoga'
      ? { ...config, yogaStyle: config.yogaStyle || 'vinyasa', yogaExperience: config.yogaExperience || 'some' }
      : config;
    app.sandboxMath.random = rng;
    const res = generator.generate({
      config: yogaConfig,
      equipment: new Set(equipmentArr),
      yogaEquipment: new Set(equipmentArr),
      profile: { ...capability.DEFAULT_PROFILE, ...profile },
      weightKg,
      settings: { ...capability.DEFAULT_EXERCISE_SETTINGS },
      focus: focusState || { ...DEFAULT_FOCUS },
      goals: goals || [],
      db: DB,
      prevWorkout: [],
    });
    return res.error || !res.workout || res.workout.length === 0 ? null : res.workout;
  }

  // ── Program resolution ─────────────────────────────────
  function resolveProgram(programDef, profileObj, equipmentArr) {
    const snapshot = { ...capability.DEFAULT_PROFILE, ...profileObj, equipment: equipmentArr };
    const caps = capability.deriveCaps(snapshot);

    return programDef.weeks.map(week => ({
      week: week.week,
      theme: week.theme,
      rpe_target: week.rpe_target,
      deload: week.deload,
      days: week.days.map(day => {
        if (day.kind === 'rest' || day.kind === 'walk') return { ...day };
        if (!day.slot) return { ...day, resolved: null };

        // Use the app's ProgramResolver if available
        if (app.ProgramResolver && app.ProgramResolver.resolveSlot) {
          const resolved = app.ProgramResolver.resolveSlot(day.slot, snapshot, {}, {}, new Set(equipmentArr));
          return { ...day, resolved };
        }

        // Inline fallback
        if (day.slot.type === 'assessment') {
          return { ...day, resolved: { type: 'assessment', title: day.slot.title, tests: day.slot.tests } };
        }
        if (day.slot.type === 'inline') {
          const exercises = (day.slot.exercises || []).map(ex => {
            const dbEntry = DB.find(e => e.name === ex.name);
            const allowed = dbEntry && capability.isAllowed(dbEntry, caps, snapshot, {});
            if (allowed) return { ...ex };
            // Try swap alternatives
            for (const alt of (ex.swap_alternatives || [])) {
              const altDb = DB.find(e => e.name === alt);
              if (altDb && capability.isAllowed(altDb, caps, snapshot, {})) {
                return { ...ex, name: alt, original: ex.name };
              }
            }
            return { ...ex, needs_manual_swap: true, original: ex.name };
          });
          return { ...day, resolved: { type: 'inline', title: day.slot.title, exercises } };
        }
        return { ...day, resolved: null };
      })
    }));
  }

  return { generateWorkout, resolveProgram, shuffle };
}

module.exports = { loadAppModules, createEngine, DEFAULT_FOCUS };
