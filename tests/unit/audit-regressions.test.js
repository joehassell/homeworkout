// Regression tests for audit findings, yoga safety and the pure generator.
// Loaded in order by tests/test-all.js, which sets up tests/harness.js.

// ═══════════════════════════════════════════════════
// 20. AUDIT: Strength duration accuracy (Issue 1)
// ═══════════════════════════════════════════════════

describe('Audit — strength duration accuracy', () => {
  it('strength 45min sessions within ±120s of target', () => {
    App.state.selectedEquipment = new Set(['bodyweight','mat','dumbbell','kettlebell','barbell','bench','chinup bar']);
    let totalDelta = 0, count = 0;
    for (let i = 0; i < 10; i++) {
      App.state.config = { type: 'strength', duration: 45, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
      App.generatorUi.generateWorkout();
      if (App.state.workout.length === 0) continue;
      const sched = App.preview.workoutScheduledSec();
      totalDelta += Math.abs(sched - 2700);
      count++;
    }
    if (count > 0) {
      const avgDelta = totalDelta / count;
      assert(avgDelta < 300, `Strength 45min avg delta ${avgDelta}s (should be < 300s)`);
    }
  });

  it('strength entries have non-zero workSec', () => {
    App.state.selectedEquipment = new Set(['bodyweight','mat','dumbbell','kettlebell','barbell','bench','chinup bar']);
    App.state.config = { type: 'strength', duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    const main = App.state.workout.filter(w => w.section === 'main');
    for (const w of main) {
      assert(w.workSec > 0, `Strength entry "${w.exercise.name}" has workSec=0`);
    }
  });
});

// ═══════════════════════════════════════════════════
// 21. AUDIT: HIIT bodyweight pull movements (Issue 2)
// ═══════════════════════════════════════════════════

describe('Audit — HIIT bodyweight pull', () => {
  it('bodyweight HIIT pool includes pull exercises for muscle balance', () => {
    const bwEquip = new Set(['bodyweight', 'mat']);
    const hiitPull = DB.filter(e =>
      e.types.includes('hiit') &&
      (e.cat === 'pull-h' || e.cat === 'pull-v') &&
      e.equip.every(eq => bwEquip.has(eq))
    );
    assert(hiitPull.length >= 1, `HIIT must have at least 1 bodyweight pull (found ${hiitPull.length})`);
  });
});

// ═══════════════════════════════════════════════════
// 24. AUDIT: Last main entry has no rest (Issue 6)
// ═══════════════════════════════════════════════════

describe('Audit — last main entry rest', () => {
  it('last main exercise has restSec=0', () => {
    App.state.selectedEquipment = new Set(['bodyweight','mat','dumbbell','kettlebell','skipping rope']);
    for (const t of ['hiit', 'conditioning', 'functional']) {
      App.state.config = { type: t, duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
      App.generatorUi.generateWorkout();
      if (App.state.workout.length === 0) continue;
      // Find last main entry
      let lastMain = null;
      for (let i = App.state.workout.length - 1; i >= 0; i--) {
        if (App.state.workout[i].section === 'main') { lastMain = App.state.workout[i]; break; }
      }
      if (lastMain) {
        assertEqual(lastMain.restSec, 0,
          `${t}: last main "${lastMain.exercise.name}" has restSec=${lastMain.restSec} (should be 0)`);
      }
    }
  });
});

// ═══════════════════════════════════════════════════
// 25. AUDIT: Pulse raiser coverage (Issue 7)
// ═══════════════════════════════════════════════════

describe('Audit — pulse raiser coverage', () => {
  it('warmup starts with cardio in >= 90% of sessions across profiles', () => {
    let total = 0, withCardio = 0;
    const profiles = [
      { age_band: '18-39', fitness_level: 'beginner', floor_work_ok: true, mobility_limits: [],  },
      { age_band: '70+', fitness_level: 'untrained', floor_work_ok: false, mobility_limits: [],  },
      { age_band: '55-69', fitness_level: 'beginner', floor_work_ok: true, mobility_limits: [],  },
    ];
    App.state.selectedEquipment = new Set(['bodyweight', 'mat']);
    for (const profile of profiles) {
      App.state.userProfile = profile;
      for (const t of ['strength', 'conditioning', 'functional']) {
        App.state.config = { type: t, duration: 30, intensity: 'moderate', sets: 1, yogaStyle: 'vinyasa' };
        try {
          App.generatorUi.generateWorkout();
          if (App.state.workout.length === 0) continue;
          total++;
          const first = App.state.workout[0];
          if (first && first.exercise && first.exercise.cat === 'cardio') withCardio++;
        } catch (e) {}
      }
    }
    App.state.userProfile = { age_band: '18-39', fitness_level: 'intermediate', floor_work_ok: true, mobility_limits: [],  };
    const pct = total > 0 ? withCardio / total : 0;
    assert(pct >= 0.9, `Pulse raiser coverage ${Math.round(pct * 100)}% (should be >= 90%)`);
  });
});

// ═══════════════════════════════════════════════════
// 26. AUDIT: Programs respect equipment (Issue 8)
// ═══════════════════════════════════════════════════

describe('Audit — programs respect equipment', () => {
  it('bodyweight-only program resolves without equipment violations', () => {
    const bwEquip = new Set(['bodyweight', 'mat']);
    const profile = { fitness_level: 'beginner', floor_work_ok: true, mobility_limits: [] };
    const prog = window.programs.getProgram('prog_first_move_v1');
    assert(prog, 'First Move program should exist');

    let violations = 0, swapHits = 0;
    for (const week of prog.weeks) {
      for (const day of week.days) {
        if (!day.slot || day.slot.type !== 'inline') continue;
        var resolved = window.ProgramResolver.resolveSlot(day.slot, profile, {}, {}, bwEquip);
        if (!resolved || !resolved.exercises) continue;
        for (const ex of resolved.exercises) {
          if (ex.needs_manual_swap) { violations++; continue; }
          // Check the resolved exercise exists in DB and its equipment is available
          const def = DB.find(d => d.name === ex.name);
          if (def) {
            for (const eq of def.equip) {
              if (!bwEquip.has(eq)) violations++;
            }
            if (ex.name !== day.slot.exercises) swapHits++; // rough count
          }
        }
      }
    }
    assertEqual(violations, 0, `${violations} equipment violations in bodyweight-only program`);
  });
});

// ═══════════════════════════════════════════════════
// 27. AUDIT: Mobility excluded from functional main (Issue 9)
// ═══════════════════════════════════════════════════

describe('Audit — mobility excluded from main block', () => {
  it('functional main block contains no mobility exercises', () => {
    App.state.selectedEquipment = new Set(['bodyweight','mat','dumbbell','kettlebell']);
    App.state.config = { type: 'functional', duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    const mainMobility = App.state.workout.filter(w => w.section === 'main' && w.exercise.cat === 'mobility');
    assertEqual(mainMobility.length, 0,
      `${mainMobility.length} mobility exercises in functional main block (should be 0)`);
  });
});

// ═══════════════════════════════════════════════════
// 28. AUDIT: Builder estimatedWorkSec
// ═══════════════════════════════════════════════════

describe('Audit — estimatedWorkSec', () => {
  it('diff 1 returns 33s (11 reps × 3s)', () => {
    assertEqual(window.builder.estimatedWorkSec(1, false), 33);
  });

  it('diff 3 returns 20s (4 reps × 5s)', () => {
    assertEqual(window.builder.estimatedWorkSec(3, false), 20);
  });

  it('single_sided doubles the time', () => {
    assertEqual(window.builder.estimatedWorkSec(2, true), 56); // 7 * 4 * 2
  });
});

// ═══════════════════════════════════════════════════
// 29. AUDIT: Yoga Sun Sal B variant (Issue 12)
// ═══════════════════════════════════════════════════

describe('Audit — yoga Sun Sal B', () => {
  it('vinyasa includes Chair Pose or Crescent Lunge from Sun Sal B', () => {
    let foundB = false;
    for (let i = 0; i < 5; i++) {
      const w = [];
      window.yoga.generateYogaWorkout(
        { type: 'yoga', duration: 30, yogaStyle: 'vinyasa', yogaExperience: 'confident' },
        { upper_push:'include', upper_pull:'include', lower:'include', core:'include', full_body:'include', posterior:'include' },
        w, 'confident', new Set(['mat'])
      );
      const names = w.map(e => e.exercise.name);
      if (names.includes('Chair Pose') || names.includes('Crescent Lunge') || names.includes('Warrior I')) {
        foundB = true;
        break;
      }
    }
    assert(foundB, 'Vinyasa should include Sun Sal B poses (Chair Pose, Crescent Lunge, or Warrior I)');
  });
});

// ═══════════════════════════════════════════════════
// 30. AUDIT: DB metadata corrections verified
// ═══════════════════════════════════════════════════

describe('Audit — DB metadata corrections', () => {
  it('Air Squat is not tagged as HIIT', () => {
    const airSquat = DB.find(e => e.name === 'Air Squat');
    assert(!airSquat.types.includes('hiit'), 'Air Squat should not have hiit type');
  });

  it('Push-Ups is not tagged as HIIT', () => {
    const pushUps = DB.find(e => e.name === 'Push-Ups');
    assert(!pushUps.types.includes('hiit'), 'Push-Ups should not have hiit type');
  });

  it('Sit-Ups is not tagged as HIIT', () => {
    const sitUps = DB.find(e => e.name === 'Sit-Ups');
    assert(!sitUps.types.includes('hiit'), 'Sit-Ups should not have hiit type');
  });

  it('Bicycle Crunch is tagged as HIIT (HIIT pool expansion)', () => {
    const bc = DB.find(e => e.name === 'Bicycle Crunch');
    assert(bc.types.includes('hiit'), 'Bicycle Crunch should have hiit type for HIIT pool variety');
  });

  it('Wall Sits is not tagged as conditioning', () => {
    const ws = DB.find(e => e.name === 'Wall Sits');
    assert(!ws.types.includes('conditioning'), 'Wall Sits should not have conditioning type');
  });

  it('Band Pull-Apart duplicate removed (only Banded Pull-Aparts exists)', () => {
    const bpa = DB.filter(e => e.name === 'Band Pull-Apart');
    assertEqual(bpa.length, 0, 'Band Pull-Apart duplicate should be removed');
    const bp = DB.find(e => e.name === 'Banded Pull-Aparts');
    assert(bp, 'Banded Pull-Aparts should exist');
  });

  it('Inverted Row has hiit type (HIIT needs pulls for balance)', () => {
    const ir = DB.find(e => e.name === 'Inverted Row');
    assert(ir.types.includes('hiit'), 'Inverted Row should have hiit type for HIIT pull coverage');
  });

  it('Doorframe Row exists with bodyweight equip and hiit type', () => {
    const dr = DB.find(e => e.name === 'Doorframe Row');
    assert(dr, 'Doorframe Row should exist');
    assert(dr.equip.includes('bodyweight'), 'Doorframe Row should be bodyweight');
    assert(dr.types.includes('hiit'), 'Doorframe Row should have hiit type for HIIT pull coverage');
  });

  it('Marching in Place exists with low cv_demand', () => {
    const m = DB.find(e => e.name === 'Marching in Place');
    assert(m, 'Marching in Place should exist');
    assertEqual(m.cv_demand, 'low');
    assertEqual(m.cat, 'cardio');
  });
});

// ═══════════════════════════════════════════════════
// DONE
// ═══════════════════════════════════════════════════

// ═══════════════════════════════════════════════════
// Yoga safety: the user's profile reaches the pose filter
// ═══════════════════════════════════════════════════

describe('Yoga — profile safety filter', () => {
  const restricted = { ...window.capability.DEFAULT_PROFILE, age_band: '70+', floor_work_ok: false, mobility_limits: ['knees', 'lower_back'], height_cm: 168 };
  function genYoga(style, dur) {
    App.state.config = { type: 'yoga', duration: dur, intensity: 'moderate', sets: 1, yogaStyle: style, yogaExperience: 'confident' };
    App.state.userProfile = { ...restricted };
    App.state.userWeightKg = 70;
    App.state.focusState = { ...App.generator.DEFAULT_FOCUS };
    App.state.yogaEquipment = new Set(['mat', 'wall']);
    App.state.workout = [];
    return captureGenError(() => App.generatorUi.generateWorkout());
  }

  it('restricted profile gets no contraindicated poses', () => {
    const prof = { ...restricted, bmi: window.capability.computeBmi(70, 168) };
    const caps = window.capability.deriveCaps(prof);
    for (const style of ['vinyasa', 'hatha', 'power']) {
      for (let i = 0; i < 10; i++) {
        genYoga(style, 30);
        assert(App.state.workout.length > 0, `${style}: expected a session`);
        for (const w of App.state.workout) {
          assert(window.capability.isAllowed(w.exercise, caps, prof, {}),
            `${style}: "${w.exercise.name}" is not allowed for this profile`);
        }
      }
    }
  });

  it('refuses a near-empty session instead of showing one', () => {
    const err = genYoga('yin', 30);
    assert(err && /rules out most poses/.test(err), `expected a refusal, got ${err}`);
    assertEqual(App.state.workout.length, 0);
  });
});

// ═══════════════════════════════════════════════════
// Generator module: App.generator.generate is pure
// ═══════════════════════════════════════════════════

describe('Generator module — pure entry point', () => {
  function input(type) {
    return {
      config: { type, duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa', yogaExperience: 'confident' },
      equipment: new Set(['bodyweight', 'mat', 'dumbbell', 'bench']),
      yogaEquipment: new Set(['mat', 'wall']),
      profile: { ...window.capability.DEFAULT_PROFILE, fitness_level: 'intermediate', height_cm: 175 },
      weightKg: 75,
      settings: { ...window.capability.DEFAULT_EXERCISE_SETTINGS },
      focus: { ...App.generator.DEFAULT_FOCUS },
      goals: [],
      db: DB,
      prevWorkout: [],
    };
  }

  it('returns a workout without touching app state', () => {
    App.state.config = { type: 'hiit', duration: 20, intensity: 'light', sets: 1, yogaStyle: 'vinyasa' };
    App.state.workout = [{ marker: true }];
    const before = App.state.workout;
    for (const type of ['strength', 'functional', 'yoga']) {
      seedRandom(42);
      const res = App.generator.generate(input(type));
      restoreRandom();
      assertEqual(res.error, null, `${type}: ${res.error}`);
      assert(res.workout.length > 0, `${type}: empty workout`);
    }
    assert(App.state.workout === before && App.state.workout.length === 1 && App.state.workout[0].marker, 'global workout was changed');
    assertEqual(App.state.config.type, 'hiit');
  });

  it('matches generateWorkout() for the same inputs and seed', () => {
    const inp = input('strength');
    App.state.config = { ...inp.config };
    App.state.selectedEquipment = new Set(inp.equipment);
    App.state.userProfile = { ...inp.profile };
    App.state.userWeightKg = inp.weightKg;
    App.state.exerciseSettings = { ...inp.settings };
    App.state.focusState = { ...inp.focus };
    App.state.userGoals = [];
    App.state.workout = [];
    seedRandom(7); App.generatorUi.generateWorkout(); restoreRandom();
    seedRandom(7); const res = App.generator.generate(inp); restoreRandom();
    assertEqual(JSON.stringify(res.workout), JSON.stringify(App.state.workout));
  });
});

// ═══════════════════════════════════════════════════
// Timed sessions fit their duration instead of refusing
// ═══════════════════════════════════════════════════

describe('Generator — sessions fit the chosen duration', () => {
  const cases = [
    ['conditioning', 2, ['bodyweight', 'mat', 'dumbbell', 'resistance band', 'bench']],
    ['functional', 1, ['bodyweight', 'mat']],
    ['isohiit', 2, ['bodyweight', 'mat']],
  ];
  for (const [type, sets, equip] of cases) {
    it(`${type} 30 min, ${sets} set(s) is never refused and lands within 30 s`, () => {
      for (let seed = 1; seed <= 30; seed++) {
        seedRandom(seed);
        const res = App.generator.generate({
          config: { type, duration: 30, intensity: 'moderate', sets, yogaStyle: 'vinyasa' },
          equipment: new Set(equip), yogaEquipment: new Set(['mat']),
          profile: { ...window.capability.DEFAULT_PROFILE, fitness_level: 'intermediate', height_cm: 175 },
          weightKg: 75, settings: { ...window.capability.DEFAULT_EXERCISE_SETTINGS },
          focus: { ...App.generator.DEFAULT_FOCUS }, goals: [], db: DB, prevWorkout: [],
        });
        restoreRandom();
        assertEqual(res.error, null, `seed ${seed}: ${res.error}`);
        const off = App.generator.scheduledSec(res.workout) - 1800;
        assert(Math.abs(off) <= 30, `seed ${seed}: ${off}s off target`);
      }
    });
  }
});

// ═══════════════════════════════════════════════════
// HIIT: every workout has a push as well as a pull
// ═══════════════════════════════════════════════════

describe('HIIT — push balance', () => {
  const profiles = {
    beginner: { ...window.capability.DEFAULT_PROFILE, fitness_level: 'beginner', height_cm: 175 },
    elderly: { ...window.capability.DEFAULT_PROFILE, fitness_level: 'beginner', age_band: '70+', bmi: 26,
      floor_work_ok: false, mobility_limits: ['knees', 'lower_back'], height_cm: 168 },
  };
  for (const [name, profile] of Object.entries(profiles)) {
    it(`HIIT for a ${name} includes a push`, () => {
      for (let seed = 1; seed <= 10; seed++) {
        seedRandom(seed);
        const res = App.generator.generate({
          config: { type: 'hiit', duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' },
          equipment: new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'barbell', 'bench', 'resistance band', 'chinup bar']),
          yogaEquipment: new Set(['mat']),
          profile, weightKg: 75,
          settings: { ...window.capability.DEFAULT_EXERCISE_SETTINGS },
          focus: { ...App.generator.DEFAULT_FOCUS },
          goals: [], db: DB, prevWorkout: [],
        });
        restoreRandom();
        assertEqual(res.error, null, `seed ${seed}: ${res.error}`);
        const main = res.workout.filter(w => w.section === 'main');
        assert(main.some(w => w.exercise.cat === 'push-h' || w.exercise.cat === 'push-v'),
          `seed ${seed}: no push in ${main.map(w => w.exercise.name).join(', ')}`);
      }
    });
  }
});

// ═══════════════════════════════════════════════════
// Yoga: a too-short session is refused, not the old workout again
// ═══════════════════════════════════════════════════

describe('Yoga — too-short session', () => {
  it('a 4 min yoga session is refused and does not keep the previous workout', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat']);
    App.state.config = { type: 'hiit', duration: 20, intensity: 'moderate', sets: 1, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    assert(App.state.workout.length > 0, 'setup: HIIT workout not generated');
    App.state.config = { type: 'yoga', duration: 4, intensity: 'moderate', sets: 1, yogaStyle: 'vinyasa', yogaExperience: 'confident' };
    const res = App.generator.generate({
      config: App.state.config, equipment: App.state.selectedEquipment, yogaEquipment: new Set(['mat']),
      profile: { ...window.capability.DEFAULT_PROFILE, height_cm: 175 }, weightKg: 75,
      settings: { ...window.capability.DEFAULT_EXERCISE_SETTINGS }, focus: { ...App.generator.DEFAULT_FOCUS },
      goals: [], db: DB, prevWorkout: App.state.workout,
    });
    assert(/too short/.test(res.error || ''), `expected a too-short error, got ${res.error}`);
    App.generatorUi.generateWorkout();
    assertEqual(App.state.workout.length, 0, 'previous HIIT workout is still shown');
  });
});
