// Workout generator entry point: App.generator.generate(input).
//
// input = {
//   config,        // { type, duration, intensity, sets, yogaStyle, yogaExperience }
//   equipment,     // Set of selected equipment ids
//   yogaEquipment, // Set of yoga props
//   profile,       // user profile (capability.DEFAULT_PROFILE shape)
//   weightKg,      // body weight, for BMI
//   settings,      // exercise settings (capability.DEFAULT_EXERCISE_SETTINGS shape)
//   focus,         // { region: 'include' | 'increase' | 'exclude' }
//   goals,         // ordered goal ids, up to 3
//   db,            // exercise list (DB from js/exercises.js)
//   typeEquipment, // optional; defaults to App.generator.TYPE_EQUIPMENT
//   prevWorkout,   // the current workout (yoga starts from a copy of it)
// }
//
// Returns { workout, error }. `workout` is the array the app should hold
// afterwards; it is undefined when the app should keep its current workout
// (the paths that returned early before this was a module). `error` is the
// message to show, or null. Reads no app globals and touches no DOM.
(function () {
  'use strict';
  const G = (window.App = window.App || {}).generator = window.App.generator || {};

  // Warmup + `sets` rounds of the main exercises + cooldown, with rests set
  // and the total reconciled to totalSec. Cooldown entries are copied because
  // reconcileTotalTime lengthens them in place.
  function buildTimed(warmupEntries, mainExercises, cooldownEntries, sets, totalSec, config) {
    const workout = [...warmupEntries];
    for (let s = 0; s < sets; s++) {
      mainExercises.forEach(ex => workout.push(G.buildMainEntry(ex, config.type, config.intensity, s)));
    }
    cooldownEntries.forEach(e => workout.push({ ...e }));

    // Apply the intra/inter-set rest pattern based on position.
    G.applyInterSetRest(workout, config);
    // Clamp: intra-set rest should not exceed the exercise's work time (end-of-set rests exempt)
    if (config.type !== 'strength') {
      workout.forEach(e => {
        if (e.section === 'main' && !e.restReason && e.workSec > 0 && e.restSec > e.workSec) {
          e.restSec = e.workSec;
        }
      });
    }
    // Reconcile total time so it matches the user-selected duration.
    G.reconcileTotalTime(workout, totalSec, config);
    return workout;
  }

  function generateYoga(input) {
    const { config } = input;
    const profile = { ...input.profile, bmi: window.capability.computeBmi(input.weightKg, input.profile.height_cm || 170) };
    // The yoga generator fills the array in place and leaves it untouched when
    // the session is too short, so give it a copy of the current workout.
    const workout = input.prevWorkout.slice();
    window.yoga.generateYogaWorkout(config, input.focus, workout, config.yogaExperience, input.yogaEquipment, profile);
    if (workout.length === 0) {
      return { workout, error: 'Session too short for this yoga style. Try a longer duration.' };
    }
    // With the profile's safety limits applied, some styles (Yin, Restorative)
    // have almost no allowed poses. Refuse rather than show a near-empty session.
    if (G.scheduledSec(workout) < config.duration * 60 * 0.5) {
      return { workout: [], error: 'Your profile rules out most poses in this yoga style. Try Hatha or Vinyasa instead.' };
    }
    return { workout, error: null };
  }

  function labelPhases(workout) {
    // Pre-compute phase labels to avoid per-tick array scans
    let warmupCount = 0, cooldownCount = 0, warmupIdx = 0, cooldownIdx = 0;
    workout.forEach(w => {
      if (w.section === 'warmup') { warmupCount++; }
      if (w.section === 'cooldown') { cooldownCount++; }
    });
    warmupIdx = 0; cooldownIdx = 0;
    workout.forEach(w => {
      if (w.section === 'warmup') { warmupIdx++; w._phaseLabel = 'WARM-UP ' + warmupIdx + ' OF ' + warmupCount; }
      else if (w.section === 'cooldown') { cooldownIdx++; w._phaseLabel = 'COOLDOWN ' + cooldownIdx + ' OF ' + cooldownCount; }
    });
  }

  G.generate = function (input) {
    const { config, goals, settings, db } = input;
    if (config.type === 'yoga') return generateYoga(input);
    const isFlow = config.type === 'groundflow';
    // Mobility Ground Flow hides the focus chips, so ignore saved focus.
    const focus = isFlow ? { ...G.DEFAULT_FOCUS } : input.focus;

    const keep = (error) => ({ workout: undefined, error });
    const clear = (error) => ({ workout: [], error });

    // Pregnancy + HIIT is not a recommended combination — the available pool is
    // heavily restricted and the workouts become degenerate. Refuse cleanly.
    const bmi = window.capability.computeBmi(input.weightKg, input.profile.height_cm || 170);
    const profile = { ...input.profile, bmi };
    if (config.type === 'hiit' && profile.pregnancy_safe_only) {
      return clear('HIIT is not recommended during pregnancy. Try Conditioning, Functional, or a low-impact Yoga style instead.');
    }
    if (isFlow && profile.pregnancy_safe_only) return clear(G.GROUNDFLOW_REFUSAL);

    // Filter equipment to only type-relevant items (prevents using invisible equipment)
    const typeEquipment = input.typeEquipment || G.TYPE_EQUIPMENT;
    const relevant = typeEquipment[config.type] || typeEquipment.hiit;
    const equipment = new Set([...input.equipment].filter(eq => relevant.includes(eq)));

    const caps = window.capability.deriveCaps(profile);
    const sets = config.sets || 1;
    const totalSec = config.duration * 60;
    const wDur = G.warmupDuration(config.duration);
    const cdDur = G.cooldownDuration(config.duration, goals);
    const minMain = 60; // at least 1 minute of main work
    const minTotal = wDur + G.POST_WARMUP_REST + minMain + cdDur;
    if (totalSec < minTotal) {
      return keep('Session too short for a full warm-up + cooldown. Try at least ' + Math.ceil(minTotal / 60) + ' min.');
    }

    // Check that at least one region is includable.
    if (!Object.values(focus).some(s => s !== 'exclude')) {
      return keep('All regions are excluded. Tap a focus chip to include at least one.');
    }

    const usedNames = new Set();
    const warmupEntries = isFlow
      ? G.buildGroundflowWarmup(db, equipment, wDur, usedNames, caps, profile, settings)
      : G.buildWarmup(db, config.type, equipment, wDur, usedNames, caps, profile, settings);
    if (warmupEntries.length === 0) {
      return keep('No warm-up movements available for the selected equipment.');
    }

    // Main: filter type pool, apply focus.
    const excludedCats = new Set();
    Object.entries(focus).forEach(([region, st]) => {
      if (st === 'exclude') (G.REGIONS[region] || []).forEach(c => excludedCats.add(c));
    });
    // Mobility belongs in warmup/cooldown, not the main block.
    const MAIN_BLOCK_EXCLUDED_CATS = new Set(['mobility']);
    let pool = db.filter(e =>
      e.types.includes(config.type) &&
      window.capability.equipmentMatches(e, equipment) &&
      !excludedCats.has(e.cat) &&
      !MAIN_BLOCK_EXCLUDED_CATS.has(e.cat) &&
      (!isFlow || G.isGroundflowMain(e)) &&
      !usedNames.has(e.name) &&
      window.capability.isAllowed(e, caps, profile, settings)
    );
    if (isFlow && !G.groundflowViable(pool)) {
      return clear(equipment.has('mat') ? G.GROUNDFLOW_REFUSAL : G.GROUNDFLOW_NEEDS_MAT);
    }
    const MIN_POOL = 4;
    if (pool.length < MIN_POOL) {
      return keep(
        pool.length === 0
          ? 'No exercises match this type, equipment, and focus combination. Try fewer exclusions.'
          : 'Only ' + pool.length + ' exercise' + (pool.length === 1 ? '' : 's') +
            ' match the selected type / equipment / focus combination — that is not enough for a balanced session. Try widening equipment or focus.'
      );
    }

    // HIIT viability check: must have enough variety + at least one pull for balance.
    if (config.type === 'hiit') {
      const distinctCats = new Set(pool.map(e => e.cat));
      const hits = ['cardio', 'plyo', 'full-body'].filter(c => distinctCats.has(c)).length;
      const hasPull = ['pull-h', 'pull-v'].some(c => distinctCats.has(c));
      if (pool.length < 8 || hits < 2 || !hasPull) {
        return clear('Your profile blocks most HIIT moves. Try Conditioning or Functional instead.');
      }
    }

    // HIIT push fallback: the only HIIT-tagged pushes need a medicine ball or
    // are advanced (Plyo Push-Ups), so most beginner and elderly sessions had
    // no push at all. When the pool has none, add the gentle push variants.
    if (config.type === 'hiit' && !pool.some(e => e.cat === 'push-h' || e.cat === 'push-v') &&
        !excludedCats.has('push-h')) {
      pool = pool.concat(db.filter(e =>
        G.HIIT_PUSH_FALLBACK.includes(e.name) &&
        window.capability.equipmentMatches(e, equipment) &&
        !usedNames.has(e.name) &&
        window.capability.isAllowed(e, caps, profile, settings)
      ));
    }

    if (goals.length > 0) pool = G.applyGoalWeighting(pool, goals);
    if (G.hasLoadedEquipment(equipment)) pool = G.demoteFallbacks(pool);
    const mainCount = G.estimateMainCount(pool, {
      type: config.type, intensity: config.intensity, sets, totalSec,
      warmupSec: wDur, cooldownSec: cdDur, focus,
      maxPerSet: isFlow ? (sets <= 2 ? 20 : 10) : undefined,
    });
    pool = G.weightByDifficulty(pool, profile.fitness_level);
    if (config.type === 'strength') pool = G.prioritiseCompounds(pool, equipment);

    const mainExercises = isFlow
      ? G.pickGroundflowMain(pool, mainCount, usedNames, sets)
      : G.pickMainExercises(pool, config.type, mainCount, focus, usedNames);
    if (mainExercises.length === 0) {
      return keep('Could not assemble a main block. Try widening equipment or focus.');
    }

    // Cooldown — exclude warmup + main names; bias toward main muscle groups.
    const mainMuscles = new Set();
    mainExercises.forEach(ex => ex.muscles.forEach(m => mainMuscles.add(m)));
    const cooldownEntries = G.buildCooldown(db, config.type, equipment, mainMuscles, usedNames, caps, profile, settings, cdDur);
    if (cooldownEntries.length === 0) {
      return keep('No cooldown movements available. Make sure a mat is selected.');
    }

    // Build and time the session. If the picked main block overshoots the
    // duration, drop the last-picked exercise (required patterns are picked
    // first) and try again; refuse only when even one exercise won't fit.
    // Mobility Ground Flow keeps its closing flow and trims the moves before it.
    const tolSec = 30;
    let workout;
    for (;;) {
      workout = buildTimed(warmupEntries, mainExercises, cooldownEntries, sets, totalSec, config);
      if (G.scheduledSec(workout) <= totalSec + tolSec) break;
      if (isFlow ? !G.trimGroundflowRound(mainExercises, usedNames) : mainExercises.length <= 1) {
        return clear('Cannot fit ' + sets + ' set' + (sets === 1 ? '' : 's') + ' in ' + config.duration + ' min with the minimum rest. Try fewer sets or a longer session.');
      }
      if (!isFlow) usedNames.delete(mainExercises.pop().name);
    }

    labelPhases(workout);
    return { workout, error: null };
  };
})();
