// Larger text is free and follows the iPhone's Text Size, and the Watch
// app is usable with VoiceOver and larger text.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

// The harness doesn't load js/entitlement.js; load it in its own sandbox
// as a free user on a native device.
function loadEntitlement() {
  const store = {};
  const sandbox = {
    localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
    console,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'entitlement.js'), 'utf8'), sandbox);
  return sandbox.Entitlement;
}
const Ent = loadEntitlement();

const views = path.join(__dirname, '..', '..', 'ios', 'App', 'HomeWorkoutWatch', 'Views');
const view = (f) => fs.readFileSync(path.join(views, f), 'utf8');

// Pretends to be WebKit on iOS with the system body font at `px`.
function withSystemFont(px, fn) {
  const saved = {
    native: App.native.isNative, create: document.createElement, gcs: global.getComputedStyle,
    idx: App.state.currentFontIdx, follow: localStorage.getItem('wk_font_follows_system'),
    settings: localStorage.getItem('wk_settings'),
  };
  App.native.isNative = () => true;
  document.createElement = () => {
    const style = {};
    Object.defineProperty(style, 'font', { get() { return this._f || ''; }, set(v) { this._f = v; } });
    return { style, textContent: '' };
  };
  global.getComputedStyle = () => ({ fontSize: px + 'px' });
  try { fn(); } finally {
    App.native.isNative = saved.native;
    document.createElement = saved.create;
    if (saved.gcs) global.getComputedStyle = saved.gcs; else delete global.getComputedStyle;
    App.state.currentFontIdx = saved.idx;
    if (saved.follow == null) localStorage.removeItem('wk_font_follows_system');
    else localStorage.setItem('wk_font_follows_system', saved.follow);
    if (saved.settings == null) localStorage.removeItem('wk_settings');
    else localStorage.setItem('wk_settings', saved.settings);
  }
}

describe('Accessibility — text size', () => {
  it('larger text is not behind the paywall', () => {
    assertEqual(Ent.isPro(), false, 'sandbox should be a free user');
    assertEqual(Ent.canUseFontScale(), true, 'font scale gated');
  });

  it('follows the iPhone text size until the user picks one', () => {
    withSystemFont(23, () => { // iOS "xxxLarge" body is 23pt → 1.35×
      localStorage.removeItem('wk_font_follows_system');
      App.state.currentFontIdx = 1;
      App.settings.followSystemFont();
      assertEqual(App.settings.FONT_STEPS[App.state.currentFontIdx], 1.25, 'nearest step to 23/17');
    });
  });

  it('stops following once the user taps A− or A+', () => {
    withSystemFont(23, () => {
      localStorage.removeItem('wk_font_follows_system');
      App.state.currentFontIdx = 1;
      const had = 'Entitlement' in global;
      const prev = global.Entitlement;
      global.Entitlement = Ent;
      try { App.settings.stepFont(-1); } finally { if (had) global.Entitlement = prev; else delete global.Entitlement; }
      assertEqual(App.state.currentFontIdx, 0, 'step applied');
      App.settings.followSystemFont();
      assertEqual(App.state.currentFontIdx, 0, 'system size overrode the user choice');
    });
  });

  it('keeps a size chosen before this update', () => {
    withSystemFont(23, () => {
      localStorage.removeItem('wk_font_follows_system');
      App.state.currentFontIdx = 3;
      App.settings.followSystemFont();
      assertEqual(App.state.currentFontIdx, 3, 'existing choice lost');
    });
  });

  it('tapping the middle A goes back to the system size', () => {
    withSystemFont(14, () => { // "xSmall" → 0.82×
      localStorage.setItem('wk_font_follows_system', '0');
      App.state.currentFontIdx = 4;
      App.settings.resetFontToSystem();
      assertEqual(App.state.currentFontIdx, 0, 'not reset to the system size');
      assertEqual(localStorage.getItem('wk_font_follows_system'), '1', 'follow flag not set');
    });
  });

  it('does nothing outside WebKit', () => {
    const idx = App.state.currentFontIdx;
    App.settings.followSystemFont(); // harness: not native
    assertEqual(App.state.currentFontIdx, idx, 'changed without a system size');
  });

  it('caps very large accessibility sizes at the largest step', () => {
    assertEqual(App.settings.nearestFontIdx(53 / 17), App.settings.FONT_STEPS.length - 1, 'AX5 not capped');
  });
});

describe('Accessibility — Watch app', () => {
  it('icon-only controls have VoiceOver labels', () => {
    const controls = view('WorkoutControlsView.swift');
    for (const label of ['"Restart exercise"', '"Skip"', 'manager.isPaused ? "Resume" : "Pause"']) {
      assert(controls.includes('.accessibilityLabel(' + label), 'missing label ' + label);
    }
    const active = view('ActiveWorkoutView.swift');
    for (const label of ['"Previous track"', '"Next track"', '"iPhone not connected"']) {
      assert(active.includes('.accessibilityLabel(' + label + ')'), 'missing label ' + label);
    }
  });

  it('the dead AirPlay icon is gone', () => {
    assert(!view('ActiveWorkoutView.swift').includes('airplayaudio'), 'AirPlay icon still shown');
  });

  it('text uses scalable styles, not fixed point sizes', () => {
    for (const f of ['ActiveWorkoutView.swift', 'HeartRateZoneView.swift']) {
      const fixed = view(f).match(/\.font\(\.system\(size: \d+[^)]*\)\)/g) || [];
      // Only the music play glyph keeps a fixed size.
      const allowed = fixed.filter(x => x !== '.font(.system(size: 36))');
      assertEqual(allowed.length, 0, f + ' fixed sizes: ' + allowed.join(' '));
    }
    assert(/@ScaledMetric\(relativeTo: \.largeTitle\) private var timerSize/.test(view('ActiveWorkoutView.swift')), 'timer not scaled');
  });
});
