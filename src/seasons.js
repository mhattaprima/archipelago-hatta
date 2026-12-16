import * as THREE from 'three';
import { U } from './shared.js';
import { SHORE, LEVELS, layer, column, northK, beachK } from './shore.js';
import { seasonalWeights } from './rim.js';

const TAU = Math.PI * 2;
const D = Math.PI / 180;

function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const shadeC = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

const MTN = {
  south: [0xd9bf94, 0x9fcb78, 0x74ae5c, 0x5f9c55].map(hex),
  east: [0xd1aa7a, 0xd27a40, 0xb44a33, 0xe0ac48].map(hex),
  north: [0xaab6c6, 0xd5e0ec, 0xedf3fa, 0xf7fbff].map(hex),
  west: [0xa9c99b, 0xb5da98, 0x9fd088, 0xdfeccf].map(hex),
};

export function seasonTier(w, i) {
  const S = MTN.south[i];
  const E = MTN.east[i];
  const N = MTN.north[i];
  const W = MTN.west[i];
  return [0, 1, 2].map((k) => S[k] * w.s + E[k] * w.e + N[k] * w.n + W[k] * w.w);
}

const TRUNK = hex(0x7a5a3e);
const TRUNK2 = hex(0x644a34);
const BIRCH = hex(0xd9d4c4);
const BIRCH2 = hex(0xb9b4a6);
const DARK = hex(0x5b463a);
const DARK2 = hex(0x4a3930);
const SNOW = [0.955, 0.968, 0.985];
const SNOW2 = [0.84, 0.89, 0.95];

const TONES = {
  green: [[0x4a8a4c, 0x5f9b55, 0x78c25e], [0x4f9150, 0x5aa84a, 0x8acb6a], [0x3f7f52, 0x58a063, 0x73ad5e]],
  fresh: [[0x7fb77a, 0x9fce8f, 0xc3e2ad], [0x86bd72, 0xa9d488, 0xcbe3bb]],
  autumn: [[0xa9482e, 0xc66b46, 0xe08a3c], [0xb5612b, 0xd9872f, 0xedb04a], [0x8f3a30, 0xaa4736, 0xcf6a3c], [0xc08a2c, 0xe0b040, 0xf2d06a]],
  blossom: [[0xe39bb0, 0xf3b3c6, 0xfbdbe4], [0xe6c3cd, 0xf2d4db, 0xfcebf0], [0xddd2c0, 0xf7f3ea, 0xfffaf2]],
};
for (const k in TONES) TONES[k] = TONES[k].map((t) => t.map(hex));
const FIR = [hex(0x2f5d55), hex(0x3d7468)];
const PINE = [hex(0x3c7a4e), hex(0x4f9150)];

function makeKit() {
  const pos = [];
  const col = [];

  function tri(A, B, C, cl) {
    const ux = B[0] - A[0];
    const uy = B[1] - A[1];
    const uz = B[2] - A[2];
    const vx = C[0] - A[0];
    const vy = C[1] - A[1];
    const vz = C[2] - A[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-12) return;
    pos.push(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2]);
    col.push(cl[0], cl[1], cl[2]);
  }

  function quad(a, b, c, d, cl) {
    tri(a, b, c, cl);
    tri(a, c, d, cl);
  }

  function cone(x, y, z, r, h, m, cl, o = {}) {
    const t0 = o.t0 || 0;
    const B = [];
    for (let i = 0; i < m; i++) {
      const a = t0 + (i / m) * TAU;
      B.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]);
    }
    const tip = [x, y + h, z];
    const cs = o.cols || [cl];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      tri(B[j], B[i], tip, cs[i % cs.length]);
    }
    if (o.cap) {
      for (let i = 1; i < m - 1; i++) tri(B[0], B[i], B[i + 1], o.capCol || shadeC(cs[0], 0.8));
    }
  }

  function limb(p, q, r0, r1, m, cl, o = {}) {
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const dz = q[2] - p[2];
    const L = Math.hypot(dx, dy, dz);
    if (L < 1e-5) return;
    const n = [dx / L, dy / L, dz / L];
    const up = Math.abs(n[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    let u = [n[1] * up[2] - n[2] * up[1], n[2] * up[0] - n[0] * up[2], n[0] * up[1] - n[1] * up[0]];
    const ul = Math.hypot(...u) || 1;
    u = u.map((t) => t / ul);
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const t0 = o.t0 || 0;
    const A = [];
    const B = [];
    for (let i = 0; i < m; i++) {
      const a = t0 + (i / m) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const w = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      A.push([p[0] + w[0] * r0, p[1] + w[1] * r0, p[2] + w[2] * r0]);
      B.push([q[0] + w[0] * r1, q[1] + w[1] * r1, q[2] + w[2] * r1]);
    }
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      quad(A[i], A[j], B[j], B[i], i % 2 && o.side ? o.side : cl);
    }
  }

  function puff(x, y, z, r, cols, rnd, o = {}) {
    const t = (1 + Math.sqrt(5)) / 2;
    const sy = o.sy || 0.86;
    const V = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ].map((p) => {
      const l = Math.hypot(...p);
      const k = (r * (0.84 + 0.3 * rnd())) / l;
      return [x + p[0] * k, y + p[1] * k * sy, z + p[2] * k];
    });
    const Fc = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    for (let f = 0; f < Fc.length; f++) {
      const [a, b, c] = Fc[f];
      const my = (V[a][1] + V[b][1] + V[c][1]) / 3 - y;
      const k = my > 0.35 * r ? 2 : my > -0.2 * r ? f % 2 : 0;
      tri(V[a], V[b], V[c], cols[Math.min(cols.length - 1, k)]);
    }
  }

  function puff8(x, y, z, r, cols, rnd) {
    const k = () => r * (0.8 + 0.35 * rnd());
    const t = rnd() * TAU;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const top = [x, y + k() * 0.9, z];
    const bot = [x, y - k() * 0.7, z];
    const R = [0, 1, 2, 3].map((i) => {
      const a = (i / 4) * TAU;
      const rr = k();
      return [x + Math.cos(a) * rr * c - Math.sin(a) * rr * s, y, z + Math.cos(a) * rr * s + Math.sin(a) * rr * c];
    });
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      tri(R[j], R[i], top, cols[Math.min(cols.length - 1, 2)]);
      tri(R[i], R[j], bot, cols[0]);
    }
  }

  return {
    cone,
    limb,
    puff,
    puff8,
    raw() {
      return { pos: new Float32Array(pos), col: new Float32Array(col) };
    },
  };
}

function drawTree(K, t, R) {
  const { x, z, s } = t;
  const far = !!t.far;
  const y = t.y - 0.3 * s;
  const kind = t.kind;

  if (kind === 'fir' || kind === 'pine') {
    const c = kind === 'fir' ? FIR : PINE;
    const t0 = R() * 6.28;
    const m = far ? 5 : 6;
    const lx = (R() - 0.5) * 0.16 * s;
    const lz = (R() - 0.5) * 0.16 * s;
    K.limb([x, y, z], [x + lx * 0.3, t.y + 0.75 * s, z + lz * 0.3], Math.max(0.26, 0.14 * s), Math.max(0.18, 0.1 * s), far ? 3 : 5, DARK, { side: DARK2, t0 });
    const tiers = far ? [[1.0, 1.5, 0.5], [0.66, 1.45, 1.4]] : [[1.05, 1.4, 0.5], [0.8, 1.3, 1.15], [0.52, 1.2, 1.8]];
    tiers.forEach(([r, h, b], i) => {
      const k = i / (tiers.length - 1 || 1);
      const cx = x + lx * (0.3 + k);
      const cz = z + lz * (0.3 + k);
      K.cone(cx, t.y + b * s, cz, r * s, h * s, m, c[0], { cols: c, t0: t0 + i * 0.6, cap: !far, capCol: shadeC(c[0], 0.72) });
      if (kind === 'fir' && (!far || i === tiers.length - 1)) {
        const R0 = r * s;
        const H0 = h * s;
        const ap = R0 * Math.cos(Math.PI / m);
        const lift = (0.03 * s * Math.hypot(ap, H0)) / ap;
        const y0 = 0.6;
        K.cone(cx, t.y + b * s + y0 * H0 + lift, cz, R0 * (1 - y0), H0 * (1 - y0), m, SNOW, { cols: [SNOW, SNOW2], t0: t0 + i * 0.6 });
      }
    });
    return;
  }

  const birch = kind === 'fresh';
  const tk = birch ? BIRCH : kind === 'bare' || kind === 'blossom' ? DARK : TRUNK;
  const tk2 = birch ? BIRCH2 : kind === 'bare' || kind === 'blossom' ? DARK2 : TRUNK2;
  const set = TONES[kind] || TONES.green;
  const c = set[Math.floor(t.v * set.length) % set.length];
  const a0 = R() * 6.28;
  const ca = Math.cos(a0);
  const sa = Math.sin(a0);
  const lean = (0.1 + 0.16 * R()) * s;
  const h = (kind === 'blossom' ? 0.8 : birch ? 1.25 : kind === 'bare' ? 1.05 : 1.0) * (0.9 + 0.25 * R()) * s;
  const m = far ? 4 : 6;
  const r0 = Math.max(0.24, (birch ? 0.13 : 0.16) * s);
  const r1 = Math.max(0.16, (birch ? 0.09 : 0.12) * s);
  const kx = x - ca * lean * 0.35;
  const kz = z - sa * lean * 0.35;
  const ky = t.y + h * 0.42;
  const fx = x + ca * lean;
  const fz = z + sa * lean;
  const fy = t.y + h;

  if (far) {
    K.limb([x, y, z], [fx, fy + 0.3 * s, fz], r0, r1 * 0.8, 4, tk, { side: tk2, t0: a0 });
  } else {
    K.limb([x, y, z], [kx, ky, kz], r0, r1 * 1.08, m, tk, { side: tk2, t0: a0 });
    K.limb([kx, ky, kz], [fx, fy, fz], r1 * 1.08, r1 * 0.85, m, tk, { side: tk2, t0: a0 });
  }
  const bough = (px, py, pz, r) => {
    if (!far) K.limb([fx, fy - 0.05 * s, fz], [px, py, pz], r1 * 0.7, r * s, 4, tk, { side: tk2, t0: a0 });
  };

  if (kind === 'bare') {
    for (let i = 0; i < 3; i++) {
      const a = a0 + i * 2.1 + R() * 0.5;
      const rr = (0.55 + 0.25 * R()) * s;
      const px = fx + Math.cos(a) * rr;
      const pz = fz + Math.sin(a) * rr;
      const py = fy + (0.75 + 0.3 * R()) * s;
      K.limb([fx, fy - 0.05 * s, fz], [px, py, pz], r1 * 0.72, 0.055 * s, 4, tk, { side: tk2 });
      K.limb([px, py, pz], [px + Math.cos(a + 0.7) * 0.4 * s, py + 0.55 * s, pz + Math.sin(a + 0.7) * 0.4 * s], 0.055 * s, 0.02 * s, 3, tk2);
    }
    K.puff8(fx, fy + 0.05 * s, fz, 0.2 * s, [SNOW2, SNOW, SNOW], R);
    return;
  }

  const P = far ? K.puff8 : K.puff;
  if (kind === 'blossom') {
    for (let i = 0; i < 3; i++) {
      const a = a0 + 1 + i * 2.09;
      const rr = 0.72 * s;
      const px = fx + Math.cos(a) * rr;
      const pz = fz + Math.sin(a) * rr;
      const py = fy + (0.62 + 0.12 * R()) * s;
      bough(px, py - 0.25 * s, pz, 0.05);
      if (!far || i < 2) (i === 0 ? P : K.puff8)(px, py, pz, (i === 0 ? 0.74 : 0.7) * s, c, R, { sy: 0.74 });
    }
    P(fx, fy + 1.0 * s, fz, 0.82 * s, c, R, { sy: 0.78 });
  } else if (kind === 'fresh') {
    P(fx, fy + 0.72 * s, fz, 0.74 * s, c, R, { sy: 1.02 });
    P(fx + ca * 0.12 * s, fy + 1.42 * s, fz + sa * 0.12 * s, 0.52 * s, c, R, { sy: 1.0 });
    if (!far) K.puff8(fx - sa * 0.55 * s, fy + 0.45 * s, fz + ca * 0.55 * s, 0.42 * s, c, R);
  } else if (kind === 'autumn') {
    const b = a0 + 1.4;
    const bx = Math.cos(b);
    const bz = Math.sin(b);
    bough(fx + bx * 0.6 * s, fy + 0.5 * s, fz + bz * 0.6 * s, 0.05);
    bough(fx - bx * 0.5 * s, fy + 0.6 * s, fz - bz * 0.5 * s, 0.05);
    P(fx - bx * 0.36 * s, fy + 0.98 * s, fz - bz * 0.36 * s, 0.92 * s, c, R, { sy: 0.82 });
    P(fx + bx * 0.62 * s, fy + 0.74 * s, fz + bz * 0.62 * s, 0.7 * s, c, R, { sy: 0.8 });
    if (!far) K.puff8(fx - bz * 0.7 * s, fy + 0.42 * s, fz + bx * 0.7 * s, 0.5 * s, c, R);
  } else {
    const b = a0 + 2.2;
    const bx = Math.cos(b);
    const bz = Math.sin(b);
    P(fx, fy + 0.95 * s, fz, 0.98 * s, c, R, { sy: 0.9 });
    P(fx + bx * 0.74 * s, fy + 0.5 * s, fz + bz * 0.74 * s, 0.62 * s, c, R, { sy: 0.85 });
    if (!far && R() < 0.7) K.puff8(fx - bx * 0.66 * s, fy + 0.4 * s, fz - bz * 0.66 * s, 0.52 * s, c, R);
  }
}

const FOREST = { near: 0.032, far: 0.014, patch: [0.34, 0.65], size: [1.9, 1.05, 2.2, 1.2], edge: [0.9, 1.35], apart: 0.65 };

function scatterForest({ phone = false } = {}) {
  const R = rng(9137);
  const out = [];
  const dens = phone ? 0.55 : 1;
  const step = 0.8 * D;
  const kindAt = (x, z, y, th) => {
    const w = seasonalWeights(x, z);
    if (y > 14.5 - 11 * northK(th)) return 'fir';
    const u = R();
    const v = R();
    if (u < w.s) return v < 0.8 ? 'green' : 'pine';
    if (u < w.s + w.e) return 'autumn';
    if (u < w.s + w.e + w.n) return v < 0.22 ? 'bare' : 'fir';
    return v < 0.65 ? 'blossom' : 'fresh';
  };

  const COLS = phone ? [180, 100] : [256, 144];
  const cache = [new Map(), new Map()];
  const colOf = (L, i) => {
    const S = COLS[L];
    i = ((i % S) + S) % S;
    let c = cache[L].get(i);
    if (!c) {
      const th = (i / S) * TAU - Math.PI;
      const lv = column(L, th, layer(L, th, {}));
      c = { lv, lim: L === 0 ? layer(1, th, {}).foot - 1.2 : lv[lv.length - 1][1] + 1.4 };
      cache[L].set(i, c);
    }
    return c;
  };

  const _g = { y: 0, r0: 0, r1: 0 };
  const ground = (L, r, t) => {
    const S = COLS[L];
    const u = ((t + Math.PI) / TAU) * S;
    const i = Math.floor(u);
    const f = u - i;
    const A = colOf(L, i);
    const B = colOf(L, i + 1);
    const n = A.lv.length;
    const lim = A.lim + (B.lim - A.lim) * f;
    if (r > lim) return null;
    let k = -1;
    let r0 = 0;
    let r1 = lim;
    for (let j = 0; j < n; j++) {
      const rj = A.lv[j][1] + (B.lv[j][1] - A.lv[j][1]) * f;
      if (rj <= r) {
        k = j;
        r0 = rj;
      } else {
        r1 = Math.min(lim, rj);
        break;
      }
    }
    if (k < 0) return null;
    _g.y = Math.min(A.lv[k][0], B.lv[k][0]);
    _g.r0 = r0;
    _g.r1 = r1;
    return _g;
  };

  for (let L = 0; L < 2; L++) {
    const K = LEVELS[L].length;
    const kMax = L === 0 ? K - 1 : Math.min(2, K - 2);
    const edge = FOREST.edge[L];
    const mine = [];
    for (let th = -Math.PI; th < Math.PI - 1e-6; th += step) {
      const a = layer(L, th, {});
      const lv = column(L, th, a);
      const nk = northK(th);
      const bk = beachK(th);
      const lim = colOf(L, Math.round(((th + Math.PI) / TAU) * COLS[L])).lim;
      for (let k = 0; k <= kMax; k++) {
        const y = lv[k][0];
        const r0 = lv[k][1];
        const r1 = k + 1 < K ? lv[k + 1][1] : lim;
        const w = Math.min(Math.min(r1, lim) - r0, 22) - edge * 2;
        if (w < 0.35) continue;
        let d = (L === 0 ? FOREST.near : FOREST.far) * Math.max(0.16, 1 - y / (L ? 20 : 13));
        if (L === 0 && k === 0) d *= bk > 0.3 ? 0.12 : 0.45;
        d *= 1 - 0.42 * nk;
        const p = 0.5 + 0.5 * Math.sin(th * 9 + k * 0.9 + L * 2) * Math.sin(th * 4.3 + 1.3 + L + k * 0.35);
        const pk = Math.max(0, Math.min(1, (p - FOREST.patch[0]) / (FOREST.patch[1] - FOREST.patch[0])));
        d *= 2.2 * pk * pk * (3 - 2 * pk);
        const n = Math.floor(d * (w + 0.5) * step * (r0 + w / 2) * dens + R());
        for (let i = 0; i < n; i++) {
          const r = r0 + edge + R() * w;
          const t = th + R() * step;
          const x = SHORE.cx + Math.cos(t) * r;
          const z = SHORE.cz + Math.sin(t) * r;
          const g = ground(L, r, t);
          if (!g) continue;
          const gy = g.y;
          const da = edge / Math.max(r, 1);
          if (r - g.r0 < edge * 0.8 || g.r1 - r < edge * 0.6) continue;
          let ok = true;
          for (const [dr, dt] of [[edge, 0], [-edge, 0], [0, da], [0, -da]]) {
            const q = ground(L, r + dr, t + dt);
            if (!q || Math.abs(q.y - gy) > 0.35) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
          const sz = FOREST.size[L * 2] + R() * FOREST.size[L * 2 + 1];
          for (const o of mine) {
            if (Math.abs(o.x - x) < 7 && Math.hypot(o.x - x, o.z - z) < FOREST.apart * (o.s + sz)) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
          const tr = { x, y: gy - 0.05, z, kind: kindAt(x, z, gy, t), s: sz, far: L, v: R() };
          mine.push(tr);
          out.push(tr);
        }
      }
    }
  }
  return out;
}

let TMAT = null;
function treeMaterial(skyK) {
  if (TMAT) return TMAT;
  TMAT = new THREE.ShaderMaterial({
    uniforms: {
      uLight: U.uLight,
      uSkyK: skyK || { value: 1 },
      uNight: U.uNight,
      uNightP: U.uNightP,
      uNightA: U.uNightA,
      uMist: U.uMist,
      uFogNear: U.uFogNear,
      uFogFar: U.uFogFar,
      uPaper: U.uPaper,
      uFar1: U.uFar1,
      uFar2: U.uFar2,
      uFarK: U.uFarK,
    },
    side: THREE.FrontSide,
    vertexShader: `
      attribute vec3 aCol;
      varying vec3 vCol; varying vec3 vN; varying float vDist;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vCol = aCol;
        vN = normalize(mat3(modelMatrix) * normal);
        vDist = distance(cameraPosition, w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 uLight; uniform float uSkyK;
      uniform float uNight; uniform vec3 uNightP; uniform vec3 uNightA;
      uniform float uMist; uniform float uFogNear; uniform float uFogFar;
      uniform vec3 uPaper; uniform vec3 uFar1; uniform vec3 uFar2; uniform vec2 uFarK;
      varying vec3 vCol; varying vec3 vN; varying float vDist;
      vec3 nightGrade(vec3 c) {
        if (uNight <= 0.0) return c;
        vec3 g = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 0.55);
        return mix(c, uNightP + (g - uNightP) * uNightA, uNight);
      }
      vec3 fogOnly(vec3 c, float d) {
        if (uMist > 0.5) {
          float f = smoothstep(uFogNear, uFogFar, d);
          vec3 mist = mix(vec3(0.90, 0.935, 0.975), uPaper, smoothstep(0.28, 0.94, f));
          return mix(c, mist, f);
        }
        float s1 = smoothstep(uFogNear * 0.94, uFogNear * 1.06, d), s2 = smoothstep(uFogFar * 0.94, uFogFar * 1.06, d);
        return mix(mix(c, uFar1, s1 * uFarK.x), uFar2, s2 * uFarK.y);
      }
      void main() {
        float l = clamp(dot(normalize(vN), uLight), 0.0, 1.0);
        float stepL = smoothstep(0.16, 0.28, l) * 0.55 + smoothstep(0.60, 0.72, l) * 0.45;
        vec3 fill = mix(vec3(0.90, 0.93, 0.985), vec3(1.02, 1.01, 0.99), stepL);
        vec3 col = vCol * (1.0 - 0.13 * (1.0 - stepL)) * fill;
        col = fogOnly(nightGrade(col), vDist);
        gl_FragColor = vec4(mix(uPaper, col, uSkyK), 1.0);
      }`,
  });
  return TMAT;
}

export const TREE_SECTORS = 6;
export function createSeasons(scene, { phone = false, skyK = { value: 1 } } = {}) {
  const st = { ready: false, started: false, trees: 0, tris: 0, meshes: 0 };
  const meshes = [];
  let rise = 0;
  const mat = treeMaterial(skyK);

  const place = (m) => {
    m.matrix.makeScale(1, Math.max(rise, 1e-3), 1);
    m.matrix.elements[13] = -(1 - rise) * 3;
    m.matrixWorldNeedsUpdate = true;
    m.visible = rise > 0.001;
  };

  function buildNow() {
    const trees = scatterForest({ phone }).map((t) => (t.kind === 'blossom' && t.v > 0.3 ? { ...t, kind: 'fresh' } : t));
    st.trees = trees.length;
    const bins = Array.from({ length: TREE_SECTORS }, () => []);
    for (const t of trees) {
      const a = Math.atan2(t.z - SHORE.cz, t.x - SHORE.cx);
      bins[Math.min(TREE_SECTORS - 1, Math.floor(((a + Math.PI) / TAU) * TREE_SECTORS))].push(t);
    }
    const R = rng(77);
    for (const list of bins) {
      if (!list.length) continue;
      const K = makeKit();
      for (const t of list) drawTree(K, t, R);
      const r = K.raw();
      const nT = r.col.length / 3;
      const col = new Float32Array(nT * 9);
      for (let t = 0; t < nT; t++) {
        const o = t * 9;
        const cr = r.col[t * 3];
        const cg = r.col[t * 3 + 1];
        const cb = r.col[t * 3 + 2];
        col[o] = col[o + 3] = col[o + 6] = cr;
        col[o + 1] = col[o + 4] = col[o + 7] = cg;
        col[o + 2] = col[o + 5] = col[o + 8] = cb;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
      g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.name = 'seasons-trees';
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      place(m);
      scene.add(m);
      meshes.push(m);
      st.tris += nT;
    }
    st.meshes = meshes.length;
    st.ready = true;
  }

  return {
    state: st,
    setRise(v) {
      rise = v;
      if (v > 0.001 && !st.started) {
        st.started = true;
        buildNow();
      }
      for (const m of meshes) place(m);
    },
  };
}
