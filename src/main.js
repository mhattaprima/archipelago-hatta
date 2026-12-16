import * as THREE from 'three';
import { ISLANDS, RING, LAND_BOX } from './works.js';
import { makeIsland, islandLayers, islandField } from './geo.js';
import { U, PAL } from './shared.js';
import { createSea, shelterCPU } from './sea.js';
import { buildWorld, bakeLand, bakeSeasons, bakeOpenSea, LAND } from './islands.js';
import { buildPlaces } from './places.js';
import { createBoat, STERN_OFFSET } from './boat.js';
import { createCourse } from './course.js';
import { createHorizon, SKY_PALETTES } from './horizon.js';
import { createRim } from './rim.js';
import { createSky } from './sky.js';
import { createSeaProps } from './sea-props.js';
import { createLife } from './life.js';
import { loadHeroModels } from './models.js';
import { makeNav } from './nav.js';
import { createTools } from './tools.js';
import { createPhenomena } from './phenomena.js';
import { createAudio, TRACKS } from './audio.js';
import { t, toggleLang, applyDomTranslations, subscribeLang } from './i18n.js';

THREE.ColorManagement.enabled = false;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const deg = (d) => (d * Math.PI) / 180;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const COARSE = matchMedia('(pointer: coarse)').matches;

const canvas = $('#sea');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setClearColor(PAL.paper, 1);

const DPR_CAP = 2;
const PX_BUDGET = COARSE ? 1.8e6 : 2.2e6;
let dpr = Math.max(COARSE ? 0.85 : 1, Math.min(Math.min(window.devicePixelRatio || 1, DPR_CAP), Math.floor(Math.sqrt(PX_BUDGET / (innerWidth * innerHeight)) * 4) / 4));
renderer.setPixelRatio(dpr);
U.uLineScale.value = dpr;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.5, 1600);

// 1. Generate island terrain & bake textures
const islands = ISLANDS.map((w) => makeIsland(w));
const entries = islands.map((I) => ({ I, data: islandLayers(I, 0.42) }));
const world = buildWorld(entries);
scene.add(world.group);

const places = buildPlaces(entries);
scene.add(places.mesh);
scene.add(places.beamMesh);

const land = bakeLand(islands, LAND_BOX.x0, LAND_BOX.z0, LAND_BOX.size, 256);
U.uLand.value = land.tex;
U.uLandBox.value.copy(land.box);

U.uSeason.value = bakeSeasons(islands, LAND_BOX.x0, LAND_BOX.z0, LAND_BOX.size, 64);
U.uOpen.value = bakeOpenSea(islands, LAND_BOX.x0, LAND_BOX.z0, LAND_BOX.size, 128);
U.uOpenBox.value.set(LAND_BOX.x0, LAND_BOX.z0, 1 / LAND_BOX.size, 1 / LAND_BOX.size);

// 2. Ocean, boat, course, horizon, sky, nav
const sea = createSea({ phone: COARSE });
scene.add(sea.mesh);

const boat = createBoat();
boat.eye = camera.position;
scene.add(boat.root);

const course = createCourse(scene, (x, z) => shelterCPU(land.sample(x, z)));
const horizon = createHorizon(scene, { phone: COARSE });
const sky = createSky({ phone: COARSE });
scene.add(sky.group);

const phenomena = createPhenomena();
scene.add(phenomena.group);

const seaProps = createSeaProps({ land, sea });
scene.add(seaProps.group);

const life = createLife({ islands, entries, land, sea, pagodaPerch: places.pagodaPerch, anchors: places.anchors });
scene.add(life.group);

let heroModels = null;
const heroModelsReady = loadHeroModels(places.heroMeta)
  .then((models) => {
    heroModels = models;
    scene.add(models.group);
    if (models.heroBoatScene) boat.setHullModel(models.heroBoatScene);
    life.setDragonHead(models.dragonHeadScene);
  })
  .catch((err) => {
    console.warn('Hero models failed:', err);
  });

const nav = makeNav(land.sample, 0, RING.cz, 110);
const audio = createAudio();

function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// 3. Day / Night celestial state
const THEME_KEY = 'archipelago-theme';
const NIGHT_PAPER = 0x16214A;
const NIGHT_INK = 0x070B1F;
const LIGHT_DAY = U.uLight.value.clone();
const azMoon = (-72 * Math.PI) / 180;
const MOON_REST = new THREE.Vector3(Math.cos(azMoon) * Math.cos(0.05), Math.sin(0.05), Math.sin(azMoon) * Math.cos(0.05));
const LIGHT_NIGHT = new THREE.Vector3(Math.cos(azMoon) * 0.766, 0.643, Math.sin(azMoon) * 0.766).normalize();
const cPaper = new THREE.Color(PAL.paper);
const cNightPaper = new THREE.Color(NIGHT_PAPER);
const cInk = new THREE.Color(PAL.ink);
const cInkNight = new THREE.Color(NIGHT_INK);
const GP_N = U.uNightP.value.clone();
const GA_N = U.uNightA.value.clone();
const GP_D = new THREE.Color(0x35223C);
const GA_D = new THREE.Vector3(0.8, 0.68, 0.54);
const clearCol = new THREE.Color();

function colorize(p) {
  const o = {};
  for (const k in p) {
    const x = p[k];
    o[k] = k === 'skyEdge' || k === 'farK' ? x.slice() : Array.isArray(x) ? x.map((h) => new THREE.Color(h)) : new THREE.Color(x);
  }
  return o;
}
function mixPal(a, b, t, o) {
  for (const k in a) {
    const x = a[k];
    const y = b[k];
    const z = o[k];
    if (k === 'skyEdge' || k === 'farK') for (let i = 0; i < x.length; i++) z[i] = x[i] + (y[i] - x[i]) * t;
    else if (Array.isArray(x)) for (let i = 0; i < x.length; i++) z[i].copy(x[i]).lerp(y[i], t);
    else z.copy(x).lerp(y, t);
  }
}
const DAYC = colorize(SKY_PALETTES.day);
const NIGHTC = colorize(SKY_PALETTES.night);
const pal = colorize(SKY_PALETTES.day);

let nightTarget = 0;
try {
  if (localStorage.getItem(THEME_KEY) === 'night') nightTarget = 1;
} catch { /* ignore */ }
let nightP = nightTarget;
let lampT = nightTarget;
let timeOverride = null;
let lightAzOffset = 0;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

const btnTheme = $('#btnTheme');
const metaTheme = $('meta[name="theme-color"]');

function syncThemeUI() {
  const n = nightTarget === 1;
  document.documentElement.classList.toggle('night', n);
  if (btnTheme) {
    btnTheme.setAttribute('aria-pressed', n ? 'true' : 'false');
    btnTheme.setAttribute('aria-label', n ? t('theme.nightAria') : t('theme.dayAria'));
    btnTheme.title = n ? t('theme.nightTitle') : t('theme.dayTitle');
  }
  if (metaTheme) metaTheme.setAttribute('content', n ? '#16214A' : '#F4F5F6');
}
syncThemeUI();

if (btnTheme) {
  btnTheme.addEventListener('click', () => {
    timeOverride = null;
    nightTarget = nightTarget === 1 ? 0 : 1;
    try {
      localStorage.setItem(THEME_KEY, nightTarget ? 'night' : 'day');
    } catch { /* ignore */ }
    if (REDUCE) {
      nightP = nightTarget;
      lampT = nightTarget;
    }
    syncThemeUI();
    audio.playTheme(nightTarget === 1);
  });
}

function updateNight(dt) {
  if (timeOverride !== null) {
    nightP += (timeOverride - nightP) * Math.min(1, dt * 8);
    const shouldNight = nightP >= 0.5 ? 1 : 0;
    if (shouldNight !== nightTarget) {
      nightTarget = shouldNight;
      syncThemeUI();
    }
  } else if (!REDUCE) {
    const step = dt * 0.65;
    if (nightP < nightTarget) nightP = Math.min(nightTarget, nightP + step);
    else if (nightP > nightTarget) nightP = Math.max(nightTarget, nightP - step);
  } else {
    nightP = nightTarget;
  }

  const k = sm(0, 1, nightP);
  const wantLamp = sm(0.25, 0.75, k);
  lampT += (wantLamp - lampT) * Math.min(1, dt * 4);

  U.uNight.value = k;
  U.uLampT.value = lampT;
  const wm = sm(0.15, 0.45, k) * (1 - sm(0.55, 0.9, k));
  U.uNightP.value.copy(GP_N).lerp(GP_D, wm);
  U.uNightA.value.copy(GA_N).lerp(GA_D, wm);

  U.uLight.value.copy(LIGHT_DAY).lerp(LIGHT_NIGHT, k).normalize();
  if (Math.abs(lightAzOffset) > 1e-4) {
    U.uLight.value.applyAxisAngle(Y_AXIS, lightAzOffset);
  }
  U.uPaper.value.copy(cPaper).lerp(cNightPaper, k);
  U.uInk.value.copy(cInk).lerp(cInkNight, k);

  const mEl = -0.38 + 0.43 * sm(0.35, 1.0, k);
  U.uMoon.value.set(Math.cos(azMoon) * Math.cos(mEl), Math.sin(mEl), Math.sin(azMoon) * Math.cos(mEl));

  if (k <= 0.001) horizon.setPalette('day');
  else if (k >= 0.999) horizon.setPalette('night');
  else {
    mixPal(DAYC, NIGHTC, k, pal);
    horizon.setPalette(pal);
  }

  horizon.uniforms.uMoonRest.value.copy(MOON_REST);
  horizon.uniforms.uStarLine.value = 65 - 95 * sm(0.25, 0.85, k);
  horizon.uniforms.uNite.value = k > 0.15 ? 1 : 0;
  horizon.uniforms.uDaw.value.set(wm, azMoon, 0, 0);
  renderer.setClearColor(clearCol.copy(cPaper).lerp(cNightPaper, k), 1);
}

// 4. Camera stops & layout
let W = innerWidth;
let H = innerHeight;
let portrait = W / H < 0.85;
const stops = [];

function computeStops() {
  stops.length = 0;
  const P = portrait;

  // Stop 0: Intro / Start hero
  stops.push(
    P
      ? { target: V(-10, 1.2, -20), az: deg(102), el: deg(10), dist: 56, sx: 0, sy: 0.08, dock: V(-3, 0, 4) }
      : { target: V(-10, 1.2, -18), az: deg(104), el: deg(12), dist: 44, sx: 0, sy: 0.1, dock: V(0, 0, 4) },
  );

  // Stops 1..5: Five Islands
  ISLANDS.forEach((w, i) => {
    const out = Math.atan2(w.z - RING.cz, w.x);
    const side = i % 2 === 0 ? 1 : -1;
    const az = out + side * deg(22);
    const dir = V(Math.cos(az), 0, Math.sin(az));
    const right = V(dir.z, 0, -dir.x);

    const I = islands[i];
    let coast = 0;
    const at = (d) => V(w.x, 0, w.z).addScaledVector(dir, d).addScaledVector(right, P ? 0 : -side * 1.4);
    while (coast < w.R * 2.4 && islandField(I, at(coast).x, at(coast).z) >= -0.4) coast += 0.2;
    const dock = at(coast + 2.6);

    stops.push({
      target: V(w.x, i === 4 ? 2.8 : 1.8, w.z),
      az,
      el: deg(P ? 30 : 24),
      dist: (w.R * (i === 4 ? 2.28 : 2.1) + 6) * (P ? 1.55 : 1.08),
      sx: P ? 0 : -side * 0.18,
      sy: P ? -0.24 : -0.06,
      dock,
      work: i,
    });
  });

  // Stop 6: Credits overview
  stops.push({
    target: V(0, 0, RING.cz),
    az: deg(96),
    el: deg(P ? 56 : 52),
    dist: P ? 235 : 190,
    sx: P ? 0 : 0.14,
    sy: P ? 0.1 : 0,
    dock: V(0, 0, 10),
  });

  for (const s of stops) {
    s.pos = s.target
      .clone()
      .add(V(Math.cos(s.az) * Math.cos(s.el), Math.sin(s.el), Math.sin(s.az) * Math.cos(s.el)).multiplyScalar(s.dist));
  }
}

function chartPose() {
  const P = portrait;
  const target = V(-2, 0, RING.cz);
  const az = deg(90);
  const el = deg(P ? 62 : 58);
  const dist = P ? 235 : 192;
  return {
    target,
    pos: target.clone().add(V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).multiplyScalar(dist)),
    sx: 0,
    sy: 0,
  };
}

computeStops();
const rim = createRim(scene, stops, { border: true, rocks: true });
boat.s.x = stops[0].dock.x;
boat.s.z = stops[0].dock.z;

// 5. Mini-map SVG in #credits
function buildMiniMap() {
  const svg = $('#crMap');
  if (!svg) return;
  const xs = ISLANDS.map((w) => w.x);
  const zs = ISLANDS.map((w) => w.z);
  const minX = Math.min(...xs) - 18;
  const maxX = Math.max(...xs) + 18;
  const minZ = Math.min(...zs) - 18;
  const maxZ = Math.max(...zs) + 18;
  const span = Math.max(maxX - minX, maxZ - minZ);
  const mapPt = (x, z) => [10 + ((x - minX) / span) * 80, 10 + ((z - minZ) / span) * 80];

  const pts = ISLANDS.map((w) => mapPt(w.x, w.z));
  const pathD = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ' Z';
  let inner = `<path class="rt" d="${pathD}"/>`;
  ISLANDS.forEach((w, i) => {
    const [cx, cy] = pts[i];
    const ramp = LAND[w.season] || LAND.summer;
    const fill = '#' + ramp[2].toString(16).padStart(6, '0');
    inner += `<circle class="is" data-isle="${i}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="6.2" style="--c:${fill}"/>`;
    inner += `<text class="n" x="${cx.toFixed(1)}" y="${(cy + 1.8).toFixed(1)}">${w.num}</text>`;
  });
  svg.innerHTML = inner;
  svg.querySelectorAll('.is').forEach((el) => {
    el.addEventListener('click', () => goToStop(Number(el.dataset.isle) + 1));
  });
}
buildMiniMap();

// 6. Floating island labels (#labels)
const labelsBox = $('#labels');
const islLabels = ISLANDS.map((w, i) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'isl';
  btn.innerHTML = `<span class="nm">${w.name}</span><i class="tk" aria-hidden="true"></i>`;
  btn.addEventListener('click', () => {
    if (mode === 'helm') {
      sailToIsland(i);
    } else {
      goToStop(i + 1);
    }
  });
  labelsBox.appendChild(btn);
  return btn;
});

// 7. Modes, scrolling, and navigation
let mode = 'intro'; // 'intro' | 'tour' | 'chart' | 'helm' | 'inspect'
const secs = $$('.stop');
const cards = $$('.card');
const markBtns = $$('#marks button');
const pbar = $('#pbar');
const pbarI = $('#pbar i');
const btnTour = $('#btnTour');
const btnChart = $('#btnChart');
const btnHelm = $('#btnHelm');
const btnList = $('#btnList');
const heroTags = $$('#start .tag');
const inspectPanel = $('#inspectPanel');
const insEyebrow = $('#insEyebrow');
const insTitle = $('#insTitle');
const insHint = $('#insHint');
const insSpinBtn = $('#insSpin');
const insFoldBtn = $('#insFold');

const inspect = {
  isle: 0,
  az: 0.8,
  el: 0.42,
  dist: 24,
  autoSpin: false,
  followDragon: false,
  dragging: false,
  lastX: 0,
  lastY: 0,
};

const fly = {
  active: false,
  pos: V(),
  yaw: 0,
  pitch: -0.3,
};
const _flyFwd = V();
const _flyRight = V();
const _flyDir = V();

let gustTimer = 0;
let gustBaseSpin = 1.0;

const surpriseScene = {
  active: false,
  t: 0,
  dur: 7.6,
  kind: 'rainbow',
  startPos: V(),
  startTgt: V(),
};

let lastSurpriseMode = null;

function startSurpriseScene(isNight) {
  surpriseScene.startPos.copy(camPos);
  surpriseScene.startTgt.copy(camTgt);
  surpriseScene.active = true;
  surpriseScene.t = 0;
  surpriseScene.kind = isNight ? 'aurora' : 'rainbow';
  lastSurpriseMode = surpriseScene.kind;
  phenomena.triggerScene(isNight);
  audio.playTrackAtVolume(isNight ? 2 : 1, 0.35);
  document.body.classList.add('cinematic-scene');
}

function stopSurpriseScene() {
  if (!surpriseScene.active) return;
  surpriseScene.active = false;
  document.body.classList.remove('cinematic-scene');
}

function triggerWindGust(curSpin = 1.0) {
  gustBaseSpin = curSpin;
  gustTimer = 4.5;
  audio.playGust();
  heroModels?.setWindmillSpeed?.(Math.max(3.8, curSpin * 2.4));
  life.triggerSheepFrolic?.(4.5);
  const w0 = ISLANDS[0];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const rx = w0.x + Math.cos(a) * (w0.R + 4.5);
    const rz = w0.z + Math.sin(a) * (w0.R + 4.5);
    if (land.sample(rx, rz) < -0.2) sea.addTouch(rx, rz, 0.75);
  }
}

function resetFlyPose(idx = 2) {
  if (idx === -1) {
    fly.pos.set(0, 86, 44);
    _flyDir.set(0, 0, RING.cz).sub(fly.pos).normalize();
  } else {
    const st = stops[idx + 1] || stops[3];
    fly.pos.copy(st.pos);
    _flyDir.copy(st.target).sub(st.pos).normalize();
  }
  fly.pitch = clamp(Math.asin(clamp(_flyDir.y, -0.98, 0.98)), -1.32, 1.12);
  fly.yaw = Math.atan2(_flyDir.x, -_flyDir.z);
}

function getNearestLocation() {
  if (camera.position.y > 46) {
    return { name: t('tool.cin.aerial'), slug: 'aerial', coord: '34°18′N 118°04′E' };
  }
  let best = ISLANDS[2];
  let bestD = 1e9;
  for (const w of ISLANDS) {
    const d = Math.hypot(camera.position.x - w.x, camera.position.z - w.z);
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  const coords = {
    atelier: '34°12′N 118°04′E',
    beacon: '34°15′N 118°11′E',
    cinema: '34°22′N 118°09′E',
    observatory: '34°24′N 117°58′E',
    volcano: '34°18′N 117°56′E',
  };
  return { name: best.name, slug: best.slug, coord: coords[best.slug] || '34°18′N 118°04′E' };
}

const tools = createTools({
  canvas,
  renderer,
  scene,
  camera,
  U,
  places,
  life,
  phenomena,
  audio,
  getHeroModels: () => heroModels,
  setTimeOverride: (v) => {
    timeOverride = v;
    if (v === null) syncThemeUI();
  },
  getNightP: () => nightP,
  onFollowDragon: (v) => {
    inspect.followDragon = !!v;
  },
  flyToIsland: (idx) => {
    if (mode === 'inspect' && fly.active) resetFlyPose(idx);
  },
  getNearestLocation,
  setLightAz: (degVal) => {
    lightAzOffset = deg(degVal);
  },
  getLightAz: () => Math.round((lightAzOffset * 180) / Math.PI),
  triggerWindGust,
  startSurpriseScene,
});

let currentStop = 0;
let autoRoute = null; // { path: [[x,z],...], k: 1, islandIdx }

function setMode(next) {
  if (mode === 'inspect' && next !== 'inspect') {
    stopSurpriseScene();
    tools.close();
    fly.active = false;
  }
  mode = next;
  document.body.dataset.mode = next;
  document.documentElement.classList.toggle('locked', next === 'chart' || next === 'helm' || next === 'inspect');
  labelsBox.classList.toggle('on', next === 'chart' || next === 'helm');
  if (inspectPanel) inspectPanel.hidden = next !== 'inspect';

  btnTour.hidden = next === 'tour' || next === 'intro';
  btnChart.classList.toggle('active', next === 'chart');
  btnHelm.classList.toggle('active', next === 'helm');

  if (next === 'helm') {
    autoRoute = null;
    document.body.classList.remove('underway');
    boat.wave();
    audio.playSail(false);
  } else if (next === 'chart') {
    autoRoute = null;
  }
}

function syncInspectFoldBtn() {
  if (!insFoldBtn || !inspectPanel) return;
  const folded = inspectPanel.classList.contains('folded');
  const lbl = folded ? t('ins.expandAria') : t('ins.foldAria');
  insFoldBtn.setAttribute('aria-expanded', folded ? 'false' : 'true');
  insFoldBtn.setAttribute('aria-label', lbl);
  insFoldBtn.title = lbl;
}

function syncInspectHeader() {
  const w = ISLANDS[inspect.isle];
  if (!w) return;
  if (fly.active) {
    if (insEyebrow) insEyebrow.textContent = t('ins.eyFly');
    if (insTitle) insTitle.textContent = t('ins.titleFly');
    if (insHint) insHint.textContent = COARSE ? t('ins.hintFlyTouch') : t('ins.hintFly');
    if (insSpinBtn) insSpinBtn.hidden = true;
  } else {
    if (insEyebrow) insEyebrow.textContent = t('ins.eyOrbit', { num: w.num });
    if (insTitle) insTitle.textContent = w.name;
    if (insHint) insHint.textContent = COARSE ? t('ins.hintOrbitTouch') : t('ins.hintOrbit');
    if (insSpinBtn) insSpinBtn.hidden = false;
  }
}

function enterInspect(isleIdx) {
  audio.playClick();
  const w = ISLANDS[isleIdx];
  const st = stops[isleIdx + 1];
  if (!w || !st) return;
  inspect.isle = isleIdx;
  inspect.az = st.az;
  inspect.el = deg(portrait ? 28 : 22);
  inspect.dist = Math.min(34, st.dist * 0.88);
  inspect.autoSpin = false;
  inspect.followDragon = false;
  fly.active = isleIdx === 2;
  if (fly.active) {
    resetFlyPose(2);
  } else if (insSpinBtn) {
    insSpinBtn.classList.remove('active');
  }
  inspectPanel?.classList.remove('folded');
  syncInspectFoldBtn();
  syncInspectHeader();
  if (!fly.active && Math.hypot(st.dock.x - boat.s.x, st.dock.z - boat.s.z) > 2.5) {
    autoRoute = { path: nav.route(boat.s.x, boat.s.z, st.dock.x, st.dock.z), k: 1, islandIdx: isleIdx };
  }
  setMode('inspect');
  tools.open(isleIdx);
}

function goToStop(idx) {
  const el = secs[idx];
  if (!el) return;
  const fromInspect = mode === 'inspect';
  if (mode === 'chart' || mode === 'helm' || fromInspect) setMode('tour');
  if (mode === 'intro') setMode('tour');
  requestAnimationFrame(() => {
    el.scrollIntoView({ behavior: REDUCE || fromInspect ? 'auto' : 'smooth', block: 'start' });
    if (fromInspect) onScroll();
  });
}

function sailToIsland(i) {
  const targetStop = stops[i + 1];
  if (!targetStop) return;
  const path = nav.route(boat.s.x, boat.s.z, targetStop.dock.x, targetStop.dock.z);
  autoRoute = { path, k: 1, islandIdx: i };
  document.body.classList.add('underway');
  audio.playSail(false);
}

// Radio UI wiring
const btnRadio = $('#btnRadio');
const radioPop = $('#radioPop');
const radClose = $('#radClose');
const radState = $('#radState');
const radTitle = $('#radTitle');
const radArtist = $('#radArtist');
const radPlay = $('#radPlay');
const radPrev = $('#radPrev');
const radNext = $('#radNext');
const radShuffle = $('#radShuffle');
const radMute = $('#radMute');
const radVol = $('#radVol');
const radVolV = $('#radVolV');
const radSfx = $('#radSfx');
const radSeek = $('#radSeek');
const radFill = $('#radFill');
const radCur = $('#radCur');
const radDur = $('#radDur');
const radList = $('#radList');

if (radList) {
  radList.innerHTML = TRACKS.map(
    (tr, i) => `<li><button type="button" data-tr="${i}"><span>${tr.title}</span><span class="num">0${i + 1}</span></button></li>`,
  ).join('');
  radList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tr]');
    if (!btn) return;
    audio.selectTrack(Number(btn.dataset.tr));
  });
}

function renderRadioUI(st) {
  if (btnRadio) {
    btnRadio.classList.toggle('playing', st.playing && !st.muted);
    btnRadio.classList.toggle('active', radioPop ? !radioPop.hidden : false);
  }
  if (radState) {
    radState.textContent = st.muted ? t('radio.stateMuted') : st.playing ? t('radio.statePlaying') : t('radio.statePaused');
  }
  if (radTitle) radTitle.textContent = st.track.title;
  if (radArtist) radArtist.textContent = st.track.artist;
  if (radPlay) {
    radPlay.textContent = st.playing ? t('radio.pause') : t('radio.play');
    radPlay.classList.toggle('active', st.playing);
  }
  if (radShuffle) {
    radShuffle.classList.toggle('active', st.shuffle);
    radShuffle.setAttribute('aria-pressed', st.shuffle ? 'true' : 'false');
  }
  if (radMute) {
    radMute.classList.toggle('active', st.muted);
    radMute.setAttribute('aria-pressed', st.muted ? 'true' : 'false');
    radMute.textContent = st.muted ? t('radio.muted') : t('radio.mute');
  }
  if (radVol) radVol.value = st.volume;
  if (radVolV) radVolV.textContent = `${Math.round(st.volume * 100)}%`;
  if (radSfx) {
    radSfx.classList.toggle('active', st.sfxEnabled);
    radSfx.setAttribute('aria-pressed', st.sfxEnabled ? 'true' : 'false');
  }
  if (radList) {
    radList.querySelectorAll('button[data-tr]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.tr) === st.idx);
    });
  }
  const pct = st.duration > 0 ? Math.min(100, (st.currentTime / st.duration) * 100) : 0;
  if (radFill) radFill.style.width = `${pct.toFixed(1)}%`;
  if (radCur) radCur.textContent = fmtTime(st.currentTime);
  if (radDur) radDur.textContent = fmtTime(st.duration);
}

audio.subscribe(renderRadioUI);

$('#btnLang')?.addEventListener('click', () => {
  audio.playClick();
  toggleLang();
});

applyDomTranslations(document);
syncThemeUI();
renderRadioUI(audio.getState());

subscribeLang(() => {
  syncThemeUI();
  renderRadioUI(audio.getState());
  syncInspectFoldBtn();
  if (mode === 'inspect') syncInspectHeader();
  tools.refreshLang?.();
});

function toggleRadioPop(forceOpen) {
  if (!radioPop || !btnRadio) return;
  const nextHidden = typeof forceOpen === 'boolean' ? !forceOpen : !radioPop.hidden;
  radioPop.hidden = nextHidden;
  btnRadio.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
  btnRadio.classList.toggle('active', !nextHidden);
  audio.playClick();
  if (!nextHidden) renderRadioUI(audio.getState());
}

btnRadio?.addEventListener('click', () => {
  audio.unlock();
  toggleRadioPop();
});
radClose?.addEventListener('click', () => toggleRadioPop(false));
radPlay?.addEventListener('click', () => audio.togglePlay());
radPrev?.addEventListener('click', () => audio.prev());
radNext?.addEventListener('click', () => audio.next());
radShuffle?.addEventListener('click', () => {
  audio.playClick();
  audio.toggleShuffle();
});
radMute?.addEventListener('click', () => audio.toggleMute());
radSfx?.addEventListener('click', () => {
  audio.toggleSfx();
  audio.playClick();
});
radVol?.addEventListener('input', () => audio.setVolume(Number(radVol.value)));
radSeek?.addEventListener('click', (e) => {
  const rect = radSeek.getBoundingClientRect();
  if (rect.width > 0) audio.seek((e.clientX - rect.left) / rect.width);
});

const unlockAudioOnce = () => audio.unlock();
window.addEventListener('pointerdown', unlockAudioOnce, { once: true, passive: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true, passive: true });
window.addEventListener('wheel', unlockAudioOnce, { once: true, passive: true });
window.addEventListener('touchstart', unlockAudioOnce, { once: true, passive: true });

// Dock & UI buttons
btnTour.addEventListener('click', () => {
  audio.playClick();
  goToStop(currentStop);
});
btnChart.addEventListener('click', () => {
  audio.playClick();
  setMode(mode === 'chart' ? 'tour' : 'chart');
});
btnHelm.addEventListener('click', () => {
  audio.playClick();
  setMode(mode === 'helm' ? 'tour' : 'helm');
});
btnList.addEventListener('click', () => {
  audio.playClick();
  goToStop(secs.length - 1);
});

$('#logo')?.addEventListener('click', (e) => {
  e.preventDefault();
  setMode(mode === 'chart' ? 'tour' : 'chart');
});
$('#btnCreditsChart')?.addEventListener('click', () => setMode('chart'));
$('#btnCreditsHelm')?.addEventListener('click', () => setMode('helm'));

markBtns.forEach((b) => {
  b.addEventListener('click', () => goToStop(Number(b.dataset.stop)));
});
$$('.sail-btn').forEach((b) => {
  b.addEventListener('click', () => {
    const idx = Number(b.dataset.isle);
    setMode('helm');
    sailToIsland(idx);
  });
});
$$('.inspect-btn').forEach((b) => {
  b.addEventListener('click', () => enterInspect(Number(b.dataset.isle)));
});
$('#insClose')?.addEventListener('click', () => goToStop(inspect.isle + 1));
$('#insZoomIn')?.addEventListener('click', () => {
  if (fly.active) {
    _flyFwd.set(Math.sin(fly.yaw) * Math.cos(fly.pitch), Math.sin(fly.pitch), -Math.cos(fly.yaw) * Math.cos(fly.pitch));
    fly.pos.addScaledVector(_flyFwd, 8);
    fly.pos.y = clamp(fly.pos.y, 2.2, 135);
  } else {
    inspect.dist = clamp(inspect.dist - 3.5, 10, 44);
  }
});
$('#insZoomOut')?.addEventListener('click', () => {
  if (fly.active) {
    _flyFwd.set(Math.sin(fly.yaw) * Math.cos(fly.pitch), Math.sin(fly.pitch), -Math.cos(fly.yaw) * Math.cos(fly.pitch));
    fly.pos.addScaledVector(_flyFwd, -8);
    fly.pos.y = clamp(fly.pos.y, 2.2, 135);
  } else {
    inspect.dist = clamp(inspect.dist + 3.5, 10, 44);
  }
});
insSpinBtn?.addEventListener('click', () => {
  inspect.autoSpin = !inspect.autoSpin;
  insSpinBtn.classList.toggle('active', inspect.autoSpin);
});
insFoldBtn?.addEventListener('click', () => {
  inspectPanel?.classList.toggle('folded');
  syncInspectFoldBtn();
});
$('#insReset')?.addEventListener('click', () => {
  if (fly.active) {
    resetFlyPose(2);
    return;
  }
  const st = stops[inspect.isle + 1];
  if (!st) return;
  inspect.az = st.az;
  inspect.el = deg(portrait ? 28 : 22);
  inspect.dist = Math.min(34, st.dist * 0.88);
});
$$('#credits .nm[data-isle]').forEach((a) => {
  a.addEventListener('click', (e) => {
    e.preventDefault();
    goToStop(Number(a.dataset.isle) + 1);
  });
});
$$('a[href^="#"]').forEach((a) => {
  const id = a.getAttribute('href').slice(1);
  const idx = secs.findIndex((s) => s.id === id);
  if (idx >= 0) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      goToStop(idx);
    });
  }
});

// Scroll tracking in Tour mode
let scrollFloat = 0;
function onScroll() {
  if (mode === 'chart' || mode === 'helm') return;
  const sy = window.scrollY;
  if (sy > 8) {
    document.body.classList.add('moved');
    if (mode === 'intro') setMode('tour');
  } else if (mode === 'tour' && sy <= 2) {
    // stay in tour once unlocked so cards/nav keep working cleanly
  }
  const vh = window.innerHeight || 1;
  scrollFloat = clamp(sy / vh, 0, secs.length - 1);
  const idx = Math.round(scrollFloat);
  if (idx !== currentStop) {
    currentStop = idx;
    if (idx >= 1 && idx <= ISLANDS.length) {
      const dock = stops[idx].dock;
      if (Math.hypot(dock.x - boat.s.x, dock.z - boat.s.z) > 2.5) {
        autoRoute = { path: nav.route(boat.s.x, boat.s.z, dock.x, dock.z), k: 1, islandIdx: idx - 1 };
      }
      islLabels[idx - 1]?.classList.add('seen');
    } else if (idx === 0) {
      const dock = stops[0].dock;
      if (Math.hypot(dock.x - boat.s.x, dock.z - boat.s.z) > 3.5) {
        autoRoute = { path: nav.route(boat.s.x, boat.s.z, dock.x, dock.z), k: 1, islandIdx: -1 };
      }
    }
  }

  // Update cards & left rail
  cards.forEach((c, ci) => {
    const active = Math.abs(scrollFloat - (ci + 1)) < 0.45;
    c.classList.toggle('grown', active);
  });
  markBtns.forEach((b, mi) => {
    b.classList.toggle('now', idx === mi + 1);
    if (idx >= mi + 1) b.classList.add('seen');
  });
  if (pbar && pbarI) {
    pbar.classList.toggle('on', mode === 'tour');
    const maxS = Math.max(1, document.documentElement.scrollHeight - vh);
    const frac = clamp(sy / maxS);
    const barH = pbar.clientHeight || 200;
    const thumbH = Math.max(24, barH / secs.length);
    pbarI.style.height = `${thumbH}px`;
    pbarI.style.transform = `translateY(${(barH - thumbH) * frac}px)`;
  }
}
window.addEventListener('scroll', onScroll, { passive: true });

// 8. Helm input (keyboard + drag steering + water click ripples)
const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Escape') {
    if (radioPop && !radioPop.hidden) {
      toggleRadioPop(false);
    } else if (surpriseScene.active) {
      stopSurpriseScene();
    } else if (document.body.classList.contains('clean-photo')) {
      document.body.classList.remove('clean-photo');
      const showBtn = $('#btnShowUI');
      const shotBtn = $('#btnCleanShoot');
      if (showBtn) showBtn.hidden = true;
      if (shotBtn) shotBtn.hidden = true;
      $('#cinemaHideUI')?.classList.remove('active');
      $('#drgHideUI')?.classList.remove('active');
    } else if (mode === 'inspect') {
      goToStop(inspect.isle + 1);
    } else if (mode === 'helm' || mode === 'chart') {
      setMode('tour');
    }
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

const steerSvg = $('#steer');
const steerLine = steerSvg?.querySelector('line');
const steerDot = steerSvg?.querySelector('.dot');
const steerDrop = steerSvg?.querySelector('.drop');
const steerKnob = steerSvg?.querySelector('.knob');

let dragActive = false;
let dragOrigin = null;
let dragCur = null;
let downTime = 0;
const activePointers = new Map();
let pinchDist = 0;

function getPinchDist() {
  if (activePointers.size < 2) return 0;
  const [a, b] = [...activePointers.values()];
  return Math.hypot(b.x - a.x, b.y - a.y);
}

const raycaster = new THREE.Raycaster();
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPt = new THREE.Vector3();

function spawnWaterRipple(clientX, clientY) {
  const ndc = new THREE.Vector2((clientX / W) * 2 - 1, -(clientY / H) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (raycaster.ray.intersectPlane(waterPlane, hitPt)) {
    if (land.sample(hitPt.x, hitPt.z) < -0.2) {
      sea.addTouch(hitPt.x, hitPt.z, 1.0);
      audio.playDrop(0.55);
    }
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch { /* ignore */ }
  if (activePointers.size === 2 && mode === 'inspect') {
    pinchDist = getPinchDist();
    inspect.dragging = false;
    dragActive = false;
    return;
  }
  downTime = performance.now();
  if (mode === 'helm') {
    dragActive = true;
    dragOrigin = { x: e.clientX, y: e.clientY };
    dragCur = { x: e.clientX, y: e.clientY };
    autoRoute = null;
    document.body.classList.add('underway');
  } else if (mode === 'inspect') {
    inspect.dragging = true;
    inspect.lastX = e.clientX;
    inspect.lastY = e.clientY;
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  if (activePointers.size === 2 && mode === 'inspect') {
    const nextDist = getPinchDist();
    if (pinchDist > 0 && nextDist > 0) {
      const delta = nextDist - pinchDist;
      if (fly.active) {
        _flyFwd.set(Math.sin(fly.yaw) * Math.cos(fly.pitch), Math.sin(fly.pitch), -Math.cos(fly.yaw) * Math.cos(fly.pitch));
        fly.pos.addScaledVector(_flyFwd, delta * 0.14);
        fly.pos.y = clamp(fly.pos.y, 2.2, 135);
        const dx = fly.pos.x;
        const dz = fly.pos.z - RING.cz;
        const r = Math.hypot(dx, dz);
        if (r > 178) {
          fly.pos.x = (dx / r) * 178;
          fly.pos.z = RING.cz + (dz / r) * 178;
        }
      } else {
        inspect.dist = clamp(inspect.dist - delta * 0.08, 10, 44);
      }
    }
    pinchDist = nextDist;
    return;
  }
  if (dragActive) {
    dragCur = { x: e.clientX, y: e.clientY };
  } else if (inspect.dragging && mode === 'inspect') {
    const dx = e.clientX - inspect.lastX;
    const dy = e.clientY - inspect.lastY;
    inspect.lastX = e.clientX;
    inspect.lastY = e.clientY;
    if (fly.active) {
      fly.yaw -= dx * 0.0055;
      fly.pitch = clamp(fly.pitch + dy * 0.0048, -1.32, 1.12);
    } else {
      inspect.az -= dx * 0.0075;
      inspect.el = clamp(inspect.el + dy * 0.006, 0.12, 1.25);
    }
  }
});

function endDrag(e) {
  const wasSingle = activePointers.size <= 1;
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) pinchDist = 0;
  const dt = performance.now() - downTime;
  const dist = dragOrigin && dragCur ? Math.hypot(dragCur.x - dragOrigin.x, dragCur.y - dragOrigin.y) : 0;
  if (wasSingle && dt < 260 && dist < 8) {
    spawnWaterRipple(e.clientX, e.clientY);
  }
  dragActive = false;
  dragOrigin = null;
  dragCur = null;
  inspect.dragging = false;
  if (steerSvg) steerSvg.classList.remove('on');
}

canvas.addEventListener('wheel', (e) => {
  if (mode !== 'inspect') return;
  e.preventDefault();
  if (fly.active) {
    _flyFwd.set(Math.sin(fly.yaw) * Math.cos(fly.pitch), Math.sin(fly.pitch), -Math.cos(fly.yaw) * Math.cos(fly.pitch));
    fly.pos.addScaledVector(_flyFwd, -Math.sign(e.deltaY) * 6.5);
    fly.pos.y = clamp(fly.pos.y, 2.2, 135);
    const dx = fly.pos.x;
    const dz = fly.pos.z - RING.cz;
    const r = Math.hypot(dx, dz);
    if (r > 178) {
      fly.pos.x = (dx / r) * 178;
      fly.pos.z = RING.cz + (dz / r) * 178;
    }
  } else {
    inspect.dist = clamp(inspect.dist + e.deltaY * 0.02, 10, 44);
  }
}, { passive: false });

canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// 9. Resize handler
function onResize() {
  W = innerWidth;
  H = innerHeight;
  portrait = W / H < 0.85;
  dpr = Math.max(COARSE ? 0.85 : 1, Math.min(Math.min(window.devicePixelRatio || 1, DPR_CAP), Math.floor(Math.sqrt(PX_BUDGET / (W * H)) * 4) / 4));
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  U.uLineScale.value = dpr;
  U.uPxWorld.value = (2 * Math.tan(deg(camera.fov) / 2)) / Math.max(1, H);
  camera.aspect = W / H;
  camera.fov = portrait ? 48 : 38;
  camera.updateProjectionMatrix();
  computeStops();
  onScroll();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 140));
onResize();

// 10. Main animation loop
const camPos = stops[0].pos.clone();
const camTgt = stops[0].target.clone();
let camSx = stops[0].sx;
let camSy = stops[0].sy;
let helmAz = Math.PI / 2;

const arriveEl = $('#arrive');
const arriveText = $('#arrive .t');
const hudEl = $('#hud');
const compassEl = $('#compass');
let lastArrive = -1;
let wakeAcc = 0;

const _p3 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _dHead = new THREE.Vector3();
const _dLook = new THREE.Vector3();
const _dMid = new THREE.Vector3();
function projectTag(el, worldPos, dy = 0) {
  if (!el) return;
  _p3.copy(worldPos).project(camera);
  if (_p3.z > 1 || _p3.z < -1) {
    el.classList.add('hide');
    return;
  }
  const x = (_p3.x * 0.5 + 0.5) * W;
  const y = (0.5 - _p3.y * 0.5) * H + dy;
  if (x < -40 || x > W + 40 || y < 32 || y > H - 40) {
    el.classList.add('hide');
    return;
  }
  el.classList.remove('hide');
  el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
}

function compassDir(rad) {
  const dirs = t('compass.dirs').split(',');
  const degN = ((((-rad * 180) / Math.PI + 90) % 360) + 360) % 360;
  return dirs[Math.round(degN / 45) % 8];
}

let ptrX = 0;
let ptrY = 0;
let smoothPtrX = 0;
let smoothPtrY = 0;
if (!COARSE && !REDUCE) {
  window.addEventListener('pointermove', (e) => {
    ptrX = (e.clientX / Math.max(1, W) - 0.5) * 2;
    ptrY = (e.clientY / Math.max(1, H) - 0.5) * 2;
  }, { passive: true });
}

let lastT = performance.now();
let wasTurbo = false;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;

  U.uTime.value += dt;
  U.uSeaTime.value += dt;
  updateNight(dt);

  // Boat movement (autopilot vs helm manual)
  const s = boat.s;
  let steerInput = 0;
  let throttleInput = 0;

  if (mode === 'helm' && !autoRoute) {
    if (keys.has('KeyW') || keys.has('ArrowUp')) throttleInput += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) throttleInput -= 0.6;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) steerInput += 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) steerInput -= 1;

    if (dragActive && dragOrigin && dragCur) {
      const dx = dragCur.x - dragOrigin.x;
      const dy = dragCur.y - dragOrigin.y;
      const len = Math.hypot(dx, dy);
      if (steerSvg && len > 8) {
        steerSvg.classList.add('on');
        const maxR = 72;
        const cl = Math.min(len, maxR);
        const kx = dragOrigin.x + (dx / len) * cl;
        const ky = dragOrigin.y + (dy / len) * cl;
        steerLine.setAttribute('x1', dragOrigin.x);
        steerLine.setAttribute('y1', dragOrigin.y);
        steerLine.setAttribute('x2', kx);
        steerLine.setAttribute('y2', ky);
        steerDot.setAttribute('cx', dragOrigin.x);
        steerDot.setAttribute('cy', dragOrigin.y);
        steerDrop.setAttribute('cx', dragOrigin.x);
        steerDrop.setAttribute('cy', dragOrigin.y);
        steerKnob.setAttribute('cx', kx);
        steerKnob.setAttribute('cy', ky);
      }
      if (len > 14) {
        // Screen direction relative to camera forward
        camera.getWorldDirection(_fwd);
        const camYaw = Math.atan2(-_fwd.z, _fwd.x);
        const scrAng = Math.atan2(-dy, dx);
        const desired = wrapA(camYaw + (scrAng - Math.PI / 2));
        const diff = wrapA(desired - s.heading);
        steerInput = clamp(diff / 0.85, -1, 1);
        throttleInput = clamp((len - 12) / 56, 0.2, 1);
      }
    }

    const turbo = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && throttleInput > 0;
    if (turbo && !wasTurbo) audio.playSail(true);
    wasTurbo = turbo;
    const maxSpeed = turbo ? 23.5 : 12.5;
    const targetSpeed = throttleInput * maxSpeed;
    s.speed += (targetSpeed - s.speed) * Math.min(1, dt * (turbo ? 5.2 : 3.5));
    s.turn += (steerInput - s.turn) * Math.min(1, dt * 7);
    s.heading = wrapA(s.heading + s.turn * 2.1 * dt * (0.35 + 0.65 * Math.min(1, Math.abs(s.speed) / 4)));
  } else if (autoRoute && autoRoute.path.length > 0) {
    const pt = autoRoute.path[autoRoute.k] || autoRoute.path[autoRoute.path.length - 1];
    const dx = pt[0] - s.x;
    const dz = pt[1] - s.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 2.2) {
      if (autoRoute.k < autoRoute.path.length - 1) {
        autoRoute.k++;
      } else {
        autoRoute = null;
        s.speed *= 0.5;
        boat.wave();
      }
    }
    if (autoRoute) {
      const desired = Math.atan2(-dz, dx);
      const diff = wrapA(desired - s.heading);
      s.turn += (clamp(diff / 0.7, -1, 1) - s.turn) * Math.min(1, dt * 8);
      s.heading = wrapA(s.heading + s.turn * 2.6 * dt);
      const rem = autoRoute.k === autoRoute.path.length - 1 ? dist : 20;
      const targetSp = Math.min(11.5, Math.max(2.6, rem * 1.4)) * Math.max(0.25, Math.cos(diff * 0.6));
      s.speed += (targetSp - s.speed) * Math.min(1, dt * 4);
    }
  } else {
    s.speed += (0 - s.speed) * Math.min(1, dt * 3);
    s.turn += (0 - s.turn) * Math.min(1, dt * 6);
  }

  // Advance boat position with island coastline & perimeter rim collision
  if (Math.abs(s.speed) > 0.02) {
    const vx = Math.cos(s.heading) * s.speed * dt;
    const vz = -Math.sin(s.heading) * s.speed * dt;
    const nx = clamp(s.x + vx, -135, 135);
    const nz = clamp(s.z + vz, -200, 95);
    if (land.sample(nx, nz) < -0.75) {
      s.x = nx;
      s.z = nz;
    } else if (land.sample(nx, s.z) < -0.75) {
      s.x = nx;
      s.speed *= 0.75;
    } else if (land.sample(s.x, nz) < -0.75) {
      s.z = nz;
      s.speed *= 0.75;
    } else {
      s.speed *= -0.25;
    }
  }
  rim.constrainBoat(s, dt, sea, audio.playRimSfx);

  // Wake particles
  if (Math.abs(s.speed) > 1.8) {
    wakeAcc += dt * Math.abs(s.speed);
    if (wakeAcc > 1.45) {
      wakeAcc = 0;
      sea.addWake(s.x - Math.cos(s.heading) * STERN_OFFSET, s.z + Math.sin(s.heading) * STERN_OFFSET, Math.min(1.6, 0.55 + Math.abs(s.speed) * 0.055));
    }
  }

  boat.float(U.uSeaTime.value, U.uAmp.value, dt);
  sea.tick(dt);
  places.tick(dt);
  heroModels?.tick(dt);
  if (gustTimer > 0) {
    gustTimer -= dt;
    if (gustTimer <= 0) heroModels?.setWindmillSpeed?.(gustBaseSpin);
  }
  seaProps.tick(dt, U.uSeaTime.value, U.uAmp.value);
  life.tick(dt, U.uTime.value, U.uAmp.value);
  tools.tick(dt, U.uTime.value);
  phenomena.tick(dt, U.uTime.value, nightP);
  if (phenomena.isSurprise()) {
    const cur = nightP >= 0.5 ? 'aurora' : 'rainbow';
    if (lastSurpriseMode && cur !== lastSurpriseMode) {
      audio.playTrackAtVolume(cur === 'aurora' ? 2 : 1, 0.35);
    }
    lastSurpriseMode = cur;
  } else {
    lastSurpriseMode = null;
  }
  audio.tick(dt, U.uAmp.value, Math.abs(s.speed));
  if (radioPop && !radioPop.hidden) {
    const st = audio.getState();
    const pct = st.duration > 0 ? Math.min(100, (st.currentTime / st.duration) * 100) : 0;
    if (radFill) radFill.style.width = `${pct.toFixed(1)}%`;
    if (radCur) radCur.textContent = fmtTime(st.currentTime);
  }
  course.tick(autoRoute, s, U.uSeaTime.value, U.uAmp.value, dt);

  // Camera tracking
  let desPos, desTgt, desSx, desSy;
  if (surpriseScene.active) {
    surpriseScene.t += dt;
    const tS = surpriseScene.t;
    const pA = V(-47, 7.2, -101);
    const tA = V(-22, 8.5, -75);
    const pB = V(-32, 13.0, -109);
    const tB = surpriseScene.kind === 'aurora' ? V(-8, 23.0, -60) : V(-8, 19.0, -60);

    if (tS < 1.4) {
      const k1 = sm(0, 1.4, tS);
      desPos = surpriseScene.startPos.clone().lerp(pA, k1);
      desTgt = surpriseScene.startTgt.clone().lerp(tA, k1);
    } else if (tS < 6.0) {
      const k2 = sm(1.4, 6.0, tS);
      desPos = pA.clone().lerp(pB, k2);
      desTgt = tA.clone().lerp(tB, k2);
    } else if (tS < surpriseScene.dur) {
      const k3 = sm(6.0, surpriseScene.dur, tS);
      desPos = pB.clone().lerp(surpriseScene.startPos, k3);
      desTgt = tB.clone().lerp(surpriseScene.startTgt, k3);
    } else {
      desPos = surpriseScene.startPos.clone();
      desTgt = surpriseScene.startTgt.clone();
      stopSurpriseScene();
    }
    desSx = 0;
    desSy = 0;
  } else if (mode === 'chart') {
    const cp = chartPose();
    desPos = cp.pos;
    desTgt = cp.target;
    desSx = cp.sx;
    desSy = cp.sy;
  } else if (mode === 'inspect') {
    if (fly.active) {
      _flyFwd.set(Math.sin(fly.yaw) * Math.cos(fly.pitch), Math.sin(fly.pitch), -Math.cos(fly.yaw) * Math.cos(fly.pitch));
      _flyRight.set(Math.cos(fly.yaw), 0, Math.sin(fly.yaw));
      const typing = document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA');
      if (!typing) {
        const sp = ((keys.has('ShiftLeft') || keys.has('ShiftRight')) ? 46 : 21) * dt;
        if (keys.has('KeyW') || keys.has('ArrowUp')) fly.pos.addScaledVector(_flyFwd, sp);
        if (keys.has('KeyS') || keys.has('ArrowDown')) fly.pos.addScaledVector(_flyFwd, -sp);
        if (keys.has('KeyD') || keys.has('ArrowRight')) fly.pos.addScaledVector(_flyRight, sp);
        if (keys.has('KeyA') || keys.has('ArrowLeft')) fly.pos.addScaledVector(_flyRight, -sp);
        if (keys.has('KeyE') || keys.has('Space')) fly.pos.y += sp * 0.75;
        if (keys.has('KeyQ') || keys.has('KeyC')) fly.pos.y -= sp * 0.75;
      }
      fly.pos.y = clamp(fly.pos.y, 2.2, 135);
      const dx = fly.pos.x;
      const dz = fly.pos.z - RING.cz;
      const r = Math.hypot(dx, dz);
      if (r > 178) {
        fly.pos.x = (dx / r) * 178;
        fly.pos.z = RING.cz + (dz / r) * 178;
      }
      desPos = fly.pos.clone();
      desTgt = fly.pos.clone().addScaledVector(_flyFwd, 18);
      desSx = 0;
      desSy = 0;
    } else {
      if (inspect.autoSpin && !inspect.dragging) {
        inspect.az += dt * 0.28;
      }
      let orbDist = inspect.dist;
      if (inspect.isle === 4 && inspect.followDragon && life.getDragonPose) {
        life.getDragonPose(_dHead, _dLook, _dMid);
        desTgt = _dHead.clone().lerp(_dMid, 0.35);
        orbDist = Math.min(inspect.dist, 20);
      } else {
        const st = stops[inspect.isle + 1];
        desTgt = st ? st.target.clone() : V(0, 2, RING.cz);
      }
      desPos = desTgt
        .clone()
        .add(
          V(
            Math.cos(inspect.az) * Math.cos(inspect.el),
            Math.sin(inspect.el),
            Math.sin(inspect.az) * Math.cos(inspect.el),
          ).multiplyScalar(orbDist),
        );
      desSx = portrait ? 0 : -0.1;
      desSy = portrait && !inspectPanel?.classList.contains('folded') ? -0.16 : 0;
    }
  } else if (mode === 'helm') {
    helmAz = wrapA(helmAz + (wrapA(-s.heading + Math.PI / 2) - helmAz) * Math.min(1, dt * 1.4));
    const back = V(-Math.cos(s.heading), 0, Math.sin(s.heading));
    const boostCam = Math.max(0, (Math.abs(s.speed) - 12.5) / 11) * 4.5;
    desTgt = V(s.x + Math.cos(s.heading) * 4, 1.4, s.z - Math.sin(s.heading) * 4);
    desPos = V(s.x, 0, s.z).addScaledVector(back, (portrait ? 32 : 26) + boostCam).add(V(0, portrait ? 16 : 12.5, 0));
    desSx = 0;
    desSy = 0.04;
  } else {
    const f = clamp(scrollFloat, 0, stops.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(stops.length - 1, i0 + 1);
    const t = sm(0, 1, f - i0);
    desPos = stops[i0].pos.clone().lerp(stops[i1].pos, t);
    desTgt = stops[i0].target.clone().lerp(stops[i1].target, t);
    desSx = stops[i0].sx + (stops[i1].sx - stops[i0].sx) * t;
    desSy = stops[i0].sy + (stops[i1].sy - stops[i0].sy) * t;

    if (!COARSE && !REDUCE) {
      smoothPtrX += (ptrX - smoothPtrX) * Math.min(1, dt * 4);
      smoothPtrY += (ptrY - smoothPtrY) * Math.min(1, dt * 4);
      const right = V().subVectors(desTgt, desPos).cross(V(0, 1, 0)).normalize();
      desPos.addScaledVector(right, smoothPtrX * 1.35);
      desPos.y += -smoothPtrY * 0.65;
    }
  }

  const ck = 1 - Math.exp(-dt * (mode === 'helm' ? 5.5 : 4.5));
  camPos.lerp(desPos, ck);
  camTgt.lerp(desTgt, ck);
  camSx += (desSx - camSx) * ck;
  camSy += (desSy - camSy) * ck;

  camera.position.copy(camPos);
  camera.lookAt(camTgt);
  camera.setViewOffset(W, H, -camSx * W, -camSy * H, W, H);
  camera.updateMatrixWorld();

  sea.uniforms.uCenter.value.set(camTgt.x, camTgt.z);
  horizon.tick(camera, 1, mode === 'chart');
  sky.tick(dt, 1, camTgt, camPos.distanceTo(camTgt), camera, [], W, H, mode === 'chart');

  // Projected hero tags
  if (mode === 'intro') {
    heroTags.forEach((tag) => {
      const i = Number(tag.dataset.i);
      const anc = places.anchors?.[i] || world.summits[i];
      if (anc) {
        tag.classList.add('on');
        const pt = i === 4 ? V(anc[0], anc[1] + 2.2, anc[2]) : V(anc[0], anc[1] + 3.2, anc[2]);
        projectTag(tag, pt);
      }
    });
  } else {
    heroTags.forEach((tag) => tag.classList.remove('on'));
  }

  // Projected chart/helm labels & arrival banner
  if (mode === 'chart' || mode === 'helm') {
    islLabels.forEach((el, i) => {
      const anc = places.anchors?.[i] || world.summits[i];
      if (anc) {
        const dy = i === 4 ? (mode === 'chart' ? 0.5 : 2.2) : (mode === 'chart' ? 2.5 : 4.5);
        projectTag(el, V(anc[0], anc[1] + dy, anc[2]));
      }
    });
  }

  if (mode === 'helm') {
    if (hudEl) {
      const kts = (Math.abs(s.speed) * 0.85).toFixed(1);
      hudEl.textContent = `${kts} kt · ${compassDir(s.heading)}`;
    }
    let nearIdx = -1;
    let bestD = 1e9;
    ISLANDS.forEach((w, i) => {
      const d = Math.hypot(s.x - w.x, s.z - w.z) - w.R;
      if (d < 6.5 && d < bestD) {
        bestD = d;
        nearIdx = i;
      }
    });
    if (nearIdx !== lastArrive) {
      lastArrive = nearIdx;
      if (nearIdx >= 0 && arriveEl && arriveText) {
        arriveText.textContent = ISLANDS[nearIdx].name;
        arriveEl.classList.add('on');
        islLabels[nearIdx]?.classList.add('seen');
        audio.playArrive();
      } else if (arriveEl) {
        arriveEl.classList.remove('on');
      }
    }
    if (nearIdx >= 0 && arriveEl) {
      const anc = places.anchors?.[nearIdx] || world.summits[nearIdx];
      const pt = V(anc[0], anc[1] + (nearIdx === 4 ? 2.6 : 5.2), anc[2]);
      projectTag(arriveEl, pt);
    }
  } else if (arriveEl) {
    arriveEl.classList.remove('on');
    lastArrive = -1;
  }

  // Rotate compass SVG to camera bearing
  if (compassEl && (mode === 'chart' || mode === 'helm')) {
    camera.getWorldDirection(_fwd);
    const camBearingDeg = (Math.atan2(_fwd.x, -_fwd.z) * 180) / Math.PI;
    compassEl.style.transform = `rotate(${-camBearingDeg.toFixed(1)}deg)`;
  }

  renderer.render(scene, camera);
}

requestAnimationFrame(tick);

// 11. Loader reveal
const loader = $('#loader');
const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
setTimeout(() => {
  loader?.classList.add('fan');
}, 120);
Promise.all([waitMs(680), Promise.race([heroModelsReady, waitMs(2400)])]).then(() => {
  loader?.classList.add('out');
  document.documentElement.classList.remove('locked');
  document.body.classList.add('set');
  onScroll();
  setTimeout(() => {
    loader?.remove();
  }, 620);
});
