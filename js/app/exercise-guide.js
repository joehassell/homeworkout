// Exercise guides: finds a move by name (main exercises, yoga poses and the
// centering breath) and renders the full how-to shown behind the (i) button.
// Guide text lives in js/guides/*.js on window.ExerciseGuides, keyed by name.
// Exported as App.exerciseGuide.
(function () {
function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Main exercises first, then yoga poses, then the centering breath.
function findExercise(name) {
  const ex = DB.find(e => e.name === name);
  if (ex) return ex;
  const y = window.yoga || {};
  const pose = (y.YOGA_DB || []).find(p => p.name === name);
  if (pose) return pose;
  if (y.CENTERING && y.CENTERING.name === name) return y.CENTERING;
  return null;
}

function isYoga(ex) {
  return !!(ex && ex.cat && ex.cat.indexOf('yoga') === 0) || !!(ex && ex.sanskrit);
}

function guideFor(name) {
  const guides = window.ExerciseGuides || {};
  return guides[name] || null;
}

function para(label, text) {
  if (!text) return '';
  return '<div class="guide-section"><h3>' + label + '</h3><p>' + escapeHtml(text) + '</p></div>';
}

function list(label, items, ordered) {
  if (!items || !items.length) return '';
  const tag = ordered ? 'ol' : 'ul';
  return '<div class="guide-section"><h3>' + label + '</h3><' + tag + '>' +
    items.map(i => '<li>' + escapeHtml(i) + '</li>').join('') + '</' + tag + '></div>';
}

// HTML for the summary and guide of one move. Missing parts are left out.
function renderGuideHtml(ex) {
  const g = guideFor(ex.name) || {};
  const yoga = isYoga(ex);
  let html = '';
  if (ex.info) html += '<p class="guide-summary">' + escapeHtml(ex.info) + '</p>';
  html += para('Setup', g.setup);
  html += list(yoga ? 'Getting into the pose' : 'How to do it', g.steps, true);
  html += para('Breathing', g.breathing);
  html += para('You should feel it', g.feel);
  html += list('Common mistakes', g.mistakes, false);
  if (g.easier || g.harder) {
    html += '<div class="guide-section guide-options">' +
      (g.easier ? '<p><strong>Easier:</strong> ' + escapeHtml(g.easier) + '</p>' : '') +
      (g.harder ? '<p><strong>Harder:</strong> ' + escapeHtml(g.harder) + '</p>' : '') +
      '</div>';
  }
  html += para('Take care', g.care);
  return html;
}

App.exerciseGuide = { findExercise, isYoga, guideFor, renderGuideHtml };
})();
