// Equipment catalog/preferences, custom duration, focus.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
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
    cloudPush('wk_equip_prefs');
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
  selectedEquipment = new Set();
  for (const [tier, items] of Object.entries(EQUIPMENT_CATALOG)) {
    items.forEach(item => {
      const pref = getEquipPref(item.id);
      if (pref === 'always') selectedEquipment.add(item.id);
      else if (pref === 'maybe') selectedEquipment.add(item.id); // Default to selected, user can toggle
    });
  }
  // Rebuild build-screen equipment pills based on type
  rebuildBuildEquipment();
  saveEquipmentSelection();
}

// Equipment relevant to each workout type
const TYPE_EQUIPMENT = {
  strength: ['bodyweight','mat','skipping rope','dumbbell','kettlebell','bench','barbell','chinup bar','medicine ball',
    'resistance band','trx','parallettes','bosu ball','aerobic step','ez curl bar','power rack','smith machine','flat bench','incline bench',
    'decline bench','preacher curl bench','olympic platform','cable column','cable crossover','lat pulldown',
    'seated cable row','chest press machine','shoulder press machine','pec deck','rear delt fly',
    'leg press','leg extension','seated leg curl','lying leg curl','hip abductor','hip adductor',
    'calf raise machine','assisted pull-up/dip','hack squat','belt squat','t-bar row',
    'iso-lateral chest press','iso-lateral row','iso-lateral shoulder press','iso-lateral pulldown',
    'back extension bench','glute-ham developer','reverse hyper'],
  hiit: ['bodyweight','mat','dumbbell','kettlebell','skipping rope','medicine ball','resistance band',
    'bosu ball','aerobic step','treadmill','stationary bike upright','elliptical','rowing machine','air bike','ski erg','sled'],
  conditioning: ['bodyweight','mat','dumbbell','kettlebell','skipping rope','medicine ball','resistance band',
    'bench','chinup bar','bosu ball','aerobic step','treadmill','stationary bike upright','stationary bike recumbent','elliptical',
    'rowing machine','stair climber','air bike','ski erg','sled'],
  functional: ['bodyweight','mat','skipping rope','dumbbell','kettlebell','bench','medicine ball','resistance band',
    'chinup bar','trx','parallettes','bosu ball','aerobic step','barbell','cable column','sled'],
  yoga: ['mat'],
};

function rebuildBuildEquipment() {
  const type = config.type || 'hiit';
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
      pill.className = 'pill' + (selectedEquipment.has(item.id) ? ' selected' : '') + (pref === 'always' ? ' eq-locked' : '');
      pill.dataset.value = item.id;
      pill.textContent = item.name;
      if (pref === 'always') {
        // Always equipment can't be deselected
        pill.onclick = function() {};
        pill.title = 'Marked as "always" in Equipment library';
      } else {
        pill.onclick = function() { toggleEquipmentPill(this); };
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
    if (!inp.value) inp.value = lastCustomDuration;
    config.duration = parseInt(inp.value) || lastCustomDuration;
    inp.focus();
  }
}

function updateCustomDuration(inp) {
  // Strip non-numeric characters (input is type=text for iPad numeric keyboard compat)
  inp.value = inp.value.replace(/[^0-9]/g, '');
  let v = parseInt(inp.value);
  if (isNaN(v)) return;
  if (v > 180) v = 180;
  lastCustomDuration = v;
  config.duration = v;
  try { localStorage.setItem('wk_custom_dur', String(v)); } catch (e) {}
}

function exerciseAvailable(e) {
  return window.capability.equipmentMatches(e, selectedEquipment);
}

// ── Focus area state (PDR §6.5) ─────────────────────────────
function cycleFocus(el) {
  const region = el.dataset.region;
  if (!region) return;
  const cur = focusState[region] || 'include';
  // All users can cycle through all focus states (include → increase → exclude)
  const states = FOCUS_STATES;
  const next = states[(states.indexOf(cur) + 1) % states.length];
  focusState[region] = next;
  el.className = 'pill focus-pill fs-' + next;
  saveFocus();
}

function loadFocus() {
  try {
    const raw = localStorage.getItem('wk_focus');
    if (raw) {
      const f = JSON.parse(raw);
      if (f && typeof f === 'object') {
        Object.keys(focusState).forEach(k => {
          if (FOCUS_STATES.includes(f[k])) focusState[k] = f[k];
        });
      }
    }
  } catch (e) {}
  syncFocusUI();
}

function syncFocusUI() {
  document.querySelectorAll('#focus-pills .focus-pill').forEach(el => {
    const region = el.dataset.region;
    const state = focusState[region] || 'include';
    el.className = 'pill focus-pill fs-' + state;
  });
}

function saveFocus() {
  try { localStorage.setItem('wk_focus', JSON.stringify(focusState)); cloudPush('wk_focus'); } catch (e) {}
}

