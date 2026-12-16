// The workout timer must keep real time while iOS suspends the app, stay
// quiet while it catches up, survive the app being killed, and never leave
// a broken or frozen Live Activity behind.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

// Runs fn with a small timed workout on the timer and the UI stubbed out.
// Returns how many things were spoken.
function withWorkout(fn) {
  const saved = {
    workout: App.state.workout, config: App.state.config, ts: App.state.timerState,
    voice: App.state.voiceEnabled, ui: App.timerUi.updateTimerUI,
    speak: speechSynthesis.speak, finished: App.done.showWorkoutFinished,
  };
  let spoken = 0;
  let finished = 0;
  speechSynthesis.speak = () => { spoken++; };
  App.timerUi.updateTimerUI = () => {};
  App.done.showWorkoutFinished = () => { finished++; App.state.timerState.running = false; };
  App.state.voiceEnabled = true;
  const ex = (name) => ({ exercise: { name }, section: 'main', workSec: 20, restSec: 10 });
  App.state.config = { type: 'hiit' };
  App.state.workout = [ex('A'), ex('B'), ex('C')];
  App.state.timerState = {
    running: true, paused: false, idx: 0, phase: 'work', remaining: 20, elapsed: 0,
    totalRemaining: 90, startedAt: Date.now(), pausedAt: null, pausedAccumMs: 0,
    extraRestSec: 0, skippedExercises: [], switchFiredForIdx: null, strengthSide: 0,
  };
  try {
    fn(App.state.timerState);
  } finally {
    speechSynthesis.speak = saved.speak;
    App.timerUi.updateTimerUI = saved.ui;
    App.done.showWorkoutFinished = saved.finished;
    App.state.workout = saved.workout;
    App.state.config = saved.config;
    App.state.timerState = saved.ts;
    App.state.voiceEnabled = saved.voice;
    App.state.silentCatchUp = false;
    App.activeWorkout.clear();
  }
  return { spoken, finished };
}

describe('Timer — real time in the background', () => {
  it('catches up on the seconds that passed while suspended', () => {
    withWorkout((ts) => {
      const t0 = 1_000_000;
      ts.lastTickAt = t0;
      const ran = App.timer.runTicks(t0 + 25_400);
      assertEqual(ran, 25, 'ticks run');
      assertEqual(ts.idx, 0, 'exercise');
      assertEqual(ts.phase, 'rest', 'phase');
      assertEqual(ts.remaining, 5, 'rest seconds left');
      assertEqual(ts.lastTickAt, t0 + 25_000, 'leftover fraction of a second kept');
    });
  });

  it('says nothing for the cues it skipped over', () => {
    const { spoken } = withWorkout((ts) => {
      ts.lastTickAt = 1_000_000;
      App.timer.runTicks(1_000_000 + 45_000); // through A's rest into B
    });
    assertEqual(spoken, 0, 'catch-up ticks spoke');
  });

  it('still speaks on an ordinary one-second tick', () => {
    const { spoken } = withWorkout((ts) => {
      ts.remaining = 4;
      ts.lastTickAt = 1_000_000;
      App.timer.runTicks(1_001_000); // remaining 3 → "3"
    });
    assertEqual(spoken, 1, 'countdown not spoken');
  });

  it('finishes a workout that ended while the app was away', () => {
    const { finished } = withWorkout((ts) => {
      ts.lastTickAt = 1_000_000;
      App.timer.runTicks(1_000_000 + 600_000);
      assertEqual(ts.running, false, 'still running');
    });
    assertEqual(finished, 1, 'finish screen shown once');
  });

  it('does not move while paused, and resumes from where it was', () => {
    withWorkout((ts) => {
      ts.paused = true;
      ts.lastTickAt = 1_000_000;
      assertEqual(App.timer.runTicks(1_000_000 + 60_000), 0, 'ticked while paused');
      assertEqual(ts.remaining, 20, 'moved while paused');
      ts.paused = false;
      App.timer.runTicks(1_000_000 + 62_000);
      assertEqual(ts.remaining, 18, 'paused time counted');
    });
  });

  it('the interval drives runTicks, not tick directly', () => {
    const src = read('js', 'app', 'timer.js');
    assert(/setInterval\(runTicks, 1000\)/.test(src), 'interval should call runTicks');
    assert(!/setInterval\(tick\b/.test(src), 'interval still calls tick');
  });
});

describe('Timer — resume after the app is killed', () => {
  it('saves the running workout and reads it back', () => {
    withWorkout((ts) => {
      ts.intervalId = 42;
      App.activeWorkout.save();
      const saved = App.activeWorkout.load();
      assert(saved, 'nothing saved');
      assertEqual(saved.workout.length, 3, 'workout');
      assertEqual(saved.timerState.intervalId, null, 'interval id should not be saved');
    });
  });

  it('forgets a workout older than 12 hours', () => {
    withWorkout(() => {
      App.activeWorkout.save();
      const later = Date.now() + App.activeWorkout.MAX_AGE_MS + 1000;
      assertEqual(App.activeWorkout.load(later), null, 'stale workout offered');
      assertEqual(localStorage.getItem(App.activeWorkout.KEY), null, 'stale workout kept');
    });
  });

  it('restores paused, counting the closed time as paused', () => {
    withWorkout((ts) => {
      ts.idx = 1; ts.remaining = 12;
      App.activeWorkout.save();
      const saved = App.activeWorkout.load();
      App.state.timerState = { running: false };
      App.activeWorkout.restore(saved);
      const r = App.state.timerState;
      assertEqual(r.running, true, 'running');
      assertEqual(r.paused, true, 'paused');
      assertEqual(r.pausedAt, saved.savedAt, 'closed time not counted as paused');
      assertEqual(r.idx, 1, 'exercise');
      assertEqual(r.remaining, 12, 'seconds left');
    });
  });

  it('stopping, finishing and the finish screen all clear the saved workout', () => {
    const done = read('js', 'app', 'done.js');
    for (const fn of ['stopWorkout', 'showWorkoutFinished', 'finishWorkout']) {
      const body = done.slice(done.indexOf('function ' + fn + '('), done.indexOf('\n}\n', done.indexOf('function ' + fn + '(')));
      assert(body.includes('App.activeWorkout.clear()'), fn + ' does not clear the saved workout');
    }
  });

  it('the offer is a banner, never a blocking dialog at launch', () => {
    const src = read('js', 'app', 'active-workout.js');
    assert(!/\bconfirm\(|\balert\(/.test(src), 'a dialog at launch blocks the whole app until answered');
    assert(read('index.html').includes('id="resume-banner"'), 'banner markup missing');
  });

  it('boot offers to resume once HealthKit is set up', () => {
    const boot = read('js', 'app', 'boot.js');
    assert(/initHealthKit\(\)\)[\s\S]{0,80}offerResume\(\)/.test(boot), 'offerResume not chained after initHealthKit');
  });
});

describe('Live Activity — never broken or frozen', () => {
  const widget = read('ios', 'App', 'SimpleWorkoutGenLiveActivity', 'SimpleWorkoutGenLiveActivity.swift');
  const plugin = read('ios', 'App', 'App', 'Plugins', 'HealthKitPlugin.swift');

  it('the countdown range is clamped so a past end date cannot crash the widget', () => {
    assert(!/Date\(\)\.\.\.context\.state\.countdownDate/.test(widget), 'unclamped Date()...countdownDate');
    assert(/now\.\.\.max\(now, state\.countdownDate\)/.test(widget), 'clamped range missing');
  });

  it('both copies of ContentState carry an optional paused flag', () => {
    assert(/var paused: Bool\?/.test(widget), 'widget ContentState');
    assert(/var paused: Bool\?/.test(plugin), 'plugin ContentState');
    assert(/state\.paused == true/.test(widget), 'widget ignores paused');
    assert(/paused: !!App\.state\.timerState\.paused/.test(read('js', 'app', 'health.js')), 'JS does not send paused');
  });

  it('activities go stale when updates stop, and leftovers end at launch', () => {
    assert(!/staleDate: nil\)/.test(plugin.replace('paused ? nil', '')), 'an activity is still sent with no staleDate');
    assert(/override func load\(\)[\s\S]{0,600}Activity<WorkoutActivityAttributes>\.activities[\s\S]{0,300}\.end\(/.test(plugin),
      'leftover activities not ended in load()');
  });

  it('pausing updates the Live Activity', () => {
    const ui = read('js', 'app', 'timer-ui.js');
    const body = ui.slice(ui.indexOf('function togglePause()'), ui.indexOf('function skipPhase()'));
    assert(body.includes('hkUpdateLiveActivity()'), 'togglePause does not update the Live Activity');
  });
});
