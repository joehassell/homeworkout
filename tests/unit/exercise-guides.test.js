// Exercise descriptions: every move has a short summary (`info`, shown at a
// glance) and a full guide behind the (i) button (js/guides/*.js).

const _yoga = window.yoga;
const _allMoves = [...DB, ..._yoga.YOGA_DB, _yoga.CENTERING];
const _guides = window.ExerciseGuides;
const _words = s => s.trim().split(/\s+/).length;

describe('Exercise guides — coverage and shape', () => {
  it('every exercise, yoga pose and the centering breath has a summary of 25 words or fewer', () => {
    for (const m of _allMoves) {
      assert(m.info, `${m.name} missing info summary`);
      assert(_words(m.info) <= 25, `${m.name} summary is ${_words(m.info)} words`);
    }
  });

  it('every move has a guide with setup, at least 2 steps and at least 1 mistake', () => {
    for (const m of _allMoves) {
      const g = _guides[m.name];
      assert(g, `${m.name} has no guide`);
      assert(typeof g.setup === 'string' && g.setup.length > 20, `${m.name} guide setup too short`);
      assert(Array.isArray(g.steps) && g.steps.length >= 2, `${m.name} guide needs 2+ steps`);
      assert(Array.isArray(g.mistakes) && g.mistakes.length >= 1, `${m.name} guide needs a mistake`);
    }
  });

  it('guide fields are only the known ones', () => {
    const known = ['setup', 'steps', 'breathing', 'feel', 'mistakes', 'easier', 'harder', 'care'];
    for (const [name, g] of Object.entries(_guides)) {
      for (const k of Object.keys(g)) assert(known.includes(k), `${name} has unknown guide field ${k}`);
    }
  });
});

describe('Exercise guides — (i) sheet rendering', () => {
  it('finds main exercises, yoga poses and the centering breath by name', () => {
    assert(App.exerciseGuide.findExercise('Air Squat'), 'Air Squat not found');
    assert(App.exerciseGuide.findExercise('Warrior II'), 'Warrior II not found');
    assert(App.exerciseGuide.findExercise('Centering Breath'), 'Centering Breath not found');
    assert(App.exerciseGuide.findExercise('No Such Move') === null, 'unknown name should be null');
  });

  it('renders summary, steps and mistakes, using the yoga heading for poses', () => {
    const sq = App.exerciseGuide.renderGuideHtml(App.exerciseGuide.findExercise('Air Squat'));
    assert(sq.includes('guide-summary'), 'no summary');
    assert(sq.includes('How to do it'), 'no steps heading');
    assert(sq.includes('Common mistakes'), 'no mistakes');
    const yo = App.exerciseGuide.renderGuideHtml(App.exerciseGuide.findExercise('Warrior II'));
    assert(yo.includes('Getting into the pose'), 'yoga steps heading missing');
  });

  it('escapes HTML in guide text', () => {
    const html = App.exerciseGuide.renderGuideHtml({ name: 'X', info: '<b>hi</b>' });
    assert(html.includes('&lt;b&gt;hi&lt;/b&gt;'), 'summary not escaped');
  });
});
