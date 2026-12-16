// Workout generator: Mobility Ground Flow (type 'groundflow').
// Ground-based animal moves sorted by `flow_role` (see js/exercises-groundflow.js).
// generate.js calls these in place of the usual warm-up and main-block pickers.
// Part of App.generator; reads no app globals and touches no DOM.
(function () {
  'use strict';
  const G = (window.App = window.App || {}).generator = window.App.generator || {};

  const MAIN_ROLES = new Set(['activation', 'travel', 'switch']);
  // Slots fill round-robin in this order: a switch first (the flow needs
  // one), then a travelling move, then an activation, then more of each.
  const FILL_ORDER = ['switch', 'travel', 'activation'];

  G.GROUNDFLOW_REFUSAL = 'Your profile rules out most ground-based moves (they load the wrists, shoulders and hips). Try Yoga or Functional instead.';
  G.GROUNDFLOW_NEEDS_MAT = 'Mobility Ground Flow needs a mat. Select Mat under Equipment.';

  const roleOf = e => e.flow_role || null;

  // Main pool for groundflow: the flow-role moves the profile allows.
  G.isGroundflowMain = function (e) {
    return MAIN_ROLES.has(roleOf(e)) || roleOf(e) === 'flow';
  };

  // True when the pool can make a real session: an activation, a travelling
  // move, at least two switches and the flow sequence.
  G.groundflowViable = function (pool) {
    const count = role => pool.filter(e => roleOf(e) === role).length;
    return count('activation') >= 1 && count('travel') >= 1 && count('switch') >= 2 && count('flow') >= 1;
  };

  // Warm-up: pulse raiser, wrist prep, then the reaching stretches, then any
  // other mobility to fill the time.
  G.buildGroundflowWarmup = function (db, equipment, totalSec, usedNames, caps, profile, settings) {
    const allowed = e =>
      window.capability.equipmentMatches(e, equipment) &&
      !usedNames.has(e.name) &&
      (!caps || window.capability.isAllowed(e, caps, profile, settings));
    const out = [];
    const push = (ex, dur) => {
      out.push({ exercise: ex, workSec: dur, restSec: 0, section: 'warmup', continuous: true, single_sided: !!ex.single_sided });
      usedNames.add(ex.name);
    };
    let remaining = totalSec;
    const pulse = G.pickPulseRaiser(db, equipment, caps, profile, settings);
    if (pulse) { push(pulse, G.PULSE_RAISER_DUR); remaining -= G.PULSE_RAISER_DUR; }

    const wrist = db.filter(e => roleOf(e) === 'wrist' && allowed(e));
    const stretches = G.shuffle(db.filter(e => roleOf(e) === 'stretch' && e.types.includes('groundflow') && allowed(e)));
    const mobility = G.shuffle(db.filter(e => e.cat === 'mobility' && e.diff <= 2 && allowed(e)));
    for (const ex of [...wrist, ...stretches, ...mobility]) {
      if (remaining <= 0) break;
      if (usedNames.has(ex.name)) continue;
      const dur = Math.min(G.WARMUP_PER_MOVE, remaining);
      push(ex, dur);
      remaining -= dur;
    }
    if (remaining > 0 && out.length > 0) out[out.length - 1].workSec += remaining;
    if (out.length > 0) {
      const last = out[out.length - 1];
      last.restSec = G.POST_WARMUP_REST;
      last.restLabel = G.POST_WARMUP_LABEL;
    }
    return out;
  };

  // One round: mainCount - 2 moves (the flow takes about two moves' time;
  // at least one move) picked switch, travel, activation, round-robin, then
  // the flow sequence. In a one-set session, once every allowed move is used,
  // the travels and switches repeat. The flow entry is a copy of the DB move
  // whose info names the moves to link: the round's travels and switches,
  // topped up to two from the unused ones.
  G.pickGroundflowMain = function (pool, mainCount, usedNames, sets) {
    const byRole = new Map();
    pool.forEach(e => {
      const r = roleOf(e);
      if (!byRole.has(r)) byRole.set(r, []);
      byRole.get(r).push(e);
    });
    const take = role => {
      const arr = byRole.get(role);
      return arr && arr.length ? arr.shift() : null;
    };
    const flow = take('flow');
    const slots = Math.max(1, mainCount - 2);
    const picks = [];
    let added = true;
    while (added && picks.length < slots) {
      added = false;
      for (const role of FILL_ORDER) {
        if (picks.length >= slots) break;
        const e = take(role);
        if (e) { picks.push(e); added = true; }
      }
    }
    if (sets === 1) {
      const repeatable = picks.filter(e => roleOf(e) !== 'activation');
      for (let i = 0; picks.length < slots && i < repeatable.length; i++) picks.push(repeatable[i]);
    }
    // Holds first, then travelling, then switches, so each round builds up.
    const ordered = [
      ...picks.filter(e => roleOf(e) === 'activation'),
      ...picks.filter(e => roleOf(e) === 'travel'),
      ...picks.filter(e => roleOf(e) === 'switch'),
    ];
    ordered.forEach(e => usedNames.add(e.name));
    if (flow) {
      let chain = ordered.filter(e => roleOf(e) !== 'activation').map(e => e.name);
      while (chain.length < 2) {
        const extra = take('switch') || take('travel');
        if (!extra) break;
        chain.push(extra.name);
      }
      ordered.push(withChain(flow, chain));
      usedNames.add(flow.name);
    }
    return ordered;
  };

  // `flow` is the DB move (or a copy made here); the copy keeps the DB info.
  function withChain(flow, chain) {
    const baseInfo = flow.flowBaseInfo || flow.info;
    return { ...flow, flowBaseInfo: baseInfo, flowChain: chain, info: baseInfo + ' This round: ' + chain.join(', then ') + '.' };
  }

  // When a round overshoots the duration, drop the last move before the flow
  // (the flow always stays) and re-name the moves it links. Returns false
  // when only the flow is left.
  G.trimGroundflowRound = function (main, usedNames) {
    const flow = main[main.length - 1];
    if (main.length < 2 || roleOf(flow) !== 'flow') return false;
    usedNames.delete(main.splice(main.length - 2, 1)[0].name);
    const chain = main.filter(e => roleOf(e) === 'travel' || roleOf(e) === 'switch').map(e => e.name);
    if (chain.length >= 2) main[main.length - 1] = withChain(flow, chain);
    return true;
  };
})();
