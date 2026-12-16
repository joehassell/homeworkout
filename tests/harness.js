/**
 * Test harness — loads the app's JS modules in Node without a browser.
 * Provides DOM stubs and exposes globals so tests can call app functions.
 */

// ── DOM stubs ─────────────────────────────────────────
const _stubEl = () => ({
  textContent: '', innerHTML: '', value: '', className: '',
  classList: { add(){}, remove(){}, toggle(){}, contains(){ return false; } },
  dataset: {}, style: { display: '', setProperty(){} },
  disabled: false, files: [], offsetWidth: 0,
  querySelectorAll() { return []; },
  appendChild(){}, removeChild(){},
  setAttribute(){}, removeAttribute(){}, getAttribute(){ return null; },
  lastChild: null, firstChild: null,
});

global.window = global;
global.localStorage = {
  _d: {},
  getItem(k) { return this._d[k] || null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; },
  clear() { this._d = {}; },
};
global.document = {
  addEventListener() {},
  documentElement: {
    setAttribute(){}, removeAttribute(){},
    classList: { add(){}, remove(){} },
    style: { setProperty(){} },
  },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  getElementById() { return _stubEl(); },
  body: { appendChild(){}, removeChild(){} },
  fullscreenElement: null,
};
global.navigator = { userAgent: 'node', standalone: false };
global.speechSynthesis = { speak(){}, cancel(){} };
global.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
global.AudioContext = class {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
  resume() {}
  createBuffer() { return {}; }
  createBufferSource() { return { connect(){}, start(){} }; }
  createOscillator() { return { connect(){}, frequency: { value: 0 }, start(){}, stop(){}, type: '' }; }
  createGain() { return { connect(){}, gain: { value: 0, exponentialRampToValueAtTime(){} } }; }
};
global.URL = { createObjectURL() { return ''; }, revokeObjectURL() {} };
global.FileReader = class { readAsText() {} };
global.Blob = class { constructor() {} };
global.alert = () => {};
global.confirm = () => true;
global.crypto = { randomUUID: () => 'test-' + Math.random().toString(36).slice(2, 10) };
global.setTimeout = (fn) => { fn(); };
global.setInterval = () => 0;
global.clearInterval = () => {};
global.requestAnimationFrame = () => {};

// ── Seeded random (tests only) ────────────────────────
// seedRandom(n) swaps Math.random for a deterministic mulberry32 stream so
// characterisation tests can pin generator output. restoreRandom() undoes it.
const _nativeRandom = Math.random;
function seedRandom(seed) {
  let a = seed >>> 0;
  Math.random = function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function restoreRandom() { Math.random = _nativeRandom; }
global.seedRandom = seedRandom;
global.restoreRandom = restoreRandom;

// captureGenError(fn) runs fn and returns the message the app wrote into
// #gen-error (the generator's error banner), or null if it showed none.
function captureGenError(fn) {
  let msg = null;
  const orig = document.getElementById;
  document.getElementById = function (id) {
    if (id !== 'gen-error') return orig.apply(this, arguments);
    return { classList: { add() {}, remove() {} }, set textContent(v) { msg = v; } };
  };
  try { fn(); } finally { document.getElementById = orig; }
  return msg;
}
global.captureGenError = captureGenError;

// ── Load modules ──────────────────────────────────────
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');

function loadModule(file) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  vm.runInThisContext(src, { filename: file });
}

// Load in dependency order
loadModule('js/exercises.js');
loadModule('js/exercises-extended.js');
loadModule('js/exercises-groundflow.js');
loadModule('js/builder.js');
loadModule('js/yoga-data.js');
loadModule('js/yoga.js');
loadModule('js/capability.js');
loadModule('js/templates-training.js');
loadModule('js/templates-yoga.js');
loadModule('js/templates.js');
loadModule('js/programs.js');
// Expose DB as window.DB for program-resolver.js (const DB isn't auto-attached to global)
if (typeof DB !== 'undefined' && !window.DB) window.DB = DB;
loadModule('js/program-resolver.js');
loadModule('js/storage.js');

// Exercise guides (js/guides/*.js), in the order index.html loads them.
const _html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
[..._html.matchAll(/<script src="(js\/guides\/[^"]+)"><\/script>/g)].forEach(m => loadModule(m[1]));

// Load the app scripts (js/app/*.js) in the order index.html loads them.
// They are classic scripts sharing one global scope, like in the browser.
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appScripts = [...html.matchAll(/<script src="(js\/app\/[^"]+)"><\/script>/g)].map(m => m[1]);
if (appScripts.length === 0) throw new Error('No js/app scripts found in index.html');
appScripts.forEach(loadModule);

// ── Test runner ───────────────────────────────────────
let _passed = 0, _failed = 0, _currentSuite = '';

function describe(name, fn) {
  _currentSuite = name;
  console.log(`\n  ${name}`);
  fn();
  _currentSuite = '';
}

function it(name, fn) {
  try {
    fn();
    _passed++;
    console.log(`    ✓ ${name}`);
  } catch (e) {
    _failed++;
    console.log(`    ✗ ${name}`);
    console.log(`      ${e.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

function assertEqual(a, b, msg) {
  if (a !== b) throw new Error(msg || `Expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

function assertInRange(val, min, max, msg) {
  if (val < min || val > max) throw new Error(msg || `Expected ${val} to be in [${min}, ${max}]`);
}

function summary() {
  console.log(`\n  ${_passed} passing, ${_failed} failing\n`);
  if (_failed > 0) process.exit(1);
}

global.describe = describe;
global.it = it;
global.assert = assert;
global.assertEqual = assertEqual;
global.assertInRange = assertInRange;
global.summary = summary;
