import * as THREE from 'three';
import { U, GLSL } from './shared.js';
import { SHORE, LEVELS, layer, layerBack, column, capOf, northK, beachK } from './shore.js';
import { seasonalWeights } from './rim.js';
import { seasonTier, createSeasons } from './seasons.js';

const TAU = Math.PI * 2;
const SLATE = [0.47, 0.5, 0.57];
const FAR = [[0, 0, 0], [0.64, 0.73, 0.86], [0.73, 0.81, 0.91]];
const FAR_K = [0, 0.38, 0.58];
const SNOW = [0.955, 0.968, 0.985];
const SNOW_WALL = [0.8, 0.85, 0.91];
const SAND = [0.88, 0.8, 0.63];

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const snowY = (L, th) => [15.5, 30, 36][L] - [12, 24, 26][L] * northK(th);

const VS = `
uniform float uRise;
attribute vec3 aCol; attribute vec3 aInfo;
varying vec3 vN; varying vec3 vCol; varying vec3 vInfo; varying float vCamDist;
void main() {
  vec3 p = position;
  p.y = p.y * uRise - (1.0 - uRise) * 3.0;
  vN = normal; vCol = aCol; vInfo = aInfo;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vCamDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const FS = `
${GLSL}
uniform float uSkyK; uniform float uChart;
varying vec3 vN; varying vec3 vCol; varying vec3 vInfo; varying float vCamDist;
void main() {
  vec3 col = vCol;
  float kind = vInfo.y, lay = vInfo.z;
  float farD = smoothstep(115.0, 260.0, vCamDist) * (1.0 - uChart);
  if (uChart > 0.001 && lay > 0.5) {
    float fk = (lay < 1.5 ? 0.38 : 0.58) * 0.9 * uChart;
    vec3 far = lay < 1.5 ? vec3(0.64, 0.73, 0.86) : vec3(0.73, 0.81, 0.91);
    col = clamp((col - far * fk) / (1.0 - fk), 0.0, 1.0);
  }
  bool wall = kind < 0.5 || (kind > 2.5 && kind < 3.5) || kind > 4.5;
  if (wall) {
    float l = clamp(dot(normalize(vN), uLight), 0.0, 1.0);
    vec3 shade = mix(col * 0.74, uInk, 0.1 - 0.04 * lay);
    if (lay < 0.5) {
      float stepL = smoothstep(0.16, 0.28, l) * 0.55 + smoothstep(0.60, 0.72, l) * 0.45;
      col = mix(shade, col, stepL) * mix(vec3(0.90, 0.93, 0.985), vec3(1.02, 1.01, 0.99), stepL);
    } else col = mix(shade, col, smoothstep(0.26, 0.4, l));
  }
  if (kind < 1.5 || kind > 2.5) {
    float e = (1.0 - vInfo.x) / max(fwidth(vInfo.x), 1e-5);
    float w = (lay < 0.5 ? 1.0 : lay < 1.5 ? 0.8 : 0.65) * uLineScale;
    float ink = 1.0 - smoothstep(w - 0.6, w + 0.6, e);
    vec3 ic = mix(uInk, vec3(0.3, 0.4, 0.6), (lay < 0.5 ? 0.0 : lay < 1.5 ? 0.45 : 0.7) * (1.0 - uChart));
    float s = kind > 4.5 ? (lay < 1.5 ? 0.72 : 0.5) : (lay < 0.5 ? 0.85 : lay < 1.5 ? 0.34 : 0.18);
    if (kind < 1.5) s *= smoothstep(4.0, 14.0, 1.0 / max(fwidth(vInfo.x), 1e-5));
    if (kind < 1.5) s *= 1.0 - farD * 0.58;
    s = mix(s, max(s, 0.6), uChart);
    col = mix(col, ic, ink * s);
  }
  col = mix(col, vec3(0.76, 0.86, 0.94), farD * (lay < 0.5 ? 0.34 : lay < 1.5 ? 0.22 : 0.14));
  gl_FragColor = vec4(mix(uPaper, nightGrade(col), uSkyK), 1.0);
}`;

export function createMountains(scene, { phone = false, skyK = { value: 1 } } = {}) {
  const t0 = performance.now();
  const CAP =
    3 * (4 * ((phone ? 180 : 256) * 11 + (phone ? 104 : 144) * 6 + (phone ? 76 : 104) * 4) + 6 * ((phone ? 104 : 144) + (phone ? 76 : 104)) + 3 * 5 * 300) +
    (phone ? 110 : 220) * 45;
  const pos = new Float32Array(CAP * 3);
  const nrm = new Float32Array(CAP * 3);
  const col = new Float32Array(CAP * 3);
  const inf = new Float32Array(CAP * 3);
  let nv = 0;

  const tri = (a, b, c, n, cl, ia, ib, ic, kind, lay) => {
    if (nv + 3 > CAP) return;
    let o = nv * 3;
    pos[o] = a[0];
    pos[o + 1] = a[1];
    pos[o + 2] = a[2];
    pos[o + 3] = b[0];
    pos[o + 4] = b[1];
    pos[o + 5] = b[2];
    pos[o + 6] = c[0];
    pos[o + 7] = c[1];
    pos[o + 8] = c[2];
    inf[o] = ia;
    inf[o + 1] = kind;
    inf[o + 2] = lay;
    inf[o + 3] = ib;
    inf[o + 4] = kind;
    inf[o + 5] = lay;
    inf[o + 6] = ic;
    inf[o + 7] = kind;
    inf[o + 8] = lay;
    for (let i = 0; i < 3; i++, o += 3) {
      nrm[o] = n[0];
      nrm[o + 1] = n[1];
      nrm[o + 2] = n[2];
      col[o] = cl[0];
      col[o + 1] = cl[1];
      col[o + 2] = cl[2];
    }
    nv += 3;
  };

  const P = (r, th, y) => [SHORE.cx + Math.cos(th) * r, y, SHORE.cz + Math.sin(th) * r];
  const UP = [0, 1, 0];

  const COLS = phone ? [180, 104, 76] : [256, 144, 104];
  const lay = {};
  for (let L = 0; L < 3; L++) {
    const S = COLS[L];
    const K = LEVELS[L].length;
    const cols = [];
    for (let i = 0; i <= S; i++) {
      const th = (i / S) * TAU - Math.PI;
      const a = layer(L, th, {});
      const lv = column(L, th, a);
      cols.push({ th, a, lv, back: layerBack(L, th), cap: capOf(L, th, a, lv), f: 0.45 + 0.25 * hash(i * 3.1 + L * 17) });
    }
    for (let i = 0; i < S; i++) {
      const A = cols[i];
      const B = cols[i + 1];
      const thm = (A.th + B.th) / 2;
      const wm = seasonalWeights(SHORE.cx + Math.cos(thm) * A.a.foot, SHORE.cz + Math.sin(thm) * A.a.foot);
      const beach = L === 0 ? beachK(thm) : 0;
      const sy = snowY(L, thm);
      const grp = Math.floor(i / 2);
      const jit = (hash(grp * 7.3 + L * 31) - 0.5) * 0.75;
      let yA0 = -2;
      let yB0 = -2;
      for (let k = 0; k < K; k++) {
        const [yA, rA] = A.lv[k];
        const [yB, rB] = B.lv[k];
        const top = Math.max(yA, yB);
        let cap = seasonTier(wm, top <= 1 ? 0 : top <= 7 ? 1 : top <= 15 ? 2 : 3);
        if (L === 0 && k === 0 && beach > 0.3) cap = SAND;
        if (top > sy) cap = SNOW;
        let wallC = top > sy + 0.5 ? SNOW_WALL : mix3(cap, SLATE, 0.32);
        if (k % 2 && L === 0) wallC = wallC.map((v) => v * 0.94);
        if (L > 0) {
          cap = mix3(cap, FAR[L], FAR_K[L]);
          wallC = mix3(wallC, FAR[L], FAR_K[L]);
        }
        if (yA - yA0 > 0.01 || yB - yB0 > 0.01) {
          const a0 = P(rA, A.th, yA0);
          const b0 = P(rB, B.th, yB0);
          const b1 = P(rB, B.th, yB);
          const a1 = P(rA, A.th, yA);
          const tx = b0[0] - a0[0];
          const tz = b0[2] - a0[2];
          const tl = Math.hypot(tx, tz) || 1;
          const nx = tz / tl;
          const nz = -tx / tl;
          const wallH = Math.max(yA - yA0, yB - yB0);
          const tall = Math.min(1, Math.max(0, (wallH - 2) / 5));
          const jk = (jit + (hash(i * 3.7 + k * 11.3 + L) - 0.5) * 0.3) * (1 + 1.7 * tall);
          const c = Math.cos(jk);
          const s = Math.sin(jk);
          const n = [nx * c - nz * s, 0.18, nx * s + nz * c];
          if (L === 0) wallC = wallC.map((v) => v * (0.93 + 0.11 * hash(grp * 5.1 + k * 2.9)));
          const nl = Math.hypot(n[0], n[1], n[2]);
          n[0] /= nl;
          n[1] /= nl;
          n[2] /= nl;
          tri(a0, b0, b1, n, wallC, 0, 0, 1, 0, L);
          tri(a0, b1, a1, n, wallC, 0, 1, 1, 0, L);
        }
        const nA = k + 1 < K ? A.lv[k + 1][1] : A.back;
        const nB = k + 1 < K ? B.lv[k + 1][1] : B.back;
        if (nA - rA > 0.01 || nB - rB > 0.01) {
          const p0 = P(rA, A.th, yA);
          const p1 = P(rB, B.th, yB);
          const p2 = P(nB, B.th, yB);
          const p3 = P(nA, A.th, yA);
          if (L > 0 && k === K - 1) {
            const xa = (q) => 1 - (q - rA) / (nA - rA || 1);
            const xb = (q) => 1 - (q - rB) / (nB - rB || 1);
            const part = (a0, b0, a1, b1) => {
              const q0 = P(a0, A.th, yA);
              const q1 = P(b0, B.th, yB);
              const q2 = P(b1, B.th, yB);
              const q3 = P(a1, A.th, yA);
              tri(q0, q1, q2, UP, cap, xa(a0), xb(b0), xb(b1), 1, L);
              tri(q0, q2, q3, UP, cap, xa(a0), xb(b1), xa(a1), 1, L);
            };
            const eA = Math.min(A.cap.rb, nA);
            const eB = Math.min(B.cap.rb, nB);
            part(rA, rB, Math.min(A.cap.c0, nA), Math.min(B.cap.c0, nB));
            if (nA - eA > 0.01 || nB - eB > 0.01) part(eA, eB, nA, nB);
          } else {
            tri(p0, p1, p2, UP, cap, 1, 1, 0, 1, L);
            tri(p0, p2, p3, UP, cap, 1, 0, 0, 1, L);
          }
        }
        yA0 = yA;
        yB0 = yB;
      }
      if (L > 0) {
        const cA = A.cap;
        const cB = B.cap;
        const arc = Math.max(0.01, ((cA.rr + cB.rr) / 2) * (B.th - A.th));
        const slope = (cB.hr - cA.hr) / arc;
        const ix = -Math.cos(thm);
        const iz = -Math.sin(thm);
        const tx = -Math.sin(thm);
        const tz = Math.cos(thm);
        const face = (sg) => {
          const hx = sg * ix * 0.62 - tx * slope * 1.3;
          const hz = sg * iz * 0.62 - tz * slope * 1.3;
          const nl = Math.hypot(hx, 0.3, hz);
          return [hx / nl, 0.3 / nl, hz / nl];
        };
        const nF = face(1);
        const nB = face(-1);
        const wm2 = seasonalWeights(SHORE.cx + Math.cos(thm) * cA.c0, SHORE.cz + Math.sin(thm) * cA.c0);
        let rock = mix3(seasonTier(wm2, 3), SLATE, 0.55);
        const snowTop = Math.max(cA.hr, cB.hr) > sy;
        const mA = cA.hc + (cA.hr - cA.hc) * A.f;
        const mB = cB.hc + (cB.hr - cB.hc) * B.f;
        let up = snowTop ? SNOW : rock;
        let low = (mA + mB) / 2 > sy + 2 ? SNOW : rock;
        rock = mix3(rock, FAR[L], FAR_K[L]);
        up = mix3(up, FAR[L], FAR_K[L] * 0.6);
        low = mix3(low, FAR[L], FAR_K[L] * (low === SNOW ? 0.6 : 1));
        const a0 = P(cA.c0, A.th, cA.hc);
        const b0 = P(cB.c0, B.th, cB.hc);
        const a1 = P(cA.c0 + (cA.rr - cA.c0) * A.f, A.th, mA);
        const b1 = P(cB.c0 + (cB.rr - cB.c0) * B.f, B.th, mB);
        const a2 = P(cA.rr, A.th, cA.hr);
        const b2 = P(cB.rr, B.th, cB.hr);
        const a3 = P(cA.rb, A.th, cA.hc);
        const b3 = P(cB.rb, B.th, cB.hc);
        tri(a0, b0, b1, nF, low, 0, 0, B.f, 5, L);
        tri(a0, b1, a1, nF, low, 0, B.f, A.f, 5, L);
        tri(a1, b1, b2, nF, up, A.f, B.f, 1, 5, L);
        tri(a1, b2, a2, nF, up, A.f, 1, 1, 5, L);
        tri(a2, b2, b3, nB, rock, 1, 1, 0, 5, L);
        tri(a2, b3, a3, nB, rock, 1, 0, 0, 5, L);
      }
    }
    lay[L] = cols;
  }

  const R = rng(4417);
  const prism = (x, z, rad, y0, y1, sides, rot, side, topC) => {
    const pts = [];
    for (let j = 0; j < sides; j++) {
      const f = rot + (j / sides) * TAU;
      const rr = rad * (0.8 + 0.4 * R());
      pts.push([x + Math.cos(f) * rr, z + Math.sin(f) * rr]);
    }
    for (let j = 0; j < sides; j++) {
      const p = pts[j];
      const q = pts[(j + 1) % sides];
      const a0 = [p[0], y0, p[1]];
      const b0 = [q[0], y0, q[1]];
      const b1 = [q[0], y1, q[1]];
      const a1 = [p[0], y1, p[1]];
      const tx = q[0] - p[0];
      const tz = q[1] - p[1];
      const tl = Math.hypot(tx, tz) || 1;
      const n = [-tz / tl, 0.15, tx / tl];
      tri(a0, b1, b0, n, side, 0, 1, 0, 3, 0);
      tri(a0, a1, b1, n, side, 0, 1, 1, 3, 0);
    }
    const c = [x, y1, z];
    for (let j = 0; j < sides; j++) {
      const p = pts[j];
      const q = pts[(j + 1) % sides];
      tri(c, [q[0], y1, q[1]], [p[0], y1, p[1]], UP, topC, 0, 1, 1, 4, 0);
    }
  };

  const nBlocks = phone ? 40 : 72;
  const nScree = phone ? 90 : 170;
  for (let b = 0; b < nBlocks + nScree; b++) {
    const big = b < nBlocks;
    const th = R() * TAU - Math.PI;
    if (beachK(th) > 0.25 && R() < 0.85) continue;
    const a = layer(0, th, {});
    const l1 = { r: column(0, th, a)[1][1] };
    if (big && R() > 0.25 + a.H / 16) continue;
    const r = a.foot + (big ? 0.2 + R() * 2.1 : -0.5 + R() * Math.max(1.2, l1.r - a.foot));
    const onLedge = r > a.foot + 0.4;
    const base = onLedge ? LEVELS[0][0] : -1.2;
    const h = big ? 0.5 + R() * 1.2 : 0.18 + R() * 0.38;
    const rad = big ? 0.65 + R() * 1.0 : 0.24 + R() * 0.3;
    const wm = seasonalWeights(SHORE.cx + Math.cos(th) * r, SHORE.cz + Math.sin(th) * r);
    const v = 0.9 + 0.16 * R();
    const side = mix3(seasonTier(wm, 1), SLATE, 0.42).map((c) => c * v);
    const topC = northK(th) > 0.5 ? SNOW : big ? seasonTier(wm, 1) : mix3(seasonTier(wm, 1), SLATE, 0.2);
    const x = SHORE.cx + Math.cos(th) * r;
    const z = SHORE.cz + Math.sin(th) * r;
    const y1 = (onLedge ? LEVELS[0][0] : 0) + h;
    if (big) {
      const ym = base + (y1 - base) * (0.5 + 0.15 * R());
      const f = R() * TAU;
      prism(x, z, rad, base, ym, 5, R() * TAU, side, mix3(side, [1, 1, 1], 0.12));
      prism(x + Math.cos(f) * rad * 0.2, z + Math.sin(f) * rad * 0.2, rad * (0.55 + 0.15 * R()), ym, y1 + 0.3 * R(), 5, R() * TAU, side.map((c) => c * 0.96), topC);
    } else {
      prism(x, z, rad, base, y1, 4, R() * TAU, side, topC);
    }
  }

  const nStones = phone ? 52 : 110;
  for (let b = 0, tries = 0; b < nStones && tries < nStones * 4; tries++) {
    const th = R() * TAU - Math.PI;
    const k = 1 + Math.floor(R() * 4);
    const lv = column(0, th);
    if (k + 1 >= lv.length) continue;
    const [y, r0] = lv[k];
    const r1 = lv[k + 1][1];
    const wd = r1 - r0;
    if (wd < 1.1 || lv[k + 1][0] - y < 0.05) continue;
    b++;
    const r = r0 + 0.35 + R() * (wd - 0.7);
    const h = 0.16 + R() * 0.42;
    const rad = 0.22 + R() * Math.min(0.48, wd * 0.22);
    const wm = seasonalWeights(SHORE.cx + Math.cos(th) * r, SHORE.cz + Math.sin(th) * r);
    const v = 0.88 + 0.18 * R();
    const side = mix3(seasonTier(wm, 1), SLATE, 0.45).map((c) => c * v);
    const topC = y > snowY(0, th) || northK(th) > 0.55 ? SNOW : mix3(seasonTier(wm, 1), SLATE, 0.25);
    prism(SHORE.cx + Math.cos(th) * r, SHORE.cz + Math.sin(th) * r, rad, y - 0.05, y + h, R() < 0.5 ? 4 : 5, R() * TAU, side, topC);
  }

  const g = new THREE.BufferGeometry();
  const cut = (a) => new THREE.BufferAttribute(a.slice(0, nv * 3), 3);
  g.setAttribute('position', cut(pos));
  g.setAttribute('normal', cut(nrm));
  g.setAttribute('aCol', cut(col));
  g.setAttribute('aInfo', cut(inf));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(SHORE.cx, 20, SHORE.cz), 300);

  const un = { ...U, uRise: { value: 1 }, uSkyK: skyK, uChart: { value: 0 } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: un, vertexShader: VS, fragmentShader: FS }));
  mesh.name = 'mountains';
  mesh.frustumCulled = false;
  mesh.renderOrder = 0;
  const buildMs = +(performance.now() - t0).toFixed(1);
  mesh.userData = { verts: nv, buildMs };
  scene.add(mesh);

  const dress = createSeasons(scene, { phone, skyK });
  dress.setRise(1);

  return {
    mesh,
    verts: nv,
    buildMs,
    dress,
    setRise(v) {
      un.uRise.value = v;
      mesh.visible = v > 0.001;
      dress.setRise(v);
    },
    setChart(v) {
      un.uChart.value = v;
    },
  };
}
