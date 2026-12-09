// Equipment catalog/preferences, custom duration, focus.
// Private to this file except the names exported as App.equipment at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ═══════════════════════════════════════════════════
// EQUIPMENT CATALOG & PREFERENCES
// ═══════════════════════════════════════════════════

const EQUIPMENT_CATALOG = {
  basic: [
    { id: 'bodyweight', name: 'Bodyweight' },
    { id: 'mat', name: 'Mat' },
    { id: 'skipping rope', name: 'Skipping Rope' },
  ],
  home: [
    { id: 'dumbbell', name: 'Dumbbells' },
    { id: 'kettlebell', name: 'Kettlebell' },
    { id: 'bench', name: 'Bench' },
    { id: 'chinup bar', name: 'Chin-up Bar' },
    { id: 'medicine ball', name: 'Medicine Ball' },
    { id: 'resistance band', name: 'Resistance Band' },
    { id: 'foam roller', name: 'Foam Roller' },
    { id: 'ab wheel', name: 'Ab Wheel' },
    { id: 'trx', name: 'TRX / Suspension Trainer' },
    { id: 'parallettes', name: 'Parallettes' },
    { id: 'bosu ball', name: 'BOSU Ball' },
    { id: 'aerobic step', name: 'Aerobic Step' },
    { id: 'barbell', name: 'Barbell' },
    { id: 'ez curl bar', name: 'EZ Curl Bar' },
    { id: 'power rack', name: 'Power Rack / Squat Rack' },
    { id: 'flat bench', name: 'Flat Bench' },
    { id: 'incline bench', name: 'Incline Bench' },
    { id: 'rowing machine', name: 'Rowing Machine' },
    { id: 'stationary bike upright', name: 'Stationary Bike' },
    { id: 'air bike', name: 'Air Bike' },
  ],
  commercial: [
    { id: 'smith machine', name: 'Smith Machine' },
    { id: 'flat bench', name: 'Flat Bench' },
    { id: 'incline bench', name: 'Incline Bench' },
    { id: 'decline bench', name: 'Decline Bench' },
    { id: 'preacher curl bench', name: 'Preacher Curl Bench' },
    { id: 'olympic platform', name: 'Olympic Platform' },
    { id: 'cable column', name: 'Cable Column' },
    { id: 'cable crossover', name: 'Cable Crossover' },
    { id: 'lat pulldown', name: 'Lat Pulldown' },
    { id: 'seated cable row', name: 'Seated Cable Row' },
    { id: 'chest press machine', name: 'Chest Press Machine' },
    { id: 'shoulder press machine', name: 'Shoulder Press Machine' },
    { id: 'pec deck', name: 'Pec Deck' },
    { id: 'rear delt fly', name: 'Rear Delt Fly Machine' },
    { id: 'leg press', name: 'Leg Press' },
    { id: 'leg extension', name: 'Leg Extension' },
    { id: 'seated leg curl', name: 'Seated Leg Curl' },
    { id: 'lying leg curl', name: 'Lying Leg Curl' },
    { id: 'hip abductor', name: 'Hip Abductor' },
    { id: 'hip adductor', name: 'Hip Adductor' },
    { id: 'calf raise machine', name: 'Calf Raise Machine' },
    { id: 'assisted pull-up/dip', name: 'Assisted Pull-up / Dip' },
    { id: 'hack squat', name: 'Hack Squat' },
    { id: 'belt squat', name: 'Belt Squat' },
    { id: 't-bar row', name: 'T-Bar Row' },
    { id: 'iso-lateral chest press', name: 'Iso-Lateral Chest Press' },
    { id: 'iso-lateral row', name: 'Iso-Lateral Row' },
    { id: 'iso-lateral shoulder press', name: 'Iso-Lateral Shoulder Press' },
    { id: 'iso-lateral pulldown', name: 'Iso-Lateral Pulldown' },
    { id: 'back extension bench', name: 'Back Extension Bench' },
    { id: 'glute-ham developer', name: 'Glute-Ham Developer' },
    { id: 'reverse hyper', name: 'Reverse Hyper' },
    { id: 'treadmill', name: 'Treadmill' },
    { id: 'stationary bike upright', name: 'Stationary Bike (Upright)' },
    { id: 'stationary bike recumbent', name: 'Stationary Bike (Recumbent)' },
    { id: 'elliptical', name: 'Elliptical' },
    { id: 'rowing machine', name: 'Rowing Machine' },
    { id: 'stair climber', name: 'Stair Climber' },
    { id: 'air bike', name: 'Air Bike' },
    { id: 'ski erg', name: 'Ski Erg' },
    { id: 'sled', name: 'Sled' },
  ],
};

const EQUIP_PREF_STATES = ['maybe', 'always', 'never'];

// Equipment preferences: { equipId: 'always' | 'never' | 'maybe' }
let equipPrefs = {};

function loadEquipPrefs() {
  try {
    const raw = localStorage.getItem('wk_equip_prefs');
    if (raw) equipPrefs = JSON.parse(raw) || {};
  } catch (e) {}
}

function saveEquipPrefs() {
  try {
    localStorage.setItem('wk_equip_prefs', JSON.stringify(equipPrefs));
    App.watch.cloudPush('wk_equip_prefs');
  } catch (e) {}
  // Re-sync build screen equipment from preferences
  syncEquipFromPrefs();
}

function getEquipPref(id) {
  return equipPrefs[id] || 'maybe';
}

function cycleEquipPref(el) {
  const id = el.dataset.equipId;
  const cur = getEquipPref(id);
  const next = EQUIP_PREF_STATES[(EQUIP_PREF_STATES.indexOf(cur) + 1) % EQUIP_PREF_STATES.length];
  equipPrefs[id] = next;
  el.className = 'equip-catalog-item eq-' + next;
  el.querySelector('.equip-pref-label').textContent = next.charAt(0).toUpperCase() + next.slice(1);
  saveEquipPrefs();
}

function renderEquipmentCatalog() {
  const container = document.getElementById('equip-catalog');
  if (!container) return;
  // Count exercises per equipment
  const exCount = {};
  DB.forEach(e => e.equip.forEach(eq => { exCount[eq] = (exCount[eq] || 0) + 1; }));

  let html = '';
  const TIER_LABELS = { basic: 'Basic', home: 'Home Gym', commercial: 'Commercial Gym' };
  for (const [tier, items] of Object.entries(EQUIPMENT_CATALOG)) {
    html += '<div class="equip-catalog-tier open">';
    html += '<button type="button" class="equip-catalog-tier-label" onclick="this.parentElement.classList.toggle(\'open\')">';
    html += '<span class="tier-arrow">&#x25B6;</span> ' + TIER_LABELS[tier];
    html += ' <span class="tier-count">' + items.length + '</span>';
    html += '</button>';
    html += '<div class="equip-catalog-tier-body">';
    items.forEach(item => {
      const pref = getEquipPref(item.id);
      const count = exCount[item.id] || 0;
      html += '<div class="equip-catalog-item eq-' + pref + '" data-equip-id="' + item.id + '" onclick="cycleEquipPref(this)">' +
        '<span class="equip-catalog-name">' + item.name + '</span>' +
        (count > 0 ? '<span class="equip-catalog-count">' + count + ' exercises</span>' : '<span class="equip-catalog-count dim">no exercises yet</span>') +
        '<span class="equip-pref-label">' + pref.charAt(0).toUpperCase() + pref.slice(1) + '</span>' +
      '</div>';
    });
    html += '</div></div>';
  }
  container.innerHTML = html;
}

// Sync the Build screen equipment selection from preferences
function syncEquipFromPrefs() {
  App.state.selectedEquipment = new Set();
  for (const [tier, items] of Object.entries(EQUIPMENT_CATALOG)) {
    items.forEach(item => {
      const pref = getEquipPref(item.id);
      if (pref === 'always') App.state.selectedEquipment.add(item.id);
      else if (pref === 'maybe') App.state.selectedEquipment.add(item.id); // Default to selected, user can toggle
    });
  }
  // Rebuild build-screen equipment pills based on type
  rebuildBuildEquipment();
  App.setupUi.saveEquipmentSelection();
}

// Equipment relevant to each workout type
const TYPE_EQUIPMENT = App.generator.TYPE_EQUIPMENT;

function rebuildBuildEquipment() {
  const type = App.state.config.type || 'hiit';
  if (type === 'yoga') return; // yoga has its own equipment

  const relevant = TYPE_EQUIPMENT[type] || TYPE_EQUIPMENT.hiit;
  const basicEl = document.querySelector('#equipment-basic .option-pills-multi');
  const homeEl = document.querySelector('#equipment-home .option-pills-multi');
  const commEl = document.querySelector('#equipment-commercial .option-pills-multi');
  if (!basicEl || !homeEl || !commEl) return;

  function buildPills(tierItems, container) {
    container.innerHTML = '';
    tierItems.forEach(item => {
      if (!relevant.includes(item.id)) return;
      const pref = getEquipPref(item.id);
      if (pref === 'never') return;
      const pill = document.createElement('div');
      pill.className = 'pill' + (App.state.selectedEquipment.has(item.id) ? ' selected' : '') + (pref === 'always' ? ' eq-locked' : '');
      pill.dataset.value = item.id;
      pill.textContent = item.name;
      if (pref === 'always') {
        // Always equipment can't be deselected
        pill.onclick = function() {};
        pill.title = 'Marked as "always" in Equipment library';
      } else {
        pill.onclick = function() { App.setupUi.toggleEquipmentPill(this); };
      }
      container.appendChild(pill);
    });
  }

  buildPills(EQUIPMENT_CATALOG.basic, basicEl);
  buildPills(EQUIPMENT_CATALOG.home, homeEl);
  buildPills(EQUIPMENT_CATALOG.commercial, commEl);

  // Hide tiers with no visible pills
  document.getElementById('equipment-basic').style.display = basicEl.children.length ? '' : 'none';
  document.getElementById('equipment-home').style.display = homeEl.children.length ? '' : 'none';
  const commGroup = document.getElementById('equipment-commercial');
  if (commEl.children.length) {
    commGroup.style.display = '';
  } else {
    commGroup.style.display = 'none';
  }
}

// ── Custom duration ──────────────────────────
function selectCustomDuration(el) {
  // Deselect other duration pills, select this one
  const pills = el.closest('.option-pills');
  if (pills) pills.querySelectorAll('.pill').forEach(p => p.classList.remove('selected'));
  el.classList.add('selected');
  const inp = document.getElementById('custom-dur-input');
  if (inp) {
    if (!inp.value) inp.value = App.state.lastCustomDuration;
    App.state.config.duration = parseInt(inp.value) || App.state.lastCustomDuration;
    inp.focus();
  }
}

function updateCustomDuration(inp) {
  // Strip non-numeric characters (input is type=text for iPad numeric keyboard compat)
  inp.value = inp.value.replace(/[^0-9]/g, '');
  let v = parseInt(inp.value);
  if (isNaN(v)) return;
  if (v > 180) v = 180;
  App.state.lastCustomDuration = v;
  App.state.config.duration = v;
  try { localStorage.setItem('wk_custom_dur', String(v)); } catch (e) {}
}

function exerciseAvailable(e) {
  return window.capability.equipmentMatches(e, App.state.selectedEquipment);
}

// ── Focus area state (PDR §6.5) ─────────────────────────────
function cycleFocus(el) {
  const region = el.dataset.region;
  if (!region) return;
  const cur = App.state.focusState[region] || 'include';
  // All users can cycle through all focus states (include → increase → exclude)
  const states = App.generatorUi.FOCUS_STATES;
  const next = states[(states.indexOf(cur) + 1) % states.length];
  App.state.focusState[region] = next;
  el.className = 'pill focus-pill fs-' + next;
  saveFocus();
}

function loadFocus() {
  try {
    const raw = localStorage.getItem('wk_focus');
    if (raw) {
      const f = JSON.parse(raw);
      if (f && typeof f === 'object') {
        Object.keys(App.state.focusState).forEach(k => {
          if (App.generatorUi.FOCUS_STATES.includes(f[k])) App.state.focusState[k] = f[k];
        });
      }
    }
  } catch (e) {}
  syncFocusUI();
}

function syncFocusUI() {
  document.querySelectorAll('#focus-pills .focus-pill').forEach(el => {
    const region = el.dataset.region;
    const state = App.state.focusState[region] || 'include';
    el.className = 'pill focus-pill fs-' + state;
  });
}

function saveFocus() {
  try { localStorage.setItem('wk_focus', JSON.stringify(App.state.focusState)); App.watch.cloudPush('wk_focus'); } catch (e) {}
}


App.equipment = {
  cycleEquipPref,
  cycleFocus,
  exerciseAvailable,
  loadEquipPrefs,
  loadFocus,
  rebuildBuildEquipment,
  renderEquipmentCatalog,
  saveFocus,
  selectCustomDuration,
  syncEquipFromPrefs,
  syncFocusUI,
  updateCustomDuration
};
})();
