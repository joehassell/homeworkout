// Exercise and yoga DB integrity, workout structure, cooldown, settings, plan, 1RM.
// Loaded in order by tests/test-all.js, which sets up tests/harness.js.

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
    const dur = App.generator.cooldownDuration(15, []);
    assertEqual(dur, 300);
  });

  it('45min session gets 6min cooldown', () => {
    const dur = App.generator.cooldownDuration(45, []);
    assertEqual(dur, 360);
  });

  it('60min session gets 8min cooldown', () => {
    const dur = App.generator.cooldownDuration(60, []);
    assertEqual(dur, 480);
  });

  it('mobility goal multiplies cooldown by 1.5', () => {
    const base = App.generator.cooldownDuration(30, []);
    const withGoal = App.generator.cooldownDuration(30, ['mobility']);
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
