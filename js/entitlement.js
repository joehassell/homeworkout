/**
 * Entitlement — single source of truth for free/pro tier.
 *
 * Cached in localStorage under 'swg.entitlement.v1'.
 * Re-validated from StoreKit on every app foreground (native only).
 *
 * Usage:
 *   Entitlement.isPro()          // boolean
 *   Entitlement.isFounder()      // boolean
 *   Entitlement.get()            // {tier, source, expiresAt, isFounder}
 *   Entitlement.set(obj)         // update + persist + notify
 *   Entitlement.onChange(fn)     // subscribe
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'swg.entitlement.v1';

  var FREE_STATE = {
    tier: 'free',
    source: null,
    expiresAt: null,
    isFounder: false,
  };

  var _state = Object.assign({}, FREE_STATE);
  var _listeners = [];

  // ── Persistence ────────────────────────────────────────
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.tier) {
          _state = {
            tier: parsed.tier === 'pro' ? 'pro' : 'free',
            source: parsed.source || null,
            expiresAt: parsed.expiresAt || null,
            isFounder: !!parsed.isFounder,
          };
        }
      }
    } catch (e) { /* corrupt cache — stay free */ }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(_state));
    } catch (e) {}
  }

  // ── Public API ─────────────────────────────────────────
  function get() {
    return Object.assign({}, _state);
  }

  function set(obj) {
    _state = {
      tier: (obj && obj.tier === 'pro') ? 'pro' : 'free',
      source: (obj && obj.source) || null,
      expiresAt: (obj && obj.expiresAt) || null,
      isFounder: !!(obj && obj.isFounder),
    };
    save();
    _notify();
  }

  // App Store subscriptions stay entitled through a billing grace period
  // (up to 16 days) after expiresAt; StoreKit's currentEntitlements already
  // includes them and is re-checked at launch and every foreground. This
  // margin only stops the cached expiry from locking them out in between.
  var STORE_SUBSCRIPTION_SOURCES = ['monthly', 'yearly'];
  var GRACE_MS = 16 * 24 * 60 * 60 * 1000;

  function isPro() {
    if (_state.tier !== 'pro') return false;
    // Check expiration for subscriptions (lifetime has no expiresAt)
    if (_state.expiresAt) {
      var end = new Date(_state.expiresAt).getTime();
      if (STORE_SUBSCRIPTION_SOURCES.indexOf(_state.source) !== -1) end += GRACE_MS;
      return end > Date.now();
    }
    return true;
  }

  function isFounder() {
    return _state.isFounder === true;
  }

  function onChange(fn) {
    if (typeof fn === 'function') _listeners.push(fn);
  }

  function _notify() {
    var snapshot = get();
    for (var i = 0; i < _listeners.length; i++) {
      try { _listeners[i](snapshot); } catch (e) {}
    }
  }

  // ── Feature gates ──────────────────────────────────────
  // These return true if the user is ALLOWED to use the feature.
  // PWA (non-native) gets full access — paywall only applies to iOS app.
  var FREE_EQUIPMENT = new Set(['bodyweight', 'mat']);
  var FREE_THEMES = new Set(['dark', 'light']);
  var HISTORY_DAYS_FREE = 14;

  function _isNative() {
    try {
      return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
    } catch (e) { return false; }
  }

  function canUseEquipment(name) {
    if (!_isNative() || isPro()) return true;
    return FREE_EQUIPMENT.has(name);
  }

  function canUseTheme(name) {
    if (!_isNative() || isPro()) return true;
    return FREE_THEMES.has(name);
  }

  function canUseFullHistory() {
    return !_isNative() || isPro();
  }

  function historyDayLimit() {
    return (!_isNative() || isPro()) ? Infinity : HISTORY_DAYS_FREE;
  }

  function canUseFocusBoost() {
    return !_isNative() || isPro();
  }

  function canUseWeightTracking() {
    return !_isNative() || isPro();
  }

  function canUseBackup() {
    return !_isNative() || isPro();
  }

  // Text size is an accessibility setting, so it is free for everyone.
  function canUseFontScale() {
    return true;
  }

  function canStartProgram(programId) {
    if (!_isNative() || isPro()) return true;
    var prog = window.programs && window.programs.getProgram(programId);
    if (!prog) return false;
    if (prog.is_trial_eligible && window.ProgramState && !window.ProgramState.isTrialConsumed()) return true;
    return false;
  }

  // ── Init ───────────────────────────────────────────────
  load();

  window.Entitlement = {
    get: get,
    set: set,
    isPro: isPro,
    isFounder: isFounder,
    onChange: onChange,
    // Feature gates
    canUseEquipment: canUseEquipment,
    canUseTheme: canUseTheme,
    canUseFullHistory: canUseFullHistory,
    historyDayLimit: historyDayLimit,
    canUseFocusBoost: canUseFocusBoost,
    canUseWeightTracking: canUseWeightTracking,
    canUseBackup: canUseBackup,
    canUseFontScale: canUseFontScale,
    canStartProgram: canStartProgram,
    // Constants
    FREE_EQUIPMENT: FREE_EQUIPMENT,
    FREE_THEMES: FREE_THEMES,
    HISTORY_DAYS_FREE: HISTORY_DAYS_FREE,
  };
})();
