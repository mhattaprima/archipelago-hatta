import { t, applyDomTranslations } from './i18n.js';

const MORSE_MAP = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.',
  G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..',
  M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.',
  S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-',
  5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
};

const ATELIER_PRESETS = {
  classic: { labelKey: 'tool.atl.classic', filter: '', sun: 0, amp: 1.0, spin: 1.0 },
  golden: { labelKey: 'tool.atl.golden', filter: 'sepia(.22) saturate(1.22) brightness(1.04)', sun: 68, amp: 0.8, spin: 1.25 },
  matcha: { labelKey: 'tool.atl.matcha', filter: 'hue-rotate(-14deg) saturate(1.12) contrast(1.03)', sun: 145, amp: 1.15, spin: 1.8 },
  sepia: { labelKey: 'tool.atl.sepia', filter: 'sepia(.48) contrast(1.08) brightness(.97)', sun: 235, amp: 0.65, spin: 0.7 },
};

const CINEMA_FILTERS = {
  orig: { labelKey: 'tool.cin.orig', filter: '' },
  warm: { labelKey: 'tool.cin.warm', filter: 'sepia(.24) saturate(1.25) contrast(1.05)' },
  blue: { labelKey: 'tool.cin.blue', filter: 'hue-rotate(15deg) saturate(1.3) contrast(1.1)' },
  noir: { labelKey: 'tool.cin.noir', filter: 'grayscale(.55) contrast(1.18) brightness(.94)' },
};

function encodeMorseTimeline(text) {
  const clean = (text || 'SOS').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim() || 'SOS';
  const events = [];
  const words = clean.split(/\s+/);
  const tokens = [];

  words.forEach((word, wi) => {
    for (let ci = 0; ci < word.length; ci++) {
      const code = MORSE_MAP[word[ci]];
      if (!code) continue;
      tokens.push(code);
      for (let si = 0; si < code.length; si++) {
        const ch = code[si];
        events.push({ on: 1, dur: ch === '-' ? 0.42 : 0.14, sym: ch, tokIdx: tokens.length - 1 });
        if (si < code.length - 1) events.push({ on: 0, dur: 0.14, sym: '', tokIdx: tokens.length - 1 });
      }
      if (ci < word.length - 1) events.push({ on: 0, dur: 0.42, sym: ' ', tokIdx: tokens.length - 1 });
    }
    if (wi < words.length - 1) {
      tokens.push('/');
      events.push({ on: 0, dur: 0.98, sym: ' / ', tokIdx: tokens.length - 1 });
    }
  });
  events.push({ on: 0, dur: 1.2, sym: '', tokIdx: -1 });
  return { events, tokens };
}

export function createTools({
  canvas,
  renderer,
  scene,
  camera,
  U,
  places,
  life,
  phenomena,
  audio,
  getHeroModels,
  setTimeOverride,
  getNightP,
  onFollowDragon,
  flyToIsland,
  getNearestLocation,
  setLightAz,
  getLightAz,
  triggerWindGust,
  startSurpriseScene,
}) {
  const bodyEl = document.getElementById('insBody');
  const photoBarsEl = document.getElementById('photoBars');
  const shutterFlashEl = document.getElementById('shutterFlash');
  const btnCleanShoot = document.getElementById('btnCleanShoot');
  const btnShowUI = document.getElementById('btnShowUI');

  let activeIsle = -1;
  let lastTime = 0;
  let gustActive = false;
  let followingDragon = false;

  // Morse Signal runtime state
  let morseRunning = false;
  let morseAudioOn = false;
  let morseEvents = [];
  let morseTokens = [];
  let morseIdx = 0;
  let morseTimer = 0;
  let audioCtx = null;
  let oscNode = null;
  let gainNode = null;

  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
      oscNode = audioCtx.createOscillator();
      gainNode = audioCtx.createGain();
      oscNode.type = 'sine';
      oscNode.frequency.value = 540;
      gainNode.gain.value = 0;
      oscNode.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscNode.start();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return gainNode;
  }

  function setAudioBeep(on) {
    if (!gainNode || !audioCtx) return;
    const allowed = audio?.isSfxEnabled ? audio.isSfxEnabled() : true;
    gainNode.gain.setTargetAtTime(on && morseAudioOn && allowed ? 0.055 : 0, audioCtx.currentTime, 0.012);
  }

  function stopMorse(restore = true) {
    morseRunning = false;
    setAudioBeep(false);
    if (restore) {
      places.setBeaconMorse?.(-1);
      getHeroModels?.()?.setBeaconGlow?.(-1);
    }
    const btn = document.getElementById('morseToggle');
    if (btn) {
      btn.textContent = t('tool.bcn.start');
      btn.classList.remove('active');
    }
  }

  function applyCleanPhoto(on) {
    document.body.classList.toggle('clean-photo', on);
    if (btnShowUI) btnShowUI.hidden = !on;
    if (btnCleanShoot) btnCleanShoot.hidden = !(on && activeIsle === 2);
    document.getElementById('cinemaHideUI')?.classList.toggle('active', on);
    document.getElementById('drgHideUI')?.classList.toggle('active', on);
  }

  function resetVisualFilters() {
    canvas.style.filter = '';
    if (photoBarsEl) photoBarsEl.dataset.ratio = 'full';
    applyCleanPhoto(false);
  }

  function playShutterClick() {
    if (audio?.isSfxEnabled && !audio.isSfxEnabled()) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const len = Math.floor(audioCtx.sampleRate * 0.045);
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800;
      const g = audioCtx.createGain();
      g.gain.value = 0.28;
      src.connect(bp);
      bp.connect(g);
      g.connect(audioCtx.destination);
      src.start();
    } catch { /* ignore */ }
  }

  function takeShot() {
    playShutterClick();
    if (shutterFlashEl) {
      shutterFlashEl.classList.add('flash');
      requestAnimationFrame(() => {
        setTimeout(() => shutterFlashEl.classList.remove('flash'), 40);
      });
    }

    renderer.render(scene, camera);
    const w = canvas.width;
    const h = canvas.height;
    const ratio = photoBarsEl?.dataset.ratio || 'full';
    let cropY = 0;
    let srcH = h;
    if (ratio === '16:9') {
      const targetH = Math.min(h, Math.round((w * 9) / 16));
      cropY = Math.round((h - targetH) / 2);
      srcH = targetH;
    } else if (ratio === '4:3') {
      const targetH = Math.min(h, Math.round((w * 3) / 4));
      cropY = Math.round((h - targetH) / 2);
      srcH = targetH;
    }

    const pad = Math.round(Math.min(w, srcH) * 0.045);
    const footer = Math.round(Math.min(w, srcH) * 0.11);
    const out = document.createElement('canvas');
    out.width = w + pad * 2;
    out.height = srcH + pad * 2 + footer;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#F4F5F6';
    ctx.fillRect(0, 0, out.width, out.height);

    ctx.save();
    ctx.filter = canvas.style.filter || 'none';
    ctx.drawImage(canvas, 0, cropY, w, srcH, pad, pad, w, srcH);
    ctx.restore();

    ctx.strokeStyle = '#14204F';
    ctx.lineWidth = Math.max(2, Math.round(w * 0.002));
    ctx.strokeRect(pad, pad, w, srcH);

    const loc = getNearestLocation?.() || { name: 'Archipelago Chart', slug: 'map', coord: '34°18′N 118°04′E' };
    ctx.fillStyle = '#14204F';
    ctx.font = `700 ${Math.max(16, Math.round(footer * 0.36))}px sans-serif`;
    ctx.fillText(`archipelago.hatta · ${loc.name}`, pad, pad + srcH + Math.round(footer * 0.52));

    ctx.fillStyle = '#E0582B';
    ctx.font = `600 ${Math.max(13, Math.round(footer * 0.25))}px monospace`;
    ctx.fillText(`${loc.coord} · ${t('tool.cin.stamp')}`, pad, pad + srcH + Math.round(footer * 0.84));

    const a = document.createElement('a');
    a.download = `archipelago-hatta-${loc.slug}.png`;
    a.href = out.toDataURL('image/png');
    a.click();
  }

  function playChime() {
    if (audio?.isSfxEnabled && !audio.isSfxEnabled()) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        const t0 = audioCtx.currentTime + i * 0.14;
        osc.type = 'sine';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.045, t0 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.72);
      });
    } catch { /* ignore */ }
  }

  function renderAtelierTool() {
    let curPreset = 'classic';
    let spinVal = 1.0;
    let sunVal = getLightAz ? getLightAz() : 0;
    bodyEl.innerHTML = `
      <div>
        <p class="ins-sec-label" data-i18n="tool.atl.sec">${t('tool.atl.sec')}</p>
        <div class="ins-chips" id="atlPresets">
          ${Object.entries(ATELIER_PRESETS)
            .map(([k, v]) => `<button type="button" class="ins-chip${k === curPreset ? ' active' : ''}" data-preset="${k}" data-i18n="${v.labelKey}">${t(v.labelKey)}</button>`)
            .join('')}
        </div>
      </div>
      <div>
        <div class="ins-row"><span data-i18n="tool.atl.spin">${t('tool.atl.spin')}</span><span class="val" id="atlSpinV">1.0×</span></div>
        <input class="ins-range" id="atlSpin" type="range" min="0.2" max="3.5" step="0.1" value="1">
      </div>
      <div>
        <div class="ins-row"><span data-i18n="tool.atl.sun">${t('tool.atl.sun')}</span><span class="val" id="atlSunV">${sunVal}°</span></div>
        <input class="ins-range" id="atlSun" type="range" min="0" max="360" step="2" value="${sunVal}">
      </div>
      <div>
        <div class="ins-row"><span data-i18n="tool.atl.amp">${t('tool.atl.amp')}</span><span class="val" id="atlAmpV">${U.uAmp.value.toFixed(2)}</span></div>
        <input class="ins-range" id="atlAmp" type="range" min="0.2" max="1.8" step="0.05" value="${U.uAmp.value}">
      </div>
      <div class="ins-chips">
        <button type="button" class="ins-primary" id="atlGust">${gustActive ? t('tool.atl.gustOn') : t('tool.atl.gust')}</button>
        <button type="button" class="ins-chip" id="atlReset" data-i18n="tool.atl.reset">${t('tool.atl.reset')}</button>
      </div>
    `;

    const spinIn = document.getElementById('atlSpin');
    const sunIn = document.getElementById('atlSun');
    const ampIn = document.getElementById('atlAmp');
    const gustBtn = document.getElementById('atlGust');
    let gustUiTimer = null;

    const syncLabels = () => {
      document.getElementById('atlSpinV').textContent = `${spinVal.toFixed(1)}×`;
      document.getElementById('atlSunV').textContent = `${Math.round(sunVal)}°`;
      document.getElementById('atlAmpV').textContent = U.uAmp.value.toFixed(2);
    };

    document.getElementById('atlPresets').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-preset]');
      if (!btn) return;
      curPreset = btn.dataset.preset;
      const p = ATELIER_PRESETS[curPreset];
      canvas.style.filter = p.filter;
      sunVal = p.sun;
      setLightAz?.(sunVal);
      U.uAmp.value = p.amp;
      spinVal = p.spin;
      sunIn.value = sunVal;
      ampIn.value = p.amp;
      spinIn.value = p.spin;
      getHeroModels?.()?.setWindmillSpeed?.(spinVal);
      syncLabels();
      bodyEl.querySelectorAll('#atlPresets .ins-chip').forEach((b) => b.classList.toggle('active', b === btn));
    });

    spinIn.addEventListener('input', () => {
      spinVal = Number(spinIn.value);
      getHeroModels?.()?.setWindmillSpeed?.(spinVal);
      syncLabels();
    });
    sunIn.addEventListener('input', () => {
      sunVal = Number(sunIn.value);
      setLightAz?.(sunVal);
      syncLabels();
    });
    ampIn.addEventListener('input', () => {
      U.uAmp.value = Number(ampIn.value);
      syncLabels();
    });
    gustBtn.addEventListener('click', () => {
      gustActive = true;
      triggerWindGust?.(spinVal);
      gustBtn.textContent = t('tool.atl.gustOn');
      gustBtn.classList.add('active');
      clearTimeout(gustUiTimer);
      gustUiTimer = setTimeout(() => {
        gustActive = false;
        const el = document.getElementById('atlGust');
        if (el) {
          el.textContent = t('tool.atl.gust');
          el.classList.remove('active');
        }
      }, 4500);
    });
    document.getElementById('atlReset').addEventListener('click', () => {
      const def = ATELIER_PRESETS.classic;
      canvas.style.filter = def.filter;
      sunVal = 0;
      setLightAz?.(0);
      U.uAmp.value = def.amp;
      spinVal = 1.0;
      sunIn.value = 0;
      ampIn.value = def.amp;
      spinIn.value = 1.0;
      getHeroModels?.()?.setWindmillSpeed?.(1);
      syncLabels();
      bodyEl.querySelectorAll('#atlPresets .ins-chip').forEach((b) => b.classList.toggle('active', b.dataset.preset === 'classic'));
    });
  }

  function renderMorseStrip(tokIdx = -1) {
    const box = document.getElementById('morseStrip');
    if (!box) return;
    box.innerHTML = morseTokens
      .map((tk, i) => (i === tokIdx ? `<span class="on">${tk}</span>` : `<span>${tk}</span>`))
      .join(' ');
  }

  function renderBeaconTool() {
    bodyEl.innerHTML = `
      <div>
        <p class="ins-sec-label" data-i18n="tool.bcn.sec">${t('tool.bcn.sec')}</p>
        <input class="ins-input" id="morseText" type="text" maxlength="24" value="SOS" data-i18n-placeholder="tool.bcn.ph" placeholder="${t('tool.bcn.ph')}">
      </div>
      <div class="ins-chips" id="morseQuick">
        <button type="button" class="ins-chip" data-msg="SOS">SOS</button>
        <button type="button" class="ins-chip" data-msg="AHOY">AHOY</button>
        <button type="button" class="ins-chip" data-msg="HELLO">HELLO</button>
      </div>
      <div class="ins-morse" id="morseStrip">... --- ...</div>
      <div class="ins-row">
        <button type="button" class="ins-primary" id="morseToggle">${t('tool.bcn.start')}</button>
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12.5px">
          <input type="checkbox" id="morseAudio"> <span data-i18n="tool.bcn.audio">${t('tool.bcn.audio')}</span>
        </label>
      </div>
    `;

    const input = document.getElementById('morseText');
    const toggleBtn = document.getElementById('morseToggle');
    const audioChk = document.getElementById('morseAudio');

    const loadMessage = () => {
      const enc = encodeMorseTimeline(input.value);
      morseEvents = enc.events;
      morseTokens = enc.tokens;
      morseIdx = 0;
      morseTimer = 0;
      renderMorseStrip(-1);
    };
    loadMessage();

    input.addEventListener('input', () => {
      loadMessage();
      if (morseRunning) stopMorse(true);
    });
    document.getElementById('morseQuick').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-msg]');
      if (!btn) return;
      input.value = btn.dataset.msg;
      loadMessage();
      if (!morseRunning) toggleBtn.click();
    });
    audioChk.addEventListener('change', () => {
      morseAudioOn = audioChk.checked;
      if (morseAudioOn) ensureAudio();
      else setAudioBeep(false);
    });
    toggleBtn.addEventListener('click', () => {
      if (morseRunning) {
        stopMorse(true);
        renderMorseStrip(-1);
      } else {
        loadMessage();
        if (morseAudioOn) ensureAudio();
        morseRunning = true;
        toggleBtn.textContent = t('tool.bcn.stop');
        toggleBtn.classList.add('active');
        const first = morseEvents[0];
        if (first) {
          places.setBeaconMorse?.(first.on);
          getHeroModels?.()?.setBeaconGlow?.(first.on);
          setAudioBeep(first.on > 0);
          renderMorseStrip(first.tokIdx);
        }
      }
    });
  }

  function renderCinemaTool() {
    bodyEl.innerHTML = `
      <div>
        <p class="ins-sec-label" data-i18n="tool.cin.fly">${t('tool.cin.fly')}</p>
        <div class="ins-chips" id="cinJump">
          <button type="button" class="ins-chip" data-fly="0">Atelier</button>
          <button type="button" class="ins-chip" data-fly="1">Beacon</button>
          <button type="button" class="ins-chip active" data-fly="2">Cinema</button>
          <button type="button" class="ins-chip" data-fly="3">Frost</button>
          <button type="button" class="ins-chip" data-fly="4">Volcano</button>
          <button type="button" class="ins-chip" data-fly="-1" data-i18n="tool.cin.skyMap">${t('tool.cin.skyMap')}</button>
        </div>
      </div>
      <div>
        <p class="ins-sec-label" data-i18n="tool.cin.filter">${t('tool.cin.filter')}</p>
        <div class="ins-chips" id="cinFilters">
          ${Object.entries(CINEMA_FILTERS)
            .map(([k, v]) => `<button type="button" class="ins-chip${k === 'orig' ? ' active' : ''}" data-flt="${k}" data-i18n="${v.labelKey}">${t(v.labelKey)}</button>`)
            .join('')}
        </div>
      </div>
      <div>
        <p class="ins-sec-label" data-i18n="tool.cin.frame">${t('tool.cin.frame')}</p>
        <div class="ins-chips" id="cinAspect">
          <button type="button" class="ins-chip active" data-ratio="full" data-i18n="tool.cin.full">${t('tool.cin.full')}</button>
          <button type="button" class="ins-chip" data-ratio="16:9">16:9</button>
          <button type="button" class="ins-chip" data-ratio="4:3">4:3</button>
        </div>
      </div>
      <div class="ins-chips">
        <button type="button" class="ins-chip" id="cinemaHideUI" data-i18n="tool.cin.hideUI">${t('tool.cin.hideUI')}</button>
        <button type="button" class="ins-primary" id="cinemaSnap" style="gap:7px">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 7h3l2-2h6l2 2h3v12H4z"/><circle cx="12" cy="13" r="3.5"/></svg>
          <span data-i18n="ui.shoot">${t('ui.shoot')}</span>
        </button>
      </div>
    `;

    document.getElementById('cinJump').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-fly]');
      if (!btn) return;
      flyToIsland?.(Number(btn.dataset.fly));
      bodyEl.querySelectorAll('#cinJump .ins-chip').forEach((b) => b.classList.toggle('active', b === btn));
    });
    document.getElementById('cinFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-flt]');
      if (!btn) return;
      canvas.style.filter = CINEMA_FILTERS[btn.dataset.flt].filter;
      bodyEl.querySelectorAll('#cinFilters .ins-chip').forEach((b) => b.classList.toggle('active', b === btn));
    });
    document.getElementById('cinAspect').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ratio]');
      if (!btn) return;
      if (photoBarsEl) photoBarsEl.dataset.ratio = btn.dataset.ratio;
      bodyEl.querySelectorAll('#cinAspect .ins-chip').forEach((b) => b.classList.toggle('active', b === btn));
    });
    document.getElementById('cinemaHideUI').addEventListener('click', () => {
      applyCleanPhoto(!document.body.classList.contains('clean-photo'));
    });
    document.getElementById('cinemaSnap').addEventListener('click', takeShot);
  }

  function syncSurpriseBtn() {
    const btn = document.getElementById('obsSurprise');
    if (!btn || !phenomena) return;
    const active = phenomena.isSurprise();
    const isNight = getNightP() >= 0.5;
    btn.classList.toggle('active', active);
    btn.textContent = active ? (isNight ? t('tool.obs.auroraHide') : t('tool.obs.rainbowHide')) : t('tool.obs.surprise');
  }

  function renderObservatoryTool() {
    const curT = getNightP();
    bodyEl.innerHTML = `
      <div>
        <div class="ins-row"><span data-i18n="tool.obs.time">${t('tool.obs.time')}</span><span class="val" id="obsTimeV">${curT.toFixed(2)}</span></div>
        <input class="ins-range" id="obsTime" type="range" min="0" max="1" step="0.01" value="${curT}">
      </div>
      <div>
        <div class="ins-row"><span data-i18n="tool.obs.amp">${t('tool.obs.amp')}</span><span class="val" id="obsAmpV">${U.uAmp.value.toFixed(2)}</span></div>
        <input class="ins-range" id="obsAmp" type="range" min="0.15" max="2.2" step="0.05" value="${U.uAmp.value}">
      </div>
      <div class="ins-chips">
        <button type="button" class="ins-primary" id="obsSurprise">${t('tool.obs.surprise')}</button>
        <button type="button" class="ins-chip${U.uMist.value > 0.5 ? ' active' : ''}" id="obsMist" data-i18n="tool.obs.mist">${t('tool.obs.mist')}</button>
        <button type="button" class="ins-chip" id="obsReset" data-i18n="tool.obs.reset">${t('tool.obs.reset')}</button>
      </div>
    `;

    const timeIn = document.getElementById('obsTime');
    const ampIn = document.getElementById('obsAmp');
    const surpriseBtn = document.getElementById('obsSurprise');
    const mistBtn = document.getElementById('obsMist');
    syncSurpriseBtn();

    timeIn.addEventListener('input', () => {
      const v = Number(timeIn.value);
      setTimeOverride(v);
      document.getElementById('obsTimeV').textContent = v.toFixed(2);
      syncSurpriseBtn();
    });
    ampIn.addEventListener('input', () => {
      U.uAmp.value = Number(ampIn.value);
      document.getElementById('obsAmpV').textContent = U.uAmp.value.toFixed(2);
    });
    surpriseBtn.addEventListener('click', () => {
      if (!phenomena) return;
      if (!phenomena.isSurprise()) {
        playChime();
        startSurpriseScene?.(getNightP() >= 0.5);
      } else {
        phenomena.setSurprise(false);
      }
      syncSurpriseBtn();
    });
    mistBtn.addEventListener('click', () => {
      const next = U.uMist.value > 0.5 ? 0 : 1;
      U.uMist.value = next;
      mistBtn.classList.toggle('active', next === 1);
    });
    document.getElementById('obsReset').addEventListener('click', () => {
      setTimeOverride(null);
      U.uAmp.value = 1.0;
      U.uMist.value = 0;
      ampIn.value = 1.0;
      mistBtn.classList.remove('active');
      phenomena?.setSurprise?.(false);
      syncSurpriseBtn();
      document.getElementById('obsAmpV').textContent = '1.00';
      document.getElementById('obsTimeV').textContent = getNightP().toFixed(2);
      timeIn.value = getNightP();
    });
  }

  function renderVolcanoTool() {
    followingDragon = false;
    bodyEl.innerHTML = `
      <div class="ins-status"><i class="ins-dot" id="drgDot"></i><span id="drgLabel">${t('tool.vol.perched')}</span></div>
      <div class="ins-chips">
        <button type="button" class="ins-primary" id="drgSummon" data-i18n="tool.vol.summon">${t('tool.vol.summon')}</button>
        <button type="button" class="ins-chip" id="drgFollow">${t('tool.vol.follow')}</button>
        <button type="button" class="ins-chip" id="drgHideUI" data-i18n="tool.cin.hideUI" hidden>${t('tool.cin.hideUI')}</button>
      </div>
      <p class="ins-hint" style="margin:0;border:0;padding:0" data-i18n="tool.vol.hint">${t('tool.vol.hint')}</p>
    `;

    document.getElementById('drgSummon').addEventListener('click', () => {
      life.summonDragon?.(lastTime);
      audio?.playDragon?.();
    });
    const followBtn = document.getElementById('drgFollow');
    const hideBtn = document.getElementById('drgHideUI');
    followBtn.addEventListener('click', () => {
      followingDragon = !followingDragon;
      followBtn.classList.toggle('active', followingDragon);
      followBtn.textContent = followingDragon ? t('tool.vol.following') : t('tool.vol.follow');
      if (hideBtn) hideBtn.hidden = !followingDragon;
      if (!followingDragon) applyCleanPhoto(false);
      onFollowDragon?.(followingDragon);
    });
    hideBtn.addEventListener('click', () => {
      applyCleanPhoto(!document.body.classList.contains('clean-photo'));
    });
  }

  function syncVolcanoDynamic() {
    const followBtn = document.getElementById('drgFollow');
    if (followBtn) followBtn.textContent = followingDragon ? t('tool.vol.following') : t('tool.vol.follow');
    if (life.getDragonPose) {
      const { flying } = life.getDragonPose();
      const dot = document.getElementById('drgDot');
      const lbl = document.getElementById('drgLabel');
      if (dot) dot.classList.toggle('fly', flying);
      if (lbl) lbl.textContent = flying ? t('tool.vol.soaring') : t('tool.vol.perched');
    }
  }

  function open(isleIdx) {
    stopMorse(true);
    resetVisualFilters();
    gustActive = false;
    followingDragon = false;
    onFollowDragon?.(false);
    activeIsle = isleIdx;
    if (!bodyEl) return;

    if (isleIdx === 0) renderAtelierTool();
    else if (isleIdx === 1) renderBeaconTool();
    else if (isleIdx === 2) renderCinemaTool();
    else if (isleIdx === 3) renderObservatoryTool();
    else if (isleIdx === 4) renderVolcanoTool();
  }

  function close() {
    stopMorse(true);
    resetVisualFilters();
    gustActive = false;
    followingDragon = false;
    onFollowDragon?.(false);
    activeIsle = -1;
    if (bodyEl) bodyEl.innerHTML = '';
  }

  function refreshLang() {
    if (!bodyEl || activeIsle < 0) return;
    applyDomTranslations(bodyEl);
    if (activeIsle === 0) {
      const gustBtn = document.getElementById('atlGust');
      if (gustBtn) gustBtn.textContent = gustActive ? t('tool.atl.gustOn') : t('tool.atl.gust');
    } else if (activeIsle === 1) {
      const toggleBtn = document.getElementById('morseToggle');
      if (toggleBtn) toggleBtn.textContent = morseRunning ? t('tool.bcn.stop') : t('tool.bcn.start');
    } else if (activeIsle === 3) {
      syncSurpriseBtn();
    } else if (activeIsle === 4) {
      syncVolcanoDynamic();
    }
  }

  function tick(dt, uTime) {
    lastTime = uTime;
    if (activeIsle === 1 && morseRunning && morseEvents.length) {
      morseTimer += dt;
      const ev = morseEvents[morseIdx];
      if (morseTimer >= ev.dur) {
        morseTimer = 0;
        morseIdx = (morseIdx + 1) % morseEvents.length;
        const next = morseEvents[morseIdx];
        places.setBeaconMorse?.(next.on);
        getHeroModels?.()?.setBeaconGlow?.(next.on);
        setAudioBeep(next.on > 0);
        renderMorseStrip(next.tokIdx);
      }
    }
    if (activeIsle === 3) {
      syncSurpriseBtn();
    }
    if (activeIsle === 4) {
      syncVolcanoDynamic();
    }
  }

  if (btnShowUI) {
    btnShowUI.addEventListener('click', () => applyCleanPhoto(false));
  }
  if (btnCleanShoot) {
    btnCleanShoot.addEventListener('click', takeShot);
  }

  return { open, close, tick, refreshLang };
}
