// Workout generation: the app-facing glue around App.generator
// (js/app/generator/*.js). It gathers the app's state, calls the pure
// generator, and updates `workout` and the screen.
// Private to this file except the names exported as App.generatorUi at the
// bottom. Shared mutable state lives on App.state.
(function () {

// Names other app files still use from the generator.
const REGIONS = App.generator.REGIONS;
const FOCUS_STATES = App.generator.FOCUS_STATES;
const DEFAULT_FOCUS = App.generator.DEFAULT_FOCUS;
const POST_WARMUP_REST = App.generator.POST_WARMUP_REST;
const COOLDOWN_PER_MOVE = App.generator.COOLDOWN_PER_MOVE;
const WARMUP_PER_MOVE = App.generator.WARMUP_PER_MOVE;
const LOADED_EQUIP = App.generator.LOADED_EQUIP;
const cooldownDuration = App.generator.cooldownDuration;
const buildMainEntry = App.generator.buildMainEntry;

App.state.focusState = { ...DEFAULT_FOCUS };

function showGenError(msg) {
  const el = document.getElementById('gen-error');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
}

function clearGenError() {
  const el = document.getElementById('gen-error');
  if (el) el.classList.remove('visible');
}

function generateWorkout() {
  clearGenError();
  App.state.activeTemplateName = null;
  const res = App.generator.generate({
    config: App.state.config,
    equipment: App.state.selectedEquipment,
    yogaEquipment: App.state.yogaEquipment,
    profile: App.state.userProfile,
    weightKg: App.state.userWeightKg,
    settings: App.state.exerciseSettings,
    focus: App.state.focusState,
    goals: App.state.userGoals,
    db: DB,
    prevWorkout: App.state.workout,
  });

  if (App.state.config.type === 'yoga') {
    // Yoga has always refilled the same array in place.
    App.state.workout.length = 0;
    res.workout.forEach(w => App.state.workout.push(w));
    if (res.error) { showGenError(res.error); return; }
    App.setupUi.showScreen('preview');
    App.preview.renderPreview();
    return;
  }

  if (res.workout !== undefined) App.state.workout = res.workout;
  if (res.error) { showGenError(res.error); return; }
  App.preview.renderPreview();
  App.setupUi.showScreen('preview');
}

App.generatorUi = {
  COOLDOWN_PER_MOVE,
  DEFAULT_FOCUS,
  FOCUS_STATES,
  LOADED_EQUIP,
  POST_WARMUP_REST,
  REGIONS,
  WARMUP_PER_MOVE,
  buildMainEntry,
  clearGenError,
  cooldownDuration,
  generateWorkout,
  showGenError
};
})();
