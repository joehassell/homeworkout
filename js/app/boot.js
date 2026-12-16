// Start-up: load saved state, wire listeners (loads last).
// Private to this file except the names exported as App.boot at the
// bottom. Shared mutable state lives on App.state.
(function () {
App.equipment.loadEquipPrefs();
App.setupUi.loadEquipmentSelection();
App.settings.loadAppSettings();
App.settings.followSystemFont();
App.equipment.loadFocus();
App.equipment.rebuildBuildEquipment();
// Entitlement: sync UI on tier changes
function syncTierUI() {
  App.setupUi.syncEquipmentPillUI();
  // Re-sync theme lock badges without a full applyTheme re-render
  document.querySelectorAll('#theme-row .theme-swatch').forEach(sw => {
    sw.classList.toggle('pro-lock', !Entitlement.canUseTheme(sw.dataset.theme));
  });
  if (window.history_view) window.history_view.refresh();
  var ent = Entitlement.get();
  var upgradeRow = document.getElementById('settings-upgrade-row');
  if (upgradeRow) upgradeRow.style.display = ent.tier === 'pro' ? 'none' : '';
  var hint = document.getElementById('settings-tier-hint');
  if (hint) {
    if (ent.tier === 'pro') {
      hint.textContent = 'Pro' + (ent.isFounder ? ' (Founder)' : '') + '  - ' + (ent.source || 'active');
    } else {
      hint.textContent = 'Free tier  - bodyweight & mat workouts';
    }
  }
  var focusHint = document.getElementById('focus-hint');
  if (focusHint) {
    focusHint.textContent = 'tap to cycle: include \u2192 boost \u2192 exclude';
  }
}
if (window.Entitlement) {
  Entitlement.onChange(syncTierUI);
  // Initial sync on load
  syncTierUI();
}
// Defer non-critical native init so first paint isn't blocked
setTimeout(() => {
  // Offer to resume a workout the app was killed during, once HealthKit
  // is ready so the resumed session can log to Health.
  Promise.resolve(App.health.initHealthKit()).catch(() => {})
    .then(() => App.activeWorkout.offerResume());
  App.watch.initWatchConnectivity();
  App.watch.initCloudSync();
  App.music.initMusic();
}, 0);
// Render weekly plan card
App.plan.renderPlanCard();
// Run tasting mechanic checks (Pro Mondays, etc.) — feature-flagged off by default
if (window.Paywall) Paywall.runTastingChecks();
// Make the bottom nav visible immediately on the initial active (setup) screen.
document.getElementById('bottom-nav').classList.toggle('visible',
  document.querySelector('.screen.active')?.classList.contains('has-nav'));
// Close export menus on outside click
document.addEventListener('click', (e) => {
  if (!e.target.closest('.library-export-wrap')) App.library.closeAllExportMenus();
});

})();
