#!/usr/bin/env node
/**
 * SimpleWorkoutGen — Full Test Suite
 *
 * Run: node tests/test-all.js
 * Expected: all tests pass with 0 failures
 */

require('./harness');

require('./unit/basics.test.js');
require('./unit/data-and-features.test.js');
require('./unit/exercise-guides.test.js');
require('./unit/exercise-images.test.js');
require('./unit/workout-quality.test.js');
require('./unit/audit-regressions.test.js');
require('./unit/groundflow.test.js');
require('./unit/ios-config.test.js');

// Any other unit test file runs too, so a new file needs no line here.
{
  const fs = require('fs');
  const path = require('path');
  const listed = new Set(['basics', 'data-and-features', 'workout-quality', 'audit-regressions', 'groundflow', 'ios-config']
    .map(n => n + '.test.js'));
  fs.readdirSync(path.join(__dirname, 'unit'))
    .filter(f => f.endsWith('.test.js') && !listed.has(f))
    .sort()
    .forEach(f => require('./unit/' + f));
}

// Golden master for the generator and other randomised builders.
require('./characterisation/golden.test.js');

summary();
