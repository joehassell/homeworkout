// Workout generator: timing over a workout array (set structure, inter-set
// rest, total-time reconciliation). Every function takes the workout array
// and the settings it needs; none reads app globals.
// ctx = { type, intensity, sets } (the shape of the app's `config`).
(function () {
  'use strict';
  const G = (window.App = window.App || {}).generator = window.App.generator || {};

  G.scheduledSec = function (workout) {
    // Strength entries carry estimated workSec, so sum everything uniformly.
    return workout.reduce((acc, w) => acc + (w.workSec || 0) + (w.restSec || 0), 0);
  };

  G.mainStructure = function (workout, setsSetting) {
    const sets = setsSetting || 1;
    const mainEntries = workout.filter(w => w.section === 'main');
    const warmupIdx = workout.findIndex(w => w.section === 'main');
    return {
      sets,
      mainPerSet: sets > 0 ? Math.round(mainEntries.length / sets) : 0,
      warmupCount: warmupIdx < 0 ? workout.filter(w => w.section === 'warmup').length : warmupIdx,
    };
  };

  G.mainPosOfIdx = function (workout, setsSetting, idx) {
    const w = workout[idx];
    if (!w || w.section !== 'main') return null;
    const { warmupCount, mainPerSet } = G.mainStructure(workout, setsSetting);
    if (mainPerSet === 0) return null;
    const offset = idx - warmupCount;
    return { set: Math.floor(offset / mainPerSet), pos: offset % mainPerSet };
  };

  G.mainIdxAt = function (workout, setsSetting, set, pos) {
    const { warmupCount, mainPerSet } = G.mainStructure(workout, setsSetting);
    return warmupCount + set * mainPerSet + pos;
  };

  G.lockstepIndices = function (workout, setsSetting, idx) {
    const info = G.mainPosOfIdx(workout, setsSetting, idx);
    if (!info) return [idx];
    const { sets } = G.mainStructure(workout, setsSetting);
    const out = [];
    for (let s = 0; s < sets; s++) out.push(G.mainIdxAt(workout, setsSetting, s, info.pos));
    return out;
  };

  // Recompute timing on every main entry from its exercise + current settings.
  // Within a set, rest is proportional (intraRest) — feels like normal HIIT/conditioning pacing.
  // At set boundaries (last entry of a non-final set), use SET_REST[intensity] for the long
  // recovery the PDR §6.4 table specifies. Final last-main rests into cooldown directly (0).
  G.applyInterSetRest = function (workout, ctx) {
    const { warmupCount, mainPerSet, sets } = G.mainStructure(workout, ctx.sets);
    for (let s = 0; s < sets; s++) {
      for (let p = 0; p < mainPerSet; p++) {
        const idx = warmupCount + s * mainPerSet + p;
        const entry = workout[idx];
        if (!entry) continue;
        const intensity = G.deriveIntensity(entry.exercise, ctx.type, ctx.intensity);
        let workSec, intraRest;
        if (ctx.type === 'strength') {
          workSec = window.builder.estimatedWorkSec(entry.exercise.diff, entry.exercise.single_sided);
          intraRest = 60;
        } else {
          const r = window.builder.pickIntervals(entry.exercise.cat, entry.exercise.diff, ctx.type, ctx.intensity, 'main');
          workSec = entry.exercise.single_sided ? r.workSec * 2 : r.workSec;
          intraRest = r.restSec;
        }
        entry.workSec = workSec;
        entry.intensity = intensity;
        entry.intraRestSec = intraRest;
        entry.single_sided = !!entry.exercise.single_sided;
        const isLastOfSet = (p === mainPerSet - 1);
        const isLastOverall = isLastOfSet && (s === sets - 1);
        if (isLastOverall) {
          entry.restSec = 0;
          entry.restReason = null;
        } else if (isLastOfSet) {
          entry.restSec = G.setRestFor(ctx.type)[intensity];
          entry.restReason = G.SET_REST_REASON[intensity];
        } else {
          entry.restSec = intraRest;
          entry.restReason = null;
        }
      }
    }
    // Refresh post-warmup rest on the last warmup entry (in case warmups were reordered/swapped).
    const warmups = workout.filter(w => w.section === 'warmup');
    if (warmups.length > 0) {
      workout.filter(w => w.section === 'warmup').forEach((w, i, arr) => {
        w.restSec = (i === arr.length - 1) ? G.POST_WARMUP_REST : 0;
        w.restLabel = (i === arr.length - 1) ? G.POST_WARMUP_LABEL : null;
      });
    }
    // Cooldown entries have no inter-rest.
    workout.filter(w => w.section === 'cooldown').forEach(w => { w.restSec = 0; });
  };

  G.reconcileTotalTime = function (workout, targetSec, ctx) {
    // Strength now has estimated work time; no skip needed.
    let delta = targetSec - G.scheduledSec(workout);
    if (delta === 0) return;

    const sets = ctx.sets || 1;
    // Strength needs longer rest periods; 1-set sessions get slightly longer caps.
    const isStrength = ctx.type === 'strength';
    const INTRA_REST_CAP = isStrength ? 120 : (sets === 1) ? 120 : 90;
    const COOLDOWN_HOLD_CAP = 180;

    // First lever: inter-set rests (those with restReason set), kept inside 60-180s (240s for strength).
    const INTER_SET_CAP = isStrength ? 240 : 180;
    for (let i = workout.length - 1; i >= 0; i--) {
      const w = workout[i];
      if (w.section !== 'main' || !w.restReason) continue;
      const newRest = Math.max(60, Math.min(INTER_SET_CAP, (w.restSec || 0) + delta));
      delta -= (newRest - (w.restSec || 0));
      w.restSec = newRest;
      if (delta === 0) break;
    }
    // Second lever: spread excess across main exercise rests (no restReason),
    // excluding the LAST main entry so we don't insert dead time before cooldown.
    if (delta > 0) {
      const lastMainIdx = (() => {
        for (let i = workout.length - 1; i >= 0; i--) if (workout[i].section === 'main') return i;
        return -1;
      })();
      const fillable = workout.filter((w, i) => w.section === 'main' && !w.restReason && i !== lastMainIdx);
      if (fillable.length > 0) {
        const perEx = Math.floor(delta / fillable.length);
        for (const w of fillable) {
          const add = Math.min(perEx, INTRA_REST_CAP - (w.restSec || 0));
          if (add > 0) { w.restSec = (w.restSec || 0) + add; delta -= add; }
        }
      }
    }
    // Residual: distribute across cooldown movements, capped at 30% of session.
    if (delta > 0) {
      const cdEntries = workout.filter(w => w.section === 'cooldown');
      const cdMaxTotal = Math.min(targetSec * 0.3, 600);
      const currentCd = cdEntries.reduce((s, c) => s + (c.workSec || 0), 0);
      const cdHeadroom = Math.max(0, cdMaxTotal - currentCd);
      const cdAbsorb = Math.min(delta, cdHeadroom);
      if (cdAbsorb > 0) {
        const perEx = Math.floor(cdAbsorb / cdEntries.length);
        for (const cd of cdEntries) {
          const add = Math.min(perEx, COOLDOWN_HOLD_CAP - (cd.workSec || 0));
          if (add > 0) { cd.workSec = (cd.workSec || 0) + add; delta -= add; }
        }
      }
      // Any remaining delta: pad main intra-rest rather than inflating cooldown.
      if (delta > 30 && !isStrength) {
        const fillable2 = workout.filter(w => w.section === 'main' && !w.restReason && w.restSec < 90);
        for (const w of fillable2) {
          if (delta <= 0) break;
          const room = 90 - w.restSec;
          const add = Math.min(room, delta);
          if (add > 0) { w.restSec += add; delta -= add; }
        }
      }
    }
  };
})();
