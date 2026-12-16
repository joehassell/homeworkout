// Saved workouts, template picker, add exercise.
// Private to this file except the names exported as App.library at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ═══════════════════════════════════════════════════
// SAVED WORKOUTS (Library)
// ═══════════════════════════════════════════════════

function saveWorkoutToLibrary() {
  if (!App.state.workout.length) return;
  const entry = {
    id: crypto.randomUUID(),
    name: (App.generator.TYPE_LABELS[App.state.config.type] || App.state.config.type.charAt(0).toUpperCase() + App.state.config.type.slice(1)) + ' ' + App.state.config.duration + 'min',
    rating: 3,
    created: new Date().toISOString(),
    config: { ...App.state.config },
    workout: App.state.workout.map(w => ({ exercise: { name: w.exercise.name, cat: w.exercise.cat }, workSec: w.workSec, restSec: w.restSec, section: w.section })),
  };
  App.state.savedWorkouts.unshift(entry);
  if (App.state.savedWorkouts.length > 50) App.state.savedWorkouts = App.state.savedWorkouts.slice(0, 50);
  persistSavedWorkouts();
}

function persistSavedWorkouts() {
  try { localStorage.setItem('wk_saved_workouts', JSON.stringify(App.state.savedWorkouts)); App.watch.cloudPush('wk_saved_workouts'); } catch(e) {}
}

function deleteSavedWorkout(id) {
  App.state.savedWorkouts = App.state.savedWorkouts.filter(w => w.id !== id);
  persistSavedWorkouts();
  renderLibrary();
}

function replaySavedWorkout(id) {
  const saved = App.state.savedWorkouts.find(w => w.id === id);
  if (!saved) return;
  // Restore config
  Object.assign(App.state.config, saved.config);
  // Rebuild workout array with full exercise objects from DB where possible
  App.state.workout.length = 0;
  saved.workout.forEach(sw => {
    const dbEx = DB.find(e => e.name === sw.exercise.name);
    const ex = dbEx || { name: sw.exercise.name, cat: sw.exercise.cat, equip: [], muscles: [], types: [], diff: 1, info: '' };
    App.state.workout.push({ exercise: ex, workSec: sw.workSec, restSec: sw.restSec, section: sw.section });
  });
  App.setupUi.showScreen('preview');
  App.preview.renderPreview();
}

function exportSavedWorkout(id, format) {
  const saved = App.state.savedWorkouts.find(w => w.id === id);
  if (!saved) return;
  closeAllExportMenus();
  let blob, filename;
  if (format === 'json') {
    blob = new Blob([JSON.stringify(saved, null, 2)], { type: 'application/json' });
    filename = saved.name.replace(/\s+/g, '_') + '.json';
  } else if (format === 'csv') {
    const rows = ['Name,Duration (s),Rest (s),Section'];
    saved.workout.forEach(w => {
      rows.push([w.exercise.name, w.workSec, w.restSec, w.section].map(v => '"' + String(v).replace(/"/g, '""') + '"').join(','));
    });
    blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    filename = saved.name.replace(/\s+/g, '_') + '.csv';
  } else {
    // markdown
    let md = '# ' + saved.name + '\n\n';
    md += '**Type:** ' + saved.config.type + '  \n';
    md += '**Duration:** ' + saved.config.duration + ' min  \n';
    md += '**Rating:** ' + '\u2605'.repeat(saved.rating) + '\u2606'.repeat(5 - saved.rating) + '  \n';
    md += '**Created:** ' + new Date(saved.created).toLocaleDateString() + '\n\n';
    let lastSection = '';
    saved.workout.forEach(w => {
      if (w.section !== lastSection) { md += '\n## ' + w.section.charAt(0).toUpperCase() + w.section.slice(1) + '\n\n'; lastSection = w.section; }
      md += '- **' + w.exercise.name + '** — ' + w.workSec + 's work' + (w.restSec ? ' / ' + w.restSec + 's rest' : '') + '\n';
    });
    blob = new Blob([md], { type: 'text/markdown' });
    filename = saved.name.replace(/\s+/g, '_') + '.md';
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toggleExportMenu(id) {
  const menu = document.getElementById('export-menu-' + id);
  if (!menu) return;
  const isOpen = menu.style.display === 'flex';
  closeAllExportMenus();
  if (!isOpen) menu.style.display = 'flex';
}

function closeAllExportMenus() {
  document.querySelectorAll('.library-export-menu').forEach(m => m.style.display = 'none');
}

function renderLibrary() {
  const list = document.getElementById('library-list');
  if (!list) return;
  let html = '';

  // Saved workouts section
  if (App.state.savedWorkouts.length > 0) {
    html += '<div class="exlib-section open">';
    html += '<button type="button" class="exlib-section-header" onclick="this.parentElement.classList.toggle(\'open\')">';
    html += '<span class="exlib-section-arrow">&#x25B6;</span> My Saved Workouts <span class="exlib-section-count">' + App.state.savedWorkouts.length + '</span>';
    html += '</button><div class="exlib-section-body">';
    html += App.state.savedWorkouts.map(w => {
      const stars = '\u2605'.repeat(w.rating) + '\u2606'.repeat(5 - w.rating);
      const dateStr = new Date(w.created).toLocaleDateString();
      const safeId = w.id;
      return '<div class="library-card">' +
        '<div class="library-card-top">' +
          '<div class="library-card-name">' + App.preview.escapeHtml(w.name) + '</div>' +
          '<div class="library-card-date">' + dateStr + '</div>' +
        '</div>' +
        '<div class="library-card-meta">' +
          '<span class="meta-tag">' + App.preview.escapeHtml(App.generator.typeTag(w.config.type)) + '</span>' +
          '<span class="meta-tag">' + w.config.duration + ' min</span>' +
          '<span class="library-card-stars">' + stars + '</span>' +
        '</div>' +
        '<div class="library-card-actions">' +
          '<button class="btn btn-primary" onclick="replaySavedWorkout(\'' + safeId + '\')">Start</button>' +
          '<div class="library-export-wrap">' +
            '<button class="btn btn-ghost" onclick="toggleExportMenu(\'' + safeId + '\')">Export</button>' +
            '<div class="library-export-menu" id="export-menu-' + safeId + '" style="display:none;">' +
              '<button onclick="exportSavedWorkout(\'' + safeId + '\',\'json\')">JSON</button>' +
              '<button onclick="exportSavedWorkout(\'' + safeId + '\',\'markdown\')">Markdown</button>' +
              '<button onclick="exportSavedWorkout(\'' + safeId + '\',\'csv\')">CSV</button>' +
            '</div>' +
          '</div>' +
          '<button class="btn btn-ghost" onclick="deleteSavedWorkout(\'' + safeId + '\')" style="color:var(--red);">Delete</button>' +
        '</div>' +
      '</div>';
    }).join('');
    html += '</div></div>';
  }

  // Templates section — grouped by type
  const allTemplates = window.templates ? window.templates.TEMPLATES : [];
  const TPL_TYPE_LABELS = { strength: 'Strength', hiit: 'HIIT', conditioning: 'Conditioning', functional: 'Functional', groundflow: 'Mobility Ground Flow', yoga: 'Yoga' };
  const tplByType = {};
  allTemplates.forEach(t => {
    if (!tplByType[t.type]) tplByType[t.type] = [];
    tplByType[t.type].push(t);
  });

  for (const type of Object.keys(TPL_TYPE_LABELS)) {
    const tpls = tplByType[type];
    if (!tpls || tpls.length === 0) continue;
    html += '<div class="exlib-section">';
    html += '<button type="button" class="exlib-section-header" onclick="this.parentElement.classList.toggle(\'open\')">';
    html += '<span class="exlib-section-arrow">&#x25B6;</span> ' + TPL_TYPE_LABELS[type] + ' Templates <span class="exlib-section-count">' + tpls.length + '</span>';
    html += '</button><div class="exlib-section-body">';
    html += tpls.map((tpl, idx) => {
      const globalIdx = allTemplates.indexOf(tpl);
      return '<div class="library-card">' +
        '<div class="library-card-top">' +
          '<div class="library-card-name">' + App.preview.escapeHtml(tpl.name) + '</div>' +
        '</div>' +
        '<div class="library-card-meta">' +
          '<span class="meta-tag">' + tpl.duration_min + ' min</span>' +
          '<span class="meta-tag">' + (tpl.min_fitness || 'any').toUpperCase() + '</span>' +
          (tpl.description ? '<div style="font-size:0.75rem;color:var(--text-dim);margin-top:4px;width:100%;">' + App.preview.escapeHtml(tpl.description) + '</div>' : '') +
        '</div>' +
        '<div class="library-card-actions">' +
          '<button class="btn btn-primary" onclick="applyTemplate(' + globalIdx + ', true)">Start</button>' +
        '</div>' +
      '</div>';
    }).join('');
    html += '</div></div>';
  }

  if (App.state.savedWorkouts.length === 0 && allTemplates.length === 0) {
    html = '<div class="library-empty">No workouts yet.<br>Complete a workout and save it.</div>';
  }

  list.innerHTML = html;
}

// ═══════════════════════════════════════════════════
// ADD EXERCISE (Preview)
// ═══════════════════════════════════════════════════

// ── Template Picker ─────────────────────────────────

App.state.activeTemplateName = null;

function showTemplatePicker() {
  const allTpls = window.templates.TEMPLATES;
  const list = document.getElementById('template-list');
  const typeOrder = ['strength', 'hiit', 'isohiit', 'conditioning', 'functional', 'groundflow', 'yoga'];
  const typeLabels = { strength:'Strength', hiit:'HIIT', isohiit:'ISOHIIT', conditioning:'Conditioning', functional:'Functional', groundflow:'Mobility Ground Flow', yoga:'Yoga' };
  const grouped = {};
  for (const t of allTpls) {
    if (!grouped[t.type]) grouped[t.type] = [];
    grouped[t.type].push(t);
  }
  let html = '';
  for (const type of typeOrder) {
    const tpls = grouped[type];
    if (!tpls || tpls.length === 0) continue;
    html += '<div class="tpl-group">' +
      '<button class="tpl-group-header" onclick="toggleTplGroup(this)">' +
        '<span class="tpl-group-arrow">&#x25B6;</span> ' +
        (typeLabels[type] || type) +
        ' <span class="tpl-group-count">' + tpls.length + '</span>' +
      '</button>' +
      '<div class="tpl-group-body">';
    html += tpls.map(t => {
      const globalIdx = allTpls.indexOf(t);
      return '<button class="tpl-card" onclick="applyTemplate(' + globalIdx + ')">' +
        '<div class="tpl-card-name">' + App.preview.escapeHtml(t.name) + '</div>' +
        '<div class="tpl-card-meta">' +
          '<span>' + t.duration_min + ' min</span>' +
          '<span>' + t.exercises.length + ' exercises</span>' +
          '<span>' + t.min_fitness + '</span>' +
        '</div>' +
        '<div class="tpl-card-desc">' + App.preview.escapeHtml(t.description) + '</div>' +
      '</button>';
    }).join('');
    html += '</div></div>';
  }
  if (!html) html = '<div class="tpl-card-empty">No templates available.</div>';
  list.innerHTML = html;
  templatePickerList = allTpls;
  document.getElementById('template-modal').classList.add('active');
}

function toggleTplGroup(header) {
  const group = header.parentElement;
  group.classList.toggle('open');
}

function closeTemplatePicker() {
  document.getElementById('template-modal').classList.remove('active');
}

function closeTemplateIfBg(e) {
  if (e.target === document.getElementById('template-modal')) closeTemplatePicker();
}

// Templates the picker's buttons index into (set when the picker opens).
let templatePickerList = [];

// idx indexes the picker list, or the full template list when fromLibrary.
function applyTemplate(idx, fromLibrary) {
  if (fromLibrary) templatePickerList = window.templates.TEMPLATES;
  const tpls = templatePickerList;
  const tpl = tpls[idx];
  if (!tpl) return;
  closeTemplatePicker();

  // Set config to match template
  App.state.config.type = tpl.type;
  App.state.config.duration = tpl.duration_min;
  // Select matching type pill
  document.querySelectorAll('#type-pills .pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === tpl.type);
  });
  document.querySelectorAll('#duration-pills .pill').forEach(p => {
    p.classList.toggle('selected', String(p.dataset.value) === String(tpl.duration_min));
  });
  App.setupUi.toggleYogaUI(tpl.type === 'yoga');
  if (tpl.type === 'yoga' && tpl.yoga_style) {
    App.state.config.yogaStyle = tpl.yoga_style;
    document.querySelectorAll('#yoga-style-pills .pill').forEach(p => {
      p.classList.toggle('selected', p.dataset.value === tpl.yoga_style);
    });
  }

  // Build workout from template
  App.state.activeTemplateName = tpl.name;
  App.state.workout = window.templates.buildWorkoutFromTemplate(tpl);
  if (App.state.workout.length === 0) {
    App.generatorUi.showGenError('Could not build workout from template — exercise names may not match the database.');
    return;
  }
  App.setupUi.showScreen('preview');
  App.preview.renderPreview();
}

// ═══════════════════════════════════════════════════

function showAddExerciseModal() {
  const pool = DB.filter(e => App.equipment.exerciseAvailable(e) && e.types.includes(App.state.config.type));
  const usedNames = new Set(App.state.workout.map(w => w.exercise.name));
  const available = pool.filter(e => !usedNames.has(e.name));
  document.getElementById('swap-title').textContent = 'Add exercise';
  const list = document.getElementById('swap-list');
  const renderAddList = (exercises) => {
    if (exercises.length === 0) {
      list.innerHTML = '<div class="swap-empty">No matching exercises found.</div>';
      return;
    }
    list.innerHTML = exercises.map(e => {
      const safeName = e.name.replace(/'/g, "\\'");
      return '<button class="swap-item" onclick="addExercise(\'' + safeName + '\')">' +
        '<div class="swap-item-name">' + App.preview.escapeHtml(e.name) + '</div>' +
        '<div class="swap-item-meta">' + App.preview.escapeHtml(e.equip.join(', ')) + ' &middot; ' + App.preview.escapeHtml(e.muscles.join(', ')) + '</div>' +
      '</button>';
    }).join('');
  };
  // Build with search
  let searchHtml = '<input type="text" class="add-search" id="add-exercise-search" placeholder="Search exercises..." oninput="filterAddExercises()">';
  list.innerHTML = '';
  // Store available list for filtering
  addExercisePool = available;
  const wrapper = document.getElementById('swap-modal');
  // Insert search before list
  const existingSearch = document.getElementById('add-exercise-search');
  if (existingSearch) existingSearch.remove();
  list.insertAdjacentHTML('beforebegin', searchHtml);
  renderAddList(available);
  wrapper.classList.add('active');
}

// Exercises the add-exercise search filters (set when the list opens).
let addExercisePool = [];

function filterAddExercises() {
  const q = (document.getElementById('add-exercise-search')?.value || '').toLowerCase();
  const pool = addExercisePool;
  const filtered = q ? pool.filter(e => e.name.toLowerCase().includes(q) || e.muscles.some(m => m.toLowerCase().includes(q))) : pool;
  const list = document.getElementById('swap-list');
  if (filtered.length === 0) {
    list.innerHTML = '<div class="swap-empty">No matching exercises.</div>';
    return;
  }
  list.innerHTML = filtered.map(e => {
    const safeName = e.name.replace(/'/g, "\\'");
    return '<button class="swap-item" onclick="addExercise(\'' + safeName + '\')">' +
      '<div class="swap-item-name">' + App.preview.escapeHtml(e.name) + '</div>' +
      '<div class="swap-item-meta">' + App.preview.escapeHtml(e.equip.join(', ')) + ' &middot; ' + App.preview.escapeHtml(e.muscles.join(', ')) + '</div>' +
    '</button>';
  }).join('');
}

function addExercise(name) {
  const ex = DB.find(e => e.name === name);
  if (!ex) return;
  // Clean up the search input
  const searchEl = document.getElementById('add-exercise-search');
  if (searchEl) searchEl.remove();
  App.preview.closeSwap();
  // Build a main entry with appropriate timing for each set.
  // Insert at the end of each set's main block (before cooldown / next set).
  const sets = App.state.config.sets || 1;
  // Work backwards through sets so splice indices stay valid.
  for (let s = sets - 1; s >= 0; s--) {
    const entry = App.generator.buildMainEntry(ex, App.state.config.type, App.state.config.intensity, s);
    // Find the last main exercise of this set
    let insertAt = App.state.workout.length; // default: end
    // Find the first cooldown or end
    const cooldownStart = App.state.workout.findIndex(w => w.section === 'cooldown');
    if (cooldownStart >= 0) insertAt = cooldownStart;
    // For multi-set, find end of this specific set
    if (sets > 1) {
      let lastOfSet = -1;
      for (let i = 0; i < App.state.workout.length; i++) {
        if (App.state.workout[i].section === 'main' && (App.state.workout[i].setIdx ?? 0) === s) lastOfSet = i;
      }
      if (lastOfSet >= 0) insertAt = lastOfSet + 1;
    }
    App.state.workout.splice(insertAt, 0, entry);
  }
  App.preview.applyInterSetRest();
  App.preview.renderPreview();
}

function releaseWakeLock() {
  try { if (App.state.wakeLock) { App.state.wakeLock.release(); App.state.wakeLock = null; } } catch(e) {}
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && App.state.timerState.running) App.timer.requestWakeLock();
});

// Tag the document with is-native when running inside the Capacitor iOS shell so
// CSS can hide controls that don't apply (fullscreen toggle, Add-to-Home-Screen hint).
if (App.native.isNative()) document.documentElement.classList.add('is-native');


App.library = {
  addExercise,
  applyTemplate,
  closeAllExportMenus,
  closeTemplateIfBg,
  closeTemplatePicker,
  deleteSavedWorkout,
  exportSavedWorkout,
  filterAddExercises,
  releaseWakeLock,
  renderLibrary,
  replaySavedWorkout,
  saveWorkoutToLibrary,
  showAddExerciseModal,
  showTemplatePicker,
  toggleExportMenu,
  toggleTplGroup
};
})();
