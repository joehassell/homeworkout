// Mobility Ground Flow (type 'groundflow'): moves, generator, templates.
// Loaded in order by tests/test-all.js, which sets up tests/harness.js.

describe('Mobility Ground Flow', () => {
  const G = App.generator;
  const BASE_PROFILE = { ...window.capability.DEFAULT_PROFILE, fitness_level: 'intermediate', height_cm: 175 };
  const MAT = new Set(['bodyweight', 'mat']);
  const ROLES = ['wrist', 'stretch', 'activation', 'travel', 'switch', 'flow'];

  function gen(cfg, opts) {
    const o = opts || {};
    return G.generate({
      config: { type: 'groundflow', duration: 30, intensity: 'moderate', sets: 2, ...cfg },
      equipment: o.equipment || MAT,
      yogaEquipment: new Set(['mat']),
      profile: { ...BASE_PROFILE, ...(o.profile || {}) },
      weightKg: 75,
      settings: window.capability.DEFAULT_EXERCISE_SETTINGS,
      focus: o.focus || { ...G.DEFAULT_FOCUS },
      goals: [],
      db: DB,
      prevWorkout: [],
    });
  }
  const main = w => w.filter(e => e.section === 'main');

  it('every groundflow move has a known flow_role, and only groundflow moves have one', () => {
    for (const e of DB) {
      if (e.types.includes('groundflow')) {
        assert(ROLES.includes(e.flow_role), `${e.name} has flow_role ${e.flow_role}`);
      } else {
        assert(e.flow_role === undefined, `${e.name} has a flow_role but not the groundflow type`);
      }
    }
  });

  it('new moves are groundflow-only, so other types never pick them', () => {
    const added = DB.filter(e => e.cat === 'flow' || (e.cat === 'animal' && (e.image || '').startsWith('flow-')));
    assert(added.length >= 12, `Only ${added.length} new moves`);
    for (const e of added) {
      assertEqual(e.types.join(','), 'groundflow', `${e.name} types`);
    }
  });

  it('fits the requested time across durations, sets and intensities', () => {
    seedRandom(7);
    const refused = [];
    try {
      for (const d of [15, 20, 30, 45, 60]) {
        for (const s of [1, 2, 3, 4]) {
          for (const intensity of ['light', 'moderate', 'high']) {
            const res = gen({ duration: d, sets: s, intensity });
            const id = `${d}m/${s}s/${intensity}`;
            if (res.error) {
              assert(/^Cannot fit/.test(res.error), `${id}: ${res.error}`);
              refused.push(id);
              continue;
            }
            const sched = G.scheduledSec(res.workout);
            assertInRange(sched, d * 60 - 60, d * 60 + 30, `${id}: ${sched}s scheduled`);
            // Trimming to fit never drops the closing flow.
            const m = main(res.workout);
            const perSet = m.length / s;
            for (let r = 1; r <= s; r++) {
              const last = m[r * perSet - 1].exercise;
              assertEqual(last.name, 'Flow Sequence', `${id}: round ${r} ends with`);
              assert(last.flowChain.length >= 2, `${id}: flow links ${last.flowChain.length} moves`);
            }
          }
        }
      }
    } finally { restoreRandom(); }
    // Only 15 min with 4 rounds can't fit (each round ends in a flow).
    refused.forEach(id => assert(/^15m\/4s\//.test(id), `${id} refused`));
  });

  it('each round has the moves in order and ends with a flow that names them', () => {
    seedRandom(11);
    try {
      for (const d of [20, 30, 45]) {
        const res = gen({ duration: d, sets: 2 });
        assert(!res.error, res.error);
        const m = main(res.workout);
        const perSet = m.length / 2;
        assert(Number.isInteger(perSet), `${d}m: ${m.length} main entries over 2 sets`);
        const round = m.slice(0, perSet).map(e => e.exercise);
        const flow = round[round.length - 1];
        assertEqual(flow.name, 'Flow Sequence', `${d}m: last move`);
        assert(flow.flowChain.length >= 2, `${d}m: flow links ${flow.flowChain.length} moves`);
        flow.flowChain.forEach(n => assert(flow.info.includes(n), `${d}m: flow info misses ${n}`));
        const rank = { activation: 0, travel: 1, switch: 2, flow: 3 };
        const ranks = round.map(e => rank[e.flow_role]);
        ranks.forEach(r => assert(r !== undefined, `${d}m: warm-up-only move in main`));
        assertEqual(ranks.join(), [...ranks].sort().join(), `${d}m: round order`);
        // Both rounds are the same moves.
        assertEqual(m.slice(perSet).map(e => e.exercise.name).join(), round.map(e => e.name).join(), `${d}m: rounds differ`);
      }
    } finally { restoreRandom(); }
  });

  it('warm-up opens with a pulse raiser then wrist prep; the stretches stay out of the main block', () => {
    seedRandom(3);
    try {
      const res = gen({ duration: 30, sets: 2 });
      const warm = res.workout.filter(e => e.section === 'warmup').map(e => e.exercise);
      assertEqual(warm[0].cat, 'cardio', 'first warm-up move');
      assertEqual(warm[1].name, 'Wrist Circles & Rocks', 'second warm-up move');
      main(res.workout).forEach(e => assert(!['wrist', 'stretch'].includes(e.exercise.flow_role), e.exercise.name));
    } finally { restoreRandom(); }
  });

  it('ignores saved focus exclusions', () => {
    const coreOnly = { ...G.DEFAULT_FOCUS, upper: 'exclude', upper_push: 'exclude', upper_pull: 'exclude', lower: 'exclude', full_body: 'exclude', posterior: 'exclude' };
    const res = gen({}, { focus: coreOnly });
    assert(!res.error, res.error);
    assert(main(res.workout).length > 0, 'no main block');
  });

  it('gives untrained, 70+ and shoulder-limited users a session', () => {
    for (const p of [{ fitness_level: 'untrained' }, { age_band: '70+', fitness_level: 'beginner' }, { mobility_limits: ['shoulders'] }]) {
      const res = gen({}, { profile: p });
      assert(!res.error, `${JSON.stringify(p)}: ${res.error}`);
      const caps = window.capability.deriveCaps({ ...BASE_PROFILE, ...p });
      res.workout.forEach(e => assert(window.capability.isAllowed(e.exercise, caps, { ...BASE_PROFILE, ...p }, {}),
        `${JSON.stringify(p)}: ${e.exercise.name} not allowed`));
    }
  });

  it('refuses clearly for wrist limits, pregnancy and no mat', () => {
    assertEqual(gen({}, { profile: { mobility_limits: ['wrists'] } }).error, G.GROUNDFLOW_REFUSAL);
    assertEqual(gen({}, { profile: { pregnancy_safe_only: true } }).error, G.GROUNDFLOW_REFUSAL);
    assertEqual(gen({}, { equipment: new Set(['bodyweight']) }).error, G.GROUNDFLOW_NEEDS_MAT);
  });

  it('templates exist and every move in them is in the library', () => {
    const tpls = window.templates.TEMPLATES.filter(t => t.type === 'groundflow');
    assert(tpls.length >= 3, `${tpls.length} templates`);
    for (const t of tpls) {
      t.exercises.forEach(x => assert(DB.some(e => e.name === x.name), `${t.name}: unknown move ${x.name}`));
      const w = window.templates.buildWorkoutFromTemplate(t);
      assertEqual(w.filter(e => e.section === 'main').length, t.exercises.reduce((n, x) => n + x.sets, 0), t.name);
    }
  });

  it('shows the display name in tags', () => {
    assertEqual(G.typeTag('groundflow'), 'MOBILITY GROUND FLOW');
    assertEqual(G.typeTag('hiit'), 'HIIT');
  });
});
