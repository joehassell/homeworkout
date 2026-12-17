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

// Golden master for the generator and other randomised builders.
require('./characterisation/golden.test.js');

summary();
