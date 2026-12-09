// Program bridge, timing reconcile, preview, swap.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
// ── Program workout bridge ─────────────────────────────
function startProgramWorkout(resolved) {
  if (!resolved || !resolved.exercises || resolved.exercises.length === 0) return;
  workout = [];
  activeTemplateName = resolved.title || 'Program Workout';
  config.type = 'strength'; // Use count-up timer for program workouts (rep-based)

  resolved.exercises.forEach(function (ex, i) {
    var dbEntry = DB.find(function (d) { return d.name === ex.name; });
    if (!dbEntry) {
      // Create a minimal exercise object for unknown exercises
      dbEntry = { name: ex.name, cat: 'general', equip: [], muscles: [], types: ['strength'], diff: 1, image: ex.image || null, info: ex.info || '' };
    }
    var sets = typeof ex.sets === 'number' ? ex.sets : 3;
    for (var s = 0; s < sets; s++) {
      workout.push({
        exercise: dbEntry,
        workSec: 0, // count-up (rep-based)
        restSec: ex.rest_sec || 60,
        intraRestSec: ex.rest_sec || 60,
        section: 'main',
        setIdx: s,
        intensity: 'moderate',
        single_sided: !!dbEntry.single_sided,
        _programReps: ex.reps || null,
        _programMeta: { week: window._programWorkout ? window._programWorkout.week : null, day: window._programWorkout ? window._programWorkout.day : null }
      });
    }
  });

  // Phase labels
  workout.forEach(function (w, i) { w._phaseLabel = 'SET ' + (w.setIdx + 1); });

  renderPreview();
  showScreen('preview');
}

function workoutScheduledSec() {
  // Strength entries now carry estimated workSec, so sum everything uniformly.
  return workout.reduce((acc, w) => acc + (w.workSec || 0) + (w.restSec || 0), 0);
}

function reconcileTotalTime(targetSec) {
  // Strength now has estimated work time; no skip needed.
  let delta = targetSec - workoutScheduledSec();
  if (delta === 0) return;

  const sets = config.sets || 1;
  // Strength needs longer rest periods; 1-set sessions get slightly longer caps.
  const isStrength = config.type === 'strength';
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
}

function infoBtn(name) {
  const safeName = name.replace(/'/g, "\\'");
  return '<button class="info-btn" onclick="event.stopPropagation();showInfo(\''+safeName+'\')" aria-label="Info">i</button>';
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const CATEGORY_PLACEHOLDER = {
  'lower-squat': 'placeholder-squat.svg', 'lower-hinge': 'placeholder-squat.svg',
  'push-h': 'placeholder-push.svg', 'push-v': 'placeholder-push.svg',
  'pull-h': 'placeholder-pull.svg', 'pull-v': 'placeholder-pull.svg',
  'core': 'placeholder-core.svg', 'isometric': 'placeholder-core.svg',
  'plyo': 'placeholder-cardio.svg', 'cardio': 'placeholder-cardio.svg',
  'full-body': 'placeholder-default.svg', 'carry': 'placeholder-default.svg',
  'animal': 'placeholder-default.svg', 'mobility': 'placeholder-yoga.svg',
  'yoga-standing': 'placeholder-yoga.svg', 'yoga-floor': 'placeholder-yoga.svg',
  'yoga-seated': 'placeholder-yoga.svg', 'yoga-balance': 'placeholder-yoga.svg',
  'yoga-inversion': 'placeholder-yoga.svg', 'yoga-transition': 'placeholder-yoga.svg',
  'yoga-core': 'placeholder-core.svg', 'yoga-savasana': 'placeholder-yoga.svg',
};

function exerciseImageUrl(exercise) {
  if (exercise.image) return 'img/exercises/' + exercise.image;
  const cat = exercise.cat || 'full-body';
  return 'img/exercises/' + (CATEGORY_PLACEHOLDER[cat] || 'placeholder-default.svg');
}

// ── Equipment icons ──────────────────────────────────────────
// Maps every EQUIPMENT_CATALOG id to an SVG file in img/equipment/.
// Specialty benches (flat/incline/decline/preacher/back-ext) reuse bench.svg.
// Specialty bars (EZ curl, olympic platform) reuse barbell.svg.
// Smith machine reuses power-rack.svg (same cage at icon size).
// Stationary/recumbent/air bikes share bike.svg.
// Cable column, crossover, lat pulldown, seated cable row → cable-machine.svg.
// All plate-loaded selectorized machines → selectorized-machine.svg.
// Anything missing falls back to equipment-default.svg.
const EQUIPMENT_ICON = {
  // Basic
  'bodyweight':'bodyweight.svg', 'mat':'mat.svg', 'skipping rope':'skipping-rope.svg',
  // Home
  'dumbbell':'dumbbell.svg', 'kettlebell':'kettlebell.svg', 'bench':'bench.svg',
  'chinup bar':'chinup-bar.svg', 'medicine ball':'medicine-ball.svg',
  'resistance band':'resistance-band.svg', 'foam roller':'foam-roller.svg',
  'ab wheel':'ab-wheel.svg', 'trx':'trx.svg', 'parallettes':'parallettes.svg',
  'bosu ball':'medicine-ball.svg', 'aerobic step':'bench.svg',
  // Commercial — bars (reuse barbell)
  'barbell':'barbell.svg', 'ez curl bar':'barbell.svg', 'olympic platform':'barbell.svg',
  // Commercial — racks (reuse power-rack for smith machine)
  'power rack':'power-rack.svg', 'smith machine':'power-rack.svg',
  // Commercial — benches (reuse bench)
  'flat bench':'bench.svg', 'incline bench':'bench.svg', 'decline bench':'bench.svg',
  'preacher curl bench':'bench.svg', 'back extension bench':'bench.svg',
  // Commercial — cardio (dedicated icons; bikes share)
  'treadmill':'treadmill.svg',
  'stationary bike upright':'bike.svg', 'stationary bike recumbent':'bike.svg', 'air bike':'bike.svg',
  'elliptical':'elliptical.svg', 'rowing machine':'rowing-machine.svg',
  'stair climber':'stair-climber.svg', 'ski erg':'ski-erg.svg', 'sled':'sled.svg',
  // Commercial — cable (category fallback)
  'cable column':'cable-machine.svg', 'cable crossover':'cable-machine.svg',
  'lat pulldown':'cable-machine.svg', 'seated cable row':'cable-machine.svg',
  // Commercial — selectorized machines (category fallback)
  'chest press machine':'selectorized-machine.svg',
  'shoulder press machine':'selectorized-machine.svg',
  'pec deck':'selectorized-machine.svg',
  'rear delt fly':'selectorized-machine.svg',
  'leg press':'selectorized-machine.svg',
  'leg extension':'selectorized-machine.svg',
  'seated leg curl':'selectorized-machine.svg',
  'lying leg curl':'selectorized-machine.svg',
  'hip abductor':'selectorized-machine.svg',
  'hip adductor':'selectorized-machine.svg',
  'calf raise machine':'selectorized-machine.svg',
  'assisted pull-up/dip':'selectorized-machine.svg',
  'hack squat':'selectorized-machine.svg',
  'belt squat':'selectorized-machine.svg',
  't-bar row':'selectorized-machine.svg',
  'iso-lateral chest press':'selectorized-machine.svg',
  'iso-lateral row':'selectorized-machine.svg',
  'iso-lateral shoulder press':'selectorized-machine.svg',
  'iso-lateral pulldown':'selectorized-machine.svg',
  'glute-ham developer':'selectorized-machine.svg',
  'reverse hyper':'selectorized-machine.svg',
};


// ── Workout structure helpers ────────────────────────────────
// All assume the layout: [warmup...][main set 0...][main set 1...]...[cooldown...]
function getMainStructure() {
  const sets = config.sets || 1;
  const mainEntries = workout.filter(w => w.section === 'main');
  const warmupIdx = workout.findIndex(w => w.section === 'main');
  return {
    sets,
    mainPerSet: sets > 0 ? Math.round(mainEntries.length / sets) : 0,
    warmupCount: warmupIdx < 0 ? workout.filter(w => w.section === 'warmup').length : warmupIdx,
  };
}
function mainPosOfIdx(idx) {
  const w = workout[idx];
  if (!w || w.section !== 'main') return null;
  const { warmupCount, mainPerSet } = getMainStructure();
  if (mainPerSet === 0) return null;
  const offset = idx - warmupCount;
  return { set: Math.floor(offset / mainPerSet), pos: offset % mainPerSet };
}
function mainIdxAt(set, pos) {
  const { warmupCount, mainPerSet } = getMainStructure();
  return warmupCount + set * mainPerSet + pos;
}
function lockstepIndices(idx) {
  const info = mainPosOfIdx(idx);
  if (!info) return [idx];
  const { sets } = getMainStructure();
  const out = [];
  for (let s = 0; s < sets; s++) out.push(mainIdxAt(s, info.pos));
  return out;
}
// Recompute timing on every main entry from its exercise + current settings.
// Within a set, rest is proportional (intraRest) — feels like normal HIIT/conditioning pacing.
// At set boundaries (last entry of a non-final set), use SET_REST[intensity] for the long
// recovery the PDR §6.4 table specifies. Final last-main rests into cooldown directly (0).
function applyInterSetRest() {
  const { warmupCount, mainPerSet, sets } = getMainStructure();
  for (let s = 0; s < sets; s++) {
    for (let p = 0; p < mainPerSet; p++) {
      const idx = warmupCount + s * mainPerSet + p;
      const entry = workout[idx];
      if (!entry) continue;
      const intensity = deriveIntensity(entry.exercise, config.type, config.intensity);
      let workSec, intraRest;
      if (config.type === 'strength') {
        workSec = window.builder.estimatedWorkSec(entry.exercise.diff, entry.exercise.single_sided);
        intraRest = 60;
      } else {
        const r = window.builder.pickIntervals(entry.exercise.cat, entry.exercise.diff, config.type, config.intensity, 'main');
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
        entry.restSec = getSetRest()[intensity];
        entry.restReason = SET_REST_REASON[intensity];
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
      w.restSec = (i === arr.length - 1) ? POST_WARMUP_REST : 0;
      w.restLabel = (i === arr.length - 1) ? POST_WARMUP_LABEL : null;
    });
  }
  // Cooldown entries have no inter-rest.
  workout.filter(w => w.section === 'cooldown').forEach(w => { w.restSec = 0; });
}

function renderPreview() {
  const sets = config.sets || 1;
  const { mainPerSet } = getMainStructure();
  const totalSec = workoutScheduledSec();
  const totalMin = Math.ceil(totalSec / 60);

  const tplHeader = activeTemplateName
    ? '<div class="preview-tpl-name">' + escapeHtml(activeTemplateName) + '</div>' : '';
  const isYoga = config.type === 'yoga';
  const countTag = isYoga
    ? '<span class="meta-tag">' + workout.filter(w => w.section === 'yoga').length + ' poses</span>'
    : '<span class="meta-tag">' + sets + ' &times; ' + mainPerSet + ' exercises</span>';
  document.getElementById('preview-meta').innerHTML = tplHeader +
    '<span class="meta-tag">'+config.type.toUpperCase()+'</span>'+
    (isYoga ? '<span class="meta-tag">' + (config.yogaStyle || 'vinyasa') + '</span>' : '<span class="meta-tag">'+config.intensity+'</span>') +
    '<span class="meta-tag">~'+totalMin+' min</span>'+
    countTag;

  const list = document.getElementById('exercise-list');
  let lastSetIdx = -1;
  let warmupHeaderShown = false;
  let cooldownHeaderShown = false;
  let lastYogaPhase = null;
  list.innerHTML = workout.map((w, i) => {
    const equipStr = (w.exercise.equip || []).join(', ');
    const muscleStr = (w.exercise.muscles || []).join(', ');
    let header = '';
    if (w.section === 'warmup' && !warmupHeaderShown) {
      warmupHeaderShown = true;
      header = '<div class="set-header">Warm-up <span class="set-rest">continuous · ' + Math.ceil(workout.filter(x => x.section==='warmup').reduce((s,x)=>s+x.workSec,0)/60) + ' min</span></div>';
    } else if (w.section === 'yoga' && w.phase && w.phase !== lastYogaPhase) {
      lastYogaPhase = w.phase;
      const phaseLabel = YOGA_PHASE_LABELS[w.phase] || w.phase.toUpperCase();
      header = '<div class="set-header">' + phaseLabel + '</div>';
    } else if (w.section === 'main' && w.setIdx !== lastSetIdx) {
      lastSetIdx = w.setIdx;
      header = '<div class="set-header">Set ' + (w.setIdx + 1) + ' of ' + sets + '</div>';
    } else if (w.section === 'cooldown' && !cooldownHeaderShown) {
      cooldownHeaderShown = true;
      header = '<div class="set-header">Cooldown <span class="set-rest">continuous · 5 min</span></div>';
    }

    // Canonical row: editable. Warmup, cooldown, and main set 0 only.
    const canonical = w.section !== 'main' || (w.setIdx ?? 0) === 0;

    let canUp = false, canDown = false;
    if (canonical) {
      if (w.section === 'main') {
        const info = mainPosOfIdx(i);
        canUp = info && info.pos > 0;
        canDown = info && info.pos < mainPerSet - 1;
      } else {
        const prev = workout[i-1], next = workout[i+1];
        canUp = !!(prev && prev.section === w.section);
        canDown = !!(next && next.section === w.section);
      }
    }

    const sideBadge = w.section === 'main' && w.exercise.single_sided
      ? '<span class="section-badge cooldown" style="background:var(--accent-soft);color:var(--accent);">2× / side</span>' : '';
    const nameInner = escapeHtml(w.exercise.name) + ' ' + infoBtn(w.exercise.name) +
      '<span class="section-badge '+w.section+'">'+w.section+'</span>' + sideBadge;
    const nameHtml = canonical
      ? '<div class="ex-name ex-name-link" onclick="openSwapPicker('+i+')">'+nameInner+'</div>'
      : '<div class="ex-name">'+nameInner+'</div>';

    const controls = canonical
      ? ('<div class="ex-reorder">' +
           '<button class="ex-arrow" '+(canUp?'':'disabled ')+'onclick="moveUp('+i+')" aria-label="Move up">&#x25B2;</button>' +
           '<button class="ex-arrow" '+(canDown?'':'disabled ')+'onclick="moveDown('+i+')" aria-label="Move down">&#x25BC;</button>' +
         '</div>' +
         '<button class="ex-remove" onclick="removeExercise('+i+')" aria-label="Remove">&times;</button>')
      : '';

    let detailText;
    if (w.section === 'warmup') {
      detailText = w.workSec + 's' + (w.restLabel ? ' · then ' + w.restSec + 's ' + escapeHtml(w.restLabel) : '');
    } else if (w.section === 'cooldown') {
      detailText = w.workSec + 's hold';
    } else if (w.section === 'main' && config.type === 'strength') {
      detailText = '<span class="ex-reps">' + window.builder.repTarget(w.exercise.diff, config.intensity) + '</span> · ' + w.restSec + 's rest';
    } else {
      detailText = w.workSec + 's work / ' + w.restSec + 's rest';
    }

    return header +
      '<div class="exercise-item'+(canonical?'':' non-canonical')+'" data-idx="'+i+'">'+
        '<img class="exercise-img" src="' + exerciseImageUrl(w.exercise) + '" alt="" loading="lazy">'+
        '<span class="ex-num">'+(i+1)+'</span>'+
        '<div class="ex-info">'+
          nameHtml +
          '<div class="ex-detail">'+
            detailText +
            ' &middot; '+escapeHtml(equipStr)+' &middot; '+escapeHtml(muscleStr)+
          '</div>'+
        '</div>'+
        controls +
      '</div>';
  }).join('');
}

function removeExercise(idx) {
  const w = workout[idx];
  if (!w) return;
  if (w.section === 'main') {
    // Drop all set occurrences at the same position. Remove descending so earlier splices don't shift later targets.
    const targets = lockstepIndices(idx).sort((a, b) => b - a);
    targets.forEach(i => workout.splice(i, 1));
    applyInterSetRest();
  } else {
    workout.splice(idx, 1);
  }
  renderPreview();
}

function moveUp(idx) {
  const w = workout[idx];
  if (!w) return;
  if (w.section === 'main') {
    const info = mainPosOfIdx(idx);
    if (!info || info.pos === 0) return;
    const { sets } = getMainStructure();
    for (let s = 0; s < sets; s++) {
      const a = mainIdxAt(s, info.pos), b = mainIdxAt(s, info.pos - 1);
      [workout[a], workout[b]] = [workout[b], workout[a]];
    }
    applyInterSetRest();
  } else {
    const prev = workout[idx - 1];
    if (!prev || prev.section !== w.section) return;
    [workout[idx - 1], workout[idx]] = [workout[idx], workout[idx - 1]];
  }
  renderPreview();
}

function moveDown(idx) {
  const w = workout[idx];
  if (!w) return;
  if (w.section === 'main') {
    const info = mainPosOfIdx(idx);
    const { sets, mainPerSet } = getMainStructure();
    if (!info || info.pos >= mainPerSet - 1) return;
    for (let s = 0; s < sets; s++) {
      const a = mainIdxAt(s, info.pos), b = mainIdxAt(s, info.pos + 1);
      [workout[a], workout[b]] = [workout[b], workout[a]];
    }
    applyInterSetRest();
  } else {
    const next = workout[idx + 1];
    if (!next || next.section !== w.section) return;
    [workout[idx + 1], workout[idx]] = [workout[idx], workout[idx + 1]];
  }
  renderPreview();
}

// ── Swap picker modal ────────────────────────────────────────
let pendingSwapIdx = null;

function openSwapPicker(idx) {
  const entry = workout[idx];
  if (!entry) return;
  pendingSwapIdx = idx;
  const cat = entry.exercise.cat;
  const baseFilter = e => e.cat === cat && exerciseAvailable(e) && e.name !== entry.exercise.name;
  const alts = entry.section === 'main'
    ? DB.filter(e => baseFilter(e) && e.types.includes(config.type))
    : DB.filter(baseFilter);
  document.getElementById('swap-title').textContent = 'Swap "' + entry.exercise.name + '"';
  const list = document.getElementById('swap-list');
  if (alts.length === 0) {
    list.innerHTML = '<div class="swap-empty">No alternatives match your equipment selection.</div>';
  } else {
    list.innerHTML = alts.map(e => {
      const safeName = e.name.replace(/'/g, "\\'");
      return '<button class="swap-item" onclick="chooseSwap(\'' + safeName + '\')">' +
        '<div class="swap-item-name">' + escapeHtml(e.name) + '</div>' +
        '<div class="swap-item-meta">' + escapeHtml(e.equip.join(', ')) + ' &middot; ' + escapeHtml(e.muscles.join(', ')) + '</div>' +
      '</button>';
    }).join('');
  }
  document.getElementById('swap-modal').classList.add('active');
}

function closeSwap() {
  pendingSwapIdx = null;
  const searchEl = document.getElementById('add-exercise-search');
  if (searchEl) searchEl.remove();
  document.getElementById('swap-modal').classList.remove('active');
}

function closeSwapIfBg(event) {
  if (event.target.id === 'swap-modal') closeSwap();
}

function chooseSwap(name) {
  if (pendingSwapIdx == null) { closeSwap(); return; }
  const idx = pendingSwapIdx;
  const entry = workout[idx];
  const newEx = DB.find(e => e.name === name);
  if (!entry || !newEx) { closeSwap(); return; }
  const targets = entry.section === 'main' ? lockstepIndices(idx) : [idx];
  targets.forEach(i => {
    const t = workout[i];
    if (!t) return;
    t.exercise = newEx;
    if (t.section === 'warmup') { t.workSec = WARMUP_PER_MOVE; }
    else if (t.section === 'cooldown') { t.workSec = COOLDOWN_PER_MOVE; }
  });
  applyInterSetRest();
  closeSwap();
  renderPreview();
}

