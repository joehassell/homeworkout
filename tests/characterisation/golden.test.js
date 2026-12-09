/**
 * Golden-master check: the generator and other randomised builders must
 * produce exactly the recorded output for every seeded case.
 * Loaded by tests/test-all.js after the harness.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { runAll, hash } = require('./golden');

describe('Characterisation — golden master', () => {
  const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'golden.json'), 'utf8'));
  const results = runAll();
  const ids = Object.keys(golden.hashes);

  it(`case list unchanged (${ids.length} cases)`, () => {
    const missing = ids.filter(id => !(id in results));
    const extra = Object.keys(results).filter(id => !(id in golden.hashes));
    assert(missing.length === 0 && extra.length === 0,
      `missing: ${missing.slice(0, 5).join(', ')}; extra: ${extra.slice(0, 5).join(', ')}`);
  });

  for (const group of ['gen/', 'gen-focus/', 'yoga/', 'tpl/', 'prog/', 'plan/']) {
    const groupIds = ids.filter(id => id.startsWith(group));
    it(`${group} output identical (${groupIds.length} cases)`, () => {
      const changed = groupIds.filter(id => results[id] !== undefined && hash(results[id]) !== golden.hashes[id]);
      if (changed.length) {
        const first = changed[0];
        const detail = golden.full[first]
          ? `\n        expected: ${JSON.stringify(golden.full[first]).slice(0, 300)}\n        actual:   ${results[first].slice(0, 300)}`
          : `\n        actual: ${results[first].slice(0, 300)}`;
        throw new Error(`${changed.length} case(s) changed, first: ${first}${detail}`);
      }
    });
  }
});
