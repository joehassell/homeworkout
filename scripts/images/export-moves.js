#!/usr/bin/env node
/**
 * export-moves.js — writes scripts/images/moves.json: one entry per move that
 * needs an exercise image (main DB incl. Ground Flow, yoga poses, Centering
 * Breath), with its (i) guide text. This is the input for draft-frames.py.
 *
 *   node scripts/images/export-moves.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
global.window = global;
const guideFiles = fs.readdirSync(path.join(ROOT, 'js/guides')).map(f => 'js/guides/' + f);
vm.runInThisContext(['js/exercises.js', 'js/exercises-extended.js', 'js/exercises-groundflow.js', 'js/yoga-data.js', ...guideFiles]
  .map(read).join('\n;\n') + '\n;global.DB = DB;');

const slugify = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const seen = new Map();
const out = [];
function add(e, source) {
  if (seen.has(e.name)) { seen.get(e.name).sources.push(source); return; }
  const prefix = source === 'yoga' ? 'yoga' : (e.types || []).includes('groundflow') && (e.types || []).length === 1 ? 'flow' : 'strength';
  const file = e.image || (prefix + '-' + slugify(e.name) + '.webp');
  const m = {
    slug: file.replace(/\.webp$/, ''), name: e.name, sources: [source], cat: e.cat,
    equip: e.equip || [], muscles: e.muscles || [], single_sided: !!e.single_sided,
    info: e.info || '', guide: window.ExerciseGuides[e.name] || null, current_image: e.image || null,
  };
  seen.set(e.name, m); out.push(m);
}
DB.forEach(e => add(e, 'main'));
window.yogaData.YOGA_DB.forEach(e => add(e, 'yoga'));
add(window.yogaData.CENTERING, 'yoga');

const missingGuide = out.filter(m => !m.guide).map(m => m.name);
if (missingGuide.length) { console.error('No guide for:', missingGuide.join(', ')); process.exit(1); }
const dupSlugs = out.map(m => m.slug).filter((s, i, a) => a.indexOf(s) !== i);
if (dupSlugs.length) { console.error('Duplicate slugs:', dupSlugs); process.exit(1); }
fs.writeFileSync(path.join(__dirname, 'moves.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${out.length} moves (${out.filter(m => m.current_image).length} with a current image) -> scripts/images/moves.json`);
