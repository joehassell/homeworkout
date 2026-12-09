// Stop/finish workout and the done screen.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
function stopWorkout() {
  timerState.running = false;
  clearInterval(timerState.intervalId);
  if (pendingStrengthSetResolve) { pendingStrengthSetResolve({ weight: null, reps: null, rpe: null }); pendingStrengthSetResolve = null; }
  const strengthOverlay = document.getElementById('strength-set-overlay');
  if (strengthOverlay) strengthOverlay.classList.remove('active');
  releaseWakeLock();
  exitFullscreen();
  hkDiscardWorkout();
  watchSendCommand('workoutEnd', {});
  showScreen('setup');
}

// User-initiated end-from-timer that preserves progress.
function endWorkout() {
  if (!timerState.running) return;
  const reachedMain = workout
    .map((w, i) => ({ w, i }))
    .filter(({ w, i }) => w.section === 'main' && i < timerState.idx)
    .length;
  if (reachedMain === 0) {
    // Nothing meaningful logged yet — confirm before saving an empty session.
    if (!confirm('You haven’t finished any exercises yet. End and discard this workout?')) return;
    stopWorkout();
    return;
  }
  if (!confirm('End the workout now? Your progress so far will be saved.')) return;
  timerState.endedEarly = true;
  finishWorkout();
}

function discardWorkout() {
  if (!timerState.running) return;
  if (!confirm('Discard this workout? No progress will be saved.')) return;
  stopWorkout();
}

function showWorkoutFinished() {
  timerState.running = false;
  clearInterval(timerState.intervalId);
  timerState.phase = 'done';
  beepDone();
  // Show "Workout Finished" in the timer screen
  if (timerEls.phase) { timerEls.phase.textContent = 'WORKOUT FINISHED'; timerEls.phase.className = 'timer-phase done'; }
  if (timerEls.display) timerEls.display.textContent = '';
  if (timerEls.exercise) timerEls.exercise.textContent = 'Great work!';
  if (timerEls.next) timerEls.next.textContent = '';
  if (timerEls.nextInfo) timerEls.nextInfo.textContent = '';
  // Replace timer controls with a Save button
  var controlsEl = document.querySelector('.timer-controls');
  if (controlsEl) {
    controlsEl.innerHTML = '<button class="btn btn-primary btn-full" onclick="finishWorkout()" style="margin:12px 0;font-size:1.1rem;">Save Workout</button>';
  }
  speak('Workout finished. Great work!');
  releaseWakeLock();
  exitFullscreen();
}

function finishWorkout() {
  timerState.running = false;
  clearInterval(timerState.intervalId);
  releaseWakeLock();
  beepDone();
  exitFullscreen();

  // Wall-clock minus paused-ms (per Sprint 1 plan).
  const pausedMs = timerState.pausedAccumMs + (timerState.pausedAt ? Date.now() - timerState.pausedAt : 0);
  const actualDurationSec = Math.max(0, Math.round((Date.now() - timerState.startedAt - pausedMs) / 1000));
  const eMins = Math.floor(actualDurationSec / 60);
  const eSecs = actualDurationSec % 60;

  const skippedSet = new Set(timerState.skippedExercises);
  // When ended early, anything with index >= timerState.idx hasn't been reached.
  // (Natural completion advances idx past workout.length, so this filter is a no-op.)
  const isReached = (i) => i < timerState.idx;
  const mainExercises = workout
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
  const warmupExercises = workout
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
  const cooldownExercises = workout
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
  if (config.type === 'strength') {
    for (var si = 0; si < strengthSetLog.length; si++) {
      var sl = strengthSetLog[si], swt = sl.weight_kg || 0, sr = sl.reps || 0;
      if (sl.type !== 'warmup') { tonnage += swt * sr; workingSetsCount++; }
      if (swt > topSetWeight || (swt === topSetWeight && sr > topSetReps)) { topSetWeight = swt; topSetReps = sr; }
    }
    for (var mei = 0; mei < mainExercises.length; mei++) {
      var me = mainExercises[mei];
      var meSets = strengthSetLog.filter(function(s) { return s.name === me.name; });
      var meBest = meSets.reduce(function(b, s) { return (!b || (s.weight_kg||0) > (b.weight_kg||0)) ? s : b; }, null);
      if (meBest) {
        me.best_set = { weight_kg: meBest.weight_kg, reps: meBest.reps };
        me.estimated_1rm = epley1RM(meBest.weight_kg || 0, meBest.reps || 0) || undefined;
      }
      if (meSets.length > 0) me.sets = meSets;
    }
  }

  const session = {
    date: new Date(timerState.startedAt).toISOString(),
    type: config.type,
    yogaStyle: config.type === 'yoga' ? config.yogaStyle : null,
    yogaExperience: config.type === 'yoga' ? config.yogaExperience : null,
    intensity: config.intensity,
    sets: config.sets,
    plannedDurationMin: config.duration,
    actualDurationSec,
    focus: { ...focusState },
    warmup: warmupExercises,
    post_warmup_rest_seconds: POST_WARMUP_REST,
    exercises: mainExercises,
    cooldown: cooldownExercises,
    strengthSetLog: config.type === 'strength' && strengthSetLog.length > 0 ? strengthSetLog : undefined,
    tonnage: config.type === 'strength' ? Math.round(tonnage) : undefined,
    workingSets: config.type === 'strength' ? workingSetsCount : undefined,
    topSet: config.type === 'strength' && topSetWeight > 0 ? { weight_kg: topSetWeight, reps: topSetReps } : undefined,
    settings_snapshot: {
      palette: currentTheme,
      font_scale: FONT_STEPS[currentFontIdx],
    },
    rpe: null,
    note: null,
    skippedCount: timerState.skippedExercises.length,
    extraRestSec: timerState.extraRestSec,
  };
  pendingSessionId = null;
  try {
    const saved = window.storage && window.storage.appendSession(session);
    pendingSessionId = saved ? saved.id : null;
  } catch (e) {}

  // PDR §6.2: cooldown not counted in "Exercises" total.
  document.getElementById('d-exercises').textContent = mainExercises.length;
  document.getElementById('d-time').textContent = eMins + ':' + String(eSecs).padStart(2,'0');
  document.getElementById('d-type').textContent = config.type.toUpperCase();

  // Tonnage display for strength sessions
  var tonnageEl = document.getElementById('done-tonnage');
  if (config.type === 'strength' && tonnage > 0) {
    tonnageEl.classList.add('visible');
    const wu = displayWeightUnit();
    const dispTonnage = userUnits === 'imperial' ? kgToLb(tonnage) : tonnage;
    document.getElementById('d-tonnage').textContent = Math.round(dispTonnage).toLocaleString();
    document.getElementById('d-tonnage-label').textContent = 'Tonnage (' + wu + ')';
    document.getElementById('d-working-sets').textContent = workingSetsCount;
    const dispTopSet = userUnits === 'imperial' ? Math.round(kgToLb(topSetWeight)) : topSetWeight;
    document.getElementById('d-top-set').textContent = topSetWeight > 0 ? dispTopSet + wu + ' x' + topSetReps : '-';
  } else {
    tonnageEl.classList.remove('visible');
  }

  resetDoneCapture();
  showScreen('done');
  // HealthKit: save completed workout with confirmation
  const healthRow = document.getElementById('done-health');
  const healthText = document.getElementById('done-health-text');
  if (isNative() && healthRow && healthText) {
    if (healthKitReady) {
      healthRow.style.display = '';
      healthText.textContent = 'Saving to Apple Health\u2026';
      hkEndWorkout(mainExercises.length).then(() => {
        healthText.textContent = 'Saved to Apple Health';
      }).catch(() => {
        healthText.textContent = 'Apple Health unavailable';
      });
    } else {
      healthRow.style.display = 'none';
      hkEndWorkout(mainExercises.length);
    }
  } else {
    hkEndWorkout(mainExercises.length);
  }
  watchSendCommand('workoutEnd', {});
}

function resetDoneCapture() {
  pendingRpe = null;
  document.querySelectorAll('#rpe-row .rpe-pill').forEach(p => p.classList.remove('selected'));
  const note = document.getElementById('d-note');
  if (note) note.value = '';
}

function selectRpe(el) {
  document.querySelectorAll('#rpe-row .rpe-pill').forEach(p => p.classList.remove('selected'));
  el.classList.add('selected');
  pendingRpe = parseInt(el.dataset.value, 10);
}

function captureDoneData() {
  const noteEl = document.getElementById('d-note');
  const note = noteEl && noteEl.value.trim() ? noteEl.value.trim().slice(0, 200) : null;
  if (pendingSessionId && (pendingRpe !== null || note !== null)) {
    try { window.storage.updateSession(pendingSessionId, { rpe: pendingRpe, note }); } catch (e) {}
  }
}

function doneActionSave() {
  captureDoneData();
  saveWorkoutToLibrary();
  _completeProgramDayIfActive();
  pendingSessionId = null;
  showScreen('setup');
  if (window.Paywall) Paywall.maybeShowCompletionPaywall();
}

function doneActionRecord() {
  captureDoneData();
  _completeProgramDayIfActive();
  pendingSessionId = null;
  showScreen('setup');
  if (window.Paywall) Paywall.maybeShowCompletionPaywall();
}

function _completeProgramDayIfActive() {
  if (!window._programWorkout || !window.ProgramState) return;
  var pw = window._programWorkout;
  window.ProgramState.completeDay(pw.week, pw.day, pendingSessionId, pendingRpe);
  window._programWorkout = null;
}

function doneActionModify() {
  captureDoneData();
  pendingSessionId = null;
  showScreen('preview');
}

