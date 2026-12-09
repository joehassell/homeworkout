// Workout timer engine.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
function isStrengthWorkPhase() {
  if (!timerState.running || timerState.phase !== 'work') return false;
  const e = workout[timerState.idx];
  return !!(e && e.section === 'main' && config.type === 'strength');
}

function startWorkout() {
  if (workout.length === 0) return;
  ensureAudio();
  strengthSetLog = [];
  resetSetType();
  timerState = {
    running:true, paused:false, idx:0, phase:'work',
    remaining:workout[0].workSec, elapsed:0, intervalId:null,
    startedAt:Date.now(), pausedAt:null, pausedAccumMs:0,
    extraRestSec:0, skippedExercises:[],
    switchFiredForIdx:null,        // single-sided mid-way cue de-dupe
    strengthSide:0,                // single-sided strength: 0 = side 1, 1 = side 2
    rampUpShown:false,             // strength ramp-up prompt fires once
    countdownVoiceFired:null,      // last index for which 3-2-1 voice fired
  };
  showScreen('timer');
  cacheTimerEls();
  timerState.mainCount = workout.filter(w => w.section === 'main').length;
  timerState.totalRemaining = computeTotalRemaining();
  // Reset toggle UI state
  timerEls.sound.classList.toggle('active', soundEnabled);
  timerEls.voice.classList.toggle('active', voiceEnabled);
  updateTimerUI();
  const first = workout[0];
  if (config.type === 'yoga') {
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
  timerState.intervalId = setInterval(tick, 1000);
  requestWakeLock();
  enterFullscreen();
  maybeShowIosFsHint();
  // HealthKit: start workout session + Live Activity
  hkStartWorkout(first.exercise.name, first.workSec, first.section, 0, timerState.mainCount);
  // Watch: notify workout started
  watchSendCommand('workoutStart', { workoutType: config.type });
  watchSendState();
  // Reset HR display — show waiting state if HealthKit connected
  currentHeartRate = 0;
  resetHRZoneCoachState();
  if (timerEls.hr && timerEls.hrVal) {
    if (healthKitReady && isNative()) {
      timerEls.hr.style.display = '';
      timerEls.hrVal.textContent = '--';
      timerEls.hr.classList.add('waiting');
    } else {
      timerEls.hr.style.display = 'none';
    }
  }
  if (timerEls.hrZone) timerEls.hrZone.style.display = 'none';
}

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
  } catch(e) {}
}

function tick() {
  if (timerState.paused || !timerState.running) return;
  if (!timerState.paused) timerState.totalRemaining--;
  watchSendState();
  // Relay Watch data to iPad every 3 seconds via iCloud KV
  if (timerState.totalRemaining % 3 === 0) relayWatchState();
  // Yoga timer path — no countdown beeps, uses narration instead
  if (config.type === 'yoga') {
    timerState.remaining--;
    const w = workout[timerState.idx];
    // Single-sided switch cue (gentle chime for yoga)
    if (timerState.phase === 'work' && w && w.single_sided &&
        timerState.switchFiredForIdx !== timerState.idx &&
        timerState.remaining === Math.floor(w.workSec / 2) &&
        timerState.remaining > 0) {
      timerState.switchFiredForIdx = timerState.idx;
      yogaChime();
      speakYoga('Gently transition to the other side...');
      if (isNative()) nativeHaptic('medium');
    }
    if (timerState.phase === 'work') scheduleYogaNarration();
    if (timerState.remaining <= 0) advancePhase();
    updateTimerUI();
    return;
  }
  if (isStrengthWorkPhase()) {
    // Count up; user taps Done to end the set.
    timerState.elapsed = (timerState.elapsed || 0) + 1;
  } else {
    timerState.remaining--;
    // Single-sided mid-way switch cue (timed work only).
    const w = workout[timerState.idx];
    if (
      timerState.phase === 'work' && w && w.single_sided &&
      timerState.switchFiredForIdx !== timerState.idx &&
      timerState.remaining === Math.floor(w.workSec / 2) &&
      timerState.remaining > 0
    ) {
      fireSwitchSidesCue();
      timerState.switchFiredForIdx = timerState.idx;
    }
    if (timerState.remaining <= 3 && timerState.remaining > 0) {
      beepCountdown();
      nativeHaptic('light');
      speak(String(timerState.remaining));
    }
    if (timerState.remaining <= 0) advancePhase();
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
  const entry = workout[timerState.idx];
  // Single-sided strength: two Done taps per set (Side 1 then Side 2).
  if (entry && entry.single_sided && timerState.strengthSide === 0) {
    entry.actualWorkSecSide1 = timerState.elapsed || 0;
    timerState.strengthSide = 1;
    timerState.elapsed = 0;
    fireSwitchSidesCue();
    updateTimerUI();
    return;
  }
  if (entry) {
    if (entry.single_sided) {
      entry.actualWorkSecSide2 = timerState.elapsed || 0;
      entry.actualWorkSec = (entry.actualWorkSecSide1 || 0) + (entry.actualWorkSecSide2 || 0);
    } else {
      entry.actualWorkSec = timerState.elapsed || 0;
    }
  }

  // Capture set type before advancing
  const setType = currentSetType;
  const exerciseName = entry ? entry.exercise.name : '';
  const diff = entry ? entry.exercise.diff : 1;
  const repStr = window.builder.repTarget(diff, config.intensity);
  const repMatch = repStr.match(/(\d+)/);
  const defaultReps = repMatch ? parseInt(repMatch[1]) : 8;
  if (entry) entry.setType = setType;

  // IMMEDIATELY advance to rest — timer starts counting down now
  timerState.strengthSide = 0;
  timerState.remaining = 0;
  resetSetType();
  advancePhase();
  updateTimerUI();

  // Show combined weight/reps/RPE overlay DURING rest
  // Pre-fill from PR data or previous set
  const prs = loadPRs();
  const pr = prs[exerciseName];
  const prevWeight = entry ? (entry.actualWeightKg ?? (pr ? pr.bestWeight : null)) : null;
  showStrengthSetOverlay(prevWeight, defaultReps).then(result => {
    if (!timerState.running) return;
    const weightKg = result.weight;
    const reps = result.reps || defaultReps;
    const rpe = result.rpe;
    if (entry && weightKg != null) entry.actualWeightKg = weightKg;

    // Log the set
    strengthSetLog.push({ name: exerciseName, type: setType, reps, weight_kg: weightKg, rpe });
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

let pendingStrengthSetResolve = null;
function showStrengthSetOverlay(prevWeight, defaultReps) {
  return new Promise(resolve => {
    pendingStrengthSetResolve = resolve;
    const overlay = document.getElementById('strength-set-overlay');
    const wInput = document.getElementById('so-weight');
    const rInput = document.getElementById('so-reps');
    const unitLabel = document.getElementById('so-weight-unit');
    if (wInput) wInput.value = prevWeight != null ? (userUnits === 'imperial' ? Math.round(kgToLb(prevWeight) * 10) / 10 : prevWeight) : '';
    if (rInput) rInput.value = defaultReps;
    if (unitLabel) unitLabel.textContent = userUnits === 'imperial' ? 'lb' : 'kg';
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
  const weightKg = Number.isFinite(wRaw) && wRaw >= 0 ? (userUnits === 'imperial' ? lbToKg(wRaw) : wRaw) : null;
  const reps = Number.isFinite(rRaw) && rRaw > 0 ? rRaw : null;
  if (pendingStrengthSetResolve) {
    pendingStrengthSetResolve({ weight: weightKg, reps, rpe });
    pendingStrengthSetResolve = null;
  }
}

function selectStrengthSetRpe(el) {
  document.querySelectorAll('#so-rpe-row .set-rpe-pill').forEach(p => p.classList.remove('selected'));
  el.classList.add('selected');
}

function advancePhase() {
  if (config.type === 'yoga') { advanceYogaPhase(); return; }
  const w = workout[timerState.idx];
  if (timerState.phase === 'work') {
    if (w.restSec > 0) {
      timerState.phase = 'rest';
      timerState.remaining = w.restSec;
      beepRest();
      // Post-warmup rest: special voice + maybe ramp-up prompt.
      const nextIdx = timerState.idx + 1;
      const nextEntry = workout[nextIdx];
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
  const w = workout[timerState.idx];
  stopYogaAudio();
  if (timerState.phase === 'work' && w.restSec > 0) {
    timerState.phase = 'rest';
    timerState.remaining = w.restSec;
    yogaChime();
    const next = workout[timerState.idx + 1];
    if (next && next.transitionNarration) speakYoga(next.transitionNarration, poseSlug(next.exercise.name));
    hkUpdateLiveActivity();
    updateTimerUI();
    return;
  }
  // Advance to next pose
  timerState.idx++;
  if (timerState.idx >= workout.length) { showWorkoutFinished(); return; }
  const next = workout[timerState.idx];
  timerState.phase = 'work';
  timerState.remaining = next.workSec;
  timerState.switchFiredForIdx = null;
  timerState.totalRemaining = computeTotalRemaining();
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
  timerState.idx++;
  if (timerState.idx >= workout.length) { showWorkoutFinished(); return; }
  timerState.phase = 'work';
  const w = workout[timerState.idx];
  timerState.remaining = w.workSec;
  timerState.elapsed = 0;
  timerState.switchFiredForIdx = null;
  timerState.strengthSide = 0;
  timerState.totalRemaining = computeTotalRemaining();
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

