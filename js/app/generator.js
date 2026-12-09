// Workout generation: the app-facing glue around App.generator
// (js/app/generator/*.js). It gathers the app's state, calls the pure
// generator, and updates `workout` and the screen.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order.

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

let focusState = { ...DEFAULT_FOCUS };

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
  activeTemplateName = null;
  const res = App.generator.generate({
    config,
    equipment: selectedEquipment,
    yogaEquipment,
    profile: userProfile,
    weightKg: userWeightKg,
    settings: exerciseSettings,
    focus: focusState,
    goals: userGoals,
    db: DB,
    prevWorkout: workout,
  });

  if (config.type === 'yoga') {
    // Yoga has always refilled the same array in place.
    workout.length = 0;
    res.workout.forEach(w => workout.push(w));
    if (res.error) { showGenError(res.error); return; }
    showScreen('preview');
    renderPreview();
    return;
  }

  if (res.workout !== undefined) workout = res.workout;
  if (res.error) { showGenError(res.error); return; }
  renderPreview();
  showScreen('preview');
}
