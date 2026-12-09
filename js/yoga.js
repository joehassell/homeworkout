(function () {
  'use strict';

  // Data from js/yoga-data.js.
  const { YOGA_STYLES, SECTION_CATS, SUN_SAL_A, SUN_SAL_B, SUN_SAL_NAMES, YOGA_DB, CENTERING, YOGA_REGIONS } = window.yogaData;

  // ═══════════════════════════════════════════════════
  // GENERATOR
  // ═══════════════════════════════════════════════════

  function yogaFocusWeight(pose, focusState) {
    for (const [region, cats] of Object.entries(YOGA_REGIONS)) {
      if (cats.includes(pose.cat)) {
        const s = focusState[region];
        if (s === 'exclude') return 0;
        if (s === 'increase') return 2;
      }
    }
    return 1;
  }

  function pickHoldDuration(style, diff) {
    const [lo, hi] = style.holdRange;
    // Easier poses hold longer, harder poses hold shorter
    const diffMult = diff === 1 ? 1.1 : diff === 3 ? 0.8 : 1.0;
    const base = lo + Math.random() * (hi - lo);
    return Math.round(base * diffMult / 5) * 5; // round to 5
  }

  function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ═══════════════════════════════════════════════════
  // EXPERIENCE LEVEL CAPS
  // ═══════════════════════════════════════════════════

  const EXPERIENCE_CAPS = {
    'new':         { maxDiff: 1, noInversions: true, balanceMaxDiff: 1 },
    'some':        { maxDiff: 2, noInversions: false, balanceMaxDiff: 3 },
    'confident':   { maxDiff: 3, noInversions: false, balanceMaxDiff: 3 },
    'experienced': { maxDiff: 999, noInversions: false, balanceMaxDiff: 999 },
  };

  function posePassesExperience(pose, experience) {
    const cap = EXPERIENCE_CAPS[experience];
    if (!cap) return true;
    if (pose.diff > cap.maxDiff) return false;
    if (cap.noInversions && pose.cat === 'yoga-inversion') return false;
    if (pose.cat === 'yoga-balance' && pose.diff > cap.balanceMaxDiff) return false;
    return true;
  }

  function posePassesEquipment(pose, yogaEquip) {
    if (!pose.requires_props || pose.requires_props.length === 0) return true;
    if (!yogaEquip) return true;
    return pose.requires_props.every(prop => yogaEquip.has(prop));
  }

  function generateYogaWorkout(config, focusState, workoutArr, experience, yogaEquip, userProfile) {
    const style = YOGA_STYLES[config.yogaStyle];
    if (!style) return;

    const exp = experience || 'confident';
    const totalSec = config.duration * 60;

    // Reserve time for centering and savasana
    const centeringSec = totalSec <= 1200 ? 60 : 90; // 60s for short, 90s for longer
    const savasanaSec = totalSec <= 1200 ? 180 : totalSec <= 1800 ? 240 : 300;
    let remaining = totalSec - centeringSec - savasanaSec;

    if (remaining < 60) {
      // Session too short for meaningful yoga
      return;
    }

    // ── Capability safety filter ─────────────────────
    const capability = (typeof window !== 'undefined' && window.capability) || {};
    // The caller passes the user's profile; fall back to the default only when absent.
    const profile = userProfile || capability.DEFAULT_PROFILE || {};
    const caps = capability.deriveCaps ? capability.deriveCaps(profile) : null;

    function posePassesSafety(p) {
      return !caps || !capability.isAllowed || capability.isAllowed(p, caps, profile, {});
    }

    workoutArr.length = 0; // clear

    // 1. Centering (defensive safety check)
    if (posePassesSafety(CENTERING)) {
      workoutArr.push({
        exercise: CENTERING,
        workSec: centeringSec,
        restSec: style.restBetween,
        section: 'yoga',
        yogaPhase: 'centering',
        single_sided: false,
        narration: CENTERING.narration,
        transitionNarration: CENTERING.transition_in,
      });
    }

    // 2. Build main sequence from structure (excluding centering and savasana)
    const phases = style.structure.filter(s => s !== 'centering' && s !== 'savasana');
    const usedNames = new Set();

    for (const phase of phases) {
      if (remaining <= 0) break;

      if (phase === 'sun-sal') {
        // Alternate Sun Sal A and B for variety
        const rounds = config.yogaStyle === 'power' ? 3 : 2;
        const sequences = [SUN_SAL_A, SUN_SAL_B, SUN_SAL_A];

        for (let r = 0; r < rounds && remaining > 60; r++) {
          const salSeq = sequences[r % sequences.length];
          for (const poseName of salSeq) {
            const pose = YOGA_DB.find(p => p.name === poseName);
            if (!pose) continue;
            if (!posePassesSafety(pose)) continue; // skip blocked poses
            const hold = pose.cat === 'yoga-transition' ? 15 : pickHoldDuration(style, pose.diff);
            if (remaining - hold < 0) break;

            workoutArr.push({
              exercise: pose,
              workSec: hold,
              restSec: 0, // sun sal is continuous
              section: 'yoga',
              yogaPhase: 'sun-sal',
              single_sided: false,
              narration: pose.narration,
              transitionNarration: pose.transition_in,
            });
            remaining -= hold;
          }
        }
        continue;
      }

      // Regular phase: pick poses from matching categories
      const cats = SECTION_CATS[phase] || [];
      let pool = YOGA_DB.filter(p =>
        cats.includes(p.cat) &&
        p.styles.includes(config.yogaStyle) &&
        !usedNames.has(p.name) &&
        yogaFocusWeight(p, focusState) > 0 &&
        posePassesExperience(p, exp) &&
        posePassesEquipment(p, yogaEquip) &&
        posePassesSafety(p)
      );

      // Fallback: if focus filtering empties the pool, try without focus
      if (pool.length === 0) {
        pool = YOGA_DB.filter(p =>
          cats.includes(p.cat) &&
          p.styles.includes(config.yogaStyle) &&
          !usedNames.has(p.name) &&
          posePassesExperience(p, exp) &&
          posePassesEquipment(p, yogaEquip) &&
          posePassesSafety(p)
        );
      }
      // If still empty, skip this phase
      if (pool.length === 0) continue;

      // Apply focus weighting
      let weighted = [];
      for (const p of pool) {
        const w = yogaFocusWeight(p, focusState);
        for (let i = 0; i < w; i++) weighted.push(p);
      }
      shuffleArray(weighted);
      // Deduplicate preserving order
      const seen = new Set();
      pool = weighted.filter(p => {
        if (seen.has(p.name)) return false;
        seen.add(p.name);
        return true;
      });

      // Allocate time proportionally — each phase gets a fair share of remaining
      const phaseBudget = Math.floor(remaining / (phases.indexOf(phase) < phases.length - 1 ? (phases.length - phases.indexOf(phase)) : 1));

      let phaseUsed = 0;
      for (const pose of pool) {
        if (phaseUsed >= phaseBudget) break;
        if (remaining <= 0) break;

        let hold = pickHoldDuration(style, pose.diff);
        if (pose.single_sided) hold *= 2;
        hold = Math.min(hold, remaining);

        const rest = style.restBetween;
        const totalForPose = hold + rest;

        if (remaining - totalForPose < 0 && remaining >= hold) {
          // Last pose in phase — skip rest
          workoutArr.push({
            exercise: pose,
            workSec: hold,
            restSec: 0,
            section: 'yoga',
            yogaPhase: phase,
            single_sided: !!pose.single_sided,
            narration: pose.narration,
            transitionNarration: pose.transition_in,
          });
          remaining -= hold;
          phaseUsed += hold;
          usedNames.add(pose.name);
          break;
        }

        workoutArr.push({
          exercise: pose,
          workSec: hold,
          restSec: rest,
          section: 'yoga',
          yogaPhase: phase,
          single_sided: !!pose.single_sided,
          narration: pose.narration,
          transitionNarration: pose.transition_in,
        });
        remaining -= totalForPose;
        phaseUsed += totalForPose;
        usedNames.add(pose.name);
      }
    }

    // 3. If we have remaining time, extend the last few holds or add more poses
    if (remaining > 30) {
      // Distribute remaining time across existing poses
      const extendable = workoutArr.filter(e => e.yogaPhase !== 'centering');
      if (extendable.length > 0) {
        const extra = Math.floor(remaining / extendable.length / 5) * 5;
        for (const e of extendable) {
          e.workSec += extra;
          remaining -= extra;
        }
      }
    }

    // 4. Savasana (always last, defensive safety check)
    const savasana = YOGA_DB.find(p => p.name === 'Savasana');
    if (savasana && posePassesSafety(savasana)) {
      workoutArr.push({
        exercise: savasana,
        workSec: savasanaSec + Math.max(0, remaining), // absorb any leftover time
        restSec: 0,
        section: 'yoga',
        yogaPhase: 'savasana',
        single_sided: false,
        narration: savasana.narration,
        transitionNarration: savasana.transition_in,
      });
    }
  }

  // ═══════════════════════════════════════════════════
  // EXPORT
  // ═══════════════════════════════════════════════════

  window.yoga = {
    YOGA_STYLES,
    YOGA_DB,
    CENTERING,
    SUN_SAL_NAMES,
    SECTION_CATS,
    YOGA_REGIONS,
    generateYogaWorkout,
  };
})();
