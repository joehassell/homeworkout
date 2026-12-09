// Capacitor native bridge helpers.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
// ── Native bridge (Capacitor) ────────────────────────────────
// When running inside the SimpleWorkoutGen iOS shell, prefer native APIs:
// haptics on switch-sides + final countdown, native fullscreen handling.
function isNative() {
  return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
}

