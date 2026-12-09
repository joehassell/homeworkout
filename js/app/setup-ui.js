// Info modal, screens/navigation and setup pills.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
// ═══════════════════════════════════════════════════
// INFO MODAL
// ═══════════════════════════════════════════════════
function showInfo(exerciseName) {
  const ex = DB.find(e => e.name === exerciseName);
  if (!ex) return;

  // Pause timer if running
  if (timerState.running && !timerState.paused) {
    wasPausedBeforeInfo = false;
    timerState.paused = true;
    updateTimerUI();
  } else {
    wasPausedBeforeInfo = true;
  }

  document.getElementById('modal-title').textContent = ex.name;
  document.getElementById('modal-meta').innerHTML =
    '<strong>Equipment:</strong> ' + ex.equip.join(', ') +
    ' &middot; <strong>Muscles:</strong> ' + ex.muscles.join(', ');
  // Add 1RM calculator for strength-applicable exercises
  var ormHtml = '';
  if (ex.types && ex.types.indexOf('strength') >= 0) {
    ormHtml = render1RMCalc();
    // Show existing PR if any
    var prs = loadPRs();
    var pr = prs[ex.name];
    if (pr) {
      ormHtml = '<div style="margin-top:12px;padding:10px 12px;background:var(--surface2);border-radius:8px;font-size:0.85rem;">' +
        '<strong style="color:var(--yellow);">PR:</strong> ' +
        (pr.bestWeight ? pr.bestWeight + ' kg' : '') +
        (pr.best1RM ? ' &middot; Est 1RM: ' + pr.best1RM.toFixed(1) + ' kg' : '') +
        (pr.date ? ' <span style="color:var(--text-dim);">(' + pr.date + ')</span>' : '') +
      '</div>' + ormHtml;
    }
  }
  document.getElementById('modal-body').innerHTML = '<img class="info-exercise-img" src="' + exerciseImageUrl(ex) + '" alt="">' + '<p>' + ex.info + '</p>' + ormHtml;
  document.getElementById('info-modal').classList.add('active');
}

function closeInfo() {
  document.getElementById('info-modal').classList.remove('active');
  // Resume timer if we paused it
  if (timerState.running && !wasPausedBeforeInfo) {
    timerState.paused = false;
    updateTimerUI();
  }
}

function closeInfoIfBg(event) {
  if (event.target === document.getElementById('info-modal')) closeInfo();
}

// ═══════════════════════════════════════════════════
// UI
// ═══════════════════════════════════════════════════
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const target = document.getElementById(id);
  target.classList.add('active');
  const nav = document.getElementById('bottom-nav');
  if (nav) nav.classList.toggle('visible', target.classList.contains('has-nav'));
  document.querySelectorAll('.bottom-nav .nav-item').forEach(b => {
    b.classList.toggle('active', b.dataset.screen === id);
  });
  // Music bubble: only visible on preview and timer screens
  const bubble = document.getElementById('music-bubble');
  if (bubble && musicEnabled && isNative()) {
    const showMusic = (id === 'preview' || id === 'timer');
    bubble.classList.toggle('visible', showMusic);
    if (!showMusic) {
      const expanded = document.getElementById('music-expanded');
      if (expanded) expanded.classList.remove('open');
      musicBubbleOpen = false;
    }
  }
}

function navTo(screen) {
  if (screen === 'history' && window.history_view) window.history_view.refresh();
  if (screen === 'library') { renderLibrary(); renderExerciseLibraryInline(); }
  if (screen === 'setup') {
    var active = window.ProgramState && window.ProgramState.getActiveProgram();
    if (active && active.state && !active.state.paused) {
      ProgramUI.renderProgramHome();
      return;
    }
    resetFocus();
  }
  showScreen(screen);
}

function resetFocus() {
  focusState = { ...DEFAULT_FOCUS };
  syncFocusUI();
}

function switchLibTab(tab) {
  document.querySelectorAll('.lib-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  document.querySelectorAll('.lib-panel').forEach(p => p.style.display = 'none');
  const panel = document.getElementById('lib-' + tab);
  if (panel) panel.style.display = '';
  if (tab === 'programs' && window.ProgramUI) ProgramUI.renderProgramsList();
  if (tab === 'exercises') renderExerciseLibraryInline();
  if (tab === 'equipment') renderEquipmentCatalog();
}

function renderExerciseLibraryInline() {
  exlibFilters = { body: null, equip: null, diff: null };
  document.querySelectorAll('.exlib-filter-pill').forEach(p => p.classList.remove('selected'));
  const searchEl = document.getElementById('exlib-search');
  if (searchEl) searchEl.value = '';
  renderExerciseLibrary();
}
function selectPill(el) {
  el.parentElement.querySelectorAll('.pill').forEach(p => p.classList.remove('selected'));
  el.classList.add('selected');
  const group = el.parentElement.id;
  const val = el.dataset.value;
  if (group === 'type-pills') { config.type = val; toggleYogaUI(val === 'yoga'); rebuildBuildEquipment(); }
  if (group === 'duration-pills') {
    config.duration = parseInt(val);
    const wrap = document.getElementById('custom-dur-wrap');
    if (wrap) wrap.classList.remove('visible');
  }
  if (group === 'intensity-pills') config.intensity = val;
  if (group === 'sets-pills') config.sets = parseInt(val);
  if (group === 'yoga-style-pills') config.yogaStyle = val;
}

function toggleYogaUI(isYoga) {
  document.getElementById('yoga-style-group').style.display = isYoga ? '' : 'none';
  document.getElementById('yoga-experience-group').style.display = isYoga ? '' : 'none';
  document.getElementById('yoga-equipment-group').style.display = isYoga ? '' : 'none';
  document.getElementById('intensity-group').style.display = isYoga ? 'none' : '';
  document.getElementById('sets-group').style.display = isYoga ? 'none' : '';
  document.getElementById('equipment-group').style.display = isYoga ? 'none' : '';
}

function toggleEquipmentPill(el) {
  const val = el.dataset.value;
  // Gate: free users can only use bodyweight + mat
  if (!Entitlement.canUseEquipment(val)) {
    Paywall.open('equipment');
    return;
  }
  if (selectedEquipment.has(val)) {
    selectedEquipment.delete(val);
    el.classList.remove('selected');
  } else {
    selectedEquipment.add(val);
    el.classList.add('selected');
  }
  saveEquipmentSelection();
}

function loadEquipmentSelection() {
  try {
    const raw = localStorage.getItem('wk_equipment');
    if (!raw) return; // default = bodyweight + mat
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) selectedEquipment = new Set(arr);
  } catch (e) {}
  // Sync pill UI to the loaded set
  syncEquipmentPillUI();
}

function saveEquipmentSelection() {
  try {
    localStorage.setItem('wk_equipment', JSON.stringify([...selectedEquipment]));
    cloudPush('wk_equipment');
  } catch (e) {}
}

function syncEquipmentPillUI() {
  document.querySelectorAll('#equipment-group .equip-tier .pill').forEach(p => {
    const val = p.dataset.value;
    p.classList.toggle('selected', selectedEquipment.has(val));
    // Show lock badge on equipment that requires Pro
    const locked = !Entitlement.canUseEquipment(val);
    p.classList.toggle('pro-lock', locked);
  });
}

function toggleEquipTier(tierEl) {
  tierEl.classList.toggle('collapsed');
}

const EQUIP_PRESETS = {
  none:       ['bodyweight', 'mat'],
  light:      ['bodyweight', 'mat', 'resistance band', 'skipping rope', 'dumbbell'],
  full:       ['bodyweight', 'mat', 'resistance band', 'skipping rope', 'dumbbell', 'kettlebell', 'bench', 'chinup bar', 'medicine ball'],
  commercial: ['bodyweight', 'mat', 'resistance band', 'skipping rope', 'dumbbell', 'kettlebell', 'bench', 'chinup bar', 'medicine ball', 'barbell'],
};

function applyEquipPreset(preset) {
  const items = EQUIP_PRESETS[preset];
  if (!items) return;
  if (!Entitlement.isPro() && items.some(e => !Entitlement.canUseEquipment(e))) {
    Paywall.open('equipment');
    return;
  }
  selectedEquipment = new Set(items);
  syncEquipmentPillUI();
  saveEquipmentSelection();
  // Expand tiers that have selected items, collapse commercial if no barbell
  const home = document.getElementById('equipment-home');
  const comm = document.getElementById('equipment-commercial');
  if (home) home.classList.remove('collapsed');
  if (comm) comm.classList.toggle('collapsed', !selectedEquipment.has('barbell'));
}

// ── Goal toggle (max 3) ──────────────────────────
function toggleGoalPill(el) {
  const val = el.dataset.value;
  const idx = userGoals.indexOf(val);
  if (idx !== -1) {
    userGoals.splice(idx, 1);
    el.classList.remove('selected');
  } else if (userGoals.length < 3) {
    userGoals.push(val);
    el.classList.add('selected');
  } else {
    el.classList.add('goal-shake');
    setTimeout(() => el.classList.remove('goal-shake'), 400);
    return;
  }
  saveAppSettings();
}

function syncGoalUI() {
  document.querySelectorAll('#goal-pills .pill').forEach(p => {
    p.classList.toggle('selected', userGoals.includes(p.dataset.value));
  });
}

// ── Yoga experience ──────────────────────────
function selectYogaExperience(el) {
  el.parentElement.querySelectorAll('.pill').forEach(p => p.classList.remove('selected'));
  el.classList.add('selected');
  config.yogaExperience = el.dataset.value;
  saveAppSettings();
}
function syncYogaExperienceUI() {
  const pills = document.getElementById('yoga-experience-pills');
  if (!pills || !pills.querySelectorAll) return;
  pills.querySelectorAll('.pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === config.yogaExperience);
  });
}

// ── Yoga equipment ──────────────────────────
function toggleYogaEquipPill(el) {
  const val = el.dataset.value;
  if (yogaEquipment.has(val)) {
    yogaEquipment.delete(val);
    el.classList.remove('selected');
  } else {
    yogaEquipment.add(val);
    el.classList.add('selected');
  }
  saveAppSettings();
}
function syncYogaEquipmentUI() {
  try {
    document.querySelectorAll('#yoga-equipment-pills .pill').forEach(p => {
      p.classList.toggle('selected', yogaEquipment.has(p.dataset.value));
    });
  } catch (e) {}
}

