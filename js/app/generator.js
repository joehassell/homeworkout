// Workout generation.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
// ═══════════════════════════════════════════════════
// GENERATION (v2)
// ═══════════════════════════════════════════════════
function shuffle(arr) { for(let i=arr.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]];} return arr; }

// Body region → exercise categories. PDR §6.5 region taxonomy mapped to existing cats.
const REGIONS = {
  upper:      ['push-h', 'push-v', 'pull-h', 'pull-v'],
  upper_push: ['push-h', 'push-v'],
  upper_pull: ['pull-h', 'pull-v'],
  lower:      ['lower-squat', 'lower-hinge'],
  core:       ['core', 'isometric'],
  full_body:  ['full-body', 'plyo', 'carry', 'animal', 'cardio'],
  posterior:  ['mobility'],
};
const FOCUS_STATES = ['include', 'increase', 'exclude'];
const DEFAULT_FOCUS = { upper:'include', upper_push:'include', upper_pull:'include', lower:'include', core:'include', full_body:'include', posterior:'include' };
let focusState = { ...DEFAULT_FOCUS };

// Warmup category preferences per workout type (in priority order). Cardio always first → pulse raiser.
const WARMUP_POOL_BY_TYPE = {
  strength:     ['cardio', 'mobility', 'pull-h', 'push-h', 'lower-squat', 'lower-hinge', 'core'],
  hiit:         ['cardio', 'mobility', 'lower-squat', 'core'],
  conditioning: ['cardio', 'mobility', 'lower-squat', 'core'],
  functional:   ['cardio', 'mobility', 'lower-squat', 'core', 'lower-hinge'],
};
const COOLDOWN_CATS_BY_TYPE = {
  hiit: ['cardio', 'mobility'],
  conditioning: ['cardio', 'mobility'],
  strength: ['mobility'],
  functional: ['mobility', 'cardio'],  // active recovery is appropriate for functional
};
function getCooldownCats() {
  return COOLDOWN_CATS_BY_TYPE[config.type] || ['mobility'];
}

// Per-set rest seconds keyed by derived intensity (PDR §6.4 mapping).
// SET_REST varies by type — strength gets longer rests, HIIT gets shorter.
const SET_REST_BY_TYPE = {
  strength:     { light: 60, moderate: 90, high: 150, very_high: 240 },
  _default:     { light: 45, moderate: 75, high: 120, very_high: 180 },
};
function getSetRest() { return SET_REST_BY_TYPE[config.type] || SET_REST_BY_TYPE._default; }
const SET_REST = SET_REST_BY_TYPE.strength; // initial default; overridden at call sites via getSetRest()
const SET_REST_REASON = {
  light: 'Light set — 1 min',
  moderate: 'Moderate set — 90 s',
  high: 'High intensity — 2 min',
  very_high: 'Top set — 3 min',
};

const POST_WARMUP_REST = 60;       // PDR §6.1, A.5.3
function cooldownDuration(sessionMin, goals) {
  let base = 300;
  if (sessionMin >= 60) base = 480;
  else if (sessionMin >= 45) base = 360;
  if (goals && (goals.includes('mobility') || goals.includes('flexibility'))) {
    base = Math.round(base * 1.5);
  }
  // Cap cooldown to prevent excessive duration (max 10 min)
  return Math.min(base, 600);
}
const COOLDOWN_PER_MOVE = 60;      // 5 holds at 60s = 300s
const WARMUP_PER_MOVE = 60;        // 60s per warmup movement (3-5 movements typical)
const PULSE_RAISER_DUR = 60;
const LOADED_EQUIP = ['dumbbell', 'kettlebell', 'barbell'];

function warmupDuration(durationMin) {
  // PDR Appendix A.5.1, hard floor 3 min.
  if (durationMin >= 60) return 360;
  if (durationMin >= 45) return 300;
  if (durationMin >= 30) return 240;
  return 180;
}

function deriveIntensity(exercise, type, intensitySetting) {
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
}

function catFocusState(cat) {
  // Check 'upper' region first for push/pull categories (acts as a master toggle)
  const upperCats = REGIONS.upper || [];
  if (upperCats.includes(cat)) {
    const upperState = focusState.upper || 'include';
    if (upperState === 'exclude') return 'exclude';
    // Also check the specific sub-region (push/pull)
    for (const [region, cats] of Object.entries(REGIONS)) {
      if (region === 'upper') continue;
      if (cats.includes(cat)) {
        const subState = focusState[region] || 'include';
        if (subState === 'exclude') return 'exclude';
        // Boost if either upper or sub-region is set to increase
        if (upperState === 'increase' || subState === 'increase') return 'increase';
        return 'include';
      }
    }
    return upperState;
  }
  // Non-upper categories
  for (const [region, cats] of Object.entries(REGIONS)) {
    if (region === 'upper') continue;
    if (cats.includes(cat)) return focusState[region] || 'include';
  }
  return 'include';
}

function focusWeight(exercise) {
  const s = catFocusState(exercise.cat);
  if (s === 'exclude') return 0;
  if (s === 'increase') return 2;
  return 1;
}

// Expand a pool by focus weight, then shuffle, then dedupe by name preserving order.
function focusOrderedPool(pool) {
  const expanded = [];
  pool.forEach(e => {
    const w = focusWeight(e);
    for (let i = 0; i < w; i++) expanded.push(e);
  });
  shuffle(expanded);
  const seen = new Set();
  return expanded.filter(e => !seen.has(e.name) && seen.add(e.name));
}

function pickPulseRaiser(equipment, capCaps, capProfile, capSettings) {
  // Pulse raiser is a gentle 60s ramp — relax cv-demand by one step for warmup screening.
  // We still respect impact / joint / floor / pregnancy constraints.
  const CV_RELAX = { low: 'medium', medium: 'high', high: 'high' };
  const relaxedCaps = capCaps ? { ...capCaps, cv_cap: CV_RELAX[capCaps.cv_cap] || capCaps.cv_cap } : null;
  const allowed = e => !relaxedCaps || window.capability.isAllowed(e, relaxedCaps, capProfile, capSettings);
  // Prefer skipping rope when available; else any cardio.
  const skip = DB.find(e => e.name === 'Skipping Rope' && window.capability.equipmentMatches(e, equipment) && allowed(e));
  if (skip) return skip;
  const cardio = DB.filter(e => e.cat === 'cardio' && window.capability.equipmentMatches(e, equipment) && allowed(e));
  // Prefer low-cv cardio for universally accessible pulse raisers
  cardio.sort((a, b) => (a.cv_demand === 'low' ? -1 : 0) - (b.cv_demand === 'low' ? -1 : 0));
  return cardio[0] || null;
}

function buildWarmup(type, equipment, totalSec, usedNames, capCaps, capProfile, capSettings) {
  // First movement is a pulse raiser (60s). Remaining time fills with curated cats.
  const pulse = pickPulseRaiser(equipment, capCaps, capProfile, capSettings);
  const out = [];
  if (pulse) {
    out.push({ exercise: pulse, workSec: PULSE_RAISER_DUR, restSec: 0, section: 'warmup', continuous: true, single_sided: !!pulse.single_sided });
    usedNames.add(pulse.name);
  }
  let remaining = totalSec - (pulse ? PULSE_RAISER_DUR : 0);
  if (remaining < 0) remaining = 0;
  const cats = WARMUP_POOL_BY_TYPE[type] || WARMUP_POOL_BY_TYPE.conditioning;
  // Build a candidate pool from these cats, simpler diffs preferred for warmup.
  const cands = DB.filter(e =>
    cats.includes(e.cat) &&
    e.diff <= 2 &&
    window.capability.equipmentMatches(e, equipment) &&
    !usedNames.has(e.name) &&
    (!capCaps || window.capability.isAllowed(e, capCaps, capProfile, capSettings))
  );
  // Order candidates by a simple round-robin across cats so the warmup feels varied.
  const byCat = new Map();
  cands.forEach(e => { if (!byCat.has(e.cat)) byCat.set(e.cat, []); byCat.get(e.cat).push(e); });
  byCat.forEach(arr => shuffle(arr));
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
    const baseDur = Math.min(WARMUP_PER_MOVE, remaining);
    // Single-sided warmup: double base if there's room, else fall back to baseDur.
    const dur = ex.single_sided && remaining >= WARMUP_PER_MOVE * 2
      ? WARMUP_PER_MOVE * 2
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
    last.restSec = POST_WARMUP_REST;
    last.restLabel = POST_WARMUP_LABEL;
  }
  return out;
}

function buildCooldown(equipment, mainMuscles, usedNames, capCaps, capProfile, capSettings, cdDur) {
  // Bias toward muscles loaded by main; PDR §6.2.
  const COOLDOWN_DUR_LOCAL = cdDur || 300;
  const pool = DB.filter(e =>
    getCooldownCats().includes(e.cat) &&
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
  const ranked = [...pool].sort((a, b) => score(b) - score(a));
  const out = [];
  let remaining = COOLDOWN_DUR_LOCAL;
  for (const ex of ranked) {
    if (remaining <= 0) break;
    const baseDur = Math.min(COOLDOWN_PER_MOVE, remaining);
    const dur = ex.single_sided && remaining >= COOLDOWN_PER_MOVE * 2
      ? COOLDOWN_PER_MOVE * 2
      : baseDur;
    out.push({ exercise: ex, workSec: dur, restSec: 0, section: 'cooldown', continuous: true, single_sided: !!ex.single_sided });
    usedNames.add(ex.name);
    remaining -= dur;
  }
  // If pool was tiny, recycle from broader mobility pool ignoring dedup as last resort.
  if (out.length === 0) {
    const fallback = DB.filter(e => getCooldownCats().includes(e.cat) && window.capability.equipmentMatches(e, equipment));
    if (fallback.length) {
      out.push({ exercise: fallback[0], workSec: COOLDOWN_DUR_LOCAL, restSec: 0, section: 'cooldown', continuous: true, single_sided: !!fallback[0].single_sided });
    }
  } else if (remaining > 0) {
    out[out.length - 1].workSec += remaining;
  }
  return out;
}

function buildMainEntry(exercise, type, intensitySetting, setIdx) {
  const intensity = deriveIntensity(exercise, type, intensitySetting);
  // Strength uses a count-up timer; others get proportional work seconds.
  // Two rest values: intraRest (between exercises within a set, proportional)
  // and the eventual inter-set rest (filled per-position by applyInterSetRest).
  let workSec, intraRest;
  if (type === 'strength') {
    // Use estimated work time so reconcileTotalTime / workoutScheduledSec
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
}

function showGenError(msg) {
  const el = document.getElementById('gen-error');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
}

function clearGenError() {
  const el = document.getElementById('gen-error');
  if (el) el.classList.remove('visible');
}

function generateWorkout() {
  clearGenError();
  activeTemplateName = null;
  // Yoga uses its own generator path
  if (config.type === 'yoga') {
    const yogaProfile = { ...userProfile, bmi: window.capability.computeBmi(userWeightKg, userProfile.height_cm || 170) };
    window.yoga.generateYogaWorkout(config, focusState, workout, config.yogaExperience, yogaEquipment, yogaProfile);
    if (workout.length === 0) {
      showGenError('Session too short for this yoga style. Try a longer duration.');
      return;
    }
    // With the profile's safety limits applied, some styles (Yin, Restorative)
    // have almost no allowed poses. Refuse rather than show a near-empty session.
    if (workoutScheduledSec() < config.duration * 60 * 0.5) {
      showGenError('Your profile rules out most poses in this yoga style. Try Hatha or Vinyasa instead.');
      workout = [];
      return;
    }
    showScreen('preview');
    renderPreview();
    return;
  }

  // Pregnancy + HIIT is not a recommended combination — the available pool is
  // heavily restricted and the workouts become degenerate. Refuse cleanly.
  const profileForPreCheck = { ...userProfile, bmi: window.capability.computeBmi(userWeightKg, userProfile.height_cm || 170) };
  if (config.type === 'hiit' && profileForPreCheck.pregnancy_safe_only) {
    showGenError('HIIT is not recommended during pregnancy. Try Conditioning, Functional, or a low-impact Yoga style instead.');
    workout = [];
    return;
  }

  // Filter equipment to only type-relevant items (prevents using invisible equipment)
  const relevant = TYPE_EQUIPMENT[config.type] || TYPE_EQUIPMENT.hiit;
  const effectiveEquipment = new Set([...selectedEquipment].filter(eq => relevant.includes(eq)));

  // Capability profile filter
  const capBmi = window.capability.computeBmi(userWeightKg, userProfile.height_cm || 170);
  const profileForFilter = { ...userProfile, bmi: capBmi };
  const caps = window.capability.deriveCaps(profileForFilter);

  const sets = config.sets || 1;
  const totalSec = config.duration * 60;
  const wDur = warmupDuration(config.duration);
  const cdDur = cooldownDuration(config.duration, userGoals);
  const minMain = 60; // at least 1 minute of main work
  const minTotal = wDur + POST_WARMUP_REST + minMain + cdDur;
  if (totalSec < minTotal) {
    showGenError('Session too short for a full warm-up + cooldown. Try at least ' + Math.ceil(minTotal / 60) + ' min.');
    return;
  }

  // Check that at least one region is includable.
  const someIncluded = Object.values(focusState).some(s => s !== 'exclude');
  if (!someIncluded) {
    showGenError('All regions are excluded. Tap a focus chip to include at least one.');
    return;
  }

  const usedNames = new Set();

  // Warm-up.
  const warmupEntries = buildWarmup(config.type, effectiveEquipment, wDur, usedNames, caps, profileForFilter, exerciseSettings);
  if (warmupEntries.length === 0) {
    showGenError('No warm-up movements available for the selected equipment.');
    return;
  }

  // Main: filter type pool, apply focus.
  const excludedCats = new Set();
  Object.entries(focusState).forEach(([region, st]) => {
    if (st === 'exclude') (REGIONS[region] || []).forEach(c => excludedCats.add(c));
  });
  // Mobility belongs in warmup/cooldown, not the main block.
  const MAIN_BLOCK_EXCLUDED_CATS = new Set(['mobility']);
  const typePool = DB.filter(e =>
    e.types.includes(config.type) &&
    window.capability.equipmentMatches(e, effectiveEquipment) &&
    !excludedCats.has(e.cat) &&
    !MAIN_BLOCK_EXCLUDED_CATS.has(e.cat) &&
    !usedNames.has(e.name) &&
    window.capability.isAllowed(e, caps, profileForFilter, exerciseSettings)
  );
  const MIN_POOL = 4;
  if (typePool.length < MIN_POOL) {
    showGenError(
      typePool.length === 0
        ? 'No exercises match this type, equipment, and focus combination. Try fewer exclusions.'
        : 'Only ' + typePool.length + ' exercise' + (typePool.length === 1 ? '' : 's') +
          ' match the selected type / equipment / focus combination — that is not enough for a balanced session. Try widening equipment or focus.'
    );
    return;
  }

  // HIIT viability check: must have enough variety + at least one pull for balance.
  if (config.type === 'hiit') {
    const distinctCats = new Set(typePool.map(e => e.cat));
    const REQUIRED_HIIT_CATS = ['cardio', 'plyo', 'full-body'];
    const hits = REQUIRED_HIIT_CATS.filter(c => distinctCats.has(c)).length;
    const hasPull = ['pull-h', 'pull-v'].some(c => distinctCats.has(c));
    if (typePool.length < 8 || hits < 2 || !hasPull) {
      showGenError('Your profile blocks most HIIT moves. Try Conditioning or Functional instead.');
      workout = [];
      return;
    }
  }

  // Apply goal weighting first, then compound priority (Fix 9: order matters).
  const GOAL_WEIGHTS = {
    'weight-loss':    { cardio: 1.5, 'full-body': 1.3, plyo: 1.2 },
    'cardio-fitness': { cardio: 1.8, plyo: 1.3 },
    'strength':       { 'push-h': 1.4, 'push-v': 1.4, 'pull-h': 1.4, 'pull-v': 1.4, 'lower-squat': 1.4, 'lower-hinge': 1.4 },
    'mobility':       { mobility: 2.0 },
    'flexibility':    { mobility: 1.6 },
    'recovery':       { mobility: 1.5 },
    'general':        {},
  };
  if (userGoals.length > 0) {
    const goalMultipliers = {};
    userGoals.forEach((g, i) => {
      const scale = i === 0 ? 1.0 : i === 1 ? 0.7 : 0.5;
      const w = GOAL_WEIGHTS[g] || {};
      Object.entries(w).forEach(([cat, mult]) => {
        const effective = 1 + (mult - 1) * scale;
        goalMultipliers[cat] = Math.max(goalMultipliers[cat] || 1, effective);
      });
    });
    const goalExpanded = [];
    typePool.forEach(e => {
      const m = goalMultipliers[e.cat] || 1;
      const copies = Math.round(m);
      for (let c = 0; c < copies; c++) goalExpanded.push(e);
    });
    shuffle(goalExpanded);
    const goalSeen = new Set();
    const goalDeduped = goalExpanded.filter(e => !goalSeen.has(e.name) && goalSeen.add(e.name));
    typePool.length = 0;
    goalDeduped.forEach(e => typePool.push(e));
  }

  // Demote bodyweight-only fallback exercises when loaded variants are available
  const HEAVY_LOADED = new Set(['barbell','dumbbell','kettlebell','bench']);
  const hasLoaded = [...effectiveEquipment].some(eq => HEAVY_LOADED.has(eq));
  if (hasLoaded && config.type !== 'yoga') {
    const DEMOTE_WHEN_LOADED = new Set(['Wall Push-Ups', 'Sit-to-Stand from Chair', 'Glute Squeeze', 'Towel Row']);
    const demoted = [];
    typePool.forEach(e => {
      const copies = DEMOTE_WHEN_LOADED.has(e.name) ? 1 : 2;
      for (let i = 0; i < copies; i++) demoted.push(e);
    });
    shuffle(demoted);
    const seenD = new Set();
    const dedupedD = demoted.filter(e => !seenD.has(e.name) && seenD.add(e.name));
    typePool.length = 0;
    dedupedD.forEach(e => typePool.push(e));
  }

  // Solve for mainCount per set so total ≈ totalSec.
  const mainBudget = totalSec - wDur - POST_WARMUP_REST - cdDur;
  const STRENGTH_AVG_ENTRY = 95;
  const sample = focusOrderedPool(typePool).slice(0, 12);
  const avgEntry = config.type === 'strength' ? STRENGTH_AVG_ENTRY
    : sample.length
    ? sample.reduce((acc, ex) => {
        const r = window.builder.pickIntervals(ex.cat, ex.diff, config.type, config.intensity, 'main');
        const work = ex.single_sided ? r.workSec * 2 : r.workSec;
        return acc + work + r.restSec;
      }, 0) / sample.length
    : 90;
  const avgInterSet = sample.length
    ? sample.reduce((acc, ex) => acc + getSetRest()[deriveIntensity(ex, config.type, config.intensity)], 0) / sample.length
    : 90;
  const interSetTotal = (sets - 1) * avgInterSet;
  const remainingForMain = Math.max(avgEntry, mainBudget - interSetTotal);
  let mainCount = Math.max(1, Math.round(remainingForMain / (sets * avgEntry)));
  const maxPerSet = sets <= 2 ? Math.min(typePool.length, 20) : 10;
  mainCount = Math.min(mainCount, maxPerSet);

  // Difficulty weighting — tighter Gaussian (σ²=0.35) with floor 1 to keep pool diversity.
  const targetDiff = ({advanced: 2.9, intermediate: 2.0, beginner: 1.2, untrained: 1.0})[profileForFilter.fitness_level] || 1.5;
  const SIGMA2 = 0.35;
  const diffWeighted = [];
  typePool.forEach(e => {
    const distance = Math.abs(e.diff - targetDiff);
    const w = Math.max(1, Math.round(5 * Math.exp(-(distance * distance) / SIGMA2)));
    for (let i = 0; i < w; i++) diffWeighted.push(e);
  });
  shuffle(diffWeighted);
  const seenDW = new Set();
  const dwDeduped = diffWeighted.filter(e => !seenDW.has(e.name) && seenDW.add(e.name));
  typePool.length = 0;
  dwDeduped.forEach(e => typePool.push(e));

  // Strength compound priority AFTER diff weighting (compounds must dominate final pool).
  if (config.type === 'strength') {
    const COMPOUND_PRIORITY = {
      'lower-squat': 5, 'lower-hinge': 5,
      'push-h': 4, 'push-v': 4,
      'pull-h': 4, 'pull-v': 4,
      'full-body': 3, 'isometric': 1, 'core': 1, 'carry': 1,
    };
    const HEAVY_EQUIP = new Set(['barbell','dumbbell','kettlebell']);
    const compoundExpanded = [];
    typePool.forEach(e => {
      let mult = COMPOUND_PRIORITY[e.cat] || 1;
      const eqList = [].concat(e.equip || [], e.equip_one_of || [], e.equip_required || []);
      if (eqList.some(eq => HEAVY_EQUIP.has(eq))) mult *= 3;
      if (e.equip && e.equip.length === 1 && e.equip[0] === 'resistance band' &&
          [...effectiveEquipment].some(eq => HEAVY_EQUIP.has(eq))) {
        mult *= 0.4;
      }
      const copies = Math.max(1, Math.round(mult));
      for (let i = 0; i < copies; i++) compoundExpanded.push(e);
    });
    shuffle(compoundExpanded);
    const seenC = new Set();
    const dedupedC = compoundExpanded.filter(e => !seenC.has(e.name) && seenC.add(e.name));
    typePool.length = 0;
    dedupedC.forEach(e => typePool.push(e));
  }

  // Pick mainExercises: Phase 1 = enforce minimum coverage, Phase 2 = round-robin fill.
  const ordered = focusOrderedPool(typePool);
  const buckets = new Map();
  ordered.forEach(e => { if (!buckets.has(e.cat)) buckets.set(e.cat, []); buckets.get(e.cat).push(e); });

  // Phase 1: one-of-each for required movement patterns
  const REQUIRED_FOR_TYPE = {
    strength:     [['lower-squat','lower-hinge'], ['push-h','push-v'], ['pull-h','pull-v']],
    conditioning: [['lower-squat','lower-hinge','plyo'], ['push-h','push-v','full-body'], ['pull-h','pull-v']],
    functional:   [['lower-squat','lower-hinge'], ['push-h','push-v','full-body'], ['pull-h','pull-v','carry']],
    hiit:         [['plyo','cardio','full-body'], ['push-h','push-v','full-body'], ['pull-h','pull-v']],
  };
  const mainExercises = [];
  const required = REQUIRED_FOR_TYPE[config.type] || [];
  for (const altCats of required) {
    if (mainExercises.length >= mainCount) break;
    for (const cat of altCats) {
      const arr = buckets.get(cat);
      if (arr && arr.length) {
        mainExercises.push(arr.shift());
        usedNames.add(mainExercises[mainExercises.length - 1].name);
        break;
      }
    }
  }

  // Phase 2: round-robin fill remaining slots
  const catList = [...buckets.keys()];
  // For HIIT: weight categories to favor cardio/plyo over pull
  if (config.type === 'hiit') {
    const HIIT_CAT_WEIGHT = { plyo: 4, cardio: 3, 'full-body': 3, core: 2, 'push-h': 2, 'push-v': 1, 'pull-h': 1, 'pull-v': 1 };
    const weightedCats = [];
    catList.forEach(c => { const w = HIIT_CAT_WEIGHT[c] || 1; for (let i = 0; i < w; i++) weightedCats.push(c); });
    shuffle(weightedCats);
    const seenCats = new Set();
    catList.length = 0;
    weightedCats.filter(c => !seenCats.has(c) && seenCats.add(c)).forEach(c => catList.push(c));
  } else {
    shuffle(catList);
  }
  let added = true;
  while (added && mainExercises.length < mainCount) {
    added = false;
    for (const cat of catList) {
      const arr = buckets.get(cat);
      if (arr && arr.length) {
        mainExercises.push(arr.shift());
        usedNames.add(mainExercises[mainExercises.length - 1].name);
        added = true;
        if (mainExercises.length >= mainCount) break;
      }
    }
  }
  if (mainExercises.length === 0) {
    showGenError('Could not assemble a main block. Try widening equipment or focus.');
    return;
  }

  // Cooldown — exclude warmup + main names; bias toward main muscle groups.
  const mainMuscles = new Set();
  mainExercises.forEach(ex => ex.muscles.forEach(m => mainMuscles.add(m)));
  const cooldownEntries = buildCooldown(effectiveEquipment, mainMuscles, usedNames, caps, profileForFilter, exerciseSettings, cdDur);
  if (cooldownEntries.length === 0) {
    showGenError('No cooldown movements available. Make sure a mat is selected.');
    return;
  }

  workout = [...warmupEntries];
  for (let s = 0; s < sets; s++) {
    mainExercises.forEach(ex => workout.push(buildMainEntry(ex, config.type, config.intensity, s)));
  }
  cooldownEntries.forEach(e => workout.push(e));

  // Apply the intra/inter-set rest pattern based on position.
  applyInterSetRest();
  // Clamp: intra-set rest should not exceed the exercise's work time (end-of-set rests exempt)
  if (config.type !== 'strength') {
    workout.forEach(e => {
      if (e.section === 'main' && !e.restReason && e.workSec > 0 && e.restSec > e.workSec) {
        e.restSec = e.workSec;
      }
    });
  }
  // Reconcile total time so it matches the user-selected duration.
  reconcileTotalTime(totalSec);

  // If we still can't fit the requested duration, refuse rather than silently overshoot.
  {
    const final = workoutScheduledSec();
    const tolSec = 30;
    if (final > totalSec + tolSec) {
      showGenError('Cannot fit ' + sets + ' set' + (sets===1?'':'s') + ' in ' + config.duration + ' min with the minimum rest. Try fewer sets or a longer session.');
      workout = [];
      return;
    }
  }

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

  renderPreview();
  showScreen('preview');
}

