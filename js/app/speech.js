// Text-to-speech, voice settings and yoga narration.
// Classic script: shares one global scope with the other js/app files,
// which index.html loads in order. Moved verbatim from index.html.
// ═══════════════════════════════════════════════════
// TEXT-TO-SPEECH
// ═══════════════════════════════════════════════════
// ── Voice settings ────────────────────────────────
let yogaVoiceGender = 'female'; // 'female' or 'male'
let voiceEngine = 'standard'; // 'standard' | 'siri' | 'custom'

function poseSlug(name) {
  return name.toLowerCase().replace(/['']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function getSpeechPlugin() {
  try {
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SpeechPlugin) {
      return window.Capacitor.Plugins.SpeechPlugin;
    }
  } catch (e) {}
  return null;
}

function speak(text) {
  if (!voiceEnabled) return;
  var sp = isNative() && getSpeechPlugin();
  if (sp) {
    // On native, always use SpeechPlugin — Web Speech API is unreliable in WKWebView
    const quality = voiceEngine === 'siri' ? 'best' : 'default';
    const rate = voiceEngine === 'siri' ? 0.50 : 0.52;
    sp.speak({ text, rate, pitch: 1.0, quality });
  } else {
    // Web fallback
    webSpeechSpeak(text, 0.95, 1.0);
  }
}

function webSpeechSpeak(text, rate, pitch) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = rate; u.pitch = pitch; u.volume = 1;
  speechSynthesis.speak(u);
}

// ── Yoga voice narration ──────────────────────────
let yogaNarrationQueue = [];
let yogaNarrationPoseSlug = '';
let yogaNarrationIdx = 0;
let yogaNarrationNextAt = 0;
let yogaAudioPlaying = null; // current Audio element

function speakYoga(text, slug, cueIndex) {
  if (!voiceEnabled) return;
  // Custom engine: try pre-recorded audio (Pro only)
  if (voiceEngine === 'custom' && Entitlement.isPro() && slug) {
    tryPrerecordedAudio(text, slug, cueIndex);
    return;
  }
  speakYogaTTS(text);
}

function tryPrerecordedAudio(text, slug, cueIndex) {
  const suffix = cueIndex !== undefined ? '_' + String(cueIndex + 1).padStart(2, '0') : '_transition';
  const src = 'audio/yoga/' + yogaVoiceGender + '/' + slug + suffix + '.mp3';
  const audio = new Audio(src);
  audio.volume = 1.0;
  audio.play().then(() => {
    yogaAudioPlaying = audio;
  }).catch(() => {
    console.warn('[Voice] Custom audio not found: ' + src);
    if (!customVoiceWarningShown) {
      customVoiceWarningShown = true;
      showToast('Custom voices unavailable — using ' + (voiceEngine === 'siri' ? 'Siri' : 'Standard'));
    }
    speakYogaTTS(text);
  });
}
let customVoiceWarningShown = false;

function speakYogaTTS(text) {
  var sp = isNative() && getSpeechPlugin();
  if (sp) {
    const quality = voiceEngine === 'siri' ? 'best' : 'default';
    const rate = voiceEngine === 'siri' ? 0.38 : 0.42;
    sp.speak({ text, rate, pitch: 0.9, quality });
    return;
  }
  // Web fallback: Web Speech API
  const style = window.yoga && window.yoga.YOGA_STYLES[config.yogaStyle];
  const rate = style ? style.speechRate : 0.75;
  webSpeechSpeak(text, rate, 0.95);
}

function stopYogaAudio() {
  if (yogaAudioPlaying) { yogaAudioPlaying.pause(); yogaAudioPlaying = null; }
  var sp = isNative() && getSpeechPlugin();
  if (sp) {
    sp.stop({});
  } else if ('speechSynthesis' in window) {
    speechSynthesis.cancel();
  }
}

function initYogaNarration(entry) {
  yogaNarrationQueue = (entry.narration || []).slice();
  yogaNarrationPoseSlug = poseSlug(entry.exercise ? entry.exercise.name : (entry.name || ''));
  yogaNarrationIdx = 0;
  if (yogaNarrationQueue.length === 0) return;
  const interval = Math.floor(entry.workSec / (yogaNarrationQueue.length + 1));
  yogaNarrationNextAt = entry.workSec - interval;
}

function scheduleYogaNarration() {
  if (yogaNarrationIdx >= yogaNarrationQueue.length) return;
  if (timerState.remaining <= yogaNarrationNextAt) {
    speakYoga(yogaNarrationQueue[yogaNarrationIdx], yogaNarrationPoseSlug, yogaNarrationIdx);
    yogaNarrationIdx++;
    const left = yogaNarrationQueue.length - yogaNarrationIdx;
    if (left > 0) {
      const interval = Math.floor(timerState.remaining / (left + 1));
      yogaNarrationNextAt = timerState.remaining - interval;
    }
  }
}

function yogaChime() {
  if (!soundEnabled) return;
  beep(528, 0.6, 0.12);
  setTimeout(() => beep(792, 0.8, 0.08), 300);
}

function syncSoundUI() {
  const t = document.getElementById('t-sound');
  if (t) t.classList.toggle('active', soundEnabled);
  const s = document.getElementById('set-sound');
  if (s) {
    s.classList.toggle('on', soundEnabled);
    s.textContent = soundEnabled ? 'On' : 'Off';
  }
}

function syncVoiceUI() {
  const t = document.getElementById('t-voice');
  if (t) t.classList.toggle('active', voiceEnabled);
  const s = document.getElementById('set-voice');
  if (s) {
    s.classList.toggle('on', voiceEnabled);
    s.textContent = voiceEnabled ? 'On' : 'Off';
  }
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  syncSoundUI();
  saveAppSettings();
  if (soundEnabled) beep(880, 0.1, 0.2);
}

function toggleVoice() {
  voiceEnabled = !voiceEnabled;
  syncVoiceUI();
  saveAppSettings();
  if (voiceEnabled) speak('Voice on');
}

// Settings screen calls into the same toggles so timer + settings stay in sync.
function toggleSoundFromSettings() { toggleSound(); }
function toggleVoiceFromSettings() { toggleVoice(); }

function setYogaVoice(gender) {
  yogaVoiceGender = gender;
  document.querySelectorAll('#yoga-voice-pills .pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === gender);
  });
  saveAppSettings();
}

