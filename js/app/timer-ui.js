// Timer screen rendering, controls and fullscreen.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
function phaseLabelFor(w, phase) {
  if (!w) return phase.toUpperCase();
  if (w.section === 'yoga') {
    if (phase === 'rest') return 'TRANSITION';
    return YOGA_PHASE_LABELS[w.yogaPhase] || 'YOGA';
  }
  if (phase === 'rest') {
    if (w.restLabel) return w.restLabel.toUpperCase();
    return 'REST';
  }
  // work — use pre-computed label if available
  if (w._phaseLabel) return w._phaseLabel;
  if (w.section === 'warmup') {
    const warmups = workout.filter(x => x.section === 'warmup');
    const pos = warmups.indexOf(w) + 1;
    return 'WARM-UP ' + pos + ' OF ' + warmups.length;
  }
  if (w.section === 'cooldown') {
    const cools = workout.filter(x => x.section === 'cooldown');
    const pos = cools.indexOf(w) + 1;
    return 'COOLDOWN ' + pos + ' OF ' + cools.length;
  }
  return 'WORK';
}

function updateTimerUI() {
  const w = workout[timerState.idx];
  timerEls.timer.className = 'screen active phase-' + timerState.phase;

  timerEls.phase.textContent = phaseLabelFor(w, timerState.phase);
  timerEls.phase.className = 'timer-phase ' + timerState.phase;

  const isYoga = config.type === 'yoga';
  if (timerState.phase === 'work') {
    if (isYoga && w.exercise.sanskrit) {
      timerEls.name.innerHTML = w.exercise.name + ' <span class="sanskrit-name">' + w.exercise.sanskrit + '</span>';
    } else {
      timerEls.name.innerHTML = w.exercise.name + ' ' + infoBtn(w.exercise.name);
    }
  } else if (isYoga) {
    const nextPose = timerState.idx + 1 < workout.length ? workout[timerState.idx + 1].exercise.name : '';
    timerEls.name.innerHTML = nextPose ? 'Transitioning to ' + nextPose : 'Transition';
  } else {
    timerEls.name.innerHTML = 'Rest';
  }

  timerEls.detail.textContent = timerState.phase === 'work'
    ? (isYoga ? (w.exercise.muscles || []).join(', ') : w.exercise.equip.join(', ') + ' - ' + w.exercise.muscles.join(', '))
    : 'Next: ' + (timerState.idx + 1 < workout.length ? workout[timerState.idx + 1].exercise.name : 'Done!');

  // Update exercise image
  const imgEl = timerEls.exerciseImg || document.getElementById('t-exercise-img');
  if (imgEl) {
    const imgUrl = exerciseImageUrl(w.exercise);
    if (imgEl.src !== imgUrl) {
      imgEl.classList.remove('visible');
      imgEl.classList.add('entering');
      imgEl.src = imgUrl;
      setTimeout(() => { imgEl.classList.remove('entering'); imgEl.classList.add('visible'); }, 50);
    }
    imgEl.classList.toggle('rest', timerState.phase === 'rest');
  }

  // Hide inappropriate controls for yoga
  timerEls.addRest.style.display = isYoga ? 'none' : '';

  // Rest reason badge: shown during main rest (PDR §6.4 reason badge).
  if (timerState.phase === 'rest' && w.restReason) {
    timerEls.restReason.textContent = w.restReason;
    timerEls.restReason.style.display = 'inline-block';
  } else {
    timerEls.restReason.style.display = 'none';
  }

  const strengthWork = isStrengthWorkPhase();
  const displaySec = strengthWork ? (timerState.elapsed || 0) : timerState.remaining;
  const mins = Math.floor(displaySec / 60);
  const secs = displaySec % 60;
  timerEls.time.textContent = mins + ':' + String(secs).padStart(2,'0');
  // Countdown enhancement: enlarge digits in final 3s of timed phases.
  const inFinal = !strengthWork && timerState.phase !== 'done' && timerState.remaining > 0 && timerState.remaining <= 3;
  timerEls.time.classList.toggle('countdown-final', inFinal);

  // Total-remaining is meaningless during strength count-up (work duration is unknown),
  // so we only show it for non-strength flows.
  if (strengthWork) {
    timerEls.total.textContent = '';
  } else {
    const totalRem = timerState.totalRemaining;
    const tMins = Math.floor(totalRem / 60);
    const tSecs = totalRem % 60;
    timerEls.total.textContent = tMins + ':' + String(tSecs).padStart(2,'0') + ' remaining';
  }

  if (strengthWork) {
    // No defined target; pulse-fill subtly using elapsed mod 60s as a moving indicator.
    timerEls.bar.style.width = ((timerState.elapsed || 0) % 60) / 60 * 100 + '%';
  } else {
    const maxSec = timerState.phase === 'work' ? w.workSec : w.restSec;
    const pct = maxSec > 0 ? ((maxSec - timerState.remaining) / maxSec) * 100 : 0;
    timerEls.bar.style.width = pct + '%';
  }
  timerEls.bar.className = 'timer-progress-bar ' + timerState.phase;

  timerEls.exProgress.textContent = 'Exercise ' + (timerState.idx + 1) + ' of ' + workout.length;

  if (w.section === 'main' && config.sets > 1) {
    timerEls.setProgress.textContent = 'Set ' + ((w.setIdx ?? 0) + 1) + ' of ' + config.sets;
  } else {
    timerEls.setProgress.textContent = w.section === 'warmup' ? 'Warmup' : (w.section === 'cooldown' ? 'Cooldown' : '');
  }

  const nextIdx = timerState.idx + 1;
  const nextEntry = workout[nextIdx];
  if (nextEntry) {
    var nextDur = nextEntry.workSec > 0 ? ' (' + nextEntry.workSec + 's)' : (config.type === 'strength' ? ' (' + window.builder.repTarget(nextEntry.exercise.diff, config.intensity) + ')' : '');
    timerEls.next.textContent = nextEntry.exercise.name + nextDur;
  } else {
    timerEls.next.textContent = 'Finish';
  }

  // Show the next exercise's description during rest only — gives the user a moment to read up.
  // Strength ramp-up prompt overrides during the post-warmup rest if the first main is loaded.
  if (
    timerState.phase === 'rest' && w.section === 'warmup' && w.restLabel === POST_WARMUP_LABEL &&
    config.type === 'strength' && nextEntry &&
    nextEntry.exercise.equip.some(eq => LOADED_EQUIP.includes(eq))
  ) {
    timerEls.nextInfo.innerHTML =
      '<strong style="color:var(--accent);">Ramp-up:</strong> before your first working set of ' +
      escapeHtml(nextEntry.exercise.name) +
      ', do 2 light sets at ~50% and ~70% of your working weight.';
  } else if (timerState.phase === 'rest' && config.type === 'strength' && nextEntry) {
    // Show previous lift data for the next strength exercise
    const prs = loadPRs();
    const pr = prs[nextEntry.exercise.name];
    if (pr && pr.bestWeight) {
      const wt = userUnits === 'imperial' ? Math.round(kgToLb(pr.bestWeight) * 10) / 10 + 'lb' : pr.bestWeight + 'kg';
      timerEls.nextInfo.innerHTML =
        '<strong style="color:var(--accent);">Previous:</strong> ' + wt + ' x ' + (pr.bestReps || '?') +
        (pr.best1RM ? ' · Est 1RM: ' + (userUnits === 'imperial' ? Math.round(kgToLb(pr.best1RM)) + 'lb' : Math.round(pr.best1RM) + 'kg') : '');
    } else {
      timerEls.nextInfo.textContent = nextEntry.exercise.info || '';
    }
  } else {
    timerEls.nextInfo.textContent = (timerState.phase === 'rest' && nextEntry) ? (nextEntry.exercise.info || '') : '';
  }

  // Swap pause/play icon + label based on state.
  timerEls.pauseLabel.textContent = timerState.paused ? 'Resume' : 'Pause';
  timerEls.pauseIcon.innerHTML = timerState.paused
    ? '<polygon points="6 4 20 12 6 20"/>'
    : '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>';
  timerEls.prev.disabled = timerState.idx === 0;

  if (timerState.phase === 'rest') timerEls.addRest.classList.add('visible');
  else timerEls.addRest.classList.remove('visible');

  // Strength-mode: show Done button during work; show rep target + weight input during rest.
  // Weight input must be hidden during warmup/cooldown (PDR §6.1, §6.2).
  const isStrengthMain = w && w.section === 'main' && config.type === 'strength';
  if (isStrengthMain && timerState.phase === 'work') {
    timerEls.strengthDone.classList.add('visible');
    timerEls.setTypeRow.classList.add('visible');
    const sideLabel = w.single_sided ? (timerState.strengthSide === 0 ? 'Right side · ' : 'Left side · ') : '';
    timerEls.repTarget.textContent = sideLabel + 'Target: ' + window.builder.repTarget(w.exercise.diff, config.intensity);
    timerEls.weightInput.classList.remove('visible');
  } else if (isStrengthMain && timerState.phase === 'rest') {
    timerEls.strengthDone.classList.remove('visible');
    timerEls.setTypeRow.classList.remove('visible');
    timerEls.repTarget.textContent = '';
    if (Entitlement.canUseWeightTracking()) timerEls.weightInput.classList.add('visible');
    // Sync the input value to the entry's saved weight so navigation between exercises preserves it.
    timerEls.weightVal.value = w.actualWeightKg != null ? (userUnits === 'imperial' ? Math.round(kgToLb(w.actualWeightKg) * 10) / 10 : w.actualWeightKg) : '';
    timerEls.weightSaved.textContent = w.actualWeightKg != null ? 'saved' : '';
  } else {
    timerEls.strengthDone.classList.remove('visible');
    timerEls.setTypeRow.classList.remove('visible');
    timerEls.repTarget.textContent = '';
    timerEls.weightInput.classList.remove('visible');
  }
}

function saveSetWeight() {
  const w = workout[timerState.idx];
  if (!w) return;
  const raw = parseFloat(document.getElementById('t-weight-val').value);
  if (Number.isFinite(raw) && raw >= 0) {
    w.actualWeightKg = userUnits === 'imperial' ? lbToKg(raw) : raw;
    document.getElementById('t-weight-saved').textContent = 'saved';
  } else {
    delete w.actualWeightKg;
    document.getElementById('t-weight-saved').textContent = '';
  }
}

function addRest() {
  if (timerState.phase === 'rest' && timerState.running) {
    timerState.remaining += 10;
    timerState.totalRemaining += 10;
    timerState.extraRestSec += 10;
    updateTimerUI();
    hkUpdateLiveActivity();
    beep(550, 0.1, 0.2);
  }
}

function togglePause() {
  timerState.paused = !timerState.paused;
  if (timerState.paused) {
    timerState.pausedAt = Date.now();
  } else if (timerState.pausedAt) {
    timerState.pausedAccumMs += Date.now() - timerState.pausedAt;
    timerState.pausedAt = null;
  }
  updateTimerUI();
}

function skipPhase() {
  // Skipping during work counts the current exercise as skipped (not completed).
  if (timerState.phase === 'work' && timerState.remaining > 0) {
    timerState.skippedExercises.push(timerState.idx);
  }
  timerState.remaining = 0;
  advancePhase();
  if (timerState.running) updateTimerUI();
}

function unskip(idx) {
  // Drop one occurrence of idx from skippedExercises (preserves dupes if any).
  const i = timerState.skippedExercises.indexOf(idx);
  if (i >= 0) timerState.skippedExercises.splice(i, 1);
}

function restartExercise() {
  if (!timerState.running) return;
  const w = workout[timerState.idx];
  unskip(timerState.idx);
  timerState.phase = 'work';
  timerState.remaining = w.workSec;
  timerState.elapsed = 0;
  timerState.switchFiredForIdx = null;
  timerState.strengthSide = 0;
  beepWork();
  speak(w.exercise.name);
  updateTimerUI();
}

function prevExercise() {
  if (!timerState.running || timerState.idx === 0) return;
  timerState.idx--;
  unskip(timerState.idx);
  const w = workout[timerState.idx];
  timerState.phase = 'work';
  timerState.remaining = w.workSec;
  timerState.elapsed = 0;
  timerState.switchFiredForIdx = null;
  timerState.strengthSide = 0;
  beepWork();
  speak(w.exercise.name);
  updateTimerUI();
}

// ── Fullscreen (PDR §6.8) ────────────────────────────────────
function isFullscreen() {
  if (isNative()) return true; // native shell is always fullscreen
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}

function enterFullscreen() {
  if (isNative()) { syncFsIcon(); return; } // no-op natively (already fullscreen)
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (req) { try { req.call(el); } catch (e) {} }
  syncFsIcon();
}

function exitFullscreen() {
  if (isNative()) { syncFsIcon(); return; }
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (exit && (document.fullscreenElement || document.webkitFullscreenElement)) {
    try { exit.call(document); } catch (e) {}
  }
  syncFsIcon();
}

function toggleFullscreen() {
  if (isNative()) return; // no-op; the toggle is hidden natively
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
  if (isNative()) return; // shell IS the native app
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

