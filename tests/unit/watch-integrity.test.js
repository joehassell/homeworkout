// Watch ↔ phone ↔ Health: each workout is saved to Health exactly once,
// a discarded one not at all, and a stale message never starts a workout
// on the Watch. These are static checks on the Swift and JS that carry
// those rules; the Swift itself is compiled by the iOS CI job.

const fs = require('fs');
const path = require('path');

const ios = path.join(__dirname, '..', '..', 'ios', 'App');
const read = (...p) => fs.readFileSync(path.join(ios, ...p), 'utf8');
const js = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', 'js', ...p), 'utf8');

describe('Watch integrity — saved once', () => {
  it('the Watch ending its session does not hand saving back to the phone', () => {
    const src = read('App', 'Plugins', 'WatchConnectivityPlugin.swift');
    const ended = src.slice(src.indexOf('case "workoutSessionEnded":'), src.indexOf('default:', src.indexOf('case "workoutSessionEnded":')));
    assert(!/setWatchOwnsSession\(false\)|watchOwnsSession = false/.test(ended), 'workoutSessionEnded must not clear Watch ownership');
  });

  it('the phone clears ownership only when its own workout ends or is discarded', () => {
    const src = read('App', 'Plugins', 'HealthKitPlugin.swift');
    assert((src.match(/setWatchOwnsSession\(false\)/g) || []).length >= 3, 'start, end and discard should each reset ownership');
  });

  it('the phone saves with HKWorkoutBuilder, not the deprecated HKWorkout initializer', () => {
    const src = read('App', 'Plugins', 'HealthKitPlugin.swift');
    assert(/HKWorkoutBuilder\(/.test(src), 'HKWorkoutBuilder not used');
    assert(!/HKWorkout\(\s*activityType:/.test(src), 'deprecated HKWorkout initializer still used');
  });
});

describe('Watch integrity — discard and stale messages', () => {
  it('discarding on the phone sends workoutDiscard, which the Watch discards', () => {
    const done = js('app', 'done.js');
    const stop = done.slice(done.indexOf('function stopWorkout()'), done.indexOf('function endWorkout()'));
    assert(stop.includes("watchSendCommand('workoutDiscard'"), 'stopWorkout must send workoutDiscard');
    const mgr = read('HomeWorkoutWatch', 'WorkoutSessionManager.swift');
    assert(/case "workoutDiscard":[\s\S]{0,200}finishLocally\(discard: true\)/.test(mgr), 'Watch must discard on workoutDiscard');
    assert(/discardWorkout\(\)/.test(mgr), 'Watch must call builder.discardWorkout()');
  });

  it('the Watch ignores starts and state older than 30 seconds', () => {
    const mgr = read('HomeWorkoutWatch', 'WorkoutSessionManager.swift');
    assert(/maxCommandAge: TimeInterval = 30/.test(mgr), 'maxCommandAge missing');
    assert(/case "workoutStart":\s*\n\s*\/\/[^\n]*\n\s*guard WorkoutSessionManager\.isFresh\(message\)/.test(mgr), 'workoutStart not age-checked');
    assert(/guard WorkoutSessionManager\.isFresh\(applicationContext\)/.test(mgr), 'applicationContext not age-checked');
  });

  it('ending replaces the Watch context, and only ends are queued when unreachable', () => {
    const src = read('App', 'Plugins', 'WatchConnectivityPlugin.swift');
    assert(/"active": false/.test(src), 'end must replace the applicationContext');
    assert(/"timestamp": now/.test(src), 'commands must carry their send time');
    assert(/if isEnd && s\.isPaired/.test(src), 'only end commands may fall back to transferUserInfo');
  });

  it('the Watch starts at most one session at a time', () => {
    const mgr = read('HomeWorkoutWatch', 'WorkoutSessionManager.swift');
    assert(/guard session == nil, !isStartingSession else \{ return \}/.test(mgr), 'double-start guard missing');
  });
});

describe('Watch integrity — launch and recovery', () => {
  it('the phone launches the Watch app through HealthKit', () => {
    assert(/startWatchApp\(with:/.test(read('App', 'Plugins', 'WatchConnectivityPlugin.swift')), 'startWatchApp not used');
    const app = read('HomeWorkoutWatch', 'HomeWorkoutWatchApp.swift');
    assert(/WKApplicationDelegateAdaptor/.test(app), 'no WKApplicationDelegate');
    assert(/func handle\(_ workoutConfiguration: HKWorkoutConfiguration\)/.test(app), 'launch from phone not handled');
    assert(/func handleActiveWorkoutRecovery\(\)/.test(app), 'crash recovery not handled');
    assert(/recoverActiveWorkoutSession/.test(read('HomeWorkoutWatch', 'WorkoutSessionManager.swift')), 'recovery does not adopt the session');
  });

  it('Watch music controls run on the main thread', () => {
    const src = read('App', 'Plugins', 'WatchConnectivityPlugin.swift');
    assert(/DispatchQueue\.main\.async \{\s*\n\s*let player = MPMusicPlayerController\.systemMusicPlayer/.test(src), 'music control off the main thread');
  });
});
