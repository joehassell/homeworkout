// Apple Music / Podcasts now-playing bar.
// Private to this file except the names exported as App.music at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ── Apple Music / Apple Podcasts bridge ─────────────────
let musicAvailable = false;
App.state.musicEnabled = true;
App.state.musicSource = 'music';      // auto-detected: 'music' or 'podcasts'
let musicExternalAudio = false; // true when source is Podcasts via another app
App.state.musicState = {}; // cached now-playing state
let cachedArtwork = null; // persisted album art base64
let cachedArtworkTrack = ''; // track title the cached art belongs to

async function initMusic() {
  if (!App.native.isNative()) return;
  try {
    const mp = window.Capacitor.Plugins.MusicPlugin;
    const result = await mp.isAvailable();
    musicAvailable = !!result.available;

    // Re-fetch state after authorization (plugin sends musicStateChanged after auth)
    mp.addListener('musicStateChanged', (data) => {
      musicAvailable = true; // if we get state updates, auth succeeded
      App.state.musicState = data;
      // Re-detect source — a new Music item likely means the user started Music,
      // so flip back from Podcasts mode if needed.
      detectMusicSource().then(() => {
        if (App.state.musicSource === 'music') {
          updateMusicBar(data);
          updateMusicPlayer(data);
          watchSendMusicState(data);
        }
      });
    });

    // External audio (Apple Podcasts, etc.) starting/stopping → re-detect.
    if (typeof mp.addListener === 'function') {
      mp.addListener('musicSourceChanged', () => { detectMusicSource(); });
    }

    mp.addListener('musicError', (data) => {
      const title = document.getElementById('music-title');
      const artist = document.getElementById('music-artist');
      if (title) title.textContent = 'No Music';
      if (artist) artist.textContent = data.error || 'Open Apple Music first';
    });

    const state = await mp.getNowPlaying();
    App.state.musicState = state;
    await detectMusicSource();
    updateMusicBar(state);
  } catch (e) {}
}

async function detectMusicSource() {
  if (!App.native.isNative()) return App.state.musicSource;
  try {
    const mp = window.Capacitor.Plugins.MusicPlugin;
    if (!mp || typeof mp.getActiveSource !== 'function') return App.state.musicSource;
    const r = await mp.getActiveSource();
    const next = r && r.source === 'podcasts' ? 'podcasts' : 'music';
    const external = !!(r && r.external);
    if (next !== App.state.musicSource) {
      App.state.musicSource = next;
      musicExternalAudio = external;
      applyMusicSourceUI();
      updateMusicBar(App.state.musicState || {});
    } else {
      musicExternalAudio = external;
    }
  } catch (e) {}
  return App.state.musicSource;
}

function watchSendMusicState(data) {
  if (!App.native.isNative()) return;
  App.watch.watchSendCommand('musicUpdate', {
    title: data.title || '',
    artist: data.artist || '',
    isPlaying: !!data.isPlaying,
  });
}

function updateMusicBar(data) {
  const bubble = document.getElementById('music-bubble');
  const bubbleArt = document.getElementById('music-bubble-art');
  const title = document.getElementById('music-title');
  const artist = document.getElementById('music-artist');
  const playBtn = document.getElementById('music-play-btn');
  const expandedArt = document.getElementById('music-expanded-art');
  const seekEl = document.getElementById('music-player-seek');
  const elapsedEl = document.getElementById('music-player-elapsed');
  const durationEl = document.getElementById('music-player-duration');
  if (!bubble) return;

  if (!App.state.musicEnabled) {
    bubble.classList.remove('visible');
    return;
  }

  // Only show bubble on preview/timer screens
  const activeScreen = document.querySelector('.screen.active');
  const onWorkoutScreen = activeScreen && (activeScreen.id === 'preview' || activeScreen.id === 'timer');
  bubble.classList.toggle('visible', !!onWorkoutScreen);

  // Podcasts source: when external (Apple Podcasts app owns audio), iOS doesn't
  // expose the title/artist so we show a generic Podcasts label. When the
  // Music app itself is playing a podcast media item we get real metadata —
  // fall through to the normal rendering for that case.
  if (App.state.musicSource === 'podcasts' && (musicExternalAudio || !data.title)) {
    if (title) title.textContent = 'Apple Podcasts';
    if (artist) artist.textContent = 'Tap controls below';
    if (bubbleArt) bubbleArt.classList.remove('has-art');
    bubble.classList.toggle('playing', !!musicExternalAudio);
    return;
  }

  if (data.title) {
    if (title) title.textContent = data.title;
    if (artist) artist.textContent = data.artist || '';
    if (playBtn) playBtn.innerHTML = data.isPlaying
      ? '<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" stroke="none"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'
      : '<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
    bubble.classList.toggle('playing', !!data.isPlaying);
    // Album art caching — keep cached art if same track, only clear on track change
    if (data.artworkBase64) {
      cachedArtwork = data.artworkBase64;
      cachedArtworkTrack = data.title || '';
      if (bubbleArt) { bubbleArt.src = data.artworkBase64; bubbleArt.classList.add('has-art'); }
      if (expandedArt) expandedArt.src = data.artworkBase64;
    } else if (data.title && data.title !== cachedArtworkTrack) {
      // Track changed and no artwork — clear cache
      cachedArtwork = null;
      cachedArtworkTrack = '';
      if (bubbleArt) bubbleArt.classList.remove('has-art');
    } else if (cachedArtwork) {
      // Same track, no artwork in this update — keep cached
      if (bubbleArt) { bubbleArt.src = cachedArtwork; bubbleArt.classList.add('has-art'); }
      if (expandedArt) expandedArt.src = cachedArtwork;
    } else {
      if (bubbleArt) bubbleArt.classList.remove('has-art');
    }
    // Seek
    if (seekEl && data.duration > 0) {
      seekEl.max = Math.floor(data.duration);
      seekEl.value = Math.floor(data.playbackTime || 0);
    }
    if (elapsedEl) elapsedEl.textContent = formatMusicTime(data.playbackTime || 0);
    if (durationEl) durationEl.textContent = formatMusicTime(data.duration || 0);
  } else {
    if (title) title.textContent = 'Not Playing';
    if (artist) artist.textContent = 'Tap to play';
    if (playBtn) playBtn.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
    bubble.classList.remove('playing');
    if (bubbleArt) bubbleArt.classList.remove('has-art');
  }
}

function updateMusicPlayer(data) { updateMusicBar(data); }

function formatMusicTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return m + ':' + String(s).padStart(2, '0');
}

App.state.musicBubbleOpen = false;
function toggleMusicBubble() {
  App.state.musicBubbleOpen = !App.state.musicBubbleOpen;
  const expanded = document.getElementById('music-expanded');
  if (expanded) {
    if (App.state.musicBubbleOpen) {
      // Re-detect on open — user may have started Podcasts or switched apps.
      detectMusicSource().then(() => updateMusicBar(App.state.musicState || {}));
      expanded.classList.add('open');
    } else {
      expanded.classList.remove('open');
    }
  }
}


function seekMusic(val) {
  if (!musicAvailable) return;
  window.Capacitor.Plugins.MusicPlugin.seek({ time: parseFloat(val) });
}


function musicToggle() {
  if (!App.native.isNative()) return;
  const mp = window.Capacitor.Plugins.MusicPlugin;
  // External Podcasts app: we can't pause it from outside iOS — open the app.
  if (App.state.musicSource === 'podcasts' && musicExternalAudio) { musicOpenApp(); return; }
  if (!musicAvailable) {
    initMusic();
    return;
  }
  mp.getNowPlaying().then(s => s.isPlaying ? mp.pause() : mp.play());
}

// Left button = Previous (music) or Skip-back-10s (podcasts)
function musicLeft() {
  if (!App.native.isNative()) return;
  const mp = window.Capacitor.Plugins.MusicPlugin;
  if (App.state.musicSource === 'podcasts') {
    if (musicExternalAudio) { musicOpenApp(); return; }
    if (mp.skip) mp.skip({ seconds: -10 });
    return;
  }
  if (!musicAvailable) return;
  mp.previous();
}

// Right button = Next (music) or Skip-forward-10s (podcasts)
function musicRight() {
  if (!App.native.isNative()) return;
  const mp = window.Capacitor.Plugins.MusicPlugin;
  if (App.state.musicSource === 'podcasts') {
    if (musicExternalAudio) { musicOpenApp(); return; }
    if (mp.skip) mp.skip({ seconds: 10 });
    return;
  }
  if (!musicAvailable) return;
  mp.next();
}

function musicStartRadio() {
  if (!App.native.isNative()) return;
  window.Capacitor.Plugins.MusicPlugin.startRadio();
}

function musicOpenApp() {
  if (!App.native.isNative()) return;
  const mp = window.Capacitor.Plugins.MusicPlugin;
  if (App.state.musicSource === 'podcasts' && typeof mp.openPodcasts === 'function') {
    mp.openPodcasts();
  } else {
    mp.openAppleMusic();
  }
}

const ICON_PREV = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/></svg>';
const ICON_NEXT = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>';
// Skip-back / skip-forward 10s — circular arrow with "10" label
const ICON_SKIP_BACK = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><polyline points="3 4 3 9 8 9"/><text x="12" y="16" font-size="8" font-weight="700" fill="currentColor" stroke="none" text-anchor="middle">10</text></svg>';
const ICON_SKIP_FWD  = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><polyline points="21 4 21 9 16 9"/><text x="12" y="16" font-size="8" font-weight="700" fill="currentColor" stroke="none" text-anchor="middle">10</text></svg>';

function applyMusicSourceUI() {
  const openBtn = document.querySelector('.music-action-btn[aria-label="Open Apple Music"], .music-action-btn[aria-label="Open Apple Podcasts"]');
  const transport = document.getElementById('music-bubble-transport');
  const radioBtn = document.querySelector('.music-action-btn[aria-label="Radio"]');
  const leftBtn = document.getElementById('music-prev-btn');
  const rightBtn = document.getElementById('music-next-btn');
  if (App.state.musicSource === 'podcasts') {
    if (openBtn) {
      openBtn.setAttribute('aria-label', 'Open Apple Podcasts');
      if (openBtn.lastChild) openBtn.lastChild.textContent = ' Podcasts';
    }
    if (radioBtn) radioBtn.style.display = 'none';
    if (leftBtn) {
      leftBtn.innerHTML = ICON_SKIP_BACK;
      leftBtn.setAttribute('aria-label', 'Skip back 10 seconds');
    }
    if (rightBtn) {
      rightBtn.innerHTML = ICON_SKIP_FWD;
      rightBtn.setAttribute('aria-label', 'Skip forward 10 seconds');
    }
    if (transport) transport.classList.add('source-podcasts');
  } else {
    if (openBtn) {
      openBtn.setAttribute('aria-label', 'Open Apple Music');
      if (openBtn.lastChild) openBtn.lastChild.textContent = ' Apple Music';
    }
    if (radioBtn) radioBtn.style.display = '';
    if (leftBtn) {
      leftBtn.innerHTML = ICON_PREV;
      leftBtn.setAttribute('aria-label', 'Previous');
    }
    if (rightBtn) {
      rightBtn.innerHTML = ICON_NEXT;
      rightBtn.setAttribute('aria-label', 'Next');
    }
    if (transport) transport.classList.remove('source-podcasts');
  }
}

function showToast(msg) {
  let t = document.getElementById('app-toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'app-toast';
    t.className = 'app-toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('visible');
  clearTimeout(t._tid);
  t._tid = setTimeout(() => t.classList.remove('visible'), 3000);
}

function setVoiceEngine(engine) {
  if ((engine === 'siri' || engine === 'custom') && !Entitlement.isPro()) {
    Paywall.open('settings');
    return;
  }
  if (engine === 'siri' && !App.native.isNative()) {
    showToast('Premium voice is only available on iOS');
    return;
  }
  App.state.voiceEngine = engine;
  document.querySelectorAll('#voice-engine-pills .pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === engine);
  });
  App.state.customVoiceWarningShown = false;
  App.settings.saveAppSettings();
  // Speak a preview so user hears the difference
  var preview = engine === 'siri' ? 'Premium voice activated' : engine === 'custom' ? 'Custom voice activated' : 'Standard voice activated';
  App.speech.speak(preview);
}

function syncVoiceEngineUI() {
  document.querySelectorAll('#voice-engine-pills .pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === App.state.voiceEngine);
  });
  const lock = document.getElementById('voice-engine-lock');
  if (lock) lock.style.display = (typeof Entitlement !== 'undefined' && Entitlement.isPro()) ? 'none' : '';
}

function toggleMusicSetting() {
  App.state.musicEnabled = !App.state.musicEnabled;
  const btn = document.getElementById('set-music');
  if (btn) {
    btn.textContent = App.state.musicEnabled ? 'On' : 'Off';
    btn.classList.toggle('on', App.state.musicEnabled);
  }
  const bar = document.getElementById('music-bar');
  if (bar && !App.state.musicEnabled) { bar.classList.remove('visible'); document.documentElement.classList.remove('music-bar-visible'); }
  const bubble = document.getElementById('music-bubble');
  if (bubble && !App.state.musicEnabled) { bubble.classList.remove('visible'); }
  const expanded = document.getElementById('music-expanded');
  if (expanded && !App.state.musicEnabled) { expanded.classList.remove('open'); App.state.musicBubbleOpen = false; }
  if (App.state.musicEnabled && musicAvailable) {
    const mp = window.Capacitor.Plugins.MusicPlugin;
    mp.getNowPlaying().then(s => updateMusicBar(s));
  }
  App.settings.saveAppSettings();
}


App.music = {
  applyMusicSourceUI,
  initMusic,
  musicLeft,
  musicOpenApp,
  musicRight,
  musicStartRadio,
  musicToggle,
  seekMusic,
  setVoiceEngine,
  showToast,
  syncVoiceEngineUI,
  toggleMusicBubble,
  toggleMusicSetting
};
})();
