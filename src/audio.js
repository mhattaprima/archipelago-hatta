export const TRACKS = [
  { id: 'gala', title: 'Gala Bunga Matahari', artist: 'Sal Priadi · Piano', src: '/audio/gala-bunga-matahari.mp3' },
  { id: 'nadimu', title: 'Selalu Ada di Nadimu', artist: 'From JUMBO · Piano', src: '/audio/selalu-ada-di-nadimu.mp3' },
  { id: 'terbuang', title: 'Terbuang Dalam Waktu', artist: 'Barasuara · Piano', src: '/audio/terbuang-dalam-waktu.mp3' },
  { id: 'hati', title: 'Hati-Hati di Jalan', artist: 'Tulus · Piano', src: '/audio/hati-hati-di-jalan.mp3' },
];

export function createAudio() {
  const el = new Audio();
  el.preload = 'metadata';

  let idx = Math.random() < 0.5 ? 0 : 3;
  let volume = 0.25;
  let muted = false;
  let sfxEnabled = true;
  let shuffle = false;
  let userPaused = false;
  let unlocked = false;
  let playing = false;

  el.src = TRACKS[idx].src;
  el.volume = volume;
  el.autoplay = true;
  el.play().catch(() => {});

  const listeners = new Set();
  const emit = () => {
    const st = getState();
    listeners.forEach((fn) => fn(st));
  };

  function getState() {
    return {
      idx,
      track: TRACKS[idx],
      playing: !el.paused && !el.ended,
      volume,
      muted,
      sfxEnabled,
      shuffle,
      currentTime: Number.isFinite(el.currentTime) ? el.currentTime : 0,
      duration: Number.isFinite(el.duration) ? el.duration : 0,
    };
  }

  // Lazy Web Audio context for SFX + gentle ocean ambience
  let ctx = null;
  let sfxBus = null;
  let noiseBuf = null;
  let seaGain = null;
  let seaFilter = null;

  function ensureCtx() {
    if (!ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ctx = new Ctx();
      sfxBus = ctx.createGain();
      sfxBus.gain.value = muted || !sfxEnabled ? 0 : Math.max(0.25, volume);
      sfxBus.connect(ctx.destination);

      // 2-second filtered noise buffer shared by ambient ocean & wind SFX
      const len = ctx.sampleRate * 2;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.04 * w) / 1.04;
        data[i] = lastOut * 2.6;
      }

      // Gentle looping ocean wash
      const seaSrc = ctx.createBufferSource();
      seaSrc.buffer = noiseBuf;
      seaSrc.loop = true;
      seaFilter = ctx.createBiquadFilter();
      seaFilter.type = 'lowpass';
      seaFilter.frequency.value = 340;
      seaGain = ctx.createGain();
      seaGain.gain.value = 0.028;
      seaSrc.connect(seaFilter);
      seaFilter.connect(seaGain);
      seaGain.connect(sfxBus);
      seaSrc.start();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    syncMix();
    return ctx;
  }

  function syncMix() {
    el.muted = muted;
    el.volume = volume;
    if (sfxBus && ctx) {
      const g = muted || !sfxEnabled ? 0 : 0.35 + volume * 0.65;
      sfxBus.gain.setTargetAtTime(g, ctx.currentTime, 0.03);
    }
  }

  function loadAndPlay(autoPlay = true) {
    el.src = TRACKS[idx].src;
    el.load();
    if (autoPlay) {
      el.play()
        .then(() => {
          playing = true;
          emit();
        })
        .catch(() => {
          playing = false;
          emit();
        });
    } else {
      emit();
    }
  }

  el.addEventListener('ended', () => {
    next();
  });
  el.addEventListener('play', () => {
    playing = true;
    emit();
  });
  el.addEventListener('pause', () => {
    playing = false;
    emit();
  });
  el.addEventListener('loadedmetadata', emit);

  function unlock() {
    ensureCtx();
    if (!unlocked) {
      unlocked = true;
      if (!userPaused && el.paused) {
        el.play().catch(() => {});
      }
    }
  }

  function togglePlay() {
    ensureCtx();
    unlocked = true;
    if (el.paused) {
      userPaused = false;
      if (muted) {
        muted = false;
        syncMix();
      }
      el.play().catch(() => {});
    } else {
      userPaused = true;
      el.pause();
    }
    emit();
  }

  function next() {
    ensureCtx();
    if (shuffle && TRACKS.length > 1) {
      let n = idx;
      while (n === idx) n = Math.floor(Math.random() * TRACKS.length);
      idx = n;
    } else {
      idx = (idx + 1) % TRACKS.length;
    }
    userPaused = false;
    loadAndPlay(true);
  }

  function prev() {
    ensureCtx();
    if (el.currentTime > 3) {
      el.currentTime = 0;
      if (el.paused) {
        userPaused = false;
        el.play().catch(() => {});
      }
      emit();
      return;
    }
    idx = (idx - 1 + TRACKS.length) % TRACKS.length;
    userPaused = false;
    loadAndPlay(true);
  }

  function selectTrack(i) {
    if (i < 0 || i >= TRACKS.length) return;
    ensureCtx();
    idx = i;
    userPaused = false;
    if (muted) {
      muted = false;
      syncMix();
    }
    loadAndPlay(true);
  }

  function playTrackAtVolume(i, targetVol) {
    if (i < 0 || i >= TRACKS.length) return;
    ensureCtx();
    volume = Math.max(0, Math.min(1, targetVol));
    userPaused = false;
    muted = false;
    syncMix();
    if (idx === i && !el.paused && !el.ended) {
      emit();
      return;
    }
    idx = i;
    emit();
    loadAndPlay(true);
  }

  function seek(frac) {
    if (!Number.isFinite(el.duration) || el.duration <= 0) return;
    el.currentTime = Math.max(0, Math.min(1, frac)) * el.duration;
    emit();
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    if (volume > 0 && muted) muted = false;
    syncMix();
    emit();
  }

  function toggleMute() {
    muted = !muted;
    syncMix();
    emit();
  }

  function toggleShuffle() {
    shuffle = !shuffle;
    emit();
  }

  function toggleSfx() {
    sfxEnabled = !sfxEnabled;
    if (sfxEnabled) ensureCtx();
    syncMix();
    emit();
  }

  // ---- Procedural Sound Effects ----
  function canSfx() {
    if (muted || !sfxEnabled) return false;
    return !!ensureCtx();
  }

  function playClick() {
    if (!canSfx()) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(760, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.04);
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      osc.connect(g);
      g.connect(sfxBus);
      osc.start(t);
      osc.stop(t + 0.05);
    } catch { /* ignore */ }
  }

  function playDrop(vol = 0.6) {
    if (!canSfx()) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(780, t + 0.075);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.09 * Math.min(1.2, vol), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(g);
      g.connect(sfxBus);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch { /* ignore */ }
  }

  function playSail(turbo = false) {
    if (!canSfx() || !noiseBuf) return;
    try {
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = turbo ? 1.8 : 1.1;
      bp.frequency.setValueAtTime(turbo ? 380 : 280, t);
      bp.frequency.exponentialRampToValueAtTime(turbo ? 1200 : 720, t + (turbo ? 0.35 : 0.25));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(turbo ? 0.14 : 0.08, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (turbo ? 0.52 : 0.38));
      src.connect(bp);
      bp.connect(g);
      g.connect(sfxBus);
      src.start(t);
      src.stop(t + 0.55);
    } catch { /* ignore */ }
  }

  function playTheme(isNight) {
    if (!canSfx()) return;
    try {
      const notes = isNight ? [783.99, 587.33] : [523.25, 783.99];
      notes.forEach((f, i) => {
        const t = ctx.currentTime + i * 0.09;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.06, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
        osc.connect(g);
        g.connect(sfxBus);
        osc.start(t);
        osc.stop(t + 0.4);
      });
    } catch { /* ignore */ }
  }

  function playArrive() {
    if (!canSfx()) return;
    try {
      const t = ctx.currentTime;
      [659.25, 987.77].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + i * 0.07);
        g.gain.linearRampToValueAtTime(0.065, t + i * 0.07 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.65);
        osc.connect(g);
        g.connect(sfxBus);
        osc.start(t + i * 0.07);
        osc.stop(t + i * 0.07 + 0.68);
      });
    } catch { /* ignore */ }
  }

  function playGust() {
    if (!canSfx() || !noiseBuf) return;
    try {
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(260, t);
      bp.frequency.exponentialRampToValueAtTime(920, t + 0.55);
      bp.frequency.exponentialRampToValueAtTime(300, t + 1.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);
      src.connect(bp);
      bp.connect(g);
      g.connect(sfxBus);
      src.start(t);
      src.stop(t + 1.5);
    } catch { /* ignore */ }
  }

  function playDragon() {
    if (!canSfx()) return;
    try {
      const t = ctx.currentTime;
      [130.81, 196.0, 261.63].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.94, t + 1.6);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(i === 0 ? 0.12 : 0.055, t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.75);
        osc.connect(g);
        g.connect(sfxBus);
        osc.start(t);
        osc.stop(t + 1.8);
      });
    } catch { /* ignore */ }
  }

  function playRimSfx(_kind, vol = 0.5) {
    playDrop(vol);
  }

  let seaPhase = 0;
  function tick(dt, waveAmp = 1.0, boatSpeed = 0) {
    if (!seaGain || !seaFilter || !ctx) return;
    seaPhase += dt * 0.65;
    const swell = 0.5 + 0.5 * Math.sin(seaPhase);
    const spdK = Math.min(1, Math.abs(boatSpeed) / 18);
    const targetGain = (0.02 + 0.025 * swell + 0.032 * spdK) * Math.min(1.6, waveAmp);
    const targetFreq = 260 + 180 * swell + 420 * spdK;
    seaGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.12);
    seaFilter.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.12);
  }

  return {
    unlock,
    togglePlay,
    next,
    prev,
    selectTrack,
    playTrackAtVolume,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    toggleSfx,
    isSfxEnabled: () => sfxEnabled && !muted,
    getState,
    subscribe(fn) {
      listeners.add(fn);
      fn(getState());
      return () => listeners.delete(fn);
    },
    tick,
    playClick,
    playDrop,
    playSail,
    playTheme,
    playArrive,
    playGust,
    playDragon,
    playRimSfx,
  };
}
