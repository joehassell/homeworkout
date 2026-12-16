// Program bridge, timing reconcile, preview, swap.
// Private to this file except the names exported as App.preview at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ── Program workout bridge ─────────────────────────────
// Program day the current workout came from ({week, day}), or null. Set when a
// program workout starts; cleared when that day is completed (done.js).
App.state.activeProgramDay = null;

function startProgramWorkout(resolved, programDay) {
  App.state.activeProgramDay = programDay || null;
  if (!resolved || !resolved.exercises || resolved.exercises.length === 0) return;
  App.state.workout = [];
  App.state.activeTemplateName = resolved.title || 'Program Workout';
  App.state.config.type = 'strength'; // Use count-up timer for program workouts (rep-based)

  resolved.exercises.forEach(function (ex, i) {
    var dbEntry = DB.find(function (d) { return d.name === ex.name; });
    if (!dbEntry) {
      // Create a minimal exercise object for unknown exercises
      dbEntry = { name: ex.name, cat: 'general', equip: [], muscles: [], types: ['strength'], diff: 1, image: ex.image || null, info: ex.info || '' };
    }
    var sets = typeof ex.sets === 'number' ? ex.sets : 3;
    for (var s = 0; s < sets; s++) {
      App.state.workout.push({
        exercise: dbEntry,
        workSec: 0, // count-up (rep-based)
        restSec: ex.rest_sec || 60,
        intraRestSec: ex.rest_sec || 60,
        section: 'main',
        setIdx: s,
        intensity: 'moderate',
        single_sided: !!dbEntry.single_sided,
        _programReps: ex.reps || null,
        _programMeta: { week: App.state.activeProgramDay ? App.state.activeProgramDay.week : null, day: App.state.activeProgramDay ? App.state.activeProgramDay.day : null }
      });
    }
  });

  // Phase labels
  App.state.workout.forEach(function (w, i) { w._phaseLabel = 'SET ' + (w.setIdx + 1); });

  renderPreview();
  App.setupUi.showScreen('preview');
}

// Timing helpers over the current workout; the logic is in
// js/app/generator/timing.js.
function workoutScheduledSec() { return App.generator.scheduledSec(App.state.workout); }
function reconcileTotalTime(targetSec) { App.generator.reconcileTotalTime(App.state.workout, targetSec, App.state.config); }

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
  'animal': 'placeholder-default.svg', 'flow': 'placeholder-default.svg',
  'mobility': 'placeholder-yoga.svg',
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
function getMainStructure() { return App.generator.mainStructure(App.state.workout, App.state.config.sets); }
function mainPosOfIdx(idx) { return App.generator.mainPosOfIdx(App.state.workout, App.state.config.sets, idx); }
function mainIdxAt(set, pos) { return App.generator.mainIdxAt(App.state.workout, App.state.config.sets, set, pos); }
function lockstepIndices(idx) { return App.generator.lockstepIndices(App.state.workout, App.state.config.sets, idx); }
function applyInterSetRest() { App.generator.applyInterSetRest(App.state.workout, App.state.config); }

function renderPreview() {
  const sets = App.state.config.sets || 1;
  const { mainPerSet } = getMainStructure();
  const totalSec = workoutScheduledSec();
  const totalMin = Math.ceil(totalSec / 60);

  const tplHeader = App.state.activeTemplateName
    ? '<div class="preview-tpl-name">' + escapeHtml(App.state.activeTemplateName) + '</div>' : '';
  const isYoga = App.state.config.type === 'yoga';
  const countTag = isYoga
    ? '<span class="meta-tag">' + App.state.workout.filter(w => w.section === 'yoga').length + ' poses</span>'
    : '<span class="meta-tag">' + sets + ' &times; ' + mainPerSet + ' exercises</span>';
  document.getElementById('preview-meta').innerHTML = tplHeader +
    '<span class="meta-tag">'+App.generator.typeTag(App.state.config.type)+'</span>'+
    (isYoga ? '<span class="meta-tag">' + (App.state.config.yogaStyle || 'vinyasa') + '</span>' : '<span class="meta-tag">'+App.state.config.intensity+'</span>') +
    '<span class="meta-tag">~'+totalMin+' min</span>'+
    countTag;

  const list = document.getElementById('exercise-list');
  let lastSetIdx = -1;
  let warmupHeaderShown = false;
  let cooldownHeaderShown = false;
  let lastYogaPhase = null;
  list.innerHTML = App.state.workout.map((w, i) => {
    const equipStr = (w.exercise.equip || []).join(', ');
    const muscleStr = (w.exercise.muscles || []).join(', ');
    let header = '';
    if (w.section === 'warmup' && !warmupHeaderShown) {
      warmupHeaderShown = true;
      header = '<div class="set-header">Warm-up <span class="set-rest">continuous · ' + Math.ceil(App.state.workout.filter(x => x.section==='warmup').reduce((s,x)=>s+x.workSec,0)/60) + ' min</span></div>';
    } else if (w.section === 'yoga' && w.phase && w.phase !== lastYogaPhase) {
      lastYogaPhase = w.phase;
      const phaseLabel = App.core.YOGA_PHASE_LABELS[w.phase] || w.phase.toUpperCase();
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
        const prev = App.state.workout[i-1], next = App.state.workout[i+1];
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
    } else if (w.section === 'main' && App.state.config.type === 'strength') {
      detailText = '<span class="ex-reps">' + window.builder.repTarget(w.exercise.diff, App.state.config.intensity) + '</span> · ' + w.restSec + 's rest';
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
  const w = App.state.workout[idx];
  if (!w) return;
  if (w.section === 'main') {
    // Drop all set occurrences at the same position. Remove descending so earlier splices don't shift later targets.
    const targets = lockstepIndices(idx).sort((a, b) => b - a);
    targets.forEach(i => App.state.workout.splice(i, 1));
    applyInterSetRest();
  } else {
    App.state.workout.splice(idx, 1);
  }
  renderPreview();
}

function moveUp(idx) {
  const w = App.state.workout[idx];
  if (!w) return;
  if (w.section === 'main') {
    const info = mainPosOfIdx(idx);
    if (!info || info.pos === 0) return;
    const { sets } = getMainStructure();
    for (let s = 0; s < sets; s++) {
      const a = mainIdxAt(s, info.pos), b = mainIdxAt(s, info.pos - 1);
      [App.state.workout[a], App.state.workout[b]] = [App.state.workout[b], App.state.workout[a]];
    }
    applyInterSetRest();
  } else {
    const prev = App.state.workout[idx - 1];
    if (!prev || prev.section !== w.section) return;
    [App.state.workout[idx - 1], App.state.workout[idx]] = [App.state.workout[idx], App.state.workout[idx - 1]];
  }
  renderPreview();
}

function moveDown(idx) {
  const w = App.state.workout[idx];
  if (!w) return;
  if (w.section === 'main') {
    const info = mainPosOfIdx(idx);
    const { sets, mainPerSet } = getMainStructure();
    if (!info || info.pos >= mainPerSet - 1) return;
    for (let s = 0; s < sets; s++) {
      const a = mainIdxAt(s, info.pos), b = mainIdxAt(s, info.pos + 1);
      [App.state.workout[a], App.state.workout[b]] = [App.state.workout[b], App.state.workout[a]];
    }
    applyInterSetRest();
  } else {
    const next = App.state.workout[idx + 1];
    if (!next || next.section !== w.section) return;
    [App.state.workout[idx + 1], App.state.workout[idx]] = [App.state.workout[idx], App.state.workout[idx + 1]];
  }
  renderPreview();
}

// ── Swap picker modal ────────────────────────────────────────
let pendingSwapIdx = null;

function openSwapPicker(idx) {
  const entry = App.state.workout[idx];
  if (!entry) return;
  pendingSwapIdx = idx;
  const cat = entry.exercise.cat;
  const baseFilter = e => e.cat === cat && App.equipment.exerciseAvailable(e) && e.name !== entry.exercise.name;
  const alts = entry.section === 'main'
    ? DB.filter(e => baseFilter(e) && e.types.includes(App.state.config.type))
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
  const entry = App.state.workout[idx];
  const newEx = DB.find(e => e.name === name);
  if (!entry || !newEx) { closeSwap(); return; }
  const targets = entry.section === 'main' ? lockstepIndices(idx) : [idx];
  targets.forEach(i => {
    const t = App.state.workout[i];
    if (!t) return;
    t.exercise = newEx;
    if (t.section === 'warmup') { t.workSec = App.generator.WARMUP_PER_MOVE; }
    else if (t.section === 'cooldown') { t.workSec = App.generator.COOLDOWN_PER_MOVE; }
  });
  applyInterSetRest();
  closeSwap();
  renderPreview();
}


App.preview = {
  applyInterSetRest,
  chooseSwap,
  closeSwap,
  closeSwapIfBg,
  escapeHtml,
  exerciseImageUrl,
  infoBtn,
  moveDown,
  moveUp,
  openSwapPicker,
  removeExercise,
  renderPreview,
  startProgramWorkout,
  workoutScheduledSec
};
})();
