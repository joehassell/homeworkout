// Capacitor native bridge helpers.
// Private to this file except the names exported as App.native at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ── Native bridge (Capacitor) ────────────────────────────────
// When running inside the SimpleWorkoutGen iOS shell, prefer native APIs:
// haptics on switch-sides + final countdown, native fullscreen handling.
function isNative() {
  return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
}


App.native = {
  isNative
};
})();
