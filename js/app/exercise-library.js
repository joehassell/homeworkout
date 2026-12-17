// Exercise library browser.
// Private to this file except the names exported as App.exerciseLibrary at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ═══════════════════════════════════════════════════
// EXERCISE LIBRARY BROWSER
// ═══════════════════════════════════════════════════
App.state.exlibFilters = { body: null, equip: null, diff: null };



function toggleExlibFilter(el) {
  const filterType = el.dataset.filter;
  const val = el.dataset.value;
  if (el.classList.contains('selected')) {
    el.classList.remove('selected');
    App.state.exlibFilters[filterType] = null;
  } else {
    // Deselect siblings of same filter type
    document.querySelectorAll('.exlib-filter-pill[data-filter="' + filterType + '"]').forEach(p => p.classList.remove('selected'));
    el.classList.add('selected');
    App.state.exlibFilters[filterType] = val;
  }
  renderExerciseLibrary();
}

function getAllExercises() {
  // Merge DB + YOGA_DB into a unified list for the exercise library
  const yogaDB = (window.yoga && window.yoga.YOGA_DB) || [];
  const yogaNormalized = yogaDB.map(p => ({
    name: p.name,
    cat: p.cat,
    equip: ['mat'],
    muscles: p.muscles || [],
    types: ['yoga'],
    diff: p.diff || 1,
    info: p.info || (p.narration ? p.narration[0] : ''),
    sanskrit: p.sanskrit,
    _isYoga: true,
  }));
  return [...DB, ...yogaNormalized];
}

function renderExerciseLibrary() {
  const searchVal = (document.getElementById('exlib-search')?.value || '').toLowerCase();
  const blacklist = App.state.exerciseSettings.exercise_blacklist || [];
  const whitelist = App.state.exerciseSettings.exercise_whitelist || [];
  const allExercises = getAllExercises();

  let filtered = allExercises.filter(ex => {
    // Search
    if (searchVal) {
      const nameMatch = ex.name.toLowerCase().includes(searchVal);
      const muscleMatch = ex.muscles.some(m => m.toLowerCase().includes(searchVal));
      if (!nameMatch && !muscleMatch) return false;
    }
    // Body part filter
    if (App.state.exlibFilters.body) {
      if (App.state.exlibFilters.body === 'yoga') {
        if (!ex.cat.startsWith('yoga-')) return false;
      } else {
        const cats = App.generator.REGIONS[App.state.exlibFilters.body] || [];
        if (!cats.includes(ex.cat)) return false;
      }
    }
    // Equipment filter (simplified categories)
    if (App.state.exlibFilters.equip) {
      const ef = App.state.exlibFilters.equip;
      if (ef === 'cable') {
        if (!ex.equip.some(e => e.includes('cable') || e === 'lat pulldown' || e === 'seated cable row')) return false;
      } else if (ef === 'machine') {
        if (!ex.equip.some(e => e.includes('machine') || e.includes('press machine') || e === 'pec deck' || e === 'rear delt fly' || e === 'leg press' || e === 'leg extension' || e.includes('leg curl') || e.includes('hip ') || e.includes('calf raise') || e.includes('assisted') || e === 'hack squat' || e === 'belt squat' || e === 'smith machine' || e.includes('iso-lateral') || e.includes('back extension') || e.includes('glute-ham') || e.includes('reverse hyper'))) return false;
      } else {
        if (!ex.equip.includes(ef)) return false;
      }
    }
    // Difficulty filter
    if (App.state.exlibFilters.diff) {
      if (ex.diff !== parseInt(App.state.exlibFilters.diff)) return false;
    }
    return true;
  });

  // Stats
  const excludedCount = blacklist.length;
  const favCount = whitelist.length;
  const statsEl = document.getElementById('exlib-stats');
  if (statsEl) {
    statsEl.innerHTML = 'Showing <strong>' + filtered.length + '</strong> of ' + allExercises.length +
      ' &middot; ' + excludedCount + ' excluded, ' + favCount + ' favourited';
  }

  // Group exercises into sections
  const EXLIB_GROUPS = [
    { key: 'lower',    label: 'Lower Body',       cats: ['lower-squat','lower-hinge'] },
    { key: 'push',     label: 'Upper Body — Push', cats: ['push-h','push-v'] },
    { key: 'pull',     label: 'Upper Body — Pull', cats: ['pull-h','pull-v'] },
    { key: 'core',     label: 'Core & Stability',  cats: ['core','isometric'] },
    { key: 'full',     label: 'Full Body',          cats: ['full-body','carry'] },
    { key: 'cardio',   label: 'Cardio & Plyo',     cats: ['cardio','plyo'] },
    { key: 'mobility', label: 'Mobility & Stretching', cats: ['mobility'] },
    { key: 'animal',   label: 'Animal Movements',  cats: ['animal', 'flow'] },
    { key: 'yoga',     label: 'Yoga Poses',         cats: ['yoga-seated','yoga-standing','yoga-floor','yoga-balance','yoga-inversion','yoga-transition','yoga-prone','yoga-supine','yoga-kneeling'] },
  ];

  const listEl = document.getElementById('exlib-list');
  if (!listEl) return;
  const DIFF_LABELS = { 1: 'Beginner', 2: 'Intermediate', 3: 'Advanced' };
  const diffLabel = d => DIFF_LABELS[d] || ('Level ' + d);

  function renderExItem(ex) {
    const isExcluded = blacklist.includes(ex.name);
    const isFav = whitelist.includes(ex.name);
    const cls = isExcluded ? ' excluded' : isFav ? ' favourited' : '';
    const sanskritHtml = ex.sanskrit ? ' <span class="exlib-sanskrit">' + ex.sanskrit + '</span>' : '';
    return '<div class="exlib-item' + cls + '" data-name="' + ex.name.replace(/"/g, '&quot;') + '">' +
      '<div class="exlib-item-top">' +
        '<span class="exlib-item-name" onclick="showInfo(\'' + ex.name.replace(/'/g, "\\'") + '\')">' + ex.name + sanskritHtml + '</span>' +
        '<span class="exlib-diff">' + diffLabel(ex.diff) + '</span>' +
      '</div>' +
      '<div class="exlib-item-meta">' +
        ex.equip.map(e => '<span class="exlib-equip-chip">' + e + '</span>').join('') +
        ' ' + ex.muscles.join(', ') +
      '</div>' +
      '<div class="exlib-item-actions">' +
        '<button class="exlib-exclude' + (isExcluded ? ' active' : '') + '" onclick="toggleExlibExclude(\'' + ex.name.replace(/'/g, "\\'") + '\')">' + (isExcluded ? 'Un-exclude' : 'Exclude') + '</button>' +
        '<button class="exlib-fav' + (isFav ? ' active' : '') + '" onclick="toggleExlibFav(\'' + ex.name.replace(/'/g, "\\'") + '\')">' + (isFav ? 'Un-favourite' : 'Favourite') + '</button>' +
      '</div>' +
    '</div>';
  }

  // Build grouped HTML
  let html = '';
  const grouped = new Map();
  EXLIB_GROUPS.forEach(g => grouped.set(g.key, []));
  const ungrouped = [];
  filtered.forEach(ex => {
    let placed = false;
    for (const g of EXLIB_GROUPS) {
      if (g.cats.includes(ex.cat)) { grouped.get(g.key).push(ex); placed = true; break; }
    }
    if (!placed) ungrouped.push(ex);
  });

  // If searching or filtering, start sections expanded; otherwise collapsed
  const isFiltering = !!(searchVal || App.state.exlibFilters.body || App.state.exlibFilters.equip || App.state.exlibFilters.diff);

  for (const g of EXLIB_GROUPS) {
    const items = grouped.get(g.key);
    if (items.length === 0) continue;
    const openClass = isFiltering ? ' open' : '';
    html += '<div class="exlib-section' + openClass + '">';
    html += '<button type="button" class="exlib-section-header" onclick="this.parentElement.classList.toggle(\'open\')">';
    html += '<span class="exlib-section-arrow">&#x25B6;</span> ';
    html += g.label + ' <span class="exlib-section-count">' + items.length + '</span>';
    html += '</button>';
    html += '<div class="exlib-section-body">';
    html += items.map(renderExItem).join('');
    html += '</div></div>';
  }
  if (ungrouped.length > 0) {
    html += '<div class="exlib-section open">';
    html += '<button type="button" class="exlib-section-header" onclick="this.parentElement.classList.toggle(\'open\')">';
    html += '<span class="exlib-section-arrow">&#x25B6;</span> Other <span class="exlib-section-count">' + ungrouped.length + '</span>';
    html += '</button>';
    html += '<div class="exlib-section-body">' + ungrouped.map(renderExItem).join('') + '</div></div>';
  }

  listEl.innerHTML = html;
}

function toggleExlibExclude(name) {
  if (!Array.isArray(App.state.exerciseSettings.exercise_blacklist)) App.state.exerciseSettings.exercise_blacklist = [];
  const idx = App.state.exerciseSettings.exercise_blacklist.indexOf(name);
  if (idx !== -1) {
    App.state.exerciseSettings.exercise_blacklist.splice(idx, 1);
  } else {
    App.state.exerciseSettings.exercise_blacklist.push(name);
    // Remove from whitelist if present
    const wIdx = (App.state.exerciseSettings.exercise_whitelist || []).indexOf(name);
    if (wIdx !== -1) App.state.exerciseSettings.exercise_whitelist.splice(wIdx, 1);
  }
  App.settings.saveAppSettings();
  renderExerciseLibrary();
}

function toggleExlibFav(name) {
  if (!Array.isArray(App.state.exerciseSettings.exercise_whitelist)) App.state.exerciseSettings.exercise_whitelist = [];
  const idx = App.state.exerciseSettings.exercise_whitelist.indexOf(name);
  if (idx !== -1) {
    App.state.exerciseSettings.exercise_whitelist.splice(idx, 1);
  } else {
    App.state.exerciseSettings.exercise_whitelist.push(name);
    // Remove from blacklist if present
    const bIdx = (App.state.exerciseSettings.exercise_blacklist || []).indexOf(name);
    if (bIdx !== -1) App.state.exerciseSettings.exercise_blacklist.splice(bIdx, 1);
  }
  App.settings.saveAppSettings();
  renderExerciseLibrary();
}


App.exerciseLibrary = {
  renderExerciseLibrary,
  toggleExlibExclude,
  toggleExlibFav,
  toggleExlibFilter
};
})();
