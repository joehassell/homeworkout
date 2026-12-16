// iCloud sync must merge workout history between devices instead of
// replacing it, stay inside iCloud's key-value quota, and never lose local
// history to a bad write or a corrupt value.

const fs = require('fs');
const path = require('path');

const s = (id, date, extra) => ({ id, date, type: 'hiit', ...extra });

describe('Sync — merging history', () => {
  it('keeps sessions from both devices', () => {
    const merged = window.storage.mergeSessions(
      [s('a', '2026-12-01'), s('b', '2026-12-03')],
      [s('a', '2026-12-01'), s('c', '2026-12-02')]);
    assertEqual(merged.map(x => x.id).join(','), 'a,c,b', 'union sorted by date');
  });

  it('local fields win, but fields only the other device has are kept', () => {
    const merged = window.storage.mergeSessions(
      [s('a', '2026-12-01', { rpe: 7, note: null })],
      [s('a', '2026-12-01', { rpe: 5, note: 'felt good' })]);
    assertEqual(merged.length, 1, 'duplicate id');
    assertEqual(merged[0].rpe, 7, 'local rpe should win');
    assertEqual(merged[0].note, 'felt good', 'note from the other device lost');
  });

  it('caps the merged history at MAX_SESSIONS, keeping the newest', () => {
    const many = Array.from({ length: window.storage.MAX_SESSIONS + 10 }, (_, i) =>
      s('x' + i, '2026-01-01T00:00:' + String(i).padStart(4, '0')));
    const merged = window.storage.mergeSessions(many.slice(0, 300), many.slice(300));
    assertEqual(merged.length, window.storage.MAX_SESSIONS, 'not capped');
    assertEqual(merged[merged.length - 1].id, 'x' + (many.length - 1), 'newest dropped');
  });

  it('personal records keep the higher estimated 1RM', () => {
    const merged = window.storage.mergePRs(
      { Squat: { best1RM: 100 }, Bench: { best1RM: 60 } },
      { Squat: { best1RM: 110 }, Row: { best1RM: 50 } });
    assertEqual(merged.Squat.best1RM, 110, 'higher squat lost');
    assertEqual(merged.Bench.best1RM, 60, 'local-only record lost');
    assertEqual(merged.Row.best1RM, 50, 'remote-only record lost');
  });

  it('an incoming iCloud history merges into local history', () => {
    localStorage.clear();
    localStorage.setItem('wk_sessions', JSON.stringify([s('a', '2026-12-01'), s('b', '2026-12-03')]));
    const pushBack = App.watch.mergeFromCloud('wk_sessions', JSON.stringify([s('c', '2026-12-02')]));
    const local = JSON.parse(localStorage.getItem('wk_sessions'));
    assertEqual(local.map(x => x.id).join(','), 'a,c,b', 'incoming history replaced local');
    assert(pushBack, 'merged history should be pushed back');
  });

  it('other keys are still replaced by the iCloud copy', () => {
    localStorage.setItem('wk_focus', '{"upper":"include"}');
    const pushBack = App.watch.mergeFromCloud('wk_focus', '{"upper":"exclude"}');
    assertEqual(localStorage.getItem('wk_focus'), '{"upper":"exclude"}', 'not replaced');
    assert(!pushBack, 'replaced keys are not pushed back');
  });

  it('the synced copy of the history stays under the size cap', () => {
    const big = Array.from({ length: 400 }, (_, i) => s('y' + i, '2026-02-01', { note: 'x'.repeat(2000) }));
    const out = App.watch.cloudValueFor('wk_sessions', JSON.stringify(big));
    assert(out.length <= 400000, 'synced history too large: ' + out.length);
    const kept = JSON.parse(out);
    assertEqual(kept[kept.length - 1].id, 'y399', 'newest session dropped from the synced copy');
  });
});

describe('Sync — storage safety', () => {
  it('a corrupt history is copied aside before it can be overwritten', () => {
    localStorage.clear();
    localStorage.setItem('wk_sessions', '[{broken');
    assertEqual(window.storage.loadSessions().length, 0, 'corrupt history should read as empty');
    assertEqual(localStorage.getItem('wk_sessions_corrupt'), '[{broken', 'corrupt history not backed up');
  });

  it('a full storage does not throw when saving', () => {
    const orig = localStorage.setItem;
    localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
    let threw = false;
    try { window.storage.saveSessions([s('z', '2026-12-05')]); } catch (e) { threw = true; }
    localStorage.setItem = orig;
    assert(!threw, 'saveSessions threw on a full storage');
  });

  it('the iOS web origin never changes (changing it orphans all local data)', () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'capacitor.config.json'), 'utf8'));
    assertEqual(cfg.server.iosScheme, 'ionic', 'iosScheme changed: localStorage lives under this origin');
  });
});
