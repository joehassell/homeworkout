/**
 * Every inline event handler in the markup — static HTML and the HTML that
 * scripts build at runtime — must call something that exists.
 * Guards the refactor: moving or wrapping a function must not break a button.
 */
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { App } = require('./helpers/app');

const ROOT = path.join(__dirname, '..', '..');
const EVENT_ATTRS = 'onclick|onchange|oninput|onsubmit|onkeydown|onkeyup|onfocus|onblur|ontouchstart|onload|onerror';
const IGNORE = new Set(['event', 'this', 'if', 'else', 'return', 'window', 'document', 'true', 'false', 'null', 'typeof', 'new']);

function sourceFiles() {
  const js = fs.readdirSync(path.join(ROOT, 'js'), { recursive: true })
    .filter(f => f.endsWith('.js'))
    .map(f => path.join('js', f));
  return ['index.html', ...js];
}

/** Collects called names: bare calls `foo(` and member calls `Foo.bar(`. */
function collectCalls() {
  const calls = new Map(); // expression -> first file seen
  const attrRe = new RegExp(`(?:${EVENT_ATTRS})=\\\\?"([^"]*)`, 'g');
  for (const file of sourceFiles()) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const m of src.matchAll(attrRe)) {
      // Drop template/concatenation fragments (`${...}`, `' + expr + '`, and a
      // trailing `' + expr` cut off by a double quote) and quoted arguments.
      const body = m[1]
        .replace(/\$\{[^}]*\}/g, '')
        .replace(/'\s*\+[\s\S]*?\+\s*\\?'/g, "'")
        .replace(/'\s*\+[\s\S]*$/, "'")
        .replace(/\\?'[^']*\\?'/g, "''");
      for (const c of body.matchAll(/(^|[^\w$.'])([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\(/g)) {
        const expr = c[2];
        if (IGNORE.has(expr.split('.')[0])) continue;
        if (!calls.has(expr)) calls.set(expr, file);
      }
    }
  }
  return calls;
}

test.describe('Inline handlers', () => {
  test('every function named in an inline handler exists at runtime', async ({ page }) => {
    const calls = collectCalls();
    expect(calls.size).toBeGreaterThan(100);

    const app = new App(page);
    await app.launch();

    const missing = await page.evaluate((exprs) => exprs.filter((e) => {
      try { return typeof (0, eval)(e) !== 'function'; } catch (_) { return true; }
    }), [...calls.keys()]);

    expect(missing.map(e => `${e} (${calls.get(e)})`)).toEqual([]);
  });
});
