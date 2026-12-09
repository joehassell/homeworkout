// Web Audio beeps and iOS audio unlock.
// Private to this file except the names exported as App.audio at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ═══════════════════════════════════════════════════
// AUDIO (iOS-compatible)
// ═══════════════════════════════════════════════════
let audioCtx = null;

function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

// iOS requires audio unlock from a direct user tap.
// We play a silent buffer to unlock on any touch in the app.
let audioUnlocked = false;
function unlockAudio() {
  if (audioUnlocked) return;
  ensureAudio();
  const buf = audioCtx.createBuffer(1, 1, 22050);
  const src = audioCtx.createBufferSource();
  src.buffer = buf;
  src.connect(audioCtx.destination);
  src.start(0);
  // Also unlock speech synthesis on iOS
  if ('speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance('');
    u.volume = 0;
    speechSynthesis.speak(u);
  }
  audioUnlocked = true;
}
document.addEventListener('touchstart', unlockAudio, { once: true });
document.addEventListener('click', unlockAudio, { once: true });

function beep(freq, duration, vol=0.3) {
  if (!App.state.soundEnabled) return;
  try {
    ensureAudio();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.connect(g); g.connect(audioCtx.destination);
    o.frequency.value = freq; o.type = 'sine';
    g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    o.start(); o.stop(audioCtx.currentTime + duration);
  } catch(e) {}
}
function beepWork() { beep(880, 0.15); setTimeout(()=>beep(880,0.15),200); }
function beepRest() { beep(440, 0.3); }
function beepDone() { beep(660,0.15); setTimeout(()=>beep(880,0.15),200); setTimeout(()=>beep(1100,0.3),400); }
function beepCountdown() { beep(660, 0.08, 0.15); }


App.audio = {
  beep,
  beepCountdown,
  beepDone,
  beepRest,
  beepWork,
  ensureAudio
};
})();
