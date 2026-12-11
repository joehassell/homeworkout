// Workout generator: tables and small pure helpers.
// Part of App.generator (see js/app/generator/generate.js for the entry point).
(function () {
  'use strict';
  const G = (window.App = window.App || {}).generator = window.App.generator || {};

  // Body region → exercise categories. PDR §6.5 region taxonomy mapped to existing cats.
  G.REGIONS = {
    upper:      ['push-h', 'push-v', 'pull-h', 'pull-v'],
    upper_push: ['push-h', 'push-v'],
    upper_pull: ['pull-h', 'pull-v'],
    lower:      ['lower-squat', 'lower-hinge'],
    core:       ['core', 'isometric'],
    full_body:  ['full-body', 'plyo', 'carry', 'animal', 'flow', 'cardio'],
    posterior:  ['mobility'],
  };
  G.FOCUS_STATES = ['include', 'increase', 'exclude'];
  G.DEFAULT_FOCUS = { upper:'include', upper_push:'include', upper_pull:'include', lower:'include', core:'include', full_body:'include', posterior:'include' };

  // Warmup category preferences per workout type (in priority order). Cardio always first → pulse raiser.
  G.WARMUP_POOL_BY_TYPE = {
    strength:     ['cardio', 'mobility', 'pull-h', 'push-h', 'lower-squat', 'lower-hinge', 'core'],
    hiit:         ['cardio', 'mobility', 'lower-squat', 'core'],
    conditioning: ['cardio', 'mobility', 'lower-squat', 'core'],
    functional:   ['cardio', 'mobility', 'lower-squat', 'core', 'lower-hinge'],
  };
  G.COOLDOWN_CATS_BY_TYPE = {
    hiit: ['cardio', 'mobility'],
    conditioning: ['cardio', 'mobility'],
    strength: ['mobility'],
    functional: ['mobility', 'cardio'],  // active recovery is appropriate for functional
  };

  // Per-set rest seconds keyed by derived intensity (PDR §6.4 mapping).
  // SET_REST varies by type — strength gets longer rests, HIIT gets shorter.
  G.SET_REST_BY_TYPE = {
    strength:     { light: 60, moderate: 90, high: 150, very_high: 240 },
    _default:     { light: 45, moderate: 75, high: 120, very_high: 180 },
  };
  G.SET_REST = G.SET_REST_BY_TYPE.strength; // initial default; call sites use setRestFor(type)
  G.SET_REST_REASON = {
    light: 'Light set — 1 min',
    moderate: 'Moderate set — 90 s',
    high: 'High intensity — 2 min',
    very_high: 'Top set — 3 min',
  };

  // Equipment that is relevant to each workout type; the rest of the user's
  // kit is ignored for that type.
  G.TYPE_EQUIPMENT = {
    strength: ['bodyweight','mat','skipping rope','dumbbell','kettlebell','bench','barbell','chinup bar','medicine ball',
      'resistance band','trx','parallettes','bosu ball','aerobic step','ez curl bar','power rack','smith machine','flat bench','incline bench',
      'decline bench','preacher curl bench','olympic platform','cable column','cable crossover','lat pulldown',
      'seated cable row','chest press machine','shoulder press machine','pec deck','rear delt fly',
      'leg press','leg extension','seated leg curl','lying leg curl','hip abductor','hip adductor',
      'calf raise machine','assisted pull-up/dip','hack squat','belt squat','t-bar row',
      'iso-lateral chest press','iso-lateral row','iso-lateral shoulder press','iso-lateral pulldown',
      'back extension bench','glute-ham developer','reverse hyper'],
    hiit: ['bodyweight','mat','dumbbell','kettlebell','skipping rope','medicine ball','resistance band',
      'bosu ball','aerobic step','treadmill','stationary bike upright','elliptical','rowing machine','air bike','ski erg','sled'],
    conditioning: ['bodyweight','mat','dumbbell','kettlebell','skipping rope','medicine ball','resistance band',
      'bench','chinup bar','bosu ball','aerobic step','treadmill','stationary bike upright','stationary bike recumbent','elliptical',
      'rowing machine','stair climber','air bike','ski erg','sled'],
    functional: ['bodyweight','mat','skipping rope','dumbbell','kettlebell','bench','medicine ball','resistance band',
      'chinup bar','trx','parallettes','bosu ball','aerobic step','barbell','cable column','sled'],
    yoga: ['mat'],
    groundflow: ['bodyweight','mat'],
  };

  // Display names for workout types whose id doesn't read well in capitals.
  G.TYPE_LABELS = { groundflow: 'Mobility Ground Flow' };
  // Upper-case tag shown on preview, done, history and saved workouts.
  G.typeTag = function (type) {
    return String(G.TYPE_LABELS[type] || type || '').toUpperCase();
  };

  G.POST_WARMUP_REST = 60;       // PDR §6.1, A.5.3
  G.POST_WARMUP_LABEL = 'Rest  - get ready';
  G.COOLDOWN_PER_MOVE = 60;      // 5 holds at 60s = 300s
  G.WARMUP_PER_MOVE = 60;        // 60s per warmup movement (3-5 movements typical)
  G.PULSE_RAISER_DUR = 60;
  // Push moves HIIT falls back to when its own pool has no push (generate.js).
  G.HIIT_PUSH_FALLBACK = ['Knee Push-Ups', 'Wall Push-Ups'];

  G.LOADED_EQUIP = ['dumbbell', 'kettlebell', 'barbell'];

  G.cooldownCatsFor = function (type) {
    return G.COOLDOWN_CATS_BY_TYPE[type] || ['mobility'];
  };

  G.setRestFor = function (type) {
    return G.SET_REST_BY_TYPE[type] || G.SET_REST_BY_TYPE._default;
  };

  G.cooldownDuration = function (sessionMin, goals) {
    let base = 300;
    if (sessionMin >= 60) base = 480;
    else if (sessionMin >= 45) base = 360;
    if (goals && (goals.includes('mobility') || goals.includes('flexibility'))) {
      base = Math.round(base * 1.5);
    }
    // Cap cooldown to prevent excessive duration (max 10 min)
    return Math.min(base, 600);
  };

  G.warmupDuration = function (durationMin) {
    // PDR Appendix A.5.1, hard floor 3 min.
    if (durationMin >= 60) return 360;
    if (durationMin >= 45) return 300;
    if (durationMin >= 30) return 240;
    return 180;
  };

  G.deriveIntensity = function (exercise, type, intensitySetting) {
    if (type === 'strength') {
      if (exercise.diff === 3) return 'very_high';   // 3-5 reps
      if (exercise.diff === 2) return 'high';        // 6-8 reps
      return 'moderate';                              // 10-12 reps
    }
    if (type === 'hiit') {
      if (intensitySetting === 'high' || exercise.cat === 'plyo' || exercise.diff === 3) return 'very_high';
      if (exercise.diff === 2 || intensitySetting === 'moderate') return 'high';
      return 'moderate';
    }
    // conditioning, functional
    if (intensitySetting === 'high' || exercise.diff === 3) return 'high';
    if (exercise.cat === 'mobility' || exercise.cat === 'isometric' || exercise.diff === 1) return 'light';
    return 'moderate';
  };

  G.shuffle = function (arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  // Repeat each item `copies(item)` times, shuffle, then keep the first copy
  // of each name. Items with more copies tend to land earlier. Uses the same
  // Math.random calls as the hand-written loops it replaces.
  G.weightedShuffle = function (pool, copies) {
    const expanded = [];
    pool.forEach(e => {
      const n = copies(e);
      for (let i = 0; i < n; i++) expanded.push(e);
    });
    G.shuffle(expanded);
    const seen = new Set();
    return expanded.filter(e => !seen.has(e.name) && seen.add(e.name));
  };
})();
