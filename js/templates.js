(function () {
  'use strict';

  // ── Template database (js/templates-training.js, js/templates-yoga.js) ──
  const TEMPLATES = window.templateData.training
    .concat(window.templateData.yoga, window.templateData.groundflow || []);

  // ── Filtering ──────────────────────────────────────
  function fitnessAtLeast(userLevel, required) {
    var FR = window.capability.FITNESS_RANK;
    return (FR[userLevel] || 0) >= (FR[required] || 0);
  }
  function getTemplatesForType(type, equipment, fitnessLevel) {
    var eqSet = equipment instanceof Set ? equipment : new Set(equipment || []);
    return TEMPLATES.filter(function (t) {
      if (t.type !== type) return false;
      if (!fitnessAtLeast(fitnessLevel || 'beginner', t.min_fitness)) return false;
      for (var i = 0; i < t.min_equipment.length; i++) {
        if (!eqSet.has(t.min_equipment[i])) return false;
      }
      return true;
    });
  }

  // ── Build workout from template ────────────────────
  function lookupExercise(name) {
    // Check main DB first (window.DB set by index.html inline script)
    if (typeof DB !== 'undefined') {
      var ex = DB.find(function (e) { return e.name === name; });
      if (ex) return ex;
    }
    // Check yoga DB
    if (window.yoga) {
      if (window.yoga.CENTERING && window.yoga.CENTERING.name === name) {
        return window.yoga.CENTERING;
      }
      var yp = window.yoga.YOGA_DB.find(function (p) { return p.name === name; });
      if (yp) return yp;
    }
    return null;
  }

  function buildWorkoutFromTemplate(template) {
    var arr = [];

    if (template.type === 'yoga') {
      // Yoga templates produce yoga-style workout entries
      var style = window.yoga && window.yoga.YOGA_STYLES[template.yoga_style || 'hatha'];
      var restBetween = style ? style.restBetween : 5;

      for (var i = 0; i < template.exercises.length; i++) {
        var te = template.exercises[i];
        var ex = lookupExercise(te.name);
        if (!ex) continue;
        var isLast = i === template.exercises.length - 1;
        var phase = 'standing';
        if (ex.name === 'Centering Breath' || (ex.cat && ex.cat === 'yoga-seated' && i === 0)) phase = 'centering';
        else if (ex.name === 'Savasana' || (ex.cat && ex.cat === 'yoga-savasana')) phase = 'savasana';
        else if (ex.cat) {
          var catMap = { 'yoga-standing':'standing', 'yoga-balance':'balance',
            'yoga-floor':'floor', 'yoga-seated':'seated', 'yoga-core':'core-flow',
            'yoga-inversion':'standing', 'yoga-transition':'sun-sal' };
          phase = catMap[ex.cat] || 'standing';
        }

        arr.push({
          exercise: ex,
          workSec: te.hold_sec || 30,
          restSec: isLast ? 0 : restBetween,
          section: 'yoga',
          yogaPhase: phase,
          single_sided: !!ex.single_sided,
          narration: ex.narration || [],
          transitionNarration: ex.transition_in || '',
        });
      }
      return arr;
    }

    // Non-yoga: build warmup placeholder + main entries + cooldown placeholder.
    // Main entries use template's sets/reps/rest.
    for (var j = 0; j < template.exercises.length; j++) {
      var item = template.exercises[j];
      var exObj = lookupExercise(item.name);
      if (!exObj) continue;
      var sets = item.sets || 3;
      for (var s = 0; s < sets; s++) {
        var workSec;
        if (template.type === 'strength') {
          workSec = 0; // strength uses count-up timer
        } else {
          var r = window.builder.pickIntervals(exObj.cat, exObj.diff, template.type, 'moderate', 'main');
          workSec = exObj.single_sided ? r.workSec * 2 : r.workSec;
        }
        arr.push({
          exercise: exObj,
          workSec: workSec,
          restSec: item.rest_sec || 60,
          intraRestSec: item.rest_sec || 60,
          section: 'main',
          setIdx: s,
          intensity: 'moderate',
          single_sided: !!exObj.single_sided,
          templateReps: item.reps,
        });
      }
    }
    return arr;
  }

  // ── Export ─────────────────────────────────────────

  window.templates = {
    TEMPLATES: TEMPLATES,
    getTemplatesForType: getTemplatesForType,
    buildWorkoutFromTemplate: buildWorkoutFromTemplate,
  };
})();
