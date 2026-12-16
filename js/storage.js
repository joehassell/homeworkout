(function () {
  'use strict';

  const STORAGE_KEY = 'wk_sessions';
  const MAX_SESSIONS = 500;
  const SCHEMA_VERSION = 2;

  // A history that fails to parse is copied aside before anything can
  // overwrite it, so it can still be recovered by hand.
  const CORRUPT_KEY = 'wk_sessions_corrupt';

  function loadSessions() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      try {
        if (raw && !localStorage.getItem(CORRUPT_KEY)) localStorage.setItem(CORRUPT_KEY, raw);
      } catch (e2) {}
      return [];
    }
  }

  function saveSessions(sessions) {
    const capped = sessions.length > MAX_SESSIONS
      ? sessions.slice(sessions.length - MAX_SESSIONS)
      : sessions;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(capped));
    } catch (e) {
      // Storage full: keep the in-memory result and say so once.
      console.warn('[storage] could not save workout history', e);
      if (typeof window.App?.music?.showToast === 'function') App.music.showToast('Storage is full: this workout could not be saved.');
      return capped;
    }
    if (typeof window.App?.watch?.cloudPush === 'function') App.watch.cloudPush(STORAGE_KEY);
    return capped;
  }

  // ── Merging copies from other devices ──────────────────
  // iCloud holds one copy of each key, so two devices that both logged
  // workouts must merge, not replace, or one device's workouts are lost.

  function sessionKey(s) {
    return s && (s.id || (s.date + '|' + (s.type || '')));
  }

  // Union of both histories by session id. For a session on both sides, the
  // local copy wins field by field, but a field local lacks (a note or RPE
  // added on the other device) is kept. Sorted oldest first, capped.
  function mergeSessions(local, remote) {
    const byKey = new Map();
    const add = (s, preferExisting) => {
      if (!s || typeof s !== 'object') return;
      const k = sessionKey(s);
      const prev = byKey.get(k);
      if (!prev) { byKey.set(k, s); return; }
      const merged = preferExisting ? { ...s, ...prev } : { ...prev, ...s };
      for (const f of Object.keys(merged)) {
        if (merged[f] == null && (s[f] != null || prev[f] != null)) merged[f] = s[f] != null ? s[f] : prev[f];
      }
      byKey.set(k, merged);
    };
    (Array.isArray(local) ? local : []).forEach(s => add(s, false));
    (Array.isArray(remote) ? remote : []).forEach(s => add(s, true));
    const all = [...byKey.values()].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    return all.length > MAX_SESSIONS ? all.slice(all.length - MAX_SESSIONS) : all;
  }

  // Personal records per exercise: keep whichever side has the higher
  // estimated 1RM (local on a tie).
  function mergePRs(local, remote) {
    const out = { ...(remote && typeof remote === 'object' ? remote : {}) };
    for (const [name, pr] of Object.entries(local && typeof local === 'object' ? local : {})) {
      const other = out[name];
      if (!other || (pr && (pr.best1RM || 0) >= (other.best1RM || 0))) out[name] = pr;
    }
    return out;
  }

  function appendSession(session) {
    const sessions = loadSessions();
    const enriched = {
      version: SCHEMA_VERSION,
      id: session.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2, 10)),
      ...session,
    };
    sessions.push(enriched);
    saveSessions(sessions);
    return enriched;
  }

  function updateSession(id, patch) {
    const sessions = loadSessions();
    const i = sessions.findIndex(s => s.id === id);
    if (i < 0) return null;
    sessions[i] = { ...sessions[i], ...patch };
    saveSessions(sessions);
    return sessions[i];
  }

  function readJSON(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  // ── Schema migration ───────────────────────────────────
  function migrateSchema() {
    const currentVersion = readJSON('wk_schema_version') || 1;
    if (currentVersion >= SCHEMA_VERSION) return;

    // v2: program state keys
    if (localStorage.getItem('wk_program_state') === null) {
      localStorage.setItem('wk_program_state', JSON.stringify(null));
    }
    if (localStorage.getItem('wk_programs_history') === null) {
      localStorage.setItem('wk_programs_history', JSON.stringify([]));
    }
    if (localStorage.getItem('wk_milestones') === null) {
      localStorage.setItem('wk_milestones', JSON.stringify([]));
    }
    if (localStorage.getItem('wk_trial_consumed') === null) {
      localStorage.setItem('wk_trial_consumed', JSON.stringify(false));
    }

    localStorage.setItem('wk_schema_version', JSON.stringify(SCHEMA_VERSION));
  }

  function exportData() {
    return {
      version: SCHEMA_VERSION,
      kind: 'homeworkout-backup',
      exportedAt: new Date().toISOString(),
      sessions: loadSessions(),
      equipment: readJSON('wk_equipment'),
      settings: readJSON('wk_settings'),
      program_state: readJSON('wk_program_state'),
      programs_history: readJSON('wk_programs_history'),
      milestones: readJSON('wk_milestones'),
      trial_consumed: readJSON('wk_trial_consumed'),
    };
  }

  function importData(payload) {
    if (!payload || typeof payload !== 'object') throw new Error('Not a JSON object');
    if (payload.kind && payload.kind !== 'homeworkout-backup') throw new Error('Not a homeworkout backup');
    if (!Array.isArray(payload.sessions)) throw new Error('Missing or invalid sessions array');
    saveSessions(payload.sessions);
    if (Array.isArray(payload.equipment)) {
      localStorage.setItem('wk_equipment', JSON.stringify(payload.equipment));
      if (typeof window.App?.watch?.cloudPush === 'function') App.watch.cloudPush('wk_equipment');
    }
    if (payload.settings && typeof payload.settings === 'object') {
      localStorage.setItem('wk_settings', JSON.stringify(payload.settings));
      if (typeof window.App?.watch?.cloudPush === 'function') App.watch.cloudPush('wk_settings');
    }
    // Program data
    if (payload.program_state !== undefined) {
      localStorage.setItem('wk_program_state', JSON.stringify(payload.program_state));
      if (typeof window.App?.watch?.cloudPush === 'function') App.watch.cloudPush('wk_program_state');
    }
    if (Array.isArray(payload.programs_history)) {
      localStorage.setItem('wk_programs_history', JSON.stringify(payload.programs_history));
      if (typeof window.App?.watch?.cloudPush === 'function') App.watch.cloudPush('wk_programs_history');
    }
    if (Array.isArray(payload.milestones)) {
      localStorage.setItem('wk_milestones', JSON.stringify(payload.milestones));
      if (typeof window.App?.watch?.cloudPush === 'function') App.watch.cloudPush('wk_milestones');
    }
    if (payload.trial_consumed !== undefined) {
      localStorage.setItem('wk_trial_consumed', JSON.stringify(payload.trial_consumed));
      if (typeof window.App?.watch?.cloudPush === 'function') App.watch.cloudPush('wk_trial_consumed');
    }
    return { sessions: payload.sessions.length };
  }

  // Run migration on load
  migrateSchema();

  window.storage = {
    SCHEMA_VERSION,
    MAX_SESSIONS,
    loadSessions,
    saveSessions,
    mergeSessions,
    mergePRs,
    appendSession,
    updateSession,
    exportData,
    importData,
    migrateSchema,
  };
})();
