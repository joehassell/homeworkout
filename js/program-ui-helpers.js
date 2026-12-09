/**
 * ProgramUI helpers shared by js/program-ui.js and js/program-ui-checkpoints.js.
 */
(function () {
  'use strict';

  // ── Helpers ────────────────────────────────────────────
  function _esc(str) {
    if (!str) return '';
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function _getProfileSnapshot() {
    var settings = null;
    var equipment = ['bodyweight', 'mat'];
    try {
      var raw = localStorage.getItem('wk_settings');
      if (raw) settings = JSON.parse(raw);
    } catch (e) {}
    try {
      var eqRaw = localStorage.getItem('wk_equipment');
      if (eqRaw) {
        var eqArr = JSON.parse(eqRaw);
        if (Array.isArray(eqArr)) {
          equipment = eqArr.filter(function (e) { return e.state === 'always' || e.state === 'maybe'; }).map(function (e) { return e.name || e; });
          if (equipment.length === 0) equipment = ['bodyweight', 'mat'];
        }
      }
    } catch (e) {}

    return {
      fitness_level: (settings && settings.fitness_level) || 'beginner',
      age_band: (settings && settings.age_band) || '18-39',
      bmi: (settings && settings.bmi) || null,
      mobility_limits: (settings && settings.mobility_limits) || [],
      floor_work_ok: settings ? (settings.floor_work_ok !== false) : true,
      equipment: equipment
    };
  }

  function _isDayCompleted(state, week, day) {
    return state.completed.some(function (c) { return c.week === week && c.day === day; });
  }

  function _isDayMissed(state, week, day) {
    return state.missed.some(function (m) { return m.week === week && m.day === day; });
  }

  function _calcCurrentStreak(state) {
    if (!state.completed || state.completed.length === 0) return 0;
    var sorted = state.completed.slice().sort(function (a, b) {
      return new Date(b.completed_at) - new Date(a.completed_at);
    });
    var streak = 1;
    for (var i = 1; i < sorted.length; i++) {
      var diff = new Date(sorted[i - 1].completed_at) - new Date(sorted[i].completed_at);
      if (diff > 3 * 24 * 60 * 60 * 1000) break;
      streak++;
    }
    return streak;
  }

  function _countWorkoutDays(prog) {
    var count = 0;
    for (var w = 0; w < prog.weeks.length; w++) {
      for (var d = 0; d < prog.weeks[w].days.length; d++) {
        var kind = prog.weeks[w].days[d].kind;
        if (kind === 'workout' || kind === 'assessment') count++;
      }
    }
    return count;
  }

  function _getBaseline(milestones, programId) {
    var first = milestones.find(function (m) { return m.program_id === programId; });
    return first ? first.results : null;
  }

  window.ProgramUIHelpers = {
    _esc: _esc,
    _getProfileSnapshot: _getProfileSnapshot,
    _isDayCompleted: _isDayCompleted,
    _isDayMissed: _isDayMissed,
    _calcCurrentStreak: _calcCurrentStreak,
    _countWorkoutDays: _countWorkoutDays,
    _getBaseline: _getBaseline
  };
})();
