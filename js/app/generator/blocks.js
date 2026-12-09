// Workout generator: warm-up, cooldown and main-block entries.
// `db` is the exercise list (js/exercises.js DB); caps/profile/settings feed
// window.capability.isAllowed.
(function () {
  'use strict';
  const G = (window.App = window.App || {}).generator = window.App.generator || {};

  G.pickPulseRaiser = function (db, equipment, capCaps, capProfile, capSettings) {
    // Pulse raiser is a gentle 60s ramp — relax cv-demand by one step for warmup screening.
    // We still respect impact / joint / floor / pregnancy constraints.
    const CV_RELAX = { low: 'medium', medium: 'high', high: 'high' };
    const relaxedCaps = capCaps ? { ...capCaps, cv_cap: CV_RELAX[capCaps.cv_cap] || capCaps.cv_cap } : null;
    const allowed = e => !relaxedCaps || window.capability.isAllowed(e, relaxedCaps, capProfile, capSettings);
    // Prefer skipping rope when available; else any cardio.
    const skip = db.find(e => e.name === 'Skipping Rope' && window.capability.equipmentMatches(e, equipment) && allowed(e));
    if (skip) return skip;
    const cardio = db.filter(e => e.cat === 'cardio' && window.capability.equipmentMatches(e, equipment) && allowed(e));
    // Prefer low-cv cardio for universally accessible pulse raisers
    cardio.sort((a, b) => (a.cv_demand === 'low' ? -1 : 0) - (b.cv_demand === 'low' ? -1 : 0));
    return cardio[0] || null;
  };

  G.buildWarmup = function (db, type, equipment, totalSec, usedNames, capCaps, capProfile, capSettings) {
    // First movement is a pulse raiser (60s). Remaining time fills with curated cats.
    const pulse = G.pickPulseRaiser(db, equipment, capCaps, capProfile, capSettings);
    const out = [];
    if (pulse) {
      out.push({ exercise: pulse, workSec: G.PULSE_RAISER_DUR, restSec: 0, section: 'warmup', continuous: true, single_sided: !!pulse.single_sided });
      usedNames.add(pulse.name);
    }
    let remaining = totalSec - (pulse ? G.PULSE_RAISER_DUR : 0);
    if (remaining < 0) remaining = 0;
    const cats = G.WARMUP_POOL_BY_TYPE[type] || G.WARMUP_POOL_BY_TYPE.conditioning;
    // Build a candidate pool from these cats, simpler diffs preferred for warmup.
    const cands = db.filter(e =>
      cats.includes(e.cat) &&
      e.diff <= 2 &&
      window.capability.equipmentMatches(e, equipment) &&
      !usedNames.has(e.name) &&
      (!capCaps || window.capability.isAllowed(e, capCaps, capProfile, capSettings))
    );
    // Order candidates by a simple round-robin across cats so the warmup feels varied.
    const byCat = new Map();
    cands.forEach(e => { if (!byCat.has(e.cat)) byCat.set(e.cat, []); byCat.get(e.cat).push(e); });
    byCat.forEach(arr => G.shuffle(arr));
    const ordered = [];
    let added = true;
    while (added) {
      added = false;
      for (const cat of cats) {
        const arr = byCat.get(cat);
        if (arr && arr.length) { ordered.push(arr.shift()); added = true; }
      }
    }
    for (const ex of ordered) {
      if (remaining <= 0) break;
      const baseDur = Math.min(G.WARMUP_PER_MOVE, remaining);
      // Single-sided warmup: double base if there's room, else fall back to baseDur.
      const dur = ex.single_sided && remaining >= G.WARMUP_PER_MOVE * 2
        ? G.WARMUP_PER_MOVE * 2
        : baseDur;
      out.push({ exercise: ex, workSec: dur, restSec: 0, section: 'warmup', continuous: true, single_sided: !!ex.single_sided });
      usedNames.add(ex.name);
      remaining -= dur;
    }
    // If we still have leftover time and no more candidates, stretch last movement.
    if (remaining > 0 && out.length > 0) {
      out[out.length - 1].workSec += remaining;
    }
    // Last warmup movement carries the post-warmup rest.
    if (out.length > 0) {
      const last = out[out.length - 1];
      last.restSec = G.POST_WARMUP_REST;
      last.restLabel = G.POST_WARMUP_LABEL;
    }
    return out;
  };

  G.buildCooldown = function (db, type, equipment, mainMuscles, usedNames, capCaps, capProfile, capSettings, cdDur) {
    // Bias toward muscles loaded by main; PDR §6.2.
    const COOLDOWN_DUR_LOCAL = cdDur || 300;
    const cooldownCats = G.cooldownCatsFor(type);
    const pool = db.filter(e =>
      cooldownCats.includes(e.cat) &&
      window.capability.equipmentMatches(e, equipment) &&
      !usedNames.has(e.name) &&
      (!capCaps || window.capability.isAllowed(e, capCaps, capProfile, capSettings))
    )
    // Filter out high-CV cardio from cooldown — only gentle movements
    .filter(e => e.cat !== 'cardio' || e.cv_demand === 'low' || e.cv_demand === 'medium');
    const score = e => {
      let s = 0;
      e.muscles.forEach(m => { if (mainMuscles.has(m)) s += 3; });
      return s + Math.random() * 0.05; // tiny tiebreak only — muscle signal must dominate
    };
    // Score each exercise once: a comparator that calls Math.random() gives an
    // inconsistent order that depends on the JS engine's sort algorithm.
    const scores = new Map(pool.map(e => [e, score(e)]));
    const ranked = [...pool].sort((a, b) => scores.get(b) - scores.get(a));
    const out = [];
    let remaining = COOLDOWN_DUR_LOCAL;
    for (const ex of ranked) {
      if (remaining <= 0) break;
      const baseDur = Math.min(G.COOLDOWN_PER_MOVE, remaining);
      const dur = ex.single_sided && remaining >= G.COOLDOWN_PER_MOVE * 2
        ? G.COOLDOWN_PER_MOVE * 2
        : baseDur;
      out.push({ exercise: ex, workSec: dur, restSec: 0, section: 'cooldown', continuous: true, single_sided: !!ex.single_sided });
      usedNames.add(ex.name);
      remaining -= dur;
    }
    // If pool was tiny, recycle from broader mobility pool ignoring dedup as last resort.
    if (out.length === 0) {
      const fallback = db.filter(e => cooldownCats.includes(e.cat) && window.capability.equipmentMatches(e, equipment));
      if (fallback.length) {
        out.push({ exercise: fallback[0], workSec: COOLDOWN_DUR_LOCAL, restSec: 0, section: 'cooldown', continuous: true, single_sided: !!fallback[0].single_sided });
      }
    } else if (remaining > 0) {
      out[out.length - 1].workSec += remaining;
    }
    return out;
  };

  G.buildMainEntry = function (exercise, type, intensitySetting, setIdx) {
    const intensity = G.deriveIntensity(exercise, type, intensitySetting);
    // Strength uses a count-up timer; others get proportional work seconds.
    // Two rest values: intraRest (between exercises within a set, proportional)
    // and the eventual inter-set rest (filled per-position by applyInterSetRest).
    let workSec, intraRest;
    if (type === 'strength') {
      // Use estimated work time so reconcileTotalTime / scheduledSec
      // can accurately budget strength sessions against the time target.
      workSec = window.builder.estimatedWorkSec(exercise.diff, exercise.single_sided);
      intraRest = 60; // light recovery between different lifts within a set
    } else {
      const r = window.builder.pickIntervals(exercise.cat, exercise.diff, type, intensitySetting, 'main');
      workSec = exercise.single_sided ? r.workSec * 2 : r.workSec;
      intraRest = r.restSec;
    }
    return {
      exercise,
      workSec,
      restSec: intraRest,
      intraRestSec: intraRest,
      section: 'main',
      setIdx,
      intensity,
      single_sided: !!exercise.single_sided,
    };
  };
})();
