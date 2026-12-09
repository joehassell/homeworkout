// Workout timer engine.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
function isStrengthWorkPhase() {
  if (!App.state.timerState.running || App.state.timerState.phase !== 'work') return false;
  const e = App.state.workout[App.state.timerState.idx];
  return !!(e && e.section === 'main' && App.state.config.type === 'strength');
}

function startWorkout() {
  if (App.state.workout.length === 0) return;
  ensureAudio();
  App.state.strengthSetLog = [];
  resetSetType();
  App.state.timerState = {
    running:true, paused:false, idx:0, phase:'work',
    remaining:App.state.workout[0].workSec, elapsed:0, intervalId:null,
    startedAt:Date.now(), pausedAt:null, pausedAccumMs:0,
    extraRestSec:0, skippedExercises:[],
    switchFiredForIdx:null,        // single-sided mid-way cue de-dupe
    strengthSide:0,                // single-sided strength: 0 = side 1, 1 = side 2
    rampUpShown:false,             // strength ramp-up prompt fires once
    countdownVoiceFired:null,      // last index for which 3-2-1 voice fired
  };
  showScreen('timer');
  cacheTimerEls();
  App.state.timerState.mainCount = App.state.workout.filter(w => w.section === 'main').length;
  App.state.timerState.totalRemaining = computeTotalRemaining();
  // Reset toggle UI state
  App.state.timerEls.sound.classList.toggle('active', App.state.soundEnabled);
  App.state.timerEls.voice.classList.toggle('active', App.state.voiceEnabled);
  updateTimerUI();
  const first = App.state.workout[0];
  if (App.state.config.type === 'yoga') {
    yogaChime();
    initYogaNarration(first);
    if (first.transitionNarration) speakYoga(first.transitionNarration, poseSlug(first.exercise.name));
  } else if (first.section === 'main' && first.single_sided) {
    speak(first.exercise.name + '. ' + first.workSec + ' seconds. Start with right side.');
    beepWork();
  } else {
    const firstDur = first.workSec > 0 ? '. ' + first.workSec + ' seconds' : '';
    speak(first.exercise.name + firstDur);
    beepWork();
  }
  App.state.timerState.intervalId = setInterval(tick, 1000);
  requestWakeLock();
  enterFullscreen();
  maybeShowIosFsHint();
  // HealthKit: start workout session + Live Activity
  hkStartWorkout(first.exercise.name, first.workSec, first.section, 0, App.state.timerState.mainCount);
  // Watch: notify workout started
  watchSendCommand('workoutStart', { workoutType: App.state.config.type });
  watchSendState();
  // Reset HR display — show waiting state if HealthKit connected
  App.state.currentHeartRate = 0;
  resetHRZoneCoachState();
  if (App.state.timerEls.hr && App.state.timerEls.hrVal) {
    if (App.state.healthKitReady && isNative()) {
      App.state.timerEls.hr.style.display = '';
      App.state.timerEls.hrVal.textContent = '--';
      App.state.timerEls.hr.classList.add('waiting');
    } else {
      App.state.timerEls.hr.style.display = 'none';
    }
  }
  if (App.state.timerEls.hrZone) App.state.timerEls.hrZone.style.display = 'none';
}

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) App.state.wakeLock = await navigator.wakeLock.request('screen');
  } catch(e) {}
}

function tick() {
  if (App.state.timerState.paused || !App.state.timerState.running) return;
  if (!App.state.timerState.paused) App.state.timerState.totalRemaining--;
  watchSendState();
  // Relay Watch data to iPad every 3 seconds via iCloud KV
  if (App.state.timerState.totalRemaining % 3 === 0) relayWatchState();
  // Yoga timer path — no countdown beeps, uses narration instead
  if (App.state.config.type === 'yoga') {
    App.state.timerState.remaining--;
    const w = App.state.workout[App.state.timerState.idx];
    // Single-sided switch cue (gentle chime for yoga)
    if (App.state.timerState.phase === 'work' && w && w.single_sided &&
        App.state.timerState.switchFiredForIdx !== App.state.timerState.idx &&
        App.state.timerState.remaining === Math.floor(w.workSec / 2) &&
        App.state.timerState.remaining > 0) {
      App.state.timerState.switchFiredForIdx = App.state.timerState.idx;
      yogaChime();
      speakYoga('Gently transition to the other side...');
      if (isNative()) nativeHaptic('medium');
    }
    if (App.state.timerState.phase === 'work') scheduleYogaNarration();
    if (App.state.timerState.remaining <= 0) advancePhase();
    updateTimerUI();
    return;
  }
  if (isStrengthWorkPhase()) {
    // Count up; user taps Done to end the set.
    App.state.timerState.elapsed = (App.state.timerState.elapsed || 0) + 1;
  } else {
    App.state.timerState.remaining--;
    // Single-sided mid-way switch cue (timed work only).
    const w = App.state.workout[App.state.timerState.idx];
    if (
      App.state.timerState.phase === 'work' && w && w.single_sided &&
      App.state.timerState.switchFiredForIdx !== App.state.timerState.idx &&
      App.state.timerState.remaining === Math.floor(w.workSec / 2) &&
      App.state.timerState.remaining > 0
    ) {
      fireSwitchSidesCue();
      App.state.timerState.switchFiredForIdx = App.state.timerState.idx;
    }
    if (App.state.timerState.remaining <= 3 && App.state.timerState.remaining > 0) {
      beepCountdown();
      nativeHaptic('light');
      speak(String(App.state.timerState.remaining));
    }
    if (App.state.timerState.remaining <= 0) advancePhase();
  }
  updateTimerUI();
}

function fireSwitchSidesCue() {
  // Audio chime fires regardless of voice setting (PDR §6.9 Q6).
  beep(880, 0.18, 0.32);
  setTimeout(() => beep(660, 0.18, 0.32), 220);
  nativeHaptic('heavy');
  speak('Switch to left side');
  const ov = document.getElementById('switch-overlay');
  if (ov) {
    const span = ov.querySelector('span');
    if (span) span.textContent = 'Switch to left';
    ov.classList.remove('visible');
    void ov.offsetWidth; // restart animation
    ov.classList.add('visible');
    setTimeout(() => ov.classList.remove('visible'), 2100);
  }
}

function finishStrengthSet() {
  if (!isStrengthWorkPhase()) return;
  const entry = App.state.workout[App.state.timerState.idx];
  // Single-sided strength: two Done taps per set (Side 1 then Side 2).
  if (entry && entry.single_sided && App.state.timerState.strengthSide === 0) {
    entry.actualWorkSecSide1 = App.state.timerState.elapsed || 0;
    App.state.timerState.strengthSide = 1;
    App.state.timerState.elapsed = 0;
    fireSwitchSidesCue();
    updateTimerUI();
    return;
  }
  if (entry) {
    if (entry.single_sided) {
      entry.actualWorkSecSide2 = App.state.timerState.elapsed || 0;
      entry.actualWorkSec = (entry.actualWorkSecSide1 || 0) + (entry.actualWorkSecSide2 || 0);
    } else {
      entry.actualWorkSec = App.state.timerState.elapsed || 0;
    }
  }

  // Capture set type before advancing
  const setType = App.state.currentSetType;
  const exerciseName = entry ? entry.exercise.name : '';
  const diff = entry ? entry.exercise.diff : 1;
  const repStr = window.builder.repTarget(diff, App.state.config.intensity);
  const repMatch = repStr.match(/(\d+)/);
  const defaultReps = repMatch ? parseInt(repMatch[1]) : 8;
  if (entry) entry.setType = setType;

  // IMMEDIATELY advance to rest — timer starts counting down now
  App.state.timerState.strengthSide = 0;
  App.state.timerState.remaining = 0;
  resetSetType();
  advancePhase();
  updateTimerUI();

  // Show combined weight/reps/RPE overlay DURING rest
  // Pre-fill from PR data or previous set
  const prs = loadPRs();
  const pr = prs[exerciseName];
  const prevWeight = entry ? (entry.actualWeightKg ?? (pr ? pr.bestWeight : null)) : null;
  showStrengthSetOverlay(prevWeight, defaultReps).then(result => {
    if (!App.state.timerState.running) return;
    const weightKg = result.weight;
    const reps = result.reps || defaultReps;
    const rpe = result.rpe;
    if (entry && weightKg != null) entry.actualWeightKg = weightKg;

    // Log the set
    App.state.strengthSetLog.push({ name: exerciseName, type: setType, reps, weight_kg: weightKg, rpe });
    if (entry) entry.setRpe = rpe;

    // PR check (skip warmup sets)
    const prBadge = document.getElementById('t-pr-badge');
    if (setType !== 'warmup' && weightKg && weightKg > 0) {
      const isPR = checkAndUpdatePR(exerciseName, weightKg, reps);
      if (isPR && prBadge) {
        prBadge.classList.add('visible');
        setTimeout(() => prBadge.classList.remove('visible'), 3000);
      }
    }
  });
}

App.state.pendingStrengthSetResolve = null;
function showStrengthSetOverlay(prevWeight, defaultReps) {
  return new Promise(resolve => {
    App.state.pendingStrengthSetResolve = resolve;
    const overlay = document.getElementById('strength-set-overlay');
    const wInput = document.getElementById('so-weight');
    const rInput = document.getElementById('so-reps');
    const unitLabel = document.getElementById('so-weight-unit');
    if (wInput) wInput.value = prevWeight != null ? (App.state.userUnits === 'imperial' ? Math.round(kgToLb(prevWeight) * 10) / 10 : prevWeight) : '';
    if (rInput) rInput.value = defaultReps;
    if (unitLabel) unitLabel.textContent = App.state.userUnits === 'imperial' ? 'lb' : 'kg';
    document.querySelectorAll('#so-rpe-row .set-rpe-pill').forEach(p => p.classList.remove('selected'));
    if (overlay) overlay.classList.add('active');
  });
}

function submitStrengthSet() {
  const overlay = document.getElementById('strength-set-overlay');
  if (overlay) overlay.classList.remove('active');
  const wRaw = parseFloat(document.getElementById('so-weight')?.value);
  const rRaw = parseInt(document.getElementById('so-reps')?.value);
  const selectedRpe = document.querySelector('#so-rpe-row .set-rpe-pill.selected');
  const rpe = selectedRpe ? parseInt(selectedRpe.dataset.rpe) : null;
  const weightKg = Number.isFinite(wRaw) && wRaw >= 0 ? (App.state.userUnits === 'imperial' ? lbToKg(wRaw) : wRaw) : null;
  const reps = Number.isFinite(rRaw) && rRaw > 0 ? rRaw : null;
  if (App.state.pendingStrengthSetResolve) {
    App.state.pendingStrengthSetResolve({ weight: weightKg, reps, rpe });
    App.state.pendingStrengthSetResolve = null;
  }
}

function selectStrengthSetRpe(el) {
  document.querySelectorAll('#so-rpe-row .set-rpe-pill').forEach(p => p.classList.remove('selected'));
  el.classList.add('selected');
}

function advancePhase() {
  if (App.state.config.type === 'yoga') { advanceYogaPhase(); return; }
  const w = App.state.workout[App.state.timerState.idx];
  if (App.state.timerState.phase === 'work') {
    if (w.restSec > 0) {
      App.state.timerState.phase = 'rest';
      App.state.timerState.remaining = w.restSec;
      beepRest();
      // Post-warmup rest: special voice + maybe ramp-up prompt.
      const nextIdx = App.state.timerState.idx + 1;
      const nextEntry = App.state.workout[nextIdx];
      if (w.section === 'warmup' && w.restLabel === POST_WARMUP_LABEL) {
        speak('Warm-up done. Get ready.');
      } else if (nextEntry) {
        const sideHint = nextEntry.single_sided ? ' (single side)' : '';
        const restDur = w.restSec ? w.restSec + ' seconds. ' : '';
        speak('Rest ' + restDur + 'Next up: ' + nextEntry.exercise.name + sideHint);
      } else {
        speak('Rest. Last exercise done.');
      }
      hkUpdateLiveActivity();
    } else {
      advanceExercise();
    }
  } else {
    advanceExercise();
  }
}

function advanceYogaPhase() {
  const w = App.state.workout[App.state.timerState.idx];
  stopYogaAudio();
  if (App.state.timerState.phase === 'work' && w.restSec > 0) {
    App.state.timerState.phase = 'rest';
    App.state.timerState.remaining = w.restSec;
    yogaChime();
    const next = App.state.workout[App.state.timerState.idx + 1];
    if (next && next.transitionNarration) speakYoga(next.transitionNarration, poseSlug(next.exercise.name));
    hkUpdateLiveActivity();
    updateTimerUI();
    return;
  }
  // Advance to next pose
  App.state.timerState.idx++;
  if (App.state.timerState.idx >= App.state.workout.length) { showWorkoutFinished(); return; }
  const next = App.state.workout[App.state.timerState.idx];
  App.state.timerState.phase = 'work';
  App.state.timerState.remaining = next.workSec;
  App.state.timerState.switchFiredForIdx = null;
  App.state.timerState.totalRemaining = computeTotalRemaining();
  yogaChime();
  initYogaNarration(next);
  if (next.single_sided) {
    speakYoga(next.exercise.name + '. Beginning with the right side.', poseSlug(next.exercise.name));
  } else if (next.transitionNarration && !w.restSec) {
    speakYoga(next.transitionNarration, poseSlug(next.exercise.name));
  }
  hkUpdateLiveActivity();
  updateTimerUI();
}

function advanceExercise() {
  App.state.timerState.idx++;
  if (App.state.timerState.idx >= App.state.workout.length) { showWorkoutFinished(); return; }
  App.state.timerState.phase = 'work';
  const w = App.state.workout[App.state.timerState.idx];
  App.state.timerState.remaining = w.workSec;
  App.state.timerState.elapsed = 0;
  App.state.timerState.switchFiredForIdx = null;
  App.state.timerState.strengthSide = 0;
  App.state.timerState.totalRemaining = computeTotalRemaining();
  beepWork();
  // Announce exercise name + duration
  const durAnnounce = w.workSec > 0 ? '. ' + w.workSec + ' seconds' : '';
  if (w.section === 'main' && w.single_sided) {
    speak(w.exercise.name + durAnnounce + '. Start with right side.');
  } else {
    speak(w.exercise.name + durAnnounce);
  }
  hkUpdateLiveActivity();
}

