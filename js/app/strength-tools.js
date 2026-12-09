// Strength tracking: PRs, set types, plate and 1RM calculators.
// Private to this file except the names exported as App.strengthTools at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ═══════════════════════════════════════════════════
// TIMER
// ═══════════════════════════════════════════════════
App.state.wakeLock = null;

// ═══════════════════════════════════════════════════
// STRENGTH TRACKING — PRs, Set Types, Per-Set RPE, Plate Calc, 1RM
// ═══════════════════════════════════════════════════

// ── PR Storage ──
const PR_KEY = 'wk_exercise_prs';
function loadPRs() {
  try { const r = localStorage.getItem(PR_KEY); return r ? JSON.parse(r) : {}; } catch(e) { return {}; }
}
function savePRs(prs) {
  try { localStorage.setItem(PR_KEY, JSON.stringify(prs)); App.watch.cloudPush(PR_KEY); } catch(e) {}
}
function epley1RM(weight, reps) {
  if (reps <= 0 || weight <= 0) return 0;
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}
function checkAndUpdatePR(exerciseName, weightKg, reps) {
  if (!exerciseName || !weightKg || weightKg <= 0 || !reps || reps <= 0) return false;
  const prs = loadPRs();
  const existing = prs[exerciseName] || {};
  const est1rm = epley1RM(weightKg, reps);
  let isNewPR = false;
  if (!existing.bestWeight || weightKg > existing.bestWeight) { existing.bestWeight = weightKg; isNewPR = true; }
  if (!existing.bestReps || (weightKg >= (existing.bestRepsWeight || 0) && reps > (existing.bestReps || 0))) {
    existing.bestReps = reps; existing.bestRepsWeight = weightKg; isNewPR = true;
  }
  if (!existing.best1RM || est1rm > existing.best1RM) { existing.best1RM = est1rm; isNewPR = true; }
  if (isNewPR) {
    existing.date = new Date().toISOString().slice(0, 10);
    prs[exerciseName] = existing;
    savePRs(prs);
  }
  return isNewPR;
}

// ── Set Type ──
function selectSetType(el) {
  document.querySelectorAll('#t-set-type-row .set-type-pill').forEach(p => p.classList.remove('selected'));
  el.classList.add('selected');
  App.state.currentSetType = el.dataset.type;
}
function resetSetType() {
  App.state.currentSetType = 'normal';
  document.querySelectorAll('#t-set-type-row .set-type-pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.type === 'normal');
  });
}

// ── Per-Set RPE overlay ──

// ── Plate Calculator ──
const STANDARD_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];
const STANDARD_PLATES_LB = [45, 35, 25, 10, 5, 2.5];
function openPlateCalc() {
  const wVal = document.getElementById('t-weight-val');
  if (wVal && wVal.value) document.getElementById('plate-target').value = wVal.value;
  App.settings.syncUnitsUI(); // refresh labels
  calcPlates();
  document.getElementById('plate-calc-overlay').classList.add('active');
}
function closePlateCalc() {
  document.getElementById('plate-calc-overlay').classList.remove('active');
}
function calcPlates() {
  const target = parseFloat(document.getElementById('plate-target').value) || 0;
  const bar = parseFloat(document.getElementById('plate-bar').value) || 0;
  const result = document.getElementById('plate-result');
  const wu = App.core.displayWeightUnit();
  const plateSizes = App.state.userUnits === 'imperial' ? STANDARD_PLATES_LB : STANDARD_PLATES_KG;
  if (target <= 0) { result.textContent = 'Enter a target weight above.'; return; }
  if (target <= bar) { result.innerHTML = '<span class="plate-label">Bar only</span> (' + bar + ' ' + wu + ')'; return; }
  let remaining = (target - bar) / 2;
  if (remaining < 0) { result.textContent = 'Target is less than bar weight.'; return; }
  const plates = [];
  for (const p of plateSizes) {
    while (remaining >= p - 0.001) { plates.push(p); remaining -= p; }
  }
  if (remaining > 0.01) {
    result.textContent = 'Cannot make exact weight with standard plates (' + (remaining * 2).toFixed(2) + ' ' + wu + ' remaining).';
    return;
  }
  const perSide = plates.map(p => p + ' ' + wu).join(' + ');
  const totalPerSide = plates.reduce((a, b) => a + b, 0);
  result.innerHTML = '<span class="plate-label">' + totalPerSide + ' ' + wu + ' per side:</span> ' + perSide;
}

// ── 1RM Calculator (in info modal) ──
function render1RMCalc() {
  const wu = App.core.displayWeightUnit();
  return '<div class="orm-calc">' +
    '<h3>1RM Calculator</h3>' +
    '<div class="orm-calc-row"><label>Weight</label><input type="number" inputmode="decimal" id="orm-weight" step="0.5" placeholder="' + wu + '" oninput="update1RMCalc()"></div>' +
    '<div class="orm-calc-row"><label>Reps</label><input type="number" inputmode="numeric" id="orm-reps" placeholder="reps" oninput="update1RMCalc()"></div>' +
    '<div id="orm-output"></div>' +
  '</div>';
}
function update1RMCalc() {
  const raw = parseFloat(document.getElementById('orm-weight').value) || 0;
  const r = parseInt(document.getElementById('orm-reps').value) || 0;
  const out = document.getElementById('orm-output');
  if (raw <= 0 || r <= 0) { out.innerHTML = ''; return; }
  const wu = App.core.displayWeightUnit();
  // Convert input to kg for calculation, then back for display
  const wKg = App.state.userUnits === 'imperial' ? App.core.lbToKg(raw) : raw;
  const estKg = epley1RM(wKg, r);
  const est = App.state.userUnits === 'imperial' ? App.core.kgToLb(estKg) : estKg;
  const pcts = [90, 85, 80, 75, 70, 65, 60];
  let table = '<div class="orm-result">Estimated 1RM: <strong>' + est.toFixed(1) + ' ' + wu + '</strong></div>' +
    '<table class="orm-pct-table"><tr><th>%</th><th>Weight</th><th>~Reps</th></tr>';
  pcts.forEach(pct => {
    const pWeight = Math.round(est * pct / 100 * 10) / 10;
    const pReps = pct >= 90 ? '1-2' : pct >= 80 ? '3-5' : pct >= 70 ? '6-8' : '10-12';
    table += '<tr><td>' + pct + '%</td><td>' + pWeight.toFixed(1) + ' ' + wu + '</td><td>' + pReps + '</td></tr>';
  });
  table += '</table>';
  out.innerHTML = table;
}


App.strengthTools = {
  calcPlates,
  checkAndUpdatePR,
  closePlateCalc,
  epley1RM,
  loadPRs,
  openPlateCalc,
  render1RMCalc,
  resetSetType,
  selectSetType,
  update1RMCalc
};
})();
