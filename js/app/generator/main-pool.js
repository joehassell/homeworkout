// Workout generator: weighting and picking the main-block exercises.
// Each step returns a new, re-ordered pool. The steps must run in the order
// generate.js calls them: each one consumes Math.random, so reordering them
// changes every generated workout.
(function () {
  'use strict';
  const G = (window.App = window.App || {}).generator = window.App.generator || {};

  const GOAL_WEIGHTS = {
    'weight-loss':    { cardio: 1.5, 'full-body': 1.3, plyo: 1.2 },
    'cardio-fitness': { cardio: 1.8, plyo: 1.3 },
    'strength':       { 'push-h': 1.4, 'push-v': 1.4, 'pull-h': 1.4, 'pull-v': 1.4, 'lower-squat': 1.4, 'lower-hinge': 1.4 },
    'mobility':       { mobility: 2.0 },
    'flexibility':    { mobility: 1.6 },
    'recovery':       { mobility: 1.5 },
    'general':        {},
  };

  // Goal weighting (applied first, then compound priority — Fix 9: order matters).
  // Up to 3 goals; the 2nd and 3rd count 70% and 50%.
  G.applyGoalWeighting = function (pool, goals) {
    const goalMultipliers = {};
    goals.forEach((g, i) => {
      const scale = i === 0 ? 1.0 : i === 1 ? 0.7 : 0.5;
      const w = GOAL_WEIGHTS[g] || {};
      Object.entries(w).forEach(([cat, mult]) => {
        const effective = 1 + (mult - 1) * scale;
        goalMultipliers[cat] = Math.max(goalMultipliers[cat] || 1, effective);
      });
    });
    return G.weightedShuffle(pool, e => Math.round(goalMultipliers[e.cat] || 1));
  };

  const HEAVY_LOADED = new Set(['barbell', 'dumbbell', 'kettlebell', 'bench']);
  const DEMOTE_WHEN_LOADED = new Set(['Wall Push-Ups', 'Sit-to-Stand from Chair', 'Glute Squeeze', 'Towel Row']);

  G.hasLoadedEquipment = function (equipment) {
    return [...equipment].some(eq => HEAVY_LOADED.has(eq));
  };

  // Demote bodyweight-only fallback exercises when loaded variants are available.
  G.demoteFallbacks = function (pool) {
    return G.weightedShuffle(pool, e => (DEMOTE_WHEN_LOADED.has(e.name) ? 1 : 2));
  };

  // Solve for main exercises per set so the total ≈ totalSec.
  G.estimateMainCount = function (pool, o) {
    const mainBudget = o.totalSec - o.warmupSec - G.POST_WARMUP_REST - o.cooldownSec;
    const STRENGTH_AVG_ENTRY = 95;
    const sample = G.focusOrderedPool(pool, o.focus).slice(0, 12);
    const avgEntry = o.type === 'strength' ? STRENGTH_AVG_ENTRY
      : sample.length
      ? sample.reduce((acc, ex) => {
          const r = window.builder.pickIntervals(ex.cat, ex.diff, o.type, o.intensity, 'main');
          const work = ex.single_sided ? r.workSec * 2 : r.workSec;
          return acc + work + r.restSec;
        }, 0) / sample.length
      : 90;
    const avgInterSet = sample.length
      ? sample.reduce((acc, ex) => acc + G.setRestFor(o.type)[G.deriveIntensity(ex, o.type, o.intensity)], 0) / sample.length
      : 90;
    const interSetTotal = (o.sets - 1) * avgInterSet;
    const remainingForMain = Math.max(avgEntry, mainBudget - interSetTotal);
    const mainCount = Math.max(1, Math.round(remainingForMain / (o.sets * avgEntry)));
    // o.maxPerSet lets a type that can repeat moves go past the pool size.
    const maxPerSet = o.maxPerSet || (o.sets <= 2 ? Math.min(pool.length, 20) : 10);
    return Math.min(mainCount, maxPerSet);
  };

  // Difficulty weighting — tighter Gaussian (σ²=0.35) with floor 1 to keep pool diversity.
  G.weightByDifficulty = function (pool, fitnessLevel) {
    const targetDiff = ({ advanced: 2.9, intermediate: 2.0, beginner: 1.2, untrained: 1.0 })[fitnessLevel] || 1.5;
    const SIGMA2 = 0.35;
    return G.weightedShuffle(pool, e => {
      const distance = Math.abs(e.diff - targetDiff);
      return Math.max(1, Math.round(5 * Math.exp(-(distance * distance) / SIGMA2)));
    });
  };

  const COMPOUND_PRIORITY = {
    'lower-squat': 5, 'lower-hinge': 5,
    'push-h': 4, 'push-v': 4,
    'pull-h': 4, 'pull-v': 4,
    'full-body': 3, 'isometric': 1, 'core': 1, 'carry': 1,
  };
  const HEAVY_EQUIP = new Set(['barbell', 'dumbbell', 'kettlebell']);

  // Strength compound priority AFTER diff weighting (compounds must dominate final pool).
  G.prioritiseCompounds = function (pool, equipment) {
    const heavyOwned = [...equipment].some(eq => HEAVY_EQUIP.has(eq));
    return G.weightedShuffle(pool, e => {
      let mult = COMPOUND_PRIORITY[e.cat] || 1;
      const eqList = [].concat(e.equip || [], e.equip_one_of || [], e.equip_required || []);
      if (eqList.some(eq => HEAVY_EQUIP.has(eq))) mult *= 3;
      if (e.equip && e.equip.length === 1 && e.equip[0] === 'resistance band' && heavyOwned) {
        mult *= 0.4;
      }
      return Math.max(1, Math.round(mult));
    });
  };

  const REQUIRED_FOR_TYPE = {
    strength:     [['lower-squat','lower-hinge'], ['push-h','push-v'], ['pull-h','pull-v']],
    conditioning: [['lower-squat','lower-hinge','plyo'], ['push-h','push-v','full-body'], ['pull-h','pull-v']],
    functional:   [['lower-squat','lower-hinge'], ['push-h','push-v','full-body'], ['pull-h','pull-v','carry']],
    // HIIT's push slot takes only a real push: a full-body move used to fill it.
    hiit:         [['plyo','cardio','full-body'], ['push-h','push-v'], ['pull-h','pull-v']],
  };
  // For HIIT: weight categories to favor cardio/plyo over pull
  const HIIT_CAT_WEIGHT = { plyo: 4, cardio: 3, 'full-body': 3, core: 2, 'push-h': 2, 'push-v': 1, 'pull-h': 1, 'pull-v': 1 };

  // Phase 1 = one of each required movement pattern, Phase 2 = round-robin fill.
  // Adds every pick to usedNames.
  G.pickMainExercises = function (pool, type, mainCount, focus, usedNames) {
    const ordered = G.focusOrderedPool(pool, focus);
    const buckets = new Map();
    ordered.forEach(e => { if (!buckets.has(e.cat)) buckets.set(e.cat, []); buckets.get(e.cat).push(e); });

    const mainExercises = [];
    const required = REQUIRED_FOR_TYPE[type] || [];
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

    let catList = [...buckets.keys()];
    if (type === 'hiit') {
      const weightedCats = [];
      catList.forEach(c => { const w = HIIT_CAT_WEIGHT[c] || 1; for (let i = 0; i < w; i++) weightedCats.push(c); });
      G.shuffle(weightedCats);
      const seenCats = new Set();
      catList = weightedCats.filter(c => !seenCats.has(c) && seenCats.add(c));
    } else {
      G.shuffle(catList);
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
    return mainExercises;
  };
})();
