// ESLint: catches references to undeclared names (no-undef) now that the
// app's files share state through App rather than one global scope.
const globals = require('globals');

module.exports = [
  {
    files: ['js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        App: 'readonly',
        // Declared by the non-app scripts in js/ that index.html loads first.
        DB: 'readonly',
        Entitlement: 'readonly',
        Paywall: 'readonly',
        ProgramUI: 'readonly',
      },
    },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: { 'no-undef': 'error' },
  },
];
