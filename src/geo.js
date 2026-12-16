export const DH = 0.8;
export const SEA_FLOOR = -6;
export const COAST_T = 0.3;

export function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(ix, iz, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function vnoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz, seed);
  const b = hash(ix + 1, iz, seed);
  const c = hash(ix, iz + 1, seed);
  const d = hash(ix + 1, iz + 1, seed);
  return (a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz) * 2 - 1;
}

export function fbm(x, z, seed) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let o = 0; o < 4; o++) {
    s += a * vnoise(x * f, z * f, seed + o * 17);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
}

function lobeSum(I, lx, lz) {
  let b = 0;
  for (const L of I.lobes) {
    const dx = lx - L.x;
    const dz = lz - L.z;
    b += L.w * Math.exp(-(dx * dx + dz * dz) / (2 * L.s * L.s));
  }
  return b;
}

export function makeIsland(w) {
  const r = rng(w.seed * 7919 + 13);
  const lobes = [{ x: 0, z: 0, s: 0.5 + r() * 0.12, w: 1 }];
  const n = 2 + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) {
    const a = r() * Math.PI * 2;
    const d = 0.28 + r() * 0.38;
    lobes.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s: 0.24 + r() * 0.22, w: 0.4 + r() * 0.45 });
  }
  const I = { ...w, lobes, norm: 1, rough: 0.2 + r() * 0.12, nseed: Math.floor(r() * 1e6) };
  let m = 0;
  for (let j = -20; j <= 20; j++) {
    for (let i = -20; i <= 20; i++) {
      m = Math.max(m, lobeSum(I, i / 20, j / 20));
    }
  }
  I.norm = 1 / m;
  return I;
}

export const REACH = 2.4;

export function islandField(I, x, z) {
  const lx = (x - I.x) / I.R;
  const lz = (z - I.z) / I.R;
  if (lx * lx + lz * lz > REACH * REACH) return SEA_FLOOR;
  let b = lobeSum(I, lx, lz) * I.norm;
  b *= 1 + I.rough * fbm(lx * 2.1 + 31.7, lz * 2.1 - 4.3, I.nseed);
  if (b <= 0) return SEA_FLOOR;
  if (b >= COAST_T) {
    const u = (b - COAST_T) / (1 - COAST_T);
    const h = I.H * Math.pow(Math.min(u, 1.15), I.prof || 0.62);
    return I.flat ? Math.min(h, I.flat - 0.001) : h;
  }
  const u = b / COAST_T;
  return SEA_FLOOR * Math.pow(1 - u, 1.6);
}

export function worldHeight(islands, x, z) {
  let h = SEA_FLOOR;
  for (const I of islands) {
    const dx = x - I.x;
    const dz = z - I.z;
    const rr = I.R * REACH;
    if (dx * dx + dz * dz < rr * rr) {
      const v = islandField(I, x, z);
      if (v > h) h = v;
    }
  }
  return h;
}

export function sampleGrid(fn, x0, z0, cs, nx, nz) {
  const g = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      g[j * nx + i] = fn(x0 + i * cs, z0 + j * cs);
    }
  }
  return g;
}

export function contours(g, nx, nz, x0, z0, cs, level) {
  const segs = new Map();
  const pts = new Map();
  const key = (i, j, vert) => ((j * nx + i) << 1) | vert;
  const point = (k) => {
    if (pts.has(k)) return;
    const vert = k & 1;
    const idx = k >> 1;
    const i = idx % nx;
    const j = (idx / nx) | 0;
    const a = g[j * nx + i];
    const b = vert ? g[(j + 1) * nx + i] : g[j * nx + i + 1];
    const t = (level - a) / (b - a);
    pts.set(k, vert ? [x0 + i * cs, z0 + (j + t) * cs] : [x0 + (i + t) * cs, z0 + j * cs]);
  };
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const v0 = g[j * nx + i];
      const v1 = g[j * nx + i + 1];
      const v2 = g[(j + 1) * nx + i + 1];
      const v3 = g[(j + 1) * nx + i];
      const in0 = v0 > level;
      const in1 = v1 > level;
      const in2 = v2 > level;
      const in3 = v3 > level;
      if (in0 === in1 && in1 === in2 && in2 === in3) continue;
      const E = [
        [in0, in1, key(i, j, 0)],
        [in1, in2, key(i + 1, j, 1)],
        [in2, in3, key(i, j + 1, 0)],
        [in3, in0, key(i, j, 1)],
      ];
      const cr = [];
      for (let e = 0; e < 4; e++) if (E[e][0] !== E[e][1]) cr.push({ e, exit: E[e][0], k: E[e][2] });
      for (const c of cr) point(c.k);
      if (cr.length === 2) {
        const ex = cr[0].exit ? cr[0] : cr[1];
        const en = cr[0].exit ? cr[1] : cr[0];
        segs.set(ex.k, en.k);
      } else if (cr.length === 4) {
        const centreIn = (v0 + v1 + v2 + v3) / 4 > level;
        for (let q = 0; q < 4; q++) {
          if (!cr[q].exit) continue;
          const en = centreIn ? cr[(q + 1) % 4] : cr[(q + 3) % 4];
          segs.set(cr[q].k, en.k);
        }
      }
    }
  }
  const loops = [];
  const seen = new Set();
  for (const start of segs.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let k = start;
    let guard = 0;
    while (!seen.has(k) && segs.has(k) && guard++ < 100000) {
      seen.add(k);
      loop.push(pts.get(k));
      k = segs.get(k);
    }
    if (loop.length >= 4 && k === start) loops.push(loop);
  }
  return loops;
}

export function area(loop) {
  let s = 0;
  for (let i = 0, n = loop.length; i < n; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export function chaikin(loop, iters = 2) {
  let p = loop;
  for (let it = 0; it < iters; it++) {
    const q = [];
    for (let i = 0, n = p.length; i < n; i++) {
      const a = p[i];
      const b = p[(i + 1) % n];
      q.push(
        [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
        [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
      );
    }
    p = q;
  }
  return p;
}

export function simplify(loop, minLen) {
  const out = [loop[0]];
  const m2 = minLen * minLen;
  for (let i = 1; i < loop.length; i++) {
    const a = out[out.length - 1];
    const b = loop[i];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    if (dx * dx + dz * dz >= m2) out.push(b);
  }
  return out;
}

export function inside(pt, loop) {
  let c = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[i];
    const b = loop[j];
    if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) {
      c = !c;
    }
  }
  return c;
}

export function shapes(loops) {
  const outers = [];
  const holes = [];
  for (const l of loops) {
    const A = area(l);
    (A > 0 ? outers : holes).push({ l, A: Math.abs(A) });
  }
  outers.sort((a, b) => a.A - b.A);
  const res = outers.map((o) => ({ outer: o.l, holes: [], A: o.A }));
  for (const h of holes) {
    const host = res.find((o) => o.A > h.A && inside(h.l[0], o.outer));
    if (host) host.holes.push(h.l);
  }
  return res.filter((s) => s.A > 0.6);
}

export function islandLayers(I, cell = 0.4) {
  const ext = I.R * REACH;
  const nx = Math.ceil((2 * ext) / cell) + 1;
  const x0 = I.x - ext;
  const z0 = I.z - ext;
  const g = sampleGrid((x, z) => islandField(I, x, z), x0, z0, cell, nx, nx);
  let top = -1e9;
  let sx = I.x;
  let sz = I.z;
  for (let j = 0; j < nx; j++) {
    for (let i = 0; i < nx; i++) {
      const v = g[j * nx + i];
      if (v > top) {
        top = v;
        sx = x0 + i * cell;
        sz = z0 + j * cell;
      }
    }
  }
  const layers = [];
  for (let l = 0; l * DH < top; l++) {
    const level = l * DH;
    const loops = contours(g, nx, nx, x0, z0, cell, level).map((lp) => simplify(chaikin(lp, 2), 0.14));
    const sh = shapes(loops);
    if (!sh.length) break;
    layers.push({ level, bottom: l === 0 ? -1.8 : level, top: level + DH, shapes: sh });
  }
  const peak = layers.length ? layers[layers.length - 1].top : DH;
  return { layers, summit: [sx, peak, sz], grid: { g, nx, x0, z0, cell } };
}
