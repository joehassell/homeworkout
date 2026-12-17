// Stop/finish workout and the done screen.
// Private to this file except the names exported as App.done at the
// bottom. Shared mutable state lives on App.state.
(function () {
function stopWorkout() {
  App.state.timerState.running = false;
  clearInterval(App.state.timerState.intervalId);
  App.activeWorkout.clear();
  if (App.state.pendingStrengthSetResolve) { App.state.pendingStrengthSetResolve({ weight: null, reps: null, rpe: null }); App.state.pendingStrengthSetResolve = null; }
  const strengthOverlay = document.getElementById('strength-set-overlay');
  if (strengthOverlay) strengthOverlay.classList.remove('active');
  App.library.releaseWakeLock();
  App.timerUi.exitFullscreen();
  App.health.hkDiscardWorkout();
  // Discard, not end: the Watch throws its recording away instead of
  // saving it to Health.
  App.watch.watchSendCommand('workoutDiscard', {});
  App.setupUi.showScreen('setup');
}

// User-initiated end-from-timer that preserves progress.
function endWorkout() {
  if (!App.state.timerState.running) return;
  const reachedMain = App.state.workout
    .map((w, i) => ({ w, i }))
    .filter(({ w, i }) => w.section === 'main' && i < App.state.timerState.idx)
    .length;
  if (reachedMain === 0) {
    // Nothing meaningful logged yet — confirm before saving an empty session.
    if (!confirm('You haven’t finished any exercises yet. End and discard this workout?')) return;
    stopWorkout();
    return;
  }
  if (!confirm('End the workout now? Your progress so far will be saved.')) return;
  App.state.timerState.endedEarly = true;
  finishWorkout();
}

function discardWorkout() {
  if (!App.state.timerState.running) return;
  if (!confirm('Discard this workout? No progress will be saved.')) return;
  stopWorkout();
}

function showWorkoutFinished() {
  App.state.timerState.running = false;
  clearInterval(App.state.timerState.intervalId);
  App.activeWorkout.clear();
  App.state.timerState.phase = 'done';
  App.audio.beepDone();
  // Show "Workout Finished" in the timer screen
  if (App.state.timerEls.phase) { App.state.timerEls.phase.textContent = 'WORKOUT FINISHED'; App.state.timerEls.phase.className = 'timer-phase done'; }
  if (App.state.timerEls.display) App.state.timerEls.display.textContent = '';
  if (App.state.timerEls.exercise) App.state.timerEls.exercise.textContent = 'Great work!';
  if (App.state.timerEls.next) App.state.timerEls.next.textContent = '';
  if (App.state.timerEls.nextInfo) App.state.timerEls.nextInfo.textContent = '';
  // Replace timer controls with a Save button
  var controlsEl = document.querySelector('.timer-controls');
  if (controlsEl) {
    controlsEl.innerHTML = '<button class="btn btn-primary btn-full" onclick="finishWorkout()" style="margin:12px 0;font-size:1.1rem;">Save Workout</button>';
  }
  App.speech.speak('Workout finished. Great work!');
  App.library.releaseWakeLock();
  App.timerUi.exitFullscreen();
}

function finishWorkout() {
  App.state.timerState.running = false;
  clearInterval(App.state.timerState.intervalId);
  App.activeWorkout.clear();
  App.library.releaseWakeLock();
  App.audio.beepDone();
  App.timerUi.exitFullscreen();

  // Wall-clock minus paused-ms (per Sprint 1 plan).
  const pausedMs = App.state.timerState.pausedAccumMs + (App.state.timerState.pausedAt ? Date.now() - App.state.timerState.pausedAt : 0);
  const actualDurationSec = Math.max(0, Math.round((Date.now() - App.state.timerState.startedAt - pausedMs) / 1000));
  const eMins = Math.floor(actualDurationSec / 60);
  const eSecs = actualDurationSec % 60;

  const skippedSet = new Set(App.state.timerState.skippedExercises);
  // When ended early, anything with index >= timerState.idx hasn't been reached.
  // (Natural completion advances idx past workout.length, so this filter is a no-op.)
  const isReached = (i) => i < App.state.timerState.idx;
  const mainExercises = App.state.workout
    .map((w, i) => ({ w, i }))
    .filter(({ w, i }) => w.section === 'main' && isReached(i))
    .map(({ w, i }) => {
      const rec = {
        name: w.exercise.name,
        category: w.exercise.cat,
        section: 'main',
        setIdx: w.setIdx ?? null,
        workSec: w.workSec,
        restSec: w.restSec,
        set_rest_seconds: w.restSec,
        intensity: w.intensity,
        single_sided: !!w.single_sided,
        actualWorkSec: w.actualWorkSec ?? null,
        completed: !skippedSet.has(i),
        weightKg: w.actualWeightKg ?? null,
        setType: w.setType || 'normal',
        setRpe: w.setRpe ?? null,
      };
      return rec;
    });
  const warmupExercises = App.state.workout
    .map((w, i) => ({ w, i }))
    .filter(({ w, i }) => w.section === 'warmup' && isReached(i))
    .map(({ w, i }) => ({
      name: w.exercise.name,
      category: w.exercise.cat,
      section: 'warmup',
      duration_seconds: w.workSec,
      equipment: w.exercise.equip[0],
      completed: !skippedSet.has(i),
    }));
  const cooldownExercises = App.state.workout
    .map((w, i) => ({ w, i }))
    .filter(({ w, i }) => w.section === 'cooldown' && isReached(i))
    .map(({ w, i }) => ({
      name: w.exercise.name,
      category: w.exercise.cat,
      section: 'cooldown',
      duration_seconds: w.workSec,
      equipment: w.exercise.equip[0],
      completed: !skippedSet.has(i),
    }));

  // Strength tonnage + enrichment
  let tonnage = 0, workingSetsCount = 0, topSetWeight = 0, topSetReps = 0;
  if (App.state.config.type === 'strength') {
    for (var si = 0; si < App.state.strengthSetLog.length; si++) {
      var sl = App.state.strengthSetLog[si], swt = sl.weight_kg || 0, sr = sl.reps || 0;
      if (sl.type !== 'warmup') { tonnage += swt * sr; workingSetsCount++; }
      if (swt > topSetWeight || (swt === topSetWeight && sr > topSetReps)) { topSetWeight = swt; topSetReps = sr; }
    }
    for (var mei = 0; mei < mainExercises.length; mei++) {
      var me = mainExercises[mei];
      var meSets = App.state.strengthSetLog.filter(function(s) { return s.name === me.name; });
      var meBest = meSets.reduce(function(b, s) { return (!b || (s.weight_kg||0) > (b.weight_kg||0)) ? s : b; }, null);
      if (meBest) {
        me.best_set = { weight_kg: meBest.weight_kg, reps: meBest.reps };
        me.estimated_1rm = App.strengthTools.epley1RM(meBest.weight_kg || 0, meBest.reps || 0) || undefined;
      }
      if (meSets.length > 0) me.sets = meSets;
    }
  }

  const session = {
    date: new Date(App.state.timerState.startedAt).toISOString(),
    type: App.state.config.type,
    yogaStyle: App.state.config.type === 'yoga' ? App.state.config.yogaStyle : null,
    yogaExperience: App.state.config.type === 'yoga' ? App.state.config.yogaExperience : null,
    intensity: App.state.config.intensity,
    sets: App.state.config.sets,
    plannedDurationMin: App.state.config.duration,
    actualDurationSec,
    focus: { ...App.state.focusState },
    warmup: warmupExercises,
    post_warmup_rest_seconds: App.generator.POST_WARMUP_REST,
    exercises: mainExercises,
    cooldown: cooldownExercises,
    strengthSetLog: App.state.config.type === 'strength' && App.state.strengthSetLog.length > 0 ? App.state.strengthSetLog : undefined,
    tonnage: App.state.config.type === 'strength' ? Math.round(tonnage) : undefined,
    workingSets: App.state.config.type === 'strength' ? workingSetsCount : undefined,
    topSet: App.state.config.type === 'strength' && topSetWeight > 0 ? { weight_kg: topSetWeight, reps: topSetReps } : undefined,
    settings_snapshot: {
      palette: App.state.currentTheme,
      font_scale: App.settings.FONT_STEPS[App.state.currentFontIdx],
    },
    rpe: null,
    note: null,
    skippedCount: App.state.timerState.skippedExercises.length,
    extraRestSec: App.state.timerState.extraRestSec,
  };
  App.state.pendingSessionId = null;
  try {
    const saved = window.storage && window.storage.appendSession(session);
    App.state.pendingSessionId = saved ? saved.id : null;
  } catch (e) {}

  // PDR §6.2: cooldown not counted in "Exercises" total.
  document.getElementById('d-exercises').textContent = mainExercises.length;
  document.getElementById('d-time').textContent = eMins + ':' + String(eSecs).padStart(2,'0');
  document.getElementById('d-type').textContent = App.generator.typeTag(App.state.config.type);

  // Tonnage display for strength sessions
  var tonnageEl = document.getElementById('done-tonnage');
  if (App.state.config.type === 'strength' && tonnage > 0) {
    tonnageEl.classList.add('visible');
    const wu = App.core.displayWeightUnit();
    const dispTonnage = App.state.userUnits === 'imperial' ? App.core.kgToLb(tonnage) : tonnage;
    document.getElementById('d-tonnage').textContent = Math.round(dispTonnage).toLocaleString();
    document.getElementById('d-tonnage-label').textContent = 'Tonnage (' + wu + ')';
    document.getElementById('d-working-sets').textContent = workingSetsCount;
    const dispTopSet = App.state.userUnits === 'imperial' ? Math.round(App.core.kgToLb(topSetWeight)) : topSetWeight;
    document.getElementById('d-top-set').textContent = topSetWeight > 0 ? dispTopSet + wu + ' x' + topSetReps : '-';
  } else {
    tonnageEl.classList.remove('visible');
  }

  resetDoneCapture();
  App.setupUi.showScreen('done');
  // HealthKit: save completed workout with confirmation
  const healthRow = document.getElementById('done-health');
  const healthText = document.getElementById('done-health-text');
  if (App.native.isNative() && healthRow && healthText) {
    if (App.state.healthKitReady) {
      healthRow.style.display = '';
      healthText.textContent = 'Saving to Apple Health\u2026';
      App.health.hkEndWorkout(mainExercises.length).then(() => {
        healthText.textContent = 'Saved to Apple Health';
      }).catch(() => {
        healthText.textContent = 'Apple Health unavailable';
      });
    } else {
      healthRow.style.display = 'none';
      App.health.hkEndWorkout(mainExercises.length);
    }
  } else {
    App.health.hkEndWorkout(mainExercises.length);
  }
  App.watch.watchSendCommand('workoutEnd', {});
}

function resetDoneCapture() {
  App.state.pendingRpe = null;
  document.querySelectorAll('#rpe-row .rpe-pill').forEach(p => p.classList.remove('selected'));
  const note = document.getElementById('d-note');
  if (note) note.value = '';
}

function selectRpe(el) {
  document.querySelectorAll('#rpe-row .rpe-pill').forEach(p => p.classList.remove('selected'));
  el.classList.add('selected');
  App.state.pendingRpe = parseInt(el.dataset.value, 10);
}

function captureDoneData() {
  const noteEl = document.getElementById('d-note');
  const note = noteEl && noteEl.value.trim() ? noteEl.value.trim().slice(0, 200) : null;
  if (App.state.pendingSessionId && (App.state.pendingRpe !== null || note !== null)) {
    try { window.storage.updateSession(App.state.pendingSessionId, { rpe: App.state.pendingRpe, note }); } catch (e) {}
  }
}

function doneActionSave() {
  captureDoneData();
  App.library.saveWorkoutToLibrary();
  _completeProgramDayIfActive();
  App.state.pendingSessionId = null;
  App.setupUi.showScreen('setup');
  if (window.Paywall) Paywall.maybeShowCompletionPaywall();
}

function doneActionRecord() {
  captureDoneData();
  _completeProgramDayIfActive();
  App.state.pendingSessionId = null;
  App.setupUi.showScreen('setup');
  if (window.Paywall) Paywall.maybeShowCompletionPaywall();
}

function _completeProgramDayIfActive() {
  if (!App.state.activeProgramDay || !window.ProgramState) return;
  var pw = App.state.activeProgramDay;
  // Only the program day's own workout completes it: a workout generated or
  // loaded since then doesn't, and the stale day is dropped.
  var fromThisDay = App.state.workout.some(function (w) {
    return w._programMeta && w._programMeta.week === pw.week && w._programMeta.day === pw.day;
  });
  if (!fromThisDay) { App.state.activeProgramDay = null; return; }
  window.ProgramState.completeDay(pw.week, pw.day, App.state.pendingSessionId, App.state.pendingRpe);
  App.state.activeProgramDay = null;
}

function doneActionModify() {
  captureDoneData();
  App.state.pendingSessionId = null;
  App.setupUi.showScreen('preview');
}


App.done = {
  discardWorkout,
  doneActionModify,
  doneActionRecord,
  doneActionSave,
  endWorkout,
  finishWorkout,
  selectRpe,
  showWorkoutFinished,
  stopWorkout
};
})();
