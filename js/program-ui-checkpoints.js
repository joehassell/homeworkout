/**
 * ProgramUI checkpoint screens: baseline assessment, program completion and
 * the missed-day modal. Adds its functions to window.ProgramUI (js/program-ui.js).
 */
(function () {
  'use strict';

  // Shared helpers (js/program-ui-helpers.js).
  var _esc = window.ProgramUIHelpers._esc;
  var _getBaseline = window.ProgramUIHelpers._getBaseline;

  // ── Assessment ─────────────────────────────────────────
  function startAssessment() {
    var today = window.ProgramState.getTodaySlot();
    if (!today || !today.dayDef || !today.dayDef.slot) return;

    var slot = today.dayDef.slot;
    var el = document.getElementById('program-assessment');
    if (!el) return;

    var milestones = window.ProgramState.loadMilestones();
    var baseline = _getBaseline(milestones, today.state.active_program_id);

    var html = '<div class="prog-assessment-scroll">';
    html += '<button class="prog-back-btn" onclick="ProgramUI.renderProgramHome()">\u2190 Back</button>';
    html += '<h1>' + _esc(slot.title) + '</h1>';
    html += '<p style="color:var(--text-secondary,#aaa);font-size:14px">Complete each test to the best of your ability.</p>';

    for (var i = 0; i < slot.tests.length; i++) {
      var test = slot.tests[i];
      var baseVal = baseline && baseline[test.id] ? baseline[test.id] : null;
      html += '<div class="prog-assessment-test">';
      html += '<h2>' + _esc(test.name) + '</h2>';
      html += '<input type="number" class="prog-assessment-input" id="assess-' + test.id + '" placeholder="0" inputmode="numeric">';
      html += '<div class="prog-assessment-unit">' + (test.record === 'count' ? 'reps' : test.record === 'time_sec' ? 'seconds' : test.record) + '</div>';
      if (baseVal !== null) {
        html += '<div class="prog-assessment-delta" style="color:var(--text-secondary,#aaa)">Baseline: ' + baseVal + '</div>';
      }
      html += '</div>';
    }

    html += '<button class="prog-start-btn" style="width:100%;margin-top:24px" onclick="ProgramUI.submitAssessment()">Save Results</button>';
    html += '</div>';

    el.innerHTML = html;
    App.setupUi.showScreen('program-assessment');
  }

  function submitAssessment() {
    var today = window.ProgramState.getTodaySlot();
    if (!today || !today.dayDef || !today.dayDef.slot) return;

    var slot = today.dayDef.slot;
    var results = {};
    var allFilled = true;

    for (var i = 0; i < slot.tests.length; i++) {
      var test = slot.tests[i];
      var input = document.getElementById('assess-' + test.id);
      var val = input ? parseFloat(input.value) : 0;
      if (!val && val !== 0) { allFilled = false; break; }
      results[test.id] = val;
    }

    if (!allFilled) return;

    // Save milestone
    window.ProgramState.saveMilestone({
      program_id: today.state.active_program_id,
      milestone_id: today.dayDef.slot.title,
      week: today.week,
      day: today.day,
      results: results,
      recorded_at: new Date().toISOString()
    });

    // Complete the day
    window.ProgramState.completeDay(today.week, today.day, null, null);

    // Show comparison or go back to home
    window.ProgramUI.renderProgramHome();
  }


  // ── Completion ─────────────────────────────────────────
  function renderCompletion(programId, histEntry) {
    var prog = window.programs && window.programs.getProgram(programId);
    var el = document.getElementById('program-completion');
    if (!el) return;

    var milestones = window.ProgramState.loadMilestones();
    var progMilestones = milestones.filter(function (m) { return m.program_id === programId; });

    var html = '<div class="prog-completion-scroll">';
    html += '<h1>Program Complete!</h1>';
    html += '<p style="color:var(--text-secondary,#aaa)">' + _esc(prog ? prog.outro.completion_message : 'Well done.') + '</p>';

    // Stats
    if (histEntry) {
      html += '<div class="prog-completion-stats">';
      html += '<div class="prog-completion-stat"><div class="prog-completion-stat-val">' + (prog ? prog.duration_weeks : '?') + '</div><div class="prog-completion-stat-lbl">weeks</div></div>';
      html += '<div class="prog-completion-stat"><div class="prog-completion-stat-val">' + (histEntry.completion_pct || 0) + '%</div><div class="prog-completion-stat-lbl">complete</div></div>';
      html += '<div class="prog-completion-stat"><div class="prog-completion-stat-val">' + (histEntry.final_streak || 0) + '</div><div class="prog-completion-stat-lbl">streak</div></div>';
      html += '</div>';
    }

    // Milestone deltas
    if (progMilestones.length >= 2) {
      var baseline = progMilestones[0].results;
      var retest = progMilestones[progMilestones.length - 1].results;
      html += '<div class="prog-milestone-deltas"><h2 style="font-size:15px;color:var(--text,#fff);margin-bottom:8px">Your Progress</h2>';
      Object.keys(baseline).forEach(function (key) {
        var b = baseline[key];
        var r = retest[key] || 0;
        var delta = r - b;
        var pct = b > 0 ? Math.round((delta / b) * 100) : 0;
        var cls = delta >= 0 ? 'prog-assessment-delta-up' : 'prog-assessment-delta-down';
        html += '<div class="prog-milestone-row"><span>' + key.replace(/_/g, ' ') + '</span><span class="prog-milestone-delta ' + cls + '">' + b + ' \u2192 ' + r + ' (' + (delta >= 0 ? '+' : '') + pct + '%)</span></div>';
      });
      html += '</div>';
    }

    // Recommended next
    if (prog && prog.outro.recommended_next) {
      html += '<div style="margin-top:24px"><h2 style="font-size:15px;color:var(--text,#fff);margin-bottom:8px">What\u2019s next</h2>';
      html += '<p style="font-size:13px;color:var(--text-secondary,#aaa)">These programs ship in the next update. Stay tuned!</p>';
      html += '</div>';
    }

    html += '<button class="prog-start-btn" style="width:100%;margin-top:24px;background:var(--surface-raised,#2a2a2a);color:var(--text,#fff)" onclick="ProgramUI.backToList()">Back to Programs</button>';
    html += '</div>';

    el.innerHTML = html;
    App.setupUi.showScreen('program-completion');
  }

  // ── Missed day modal ───────────────────────────────────
  function renderMissedDayModal(week, day) {
    var html = '<div class="prog-missed-overlay" onclick="ProgramUI.closeMissedIfBg(event)">';
    html += '<div class="prog-missed-modal">';
    html += '<h3>Missed a day</h3>';
    html += '<p>Day ' + day + ' of Week ' + week + ' was scheduled but not completed.</p>';
    html += '<div class="prog-missed-options">';
    html += '<button class="prog-missed-opt" onclick="ProgramUI.resolveMissed(' + week + ',' + day + ',\'do_today\')">Do it today</button>';
    html += '<button class="prog-missed-opt" onclick="ProgramUI.resolveMissed(' + week + ',' + day + ',\'skip\')">Skip it</button>';
    html += '<button class="prog-missed-opt" onclick="ProgramUI.resolveMissed(' + week + ',' + day + ',\'shift_week\')">Shift the whole week</button>';
    html += '</div></div></div>';
    document.body.insertAdjacentHTML('beforeend', html);
  }

  function closeMissedIfBg(e) {
    if (e.target.classList.contains('prog-missed-overlay')) {
      _closeMissedModal();
    }
  }

  function _closeMissedModal() {
    var overlay = document.querySelector('.prog-missed-overlay');
    if (overlay) overlay.remove();
  }

  function resolveMissed(week, day, resolution) {
    window.ProgramState.missDay(week, day, resolution);
    _closeMissedModal();
    window.ProgramUI.renderProgramHome();
  }

  Object.assign(window.ProgramUI, {
    startAssessment: startAssessment,
    submitAssessment: submitAssessment,
    renderCompletion: renderCompletion,
    renderMissedDayModal: renderMissedDayModal,
    closeMissedIfBg: closeMissedIfBg,
    resolveMissed: resolveMissed
  });
})();
