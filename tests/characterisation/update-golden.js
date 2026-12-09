/**
 * Regenerates tests/characterisation/golden.json from the current code.
 * Only run this when a behaviour change is intended, and explain the diff
 * in the commit. Usage: npm run test:golden:update
 */
'use strict';
const fs = require('fs');
const path = require('path');
const _log = console.log;
console.log = () => {};               // silence app logging while loading
require('../harness');
const { runAll, hash, isFullSnapshot } = require('./golden');
const results = runAll();
console.log = _log;

const out = { hashes: {}, full: {} };
for (const id of Object.keys(results).sort()) {
  out.hashes[id] = hash(results[id]);
  if (isFullSnapshot(id)) out.full[id] = JSON.parse(results[id]);
}
const file = path.join(__dirname, 'golden.json');
// One case per line keeps the file diffable.
const lines = (obj) => Object.keys(obj).map(k => `  ${JSON.stringify(k)}: ${JSON.stringify(obj[k])}`).join(',\n');
fs.writeFileSync(file, `{\n "hashes": {\n${lines(out.hashes)}\n },\n "full": {\n${lines(out.full)}\n }\n}\n`);
console.log(`Wrote ${Object.keys(out.hashes).length} cases (${Object.keys(out.full).length} in full) to ${path.relative(process.cwd(), file)}`);
