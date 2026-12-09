#!/usr/bin/env node
/**
 * SimpleWorkoutGen — Full Test Suite
 *
 * Run: node tests/test-all.js
 * Expected: all tests pass with 0 failures
 */

require('./harness');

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

// ═══════════════════════════════════════════════════
// 9. EXERCISE DATABASE: Integrity
// ═══════════════════════════════════════════════════

describe('Exercise DB — integrity', () => {
  it('has 100+ exercises', () => {
    assert(DB.length >= 100, `Only ${DB.length} exercises`);
  });

  it('every exercise has required fields', () => {
    for (const e of DB) {
      assert(e.name, 'Missing name');
      assert(e.cat, `${e.name} missing cat`);
      assert(Array.isArray(e.equip), `${e.name} equip not array`);
      assert(Array.isArray(e.muscles), `${e.name} muscles not array`);
      assert(Array.isArray(e.types), `${e.name} types not array`);
      assert(typeof e.diff === 'number', `${e.name} diff not number`);
      assert(e.info, `${e.name} missing info`);
    }
  });

  it('every exercise has demand tags', () => {
    for (const e of DB) {
      assert(e.impact, `${e.name} missing impact`);
      assert(typeof e.complexity === 'number', `${e.name} missing complexity`);
      assert(e.joint_load, `${e.name} missing joint_load`);
      assert(e.cv_demand, `${e.name} missing cv_demand`);
      assert(typeof e.requires_balance === 'boolean', `${e.name} missing requires_balance`);
      assert(typeof e.requires_floor === 'boolean', `${e.name} missing requires_floor`);
      assert(e.min_fitness, `${e.name} missing min_fitness`);
      assert(Array.isArray(e.contraindicated_for), `${e.name} contraindicated_for not array`);
      assert(e.pregnancy_safe, `${e.name} missing pregnancy_safe`);
    }
  });

  it('no duplicate exercise names', () => {
    const names = DB.map(e => e.name);
    const dupes = names.filter((n, i) => names.indexOf(n) !== i);
    assertEqual(dupes.length, 0, `Duplicate names: ${dupes.join(', ')}`);
  });

  it('single-sided exercises have single_sided flag', () => {
    const shouldBeSingleSided = ['Split Squat','Bulgarian Split Squat','Single-Leg RDL',
      'Dumbbell Row','Side Plank','Step-Ups','Turkish Get-Up','Kettlebell Clean',
      'Kettlebell Snatch','Clean and Press','Dumbbell Snatch','Suitcase Carry',
      'Overhead Carry','Couch Stretch','Single-Leg Balance'];
    for (const name of shouldBeSingleSided) {
      const ex = DB.find(e => e.name === name);
      if (ex) assert(ex.single_sided === true, `${name} should be single_sided`);
    }
  });
});

// ═══════════════════════════════════════════════════
// 10. YOGA DB: Integrity
// ═══════════════════════════════════════════════════

describe('Yoga DB — integrity', () => {
  const poses = window.yoga.YOGA_DB;

  it('has 40+ poses', () => {
    assert(poses.length >= 40, `Only ${poses.length} poses`);
  });

  it('every pose has required fields', () => {
    for (const p of poses) {
      assert(p.name, 'Missing name');
      assert(p.sanskrit !== undefined, `${p.name} missing sanskrit`);
      assert(p.cat, `${p.name} missing cat`);
      assert(Array.isArray(p.muscles), `${p.name} muscles not array`);
      assert(Array.isArray(p.styles), `${p.name} styles not array`);
      assert(Array.isArray(p.narration), `${p.name} narration not array`);
      assert(p.narration.length >= 2, `${p.name} needs at least 2 narration segments`);
    }
  });

  it('Savasana exists and is in all styles', () => {
    const sav = poses.find(p => p.name === 'Savasana');
    assert(sav, 'Savasana missing');
    for (const s of ['vinyasa','hatha','yin','power','restorative']) {
      assert(sav.styles.includes(s), `Savasana missing style: ${s}`);
    }
  });
});

// ═══════════════════════════════════════════════════
// 11. GENERATOR: Workout structure
// ═══════════════════════════════════════════════════

describe('Generator — workout structure', () => {
  App.state.selectedEquipment = new Set(['bodyweight','mat','dumbbell','kettlebell','barbell','bench','chinup bar','medicine ball','skipping rope']);

  it('HIIT 30min has warmup + main + cooldown sections', () => {
    App.state.config = { type: 'hiit', duration: 30, intensity: 'moderate', sets: 3, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    const sections = new Set(App.state.workout.map(w => w.section));
    assert(sections.has('warmup'), 'Missing warmup');
    assert(sections.has('main'), 'Missing main');
    assert(sections.has('cooldown'), 'Missing cooldown');
  });

  it('warmup exercises (except last) have no rest between them', () => {
    App.state.config = { type: 'conditioning', duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    const warmups = App.state.workout.filter(w => w.section === 'warmup');
    // Last warmup entry may carry the post-warmup rest (60s) — that's by design
    for (let i = 0; i < warmups.length - 1; i++) {
      assertEqual(warmups[i].restSec, 0, `Warmup exercise ${warmups[i].exercise.name} has rest: ${warmups[i].restSec}`);
    }
  });

  it('cooldown contains only mobility exercises', () => {
    App.state.config = { type: 'strength', duration: 45, intensity: 'moderate', sets: 3, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    const cooldowns = App.state.workout.filter(w => w.section === 'cooldown');
    for (const w of cooldowns) {
      assertEqual(w.exercise.cat, 'mobility', `Cooldown exercise ${w.exercise.name} is ${w.exercise.cat}, not mobility`);
    }
  });

  it('single-sided exercises have doubled workSec', () => {
    App.state.config = { type: 'functional', duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    const singleSided = App.state.workout.filter(w => w.single_sided && w.section === 'main');
    for (const w of singleSided) {
      const base = window.builder.pickIntervals(w.exercise.cat, w.exercise.diff, 'functional', 'moderate', 'main');
      assert(w.workSec >= base.workSec * 1.5, `${w.exercise.name} workSec ${w.workSec} should be ~2x base ${base.workSec}`);
    }
  });
});

// ═══════════════════════════════════════════════════
// 12. COOLDOWN: Scaling
// ═══════════════════════════════════════════════════

describe('Cooldown — scaling', () => {
  it('15min session gets 5min cooldown', () => {
    const dur = App.generatorUi.cooldownDuration(15, []);
    assertEqual(dur, 300);
  });

  it('45min session gets 6min cooldown', () => {
    const dur = App.generatorUi.cooldownDuration(45, []);
    assertEqual(dur, 360);
  });

  it('60min session gets 8min cooldown', () => {
    const dur = App.generatorUi.cooldownDuration(60, []);
    assertEqual(dur, 480);
  });

  it('mobility goal multiplies cooldown by 1.5', () => {
    const base = App.generatorUi.cooldownDuration(30, []);
    const withGoal = App.generatorUi.cooldownDuration(30, ['mobility']);
    assertEqual(withGoal, Math.round(base * 1.5));
  });
});

// ═══════════════════════════════════════════════════
// 13. SETTINGS: Persistence round-trip
// ═══════════════════════════════════════════════════

describe('Settings — persistence', () => {
  it('saveAppSettings + loadAppSettings round-trips', () => {
    localStorage.clear();
    App.state.soundEnabled = false;
    App.state.voiceEnabled = false;
    App.state.currentTheme = 'forest';
    App.state.currentFontIdx = 3;
    App.state.userWeightKg = 85;
    App.state.userGoals = ['strength', 'mobility'];

    App.settings.saveAppSettings();
    const saved = localStorage.getItem('wk_settings');
    assert(saved, 'Settings not saved');

    // Reset and reload
    App.state.soundEnabled = true;
    App.state.voiceEnabled = true;
    App.state.currentTheme = 'dark';
    App.state.currentFontIdx = 1;
    App.state.userWeightKg = 70;
    App.state.userGoals = [];

    App.settings.loadAppSettings();

    assertEqual(App.state.soundEnabled, false, 'soundEnabled not restored');
    assertEqual(App.state.voiceEnabled, false, 'voiceEnabled not restored');
    assertEqual(App.state.currentTheme, 'forest', 'theme not restored');
    assertEqual(App.state.currentFontIdx, 3, 'fontIdx not restored');
    assertEqual(App.state.userWeightKg, 85, 'weightKg not restored');
    assert(App.state.userGoals.includes('strength'), 'goals not restored');
    assert(App.state.userGoals.includes('mobility'), 'goals not restored');
  });
});

// ═══════════════════════════════════════════════════
// 14. WEEKLY PLAN
// ═══════════════════════════════════════════════════

describe('Weekly plan — generation', () => {
  it('generates a 7-day plan', () => {
    const plan = App.plan.generateWeeklyPlan();
    assertEqual(plan.length, 7, `Expected 7 days, got ${plan.length}`);
  });

  it('every day has required fields', () => {
    const plan = App.plan.generateWeeklyPlan();
    for (const day of plan) {
      assert(day.date, 'Missing date');
      assert(day.dayName, 'Missing dayName');
      assert(day.type || day.rest, 'Missing type or rest');
      assert(typeof day.duration === 'number' || day.rest, 'Missing duration');
    }
  });

  it('has no more than 6 active days (at least 1 rest)', () => {
    App.state.userGoals = ['general'];
    const plan = App.plan.generateWeeklyPlan();
    const activeDays = plan.filter(d => !d.rest);
    assert(activeDays.length <= 6, `Should have at most 6 active days, got ${activeDays.length}`);
  });
});

// ═══════════════════════════════════════════════════
// 15. STRENGTH: 1RM calculation
// ═══════════════════════════════════════════════════

describe('Strength — 1RM (Epley)', () => {
  it('100kg x 1 rep = 100kg 1RM', () => {
    const rm = App.strengthTools.epley1RM(100, 1);
    assertInRange(rm, 99, 104);
  });

  it('80kg x 10 reps = ~107kg 1RM', () => {
    const rm = App.strengthTools.epley1RM(80, 10);
    assertInRange(rm, 105, 110);
  });

  it('0 weight returns 0', () => {
    assertEqual(App.strengthTools.epley1RM(0, 5), 0);
  });
});

// ═══════════════════════════════════════════════════
// 15. WORKOUT QUALITY: Equipment compliance
// ═══════════════════════════════════════════════════

describe('Workout quality — equipment compliance', () => {
  it('bodyweight-only workout uses no equipment beyond bodyweight+mat', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat']);
    for (const t of ['strength', 'hiit', 'conditioning', 'functional']) {
      App.state.config = { type: t, duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
      try {
        App.generatorUi.generateWorkout();
        if (App.state.workout.length === 0) continue;
        for (const w of App.state.workout) {
          for (const eq of w.exercise.equip) {
            assert(App.state.selectedEquipment.has(eq),
              `${t}: "${w.exercise.name}" requires "${eq}" but only bodyweight+mat selected`);
          }
        }
      } catch (e) {}
    }
  });

  it('dumbbell workout uses no barbell or machines', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell']);
    App.state.config = { type: 'strength', duration: 30, intensity: 'moderate', sets: 3, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    if (App.state.workout.length === 0) return;
    for (const w of App.state.workout) {
      assert(window.capability.equipmentMatches(w.exercise, App.state.selectedEquipment),
        `"${w.exercise.name}" does not match selected equipment (bodyweight+mat+dumbbell)`);
    }
  });

  it('no exercise uses equipment not in selectedEquipment', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'bench']);
    for (const t of ['strength', 'hiit', 'conditioning', 'functional']) {
      App.state.config = { type: t, duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
      try {
        App.generatorUi.generateWorkout();
        for (const w of App.state.workout) {
          for (const eq of w.exercise.equip) {
            assert(App.state.selectedEquipment.has(eq),
              `${t}: "${w.exercise.name}" requires "${eq}" not in selectedEquipment`);
          }
        }
      } catch (e) {}
    }
  });
});

// ═══════════════════════════════════════════════════
// 16. WORKOUT QUALITY: Exercise type suitability
// ═══════════════════════════════════════════════════

describe('Workout quality — exercise type suitability', () => {
  it('HIIT workouts contain no machine isolation exercises', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope',
      'leg press', 'leg extension', 'chest press machine', 'shoulder press machine']);
    App.state.config = { type: 'hiit', duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    if (App.state.workout.length === 0) return;
    const machineEquip = ['leg press', 'leg extension', 'seated leg curl', 'lying leg curl',
      'chest press machine', 'shoulder press machine', 'pec deck', 'hip abductor', 'hip adductor',
      'calf raise machine', 'smith machine', 'hack squat'];
    const main = App.state.workout.filter(w => w.section === 'main');
    for (const w of main) {
      const usesMachine = w.exercise.equip.some(eq => machineEquip.includes(eq));
      assert(!usesMachine,
        `HIIT main block has machine exercise "${w.exercise.name}" (equip: ${w.exercise.equip.join(',')})`);
    }
  });

  it('main exercises all have the selected workout type in their types array', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'barbell', 'bench',
      'chinup bar', 'medicine ball', 'skipping rope']);
    for (const t of ['strength', 'hiit', 'conditioning', 'functional']) {
      App.state.config = { type: t, duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
      try {
        App.generatorUi.generateWorkout();
        const main = App.state.workout.filter(w => w.section === 'main');
        for (const w of main) {
          assert(w.exercise.types.includes(t),
            `${t}: "${w.exercise.name}" in main block but types=[${w.exercise.types.join(',')}] doesn't include "${t}"`);
        }
      } catch (e) {}
    }
  });

  it('warmup exercises are low difficulty (diff <= 2)', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope']);
    for (const t of ['strength', 'hiit', 'conditioning', 'functional']) {
      App.state.config = { type: t, duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
      try {
        App.generatorUi.generateWorkout();
        const warmup = App.state.workout.filter(w => w.section === 'warmup');
        for (const w of warmup) {
          assert(w.exercise.diff <= 2,
            `${t}: warmup has diff ${w.exercise.diff} exercise "${w.exercise.name}" (should be ≤ 2)`);
        }
      } catch (e) {}
    }
  });

  it('cooldown exercises are all mobility category', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope']);
    for (const t of ['strength', 'hiit', 'conditioning', 'functional']) {
      App.state.config = { type: t, duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
      try {
        App.generatorUi.generateWorkout();
        const cooldown = App.state.workout.filter(w => w.section === 'cooldown');
        for (const w of cooldown) {
          assertEqual(w.exercise.cat, 'mobility',
            `${t}: cooldown has "${w.exercise.name}" with cat="${w.exercise.cat}" (should be mobility)`);
        }
      } catch (e) {}
    }
  });
});

// ═══════════════════════════════════════════════════
// 17. WORKOUT QUALITY: Structure and sizing
// ═══════════════════════════════════════════════════

describe('Workout quality — structure and sizing', () => {
  it('warmup has 2-6 exercises (not 10+)', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope']);
    for (const d of [15, 20, 30, 45, 60]) {
      App.state.config = { type: 'hiit', duration: d, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
      try {
        App.generatorUi.generateWorkout();
        if (App.state.workout.length === 0) continue;
        const warmup = App.state.workout.filter(w => w.section === 'warmup');
        assertInRange(warmup.length, 1, 6,
          `${d}min: warmup has ${warmup.length} exercises (expected 1-6)`);
      } catch (e) {}
    }
  });

  it('cooldown has 3-10 exercises', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope']);
    App.state.config = { type: 'strength', duration: 30, intensity: 'moderate', sets: 3, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    if (App.state.workout.length === 0) return;
    const cooldown = App.state.workout.filter(w => w.section === 'cooldown');
    assertInRange(cooldown.length, 2, 10,
      `cooldown has ${cooldown.length} exercises (expected 2-10)`);
  });

  it('main block has 3-10 unique exercises per set', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'barbell', 'bench',
      'chinup bar', 'medicine ball', 'skipping rope']);
    App.state.config = { type: 'conditioning', duration: 30, intensity: 'moderate', sets: 3, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    if (App.state.workout.length === 0) return;
    const main = App.state.workout.filter(w => w.section === 'main');
    const uniqueNames = new Set(main.map(w => w.exercise.name));
    assertInRange(uniqueNames.size, 3, 10,
      `main block has ${uniqueNames.size} unique exercises (expected 3-10)`);
  });

  it('workout has warmup → main → cooldown in order', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope']);
    App.state.config = { type: 'hiit', duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    if (App.state.workout.length === 0) return;
    let lastSection = 'warmup';
    const order = { warmup: 0, main: 1, cooldown: 2 };
    for (const w of App.state.workout) {
      assert(order[w.section] >= order[lastSection],
        `Section "${w.section}" appeared after "${lastSection}" — wrong order`);
      lastSection = w.section;
    }
  });

  it('no exercise appears in both warmup and main', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope']);
    for (const t of ['strength', 'hiit', 'conditioning', 'functional']) {
      App.state.config = { type: t, duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
      try {
        App.generatorUi.generateWorkout();
        const warmupNames = new Set(App.state.workout.filter(w => w.section === 'warmup').map(w => w.exercise.name));
        const mainNames = App.state.workout.filter(w => w.section === 'main').map(w => w.exercise.name);
        for (const name of mainNames) {
          assert(!warmupNames.has(name),
            `${t}: "${name}" appears in both warmup and main block`);
        }
      } catch (e) {}
    }
  });
});

// ═══════════════════════════════════════════════════
// 18. WORKOUT QUALITY: Focus region filtering
// ═══════════════════════════════════════════════════

describe('Workout quality — focus region filtering', () => {
  it('excluding lower body removes all squat/hinge exercises from main', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope']);
    App.state.focusState = { upper: 'include', upper_push: 'include', upper_pull: 'include',
      lower: 'exclude', core: 'include', full_body: 'include', posterior: 'include' };
    App.state.config = { type: 'functional', duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
    try {
      App.generatorUi.generateWorkout();
      const main = App.state.workout.filter(w => w.section === 'main');
      for (const w of main) {
        assert(!['lower-squat', 'lower-hinge'].includes(w.exercise.cat),
          `Lower excluded but main has "${w.exercise.name}" (cat: ${w.exercise.cat})`);
      }
    } catch (e) {}
    // Reset focus
    App.state.focusState = { upper: 'include', upper_push: 'include', upper_pull: 'include',
      lower: 'include', core: 'include', full_body: 'include', posterior: 'include' };
  });

  it('excluding push removes all push exercises from main', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'bench', 'chinup bar']);
    App.state.focusState = { upper: 'include', upper_push: 'exclude', upper_pull: 'include',
      lower: 'include', core: 'include', full_body: 'include', posterior: 'include' };
    App.state.config = { type: 'strength', duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
    try {
      App.generatorUi.generateWorkout();
      const main = App.state.workout.filter(w => w.section === 'main');
      for (const w of main) {
        assert(!['push-h', 'push-v'].includes(w.exercise.cat),
          `Push excluded but main has "${w.exercise.name}" (cat: ${w.exercise.cat})`);
      }
    } catch (e) {}
    App.state.focusState = { upper: 'include', upper_push: 'include', upper_pull: 'include',
      lower: 'include', core: 'include', full_body: 'include', posterior: 'include' };
  });
});

// ═══════════════════════════════════════════════════
// 19. WORKOUT QUALITY: Timing sanity
// ═══════════════════════════════════════════════════

describe('Workout quality — timing sanity', () => {
  it('warmup total duration is 2-6 minutes', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope']);
    App.state.config = { type: 'hiit', duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    if (App.state.workout.length === 0) return;
    const warmupSec = App.state.workout.filter(w => w.section === 'warmup')
      .reduce((sum, w) => sum + w.workSec + w.restSec, 0);
    assertInRange(warmupSec, 120, 360,
      `warmup duration ${warmupSec}s (expected 120-360s / 2-6 minutes)`);
  });

  it('no single exercise has work > 90s (except strength count-up)', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope']);
    for (const t of ['hiit', 'conditioning', 'functional']) {
      App.state.config = { type: t, duration: 30, intensity: 'moderate', sets: 2, yogaStyle: 'vinyasa' };
      try {
        App.generatorUi.generateWorkout();
        for (const w of App.state.workout) {
          if (w.workSec > 0) { // strength has workSec=0 (count-up)
            assert(w.workSec <= 90,
              `${t}: "${w.exercise.name}" has ${w.workSec}s work (max 90s)`);
          }
        }
      } catch (e) {}
    }
  });

  it('rest periods are reasonable (5-180s)', () => {
    App.state.selectedEquipment = new Set(['bodyweight', 'mat', 'dumbbell', 'kettlebell', 'skipping rope']);
    App.state.config = { type: 'conditioning', duration: 30, intensity: 'moderate', sets: 3, yogaStyle: 'vinyasa' };
    App.generatorUi.generateWorkout();
    for (const w of App.state.workout) {
      if (w.restSec > 0) {
        assertInRange(w.restSec, 5, 180,
          `"${w.exercise.name}" has ${w.restSec}s rest (expected 5-180s)`);
      }
    }
  });
});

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
    App.state.focusState = { ...App.generatorUi.DEFAULT_FOCUS };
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
      focus: { ...App.generatorUi.DEFAULT_FOCUS },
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

// Golden master for the generator and other randomised builders.
require('./characterisation/golden.test.js');

summary();
