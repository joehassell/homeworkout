// Timer screen rendering, controls and fullscreen.
// Private to this file except the names exported as App.timerUi at the
// bottom. Shared mutable state lives on App.state.
(function () {
function phaseLabelFor(w, phase) {
  if (!w) return phase.toUpperCase();
  if (w.section === 'yoga') {
    if (phase === 'rest') return 'TRANSITION';
    return App.core.YOGA_PHASE_LABELS[w.yogaPhase] || 'YOGA';
  }
  if (phase === 'rest') {
    if (w.restLabel) return w.restLabel.toUpperCase();
    return 'REST';
  }
  // work — use pre-computed label if available
  if (w._phaseLabel) return w._phaseLabel;
  if (w.section === 'warmup') {
    const warmups = App.state.workout.filter(x => x.section === 'warmup');
    const pos = warmups.indexOf(w) + 1;
    return 'WARM-UP ' + pos + ' OF ' + warmups.length;
  }
  if (w.section === 'cooldown') {
    const cools = App.state.workout.filter(x => x.section === 'cooldown');
    const pos = cools.indexOf(w) + 1;
    return 'COOLDOWN ' + pos + ' OF ' + cools.length;
  }
  return 'WORK';
}

function updateTimerUI() {
  const w = App.state.workout[App.state.timerState.idx];
  App.state.timerEls.timer.className = 'screen active phase-' + App.state.timerState.phase;

  App.state.timerEls.phase.textContent = phaseLabelFor(w, App.state.timerState.phase);
  App.state.timerEls.phase.className = 'timer-phase ' + App.state.timerState.phase;

  const isYoga = App.state.config.type === 'yoga';
  if (App.state.timerState.phase === 'work') {
    if (isYoga && w.exercise.sanskrit) {
      App.state.timerEls.name.innerHTML = w.exercise.name + ' <span class="sanskrit-name">' + w.exercise.sanskrit + '</span> ' + App.preview.infoBtn(w.exercise.name);
    } else {
      App.state.timerEls.name.innerHTML = w.exercise.name + ' ' + App.preview.infoBtn(w.exercise.name);
    }
  } else if (isYoga) {
    const nextPose = App.state.timerState.idx + 1 < App.state.workout.length ? App.state.workout[App.state.timerState.idx + 1].exercise.name : '';
    App.state.timerEls.name.innerHTML = nextPose ? 'Transitioning to ' + nextPose : 'Transition';
  } else {
    App.state.timerEls.name.innerHTML = 'Rest';
  }

  App.state.timerEls.detail.textContent = App.state.timerState.phase === 'work'
    ? (isYoga ? (w.exercise.muscles || []).join(', ') : w.exercise.equip.join(', ') + ' - ' + w.exercise.muscles.join(', '))
    : 'Next: ' + (App.state.timerState.idx + 1 < App.state.workout.length ? App.state.workout[App.state.timerState.idx + 1].exercise.name : 'Done!');

  // Update exercise image
  const imgEl = App.state.timerEls.exerciseImg || document.getElementById('t-exercise-img');
  if (imgEl) {
    const imgUrl = App.preview.exerciseImageUrl(w.exercise);
    if (imgEl.src !== imgUrl) {
      imgEl.classList.remove('visible');
      imgEl.classList.add('entering');
      imgEl.src = imgUrl;
      setTimeout(() => { imgEl.classList.remove('entering'); imgEl.classList.add('visible'); }, 50);
    }
    imgEl.classList.toggle('rest', App.state.timerState.phase === 'rest');
  }

  // Hide inappropriate controls for yoga
  App.state.timerEls.addRest.style.display = isYoga ? 'none' : '';

  // Rest reason badge: shown during main rest (PDR §6.4 reason badge).
  if (App.state.timerState.phase === 'rest' && w.restReason) {
    App.state.timerEls.restReason.textContent = w.restReason;
    App.state.timerEls.restReason.style.display = 'inline-block';
  } else {
    App.state.timerEls.restReason.style.display = 'none';
  }

  const strengthWork = App.timer.isStrengthWorkPhase();
  const displaySec = strengthWork ? (App.state.timerState.elapsed || 0) : App.state.timerState.remaining;
  const mins = Math.floor(displaySec / 60);
  const secs = displaySec % 60;
  App.state.timerEls.time.textContent = mins + ':' + String(secs).padStart(2,'0');
  // Countdown enhancement: enlarge digits in final 3s of timed phases.
  const inFinal = !strengthWork && App.state.timerState.phase !== 'done' && App.state.timerState.remaining > 0 && App.state.timerState.remaining <= 3;
  App.state.timerEls.time.classList.toggle('countdown-final', inFinal);

  // Total-remaining is meaningless during strength count-up (work duration is unknown),
  // so we only show it for non-strength flows.
  if (strengthWork) {
    App.state.timerEls.total.textContent = '';
  } else {
    const totalRem = App.state.timerState.totalRemaining;
    const tMins = Math.floor(totalRem / 60);
    const tSecs = totalRem % 60;
    App.state.timerEls.total.textContent = tMins + ':' + String(tSecs).padStart(2,'0') + ' remaining';
  }

  if (strengthWork) {
    // No defined target; pulse-fill subtly using elapsed mod 60s as a moving indicator.
    App.state.timerEls.bar.style.width = ((App.state.timerState.elapsed || 0) % 60) / 60 * 100 + '%';
  } else {
    const maxSec = App.state.timerState.phase === 'work' ? w.workSec : w.restSec;
    const pct = maxSec > 0 ? ((maxSec - App.state.timerState.remaining) / maxSec) * 100 : 0;
    App.state.timerEls.bar.style.width = pct + '%';
  }
  App.state.timerEls.bar.className = 'timer-progress-bar ' + App.state.timerState.phase;

  App.state.timerEls.exProgress.textContent = 'Exercise ' + (App.state.timerState.idx + 1) + ' of ' + App.state.workout.length;

  if (w.section === 'main' && App.state.config.sets > 1) {
    App.state.timerEls.setProgress.textContent = 'Set ' + ((w.setIdx ?? 0) + 1) + ' of ' + App.state.config.sets;
  } else {
    App.state.timerEls.setProgress.textContent = w.section === 'warmup' ? 'Warmup' : (w.section === 'cooldown' ? 'Cooldown' : '');
  }

  const nextIdx = App.state.timerState.idx + 1;
  const nextEntry = App.state.workout[nextIdx];
  if (nextEntry) {
    var nextDur = nextEntry.workSec > 0 ? ' (' + nextEntry.workSec + 's)' : (App.state.config.type === 'strength' ? ' (' + window.builder.repTarget(nextEntry.exercise.diff, App.state.config.intensity) + ')' : '');
    App.state.timerEls.next.textContent = nextEntry.exercise.name + nextDur;
  } else {
    App.state.timerEls.next.textContent = 'Finish';
  }

  // Show the next exercise's description during rest only — gives the user a moment to read up.
  // Strength ramp-up prompt overrides during the post-warmup rest if the first main is loaded.
  if (
    App.state.timerState.phase === 'rest' && w.section === 'warmup' && w.restLabel === App.generator.POST_WARMUP_LABEL &&
    App.state.config.type === 'strength' && nextEntry &&
    nextEntry.exercise.equip.some(eq => App.generator.LOADED_EQUIP.includes(eq))
  ) {
    App.state.timerEls.nextInfo.innerHTML =
      '<strong style="color:var(--accent);">Ramp-up:</strong> before your first working set of ' +
      App.preview.escapeHtml(nextEntry.exercise.name) +
      ', do 2 light sets at ~50% and ~70% of your working weight.';
  } else if (App.state.timerState.phase === 'rest' && App.state.config.type === 'strength' && nextEntry) {
    // Show previous lift data for the next strength exercise
    const prs = App.strengthTools.loadPRs();
    const pr = prs[nextEntry.exercise.name];
    if (pr && pr.bestWeight) {
      const wt = App.state.userUnits === 'imperial' ? Math.round(App.core.kgToLb(pr.bestWeight) * 10) / 10 + 'lb' : pr.bestWeight + 'kg';
      App.state.timerEls.nextInfo.innerHTML =
        '<strong style="color:var(--accent);">Previous:</strong> ' + wt + ' x ' + (pr.bestReps || '?') +
        (pr.best1RM ? ' · Est 1RM: ' + (App.state.userUnits === 'imperial' ? Math.round(App.core.kgToLb(pr.best1RM)) + 'lb' : Math.round(pr.best1RM) + 'kg') : '');
    } else {
      App.state.timerEls.nextInfo.textContent = nextEntry.exercise.info || '';
    }
  } else {
    App.state.timerEls.nextInfo.textContent = (App.state.timerState.phase === 'rest' && nextEntry) ? (nextEntry.exercise.info || '') : '';
  }

  // Swap pause/play icon + label based on state.
  App.state.timerEls.pauseLabel.textContent = App.state.timerState.paused ? 'Resume' : 'Pause';
  App.state.timerEls.pauseIcon.innerHTML = App.state.timerState.paused
    ? '<polygon points="6 4 20 12 6 20"/>'
    : '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>';
  App.state.timerEls.prev.disabled = App.state.timerState.idx === 0;

  if (App.state.timerState.phase === 'rest') App.state.timerEls.addRest.classList.add('visible');
  else App.state.timerEls.addRest.classList.remove('visible');

  // Strength-mode: show Done button during work; show rep target + weight input during rest.
  // Weight input must be hidden during warmup/cooldown (PDR §6.1, §6.2).
  const isStrengthMain = w && w.section === 'main' && App.state.config.type === 'strength';
  if (isStrengthMain && App.state.timerState.phase === 'work') {
    App.state.timerEls.strengthDone.classList.add('visible');
    App.state.timerEls.setTypeRow.classList.add('visible');
    const sideLabel = w.single_sided ? (App.state.timerState.strengthSide === 0 ? 'Right side · ' : 'Left side · ') : '';
    App.state.timerEls.repTarget.textContent = sideLabel + 'Target: ' + window.builder.repTarget(w.exercise.diff, App.state.config.intensity);
    App.state.timerEls.weightInput.classList.remove('visible');
  } else if (isStrengthMain && App.state.timerState.phase === 'rest') {
    App.state.timerEls.strengthDone.classList.remove('visible');
    App.state.timerEls.setTypeRow.classList.remove('visible');
    App.state.timerEls.repTarget.textContent = '';
    if (Entitlement.canUseWeightTracking()) App.state.timerEls.weightInput.classList.add('visible');
    // Sync the input value to the entry's saved weight so navigation between exercises preserves it.
    App.state.timerEls.weightVal.value = w.actualWeightKg != null ? (App.state.userUnits === 'imperial' ? Math.round(App.core.kgToLb(w.actualWeightKg) * 10) / 10 : w.actualWeightKg) : '';
    App.state.timerEls.weightSaved.textContent = w.actualWeightKg != null ? 'saved' : '';
  } else {
    App.state.timerEls.strengthDone.classList.remove('visible');
    App.state.timerEls.setTypeRow.classList.remove('visible');
    App.state.timerEls.repTarget.textContent = '';
    App.state.timerEls.weightInput.classList.remove('visible');
  }
}

function saveSetWeight() {
  const w = App.state.workout[App.state.timerState.idx];
  if (!w) return;
  const raw = parseFloat(document.getElementById('t-weight-val').value);
  if (Number.isFinite(raw) && raw >= 0) {
    w.actualWeightKg = App.state.userUnits === 'imperial' ? App.core.lbToKg(raw) : raw;
    document.getElementById('t-weight-saved').textContent = 'saved';
  } else {
    delete w.actualWeightKg;
    document.getElementById('t-weight-saved').textContent = '';
  }
}

function addRest() {
  if (App.state.timerState.phase === 'rest' && App.state.timerState.running) {
    App.state.timerState.remaining += 10;
    App.state.timerState.totalRemaining += 10;
    App.state.timerState.extraRestSec += 10;
    updateTimerUI();
    App.health.hkUpdateLiveActivity();
    App.audio.beep(550, 0.1, 0.2);
  }
}

function togglePause() {
  App.state.timerState.paused = !App.state.timerState.paused;
  if (App.state.timerState.paused) {
    App.state.timerState.pausedAt = Date.now();
  } else if (App.state.timerState.pausedAt) {
    App.state.timerState.pausedAccumMs += Date.now() - App.state.timerState.pausedAt;
    App.state.timerState.pausedAt = null;
  }
  updateTimerUI();
  App.health.hkUpdateLiveActivity();
  App.activeWorkout.save();
}

function skipPhase() {
  // Skipping during work counts the current exercise as skipped (not completed).
  if (App.state.timerState.phase === 'work' && App.state.timerState.remaining > 0) {
    App.state.timerState.skippedExercises.push(App.state.timerState.idx);
  }
  App.state.timerState.remaining = 0;
  App.timer.advancePhase();
  if (App.state.timerState.running) updateTimerUI();
}

function unskip(idx) {
  // Drop one occurrence of idx from skippedExercises (preserves dupes if any).
  const i = App.state.timerState.skippedExercises.indexOf(idx);
  if (i >= 0) App.state.timerState.skippedExercises.splice(i, 1);
}

function restartExercise() {
  if (!App.state.timerState.running) return;
  const w = App.state.workout[App.state.timerState.idx];
  unskip(App.state.timerState.idx);
  App.state.timerState.phase = 'work';
  App.state.timerState.remaining = w.workSec;
  App.state.timerState.elapsed = 0;
  App.state.timerState.switchFiredForIdx = null;
  App.state.timerState.strengthSide = 0;
  App.audio.beepWork();
  App.speech.speak(w.exercise.name);
  updateTimerUI();
}

function prevExercise() {
  if (!App.state.timerState.running || App.state.timerState.idx === 0) return;
  App.state.timerState.idx--;
  unskip(App.state.timerState.idx);
  const w = App.state.workout[App.state.timerState.idx];
  App.state.timerState.phase = 'work';
  App.state.timerState.remaining = w.workSec;
  App.state.timerState.elapsed = 0;
  App.state.timerState.switchFiredForIdx = null;
  App.state.timerState.strengthSide = 0;
  App.audio.beepWork();
  App.speech.speak(w.exercise.name);
  updateTimerUI();
}

// ── Fullscreen (PDR §6.8) ────────────────────────────────────
function isFullscreen() {
  if (App.native.isNative()) return true; // native shell is always fullscreen
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}

function enterFullscreen() {
  if (App.native.isNative()) { syncFsIcon(); return; } // no-op natively (already fullscreen)
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (req) { try { req.call(el); } catch (e) {} }
  syncFsIcon();
}

function exitFullscreen() {
  if (App.native.isNative()) { syncFsIcon(); return; }
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (exit && (document.fullscreenElement || document.webkitFullscreenElement)) {
    try { exit.call(document); } catch (e) {}
  }
  syncFsIcon();
}

function toggleFullscreen() {
  if (App.native.isNative()) return; // no-op; the toggle is hidden natively
  if (isFullscreen()) exitFullscreen();
  else enterFullscreen();
}

function syncFsIcon() {
  const icon = document.getElementById('t-fs-icon');
  if (!icon) return;
  icon.innerHTML = isFullscreen()
    ? '<path d="M8 3v6H2"/><path d="M16 3v6h6"/><path d="M8 21v-6H2"/><path d="M16 21v-6h6"/>'
    : '<path d="M3 9V3h6"/><path d="M21 9V3h-6"/><path d="M3 15v6h6"/><path d="M21 15v6h-6"/>';
}
document.addEventListener('fullscreenchange', syncFsIcon);
document.addEventListener('webkitfullscreenchange', syncFsIcon);

// iOS Safari can't requestFullscreen on arbitrary elements. Show a one-time hint
// suggesting Add to Home Screen, unless already running standalone.
function isIosBrowser() {
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const standalone = window.navigator.standalone === true;
  return isIos && !standalone;
}

function maybeShowIosFsHint() {
  if (App.native.isNative()) return; // shell IS the native app
  if (!isIosBrowser()) return;
  if (localStorage.getItem('wk_ios_fs_dismissed') === '1') return;
  const el = document.getElementById('ios-fs-hint');
  if (el) el.classList.add('visible');
}

function dismissIosFsHint() {
  const el = document.getElementById('ios-fs-hint');
  if (el) el.classList.remove('visible');
  try { localStorage.setItem('wk_ios_fs_dismissed', '1'); } catch (e) {}
}


App.timerUi = {
  addRest,
  dismissIosFsHint,
  enterFullscreen,
  exitFullscreen,
  maybeShowIosFsHint,
  prevExercise,
  restartExercise,
  saveSetWeight,
  skipPhase,
  toggleFullscreen,
  togglePause,
  updateTimerUI
};
})();
