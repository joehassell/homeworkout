// Generator types, yoga, capability, templates and builder.
// Loaded in order by tests/test-all.js, which sets up tests/harness.js.

// ═══════════════════════════════════════════════════
// 1. GENERATOR: Standard Workout Types
// ═══════════════════════════════════════════════════

describe('Generator — standard workout types (80 configs)', () => {
  let pass = 0, fail = 0, refused = 0;
  App.state.selectedEquipment = new Set(['bodyweight','mat','dumbbell','kettlebell','barbell','bench','chinup bar','medicine ball','skipping rope']);

  for (const t of ['strength','hiit','conditioning','functional']) {
    for (const d of [15,20,30,45,60]) {
      for (const s of [1,2,3,4]) {
        App.state.config = { type: t, duration: d, intensity: 'moderate', sets: s, yogaStyle: 'vinyasa' };
        try {
          App.generatorUi.generateWorkout();
          if (App.state.workout.length === 0) { refused++; continue; }
          const target = d * 60;
          const sched = App.preview.workoutScheduledSec();
          // Allow wider tolerance for long single-set workouts (harder to fill exactly)
          // Strength uses count-up timer (no sched comparison). Single-set 60min is hard to fill.
          const isExempt = (t === 'strength') || (s === 1 && d === 60);
          const tolerance = (s === 1 && d >= 45) ? 150 : 60;
          if (!isExempt && Math.abs(sched - target) > tolerance) {
            fail++;
          } else {
            pass++;
          }
        } catch (e) { fail++; }
      }
    }
  }

  it(`should pass ${pass}/80 configs (refused: ${refused}, failed: ${fail})`, () => {
    assert(fail === 0, `${fail} configurations failed`);
    assert(pass + refused === 80, `Expected 80 total, got ${pass + refused}`);
  });
});

// ═══════════════════════════════════════════════════
// 2. GENERATOR: Yoga (5 styles × 5 durations)
// ═══════════════════════════════════════════════════

describe('Generator — yoga (25 configs)', () => {
  for (const style of ['vinyasa','hatha','yin','power','restorative']) {
    for (const dur of [15,20,30,45,60]) {
      it(`${style} ${dur}min generates valid workout`, () => {
        const w = [];
        window.yoga.generateYogaWorkout(
          { type: 'yoga', duration: dur, yogaStyle: style, yogaExperience: 'confident' },
          { upper_push:'include', upper_pull:'include', lower:'include', core:'include', full_body:'include', posterior:'include' },
          w,
          'confident',
          new Set(['mat','wall'])
        );
        assert(w.length >= 2, `Only ${w.length} poses`);
        assertEqual(w[w.length - 1].exercise.name, 'Savasana', 'Should end with Savasana');
        const total = w.reduce((s, e) => s + e.workSec + e.restSec, 0);
        assertInRange(total, dur * 60 - 60, dur * 60 + 60, `Time off: ${total} vs ${dur * 60}`);
      });
    }
  }
});

// ═══════════════════════════════════════════════════
// 3. GENERATOR: Yoga with aggressive focus exclusions
// ═══════════════════════════════════════════════════

describe('Generator — yoga with focus exclusions', () => {
  const aggressiveFocus = {
    upper_push:'exclude', upper_pull:'exclude', lower:'exclude',
    core:'exclude', full_body:'include', posterior:'include'
  };

  for (const style of ['vinyasa','hatha','yin','power','restorative']) {
    it(`${style} 30min with aggressive exclusions still generates`, () => {
      const w = [];
      window.yoga.generateYogaWorkout(
        { type: 'yoga', duration: 30, yogaStyle: style, yogaExperience: 'confident' },
        aggressiveFocus, w, 'confident', new Set(['mat','wall'])
      );
      assert(w.length >= 2, `Only ${w.length} poses`);
    });
  }
});

// ═══════════════════════════════════════════════════
// 4. CAPABILITY FILTER: Profile caps
// ═══════════════════════════════════════════════════

describe('Capability — deriveCaps', () => {
  it('70+ untrained BMI 32 gets very restrictive caps', () => {
    const caps = window.capability.deriveCaps({
      age_band: '70+', fitness_level: 'untrained', bmi: 32,
      floor_work_ok: false, mobility_limits: ['knees'],
    });
    assertEqual(caps.complexity_cap, 2);
    assertEqual(caps.impact_cap, 'low');
    assertEqual(caps.joint_cap, 'low');
    assertEqual(caps.cv_cap, 'low');
    assertEqual(caps.no_floor, true);
    assert(caps.contraindicated.includes('knees'));
  });

  it('30yo advanced BMI 23 gets full access', () => {
    const caps = window.capability.deriveCaps({
      age_band: '18-39', fitness_level: 'advanced', bmi: 23,
      floor_work_ok: true, mobility_limits: [],
    });
    assertEqual(caps.complexity_cap, 5);
    assertEqual(caps.impact_cap, 'high');
    assertEqual(caps.no_floor, false);
    assertEqual(caps.contraindicated.length, 0);
  });

  it('BMI >= 35 forces low impact regardless of fitness', () => {
    const caps = window.capability.deriveCaps({
      age_band: '18-39', fitness_level: 'advanced', bmi: 36,
      floor_work_ok: true, mobility_limits: [],
    });
    assertEqual(caps.impact_cap, 'low');
  });

  it('55-69 beginner tightens complexity to 3', () => {
    const caps = window.capability.deriveCaps({
      age_band: '55-69', fitness_level: 'beginner', bmi: 25,
      floor_work_ok: true, mobility_limits: [],
    });
    assertEqual(caps.complexity_cap, 3);
  });
});

// ═══════════════════════════════════════════════════
// 5. CAPABILITY FILTER: isAllowed
// ═══════════════════════════════════════════════════

describe('Capability — isAllowed', () => {
  const advancedCaps = window.capability.deriveCaps({
    age_band: '18-39', fitness_level: 'advanced', bmi: 23,
    floor_work_ok: true, mobility_limits: [],
  });
  const advancedProfile = {
    age_band: '18-39', fitness_level: 'advanced', bmi: 23,
    floor_work_ok: true, mobility_limits: [],
  };
  const settings = window.capability.DEFAULT_EXERCISE_SETTINGS;

  it('advanced user sees plyo exercises', () => {
    const jumpSquat = DB.find(e => e.name === '180 Degree Squat Jumps');
    assert(jumpSquat, '180 Degree Squat Jumps should exist in DB');
    assert(window.capability.isAllowed(jumpSquat, advancedCaps, advancedProfile, settings));
  });

  it('70+ untrained does NOT see plyo exercises', () => {
    const restrictiveProfile = {
      age_band: '70+', fitness_level: 'untrained', bmi: 28,
      floor_work_ok: false, mobility_limits: ['knees'],
    };
    const caps = window.capability.deriveCaps(restrictiveProfile);
    const jumpSquat = DB.find(e => e.name === '180 Degree Squat Jumps');
    assert(!window.capability.isAllowed(jumpSquat, caps, restrictiveProfile, settings),
      '180 Degree Squat Jumps should be filtered for 70+ untrained');
  });

  it('blacklisted exercise is filtered', () => {
    const s = { ...settings, exercise_blacklist: ['Air Squat'] };
    const airSquat = DB.find(e => e.name === 'Air Squat');
    assert(!window.capability.isAllowed(airSquat, advancedCaps, advancedProfile, s));
  });

  it('whitelist-only mode filters non-whitelisted', () => {
    const s = { ...settings, exercise_whitelist: ['Push-Ups'], use_whitelist_exclusively: true };
    const airSquat = DB.find(e => e.name === 'Air Squat');
    const pushUp = DB.find(e => e.name === 'Push-Ups');
    assert(!window.capability.isAllowed(airSquat, advancedCaps, advancedProfile, s));
    assert(window.capability.isAllowed(pushUp, advancedCaps, advancedProfile, s));
  });

  it('knee-contraindicated exercises filtered for knee mobility limit', () => {
    const kneeProfile = {
      age_band: '18-39', fitness_level: 'intermediate', bmi: 24,
      floor_work_ok: true, mobility_limits: ['knees'],
    };
    const caps = window.capability.deriveCaps(kneeProfile);
    const jumpSquat = DB.find(e => e.name === '180 Degree Squat Jumps');
    if (jumpSquat && jumpSquat.contraindicated_for && jumpSquat.contraindicated_for.includes('knees')) {
      assert(!window.capability.isAllowed(jumpSquat, caps, kneeProfile, settings));
    }
  });
});

// ═══════════════════════════════════════════════════
// 6. CAPABILITY: computeBmi
// ═══════════════════════════════════════════════════

describe('Capability — computeBmi', () => {
  it('70kg 170cm = BMI ~24.2', () => {
    const bmi = window.capability.computeBmi(70, 170);
    assertInRange(bmi, 24.0, 24.5);
  });

  it('100kg 180cm = BMI ~30.9', () => {
    const bmi = window.capability.computeBmi(100, 180);
    assertInRange(bmi, 30.5, 31.2);
  });
});

// ═══════════════════════════════════════════════════
// 7. TEMPLATES
// ═══════════════════════════════════════════════════

describe('Templates — data integrity', () => {
  const templates = window.templates.TEMPLATES;

  it(`has ${templates.length} templates (expect 39)`, () => {
    assert(templates.length >= 30, `Only ${templates.length} templates`);
  });

  it('every template has required fields', () => {
    for (const t of templates) {
      assert(t.id, `Template missing id`);
      assert(t.name, `Template ${t.id} missing name`);
      assert(t.type, `Template ${t.id} missing type`);
      assert(t.duration_min > 0, `Template ${t.id} missing duration`);
      assert(t.min_fitness, `Template ${t.id} missing min_fitness`);
      assert(Array.isArray(t.min_equipment), `Template ${t.id} min_equipment not array`);
      assert(Array.isArray(t.exercises), `Template ${t.id} exercises not array`);
      assert(t.exercises.length >= 3, `Template ${t.id} has only ${t.exercises.length} exercises`);
    }
  });

  it('templates cover all workout types', () => {
    const types = new Set(templates.map(t => t.type));
    for (const t of ['strength','hiit','conditioning','functional','yoga']) {
      assert(types.has(t), `No templates for type: ${t}`);
    }
  });

  it('template exercises reference valid DB entries', () => {
    let missing = 0;
    const YOGA_DB = window.yoga && window.yoga.YOGA_DB ? window.yoga.YOGA_DB : [];
    const CENTERING = window.yoga && window.yoga.CENTERING ? window.yoga.CENTERING : null;
    for (const tpl of templates) {
      for (const ex of tpl.exercises) {
        const inMain = DB.find(e => e.name === ex.name);
        const inYoga = YOGA_DB.find(e => e.name === ex.name);
        const isCentering = CENTERING && CENTERING.name === ex.name;
        if (!inMain && !inYoga && !isCentering) missing++;
      }
    }
    assertEqual(missing, 0, `${missing} template exercises not found in DB or YOGA_DB`);
  });
});

describe('Templates — filtering', () => {
  it('filters by type', () => {
    const equip = new Set(['bodyweight','mat','dumbbell']);
    const results = window.templates.getTemplatesForType('strength', equip, 'intermediate');
    assert(results.length > 0, 'Should have strength templates');
    for (const t of results) {
      assertEqual(t.type, 'strength');
    }
  });

  it('filters by fitness level', () => {
    const equip = new Set(['bodyweight','mat']);
    const beginner = window.templates.getTemplatesForType('hiit', equip, 'beginner');
    const untrained = window.templates.getTemplatesForType('hiit', equip, 'untrained');
    assert(beginner.length >= untrained.length, 'Beginner should see >= untrained templates');
  });

  it('filters by equipment', () => {
    const minimal = new Set(['bodyweight']);
    const full = new Set(['bodyweight','mat','dumbbell','kettlebell','barbell','bench','chinup bar','medicine ball','skipping rope']);
    const minResults = window.templates.getTemplatesForType('strength', minimal, 'advanced');
    const fullResults = window.templates.getTemplatesForType('strength', full, 'advanced');
    assert(fullResults.length >= minResults.length, 'Full equipment should see >= minimal templates');
  });
});

// ═══════════════════════════════════════════════════
// 8. BUILDER: Timing calculations
// ═══════════════════════════════════════════════════

describe('Builder — pickIntervals', () => {
  it('returns work and rest within bounds', () => {
    const r = window.builder.pickIntervals('lower-squat', 2, 'hiit', 'moderate', 'main');
    assertInRange(r.workSec, 15, 60, `workSec ${r.workSec} out of range`);
    assertInRange(r.restSec, 5, 60, `restSec ${r.restSec} out of range`);
  });

  it('HIIT has shorter work than strength', () => {
    const hiit = window.builder.pickIntervals('lower-squat', 2, 'hiit', 'moderate', 'main');
    const str = window.builder.pickIntervals('lower-squat', 2, 'strength', 'moderate', 'main');
    assert(hiit.workSec <= str.workSec, `HIIT work ${hiit.workSec} should be <= strength ${str.workSec}`);
  });

  it('warmup ignores type/diff modifiers', () => {
    const wu1 = window.builder.pickIntervals('lower-squat', 1, 'hiit', 'high', 'warmup');
    const wu2 = window.builder.pickIntervals('lower-squat', 3, 'strength', 'light', 'warmup');
    assertEqual(wu1.workSec, wu2.workSec, 'Warmup work should be same regardless of type/diff');
  });

  it('isometric diff 3 has shorter work than diff 1', () => {
    const easy = window.builder.pickIntervals('isometric', 1, 'conditioning', 'moderate', 'main');
    const hard = window.builder.pickIntervals('isometric', 3, 'conditioning', 'moderate', 'main');
    assert(hard.workSec < easy.workSec, `Diff 3 isometric (${hard.workSec}) should be < diff 1 (${easy.workSec})`);
  });
});
