import { RING } from './works.js';

export const SHORE = { cx: 0, cz: RING.cz, rx: 124, rz: 138 };
const TAU = Math.PI * 2;
const D = Math.PI / 180;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const win = (th, c, hw) => {
  const d = Math.abs(wrap(th - c * D)) / (hw * D);
  return d >= 1 ? 0 : (1 - d * d) * (1 - d * d);
};
const lerp = (a, b, t) => a + (b - a) * t;

export const FEATURES = [
  ['east headland', 22, 7.5, -18, 'headland'],
  ['south-west headland', 128, 7, -16, 'headland'],
  ['north-west headland', -140, 7.5, -15, 'headland'],
  ['south-east bay', 55, 13, 10, 'bay'],
  ['north-east bay', -38, 11, 9, 'bay'],
  ['cove at the pass', 84, 5, 6, 'cove'],
  ['cirque', 165, 9, 13, 'cirque'],
];

function shoreRaw(th) {
  const c = Math.cos(th);
  const s = Math.sin(th);
  let r = 1 / Math.hypot(c / SHORE.rx, s / SHORE.rz);
  r += 3.2 * Math.sin(5 * th + 1.1) + 2.0 * Math.sin(9 * th + 0.3) + 1.0 * Math.sin(17 * th + 2.0);
  for (const f of FEATURES) r += f[3] * win(th, f[1], f[2]);
  return r;
}

const N = 1440;
const TAB = new Float32Array(N + 1);
for (let i = 0; i <= N; i++) TAB[i] = shoreRaw((i / N) * TAU - Math.PI);

export function shoreR(th) {
  const f = ((wrap(th) + Math.PI) / TAU) * N;
  const i = Math.min(N - 1, Math.max(0, Math.floor(f)));
  const t = f - i;
  return TAB[i] + (TAB[i + 1] - TAB[i]) * t;
}

const bearing = (x, z) => Math.atan2(z - SHORE.cz, x - SHORE.cx);
export function shoreU(x, z) {
  return Math.hypot(x - SHORE.cx, z - SHORE.cz) / shoreR(bearing(x, z));
}

export function shoreGap(x, z, out) {
  const th = bearing(x, z);
  const r = Math.hypot(x - SHORE.cx, z - SHORE.cz);
  const R = shoreR(th);
  const dR = (shoreR(th + 0.004) - shoreR(th - 0.004)) / 0.008;
  const k = dR / Math.max(R, 1);
  const q = Math.sqrt(1 + k * k);
  if (out) {
    const cx = Math.cos(th);
    const sz = Math.sin(th);
    out[0] = (cx + k * sz) / q;
    out[1] = (sz - k * cx) / q;
  }
  return (R - r) / q;
}

export const LEVELS = [
  [0.75, 1.8, 3.1, 4.7, 6.6, 8.8, 11.4, 14.4, 17.8, 21.6, 26],
  [5, 9.5, 14.5, 20, 26, 33],
  [10, 17, 25, 34],
];
export const CARD_K = [1, 0.62, 0.55];
export const northK = (th) => win(th, -90, 62);
export const beachK = (th) => Math.max(win(th, 55, 10), win(th, -38, 8));
export const shelfPush = (th) => 6 * beachK(th) + 8 * win(th, 165, 7) + 2.5 * win(th, 2, 10);

const band = (th, a, b, soft) => {
  const t = wrap(th) / D;
  const d = t < a ? a - t : t > b ? t - b : 0;
  const u = Math.min(1, d / soft);
  return (1 - u * u) * (1 - u * u);
};
export const lowK = (th) => band(th, -150, -22, 18);

function rngS(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mkPeaks(n, seed) {
  const R = rngS(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push([
      ((i + (R() - 0.5) * 0.7) / n) * TAU - Math.PI,
      (0.6 + R() * 0.55) * (TAU / n),
      0.45 + 0.55 * Math.pow(R(), 0.7),
    ]);
  }
  return out;
}

const PEAKS = [null, mkPeaks(24, 101), mkPeaks(17, 211)];
export function peakK(L, th) {
  let m = 0;
  for (const [c, w, h] of PEAKS[L]) {
    const d = Math.abs(wrap(th - c)) / w;
    if (d < 1) m = Math.max(m, h * (1 - d));
  }
  return m;
}

const tallW = (th) => {
  const d = Math.abs(wrap(th + 158 * D)) / (6 * D);
  return d < 1 ? Math.pow(1 - d, 0.8) : 0;
};

export function layer(L, th, o = {}) {
  const R = shoreR(th);
  if (L === 0) {
    let H = 9.0 + 2.6 * Math.sin(3 * th + 0.4) + 1.6 * Math.sin(7 * th + 1.3) + 1.0 * Math.sin(13 * th + 2.2) + 0.5 * Math.sin(23 * th + 0.7);
    let W = 17 + 3.5 * Math.sin(4 * th + 0.5);
    let p = 0.72;
    let g = lowK(th);
    H = lerp(H, 4.4 + 0.7 * Math.sin(11 * th), g);
    W = lerp(W, 32, g);
    g = win(th, 2, 12);
    H = lerp(H, 20 + 1.4 * Math.sin(19 * th), g);
    W = lerp(W, 3.2, g);
    p = lerp(p, 1, g);
    g = win(th, 84, 7);
    H = lerp(H, 2.0, g);
    W = lerp(W, 14, g);
    g = win(th, 165, 14);
    H = lerp(H, 18 + 2.6 * Math.sin(9 * th), g);
    W = lerp(W, 8, g);
    g = win(th, 22, 8);
    H = lerp(H, 7.5, g);
    W = lerp(W, 15, g);
    p = lerp(p, 1.5, g);
    g = win(th, 128, 7.5);
    H = lerp(H, 6.8, g);
    W = lerp(W, 14, g);
    p = lerp(p, 1.5, g);
    g = win(th, -140, 8);
    H = lerp(H, 8.5, g);
    W = lerp(W, 15, g);
    p = lerp(p, 1.5, g);
    g = beachK(th);
    H = lerp(H, 6.5, g);
    o.H = Math.max(1.2, H);
    o.Hc = o.H;
    o.W = W;
    o.Wc = W;
    o.p = p;
    o.foot = R;
    o.push = shelfPush(th);
  } else if (L === 1) {
    const l0 = layer(0, th, {});
    let H = 22 + 5.5 * Math.sin(2 * th + 2.1) + 4.5 * Math.sin(5 * th + 0.3) + 2.8 * Math.sin(11 * th + 1.7);
    let g = lowK(th);
    H = lerp(H, 8.5 + 1.4 * Math.sin(7 * th), g);
    g = win(th, 84, 9);
    H = lerp(H, 11, g);
    const Hr = Math.max(H * (0.62 + 0.42 * peakK(1, th)), 50 * tallW(th));
    o.Hc = Math.min(Hr, Math.max(LEVELS[1][0] + 0.6, CARD_K[1] * H));
    o.H = Math.max(Hr, o.Hc);
    o.W = 24;
    o.Wc = 24 * 0.55;
    o.p = 0.85;
    o.push = 0;
    o.foot = l0.foot + l0.W + l0.push + Math.max(3.5, 7 + 4 * Math.sin(5 * th + 1));
  } else {
    const l1 = layer(1, th, {});
    let H = 33 + 7 * Math.sin(3 * th + 0.9) + 4.5 * Math.sin(7 * th + 2.0) + 2.6 * Math.sin(13 * th);
    const g = lowK(th);
    H = lerp(H, 12 + 1.8 * Math.sin(5 * th), g);
    const Hr = H * (0.62 + 0.42 * peakK(2, th));
    o.Hc = Math.min(Hr, Math.max(LEVELS[2][0] + 0.6, CARD_K[2] * H));
    o.H = Math.max(Hr, o.Hc);
    o.W = 34;
    o.Wc = 34 * 0.55;
    o.p = 0.9;
    o.push = 0;
    o.foot = l1.foot + l1.W + 8 + 5 * Math.sin(3 * th + 2.4);
  }
  return o;
}

export function layerBack(L, th) {
  if (L < 2) return layer(L + 1, th, {}).foot + 3;
  const o = layer(2, th, {});
  return o.foot + o.W + 100;
}

const tiltK = (L, k, th) =>
  0.2 * Math.sin((2 + ((k * 3 + L) % 5)) * th + k * 1.7 + L) + 0.08 * Math.sin((11 + ((k * 5 + L * 2) % 7)) * th + k * 0.9);
const wig = (L, k, th) =>
  [0.8, 1.3, 1.6][L] *
  (0.6 * Math.sin((23 + 6 * ((k * 5 + L) % 4)) * th + k * 2.3 + L) + 0.4 * Math.sin((41 + 7 * ((k * 3 + L * 2) % 5)) * th + k * 0.7));
const JOG_CELLS = [136, 76, 54];
const hsh = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const cellN = (L, th, salt) => {
  const u = ((wrap(th) + Math.PI) / TAU) * JOG_CELLS[L];
  const i = Math.floor(u);
  const t = u - i;
  const n = JOG_CELLS[L];
  const a = hsh((i % n) * 1.37 + salt);
  const b = hsh(((i + 1) % n) * 1.37 + salt);
  return (a + (b - a) * t) * 2 - 1;
};
const jogK = (L, th) => [0.68, 1.15, 1.5][L] * (1 + 2.4 * Math.max(win(th, 2, 12), win(th, 165, 14)));
const jog = (L, k, th) => jogK(L, th) * (0.72 * cellN(L, th, 3.1 + L * 7) + 0.28 * cellN(L, th, 11.7 + k * 5.3 + L * 7));

export function column(L, th, a) {
  a = a || layer(L, th, {});
  const Ls = LEVELS[L];
  const K = Ls.length;
  const out = new Array(K);
  const top = a.Hc;
  const L0 = L === 0 ? lerp(Ls[0], 0.35, beachK(th)) : Ls[0];
  let py = 0;
  let pr = 0;
  for (let k = 0; k < K; k++) {
    let y;
    let r;
    if (k === 0) {
      y = Math.min(L0, top);
      r = a.foot;
    } else {
      y = Math.min(Ls[k] + (Ls[k] - Ls[k - 1]) * tiltK(L, k, th), top);
      if (y <= py + 1e-4) {
        y = py;
        r = pr;
      } else {
        const t = Math.max(0, Math.min(1, (y - L0) / Math.max(top - L0, 1e-3)));
        r = a.foot + a.Wc * Math.pow(t, a.p) + a.push;
        if (y < top - 1e-4) r += wig(L, k, th) + jog(L, k, th);
        r = Math.max(r, pr + 0.3);
      }
    }
    out[k] = [y, r];
    py = y;
    pr = r;
  }
  return out;
}

export function level(L, k, th, o, lay) {
  const c = column(L, th, lay)[k];
  o.y = c[0];
  o.r = c[1];
  return o;
}

export function capOf(L, th, a, lv) {
  if (L === 0) return null;
  a = a || layer(L, th, {});
  lv = lv || column(L, th, a);
  const run = L === 1 ? 11 + 2.5 * Math.sin(5 * th + 1) + 7 * tallW(th) : 15 + 3.5 * Math.sin(4 * th + 2);
  const c0 = lv[lv.length - 1][1] + 2.2;
  const rr = c0 + run;
  return { c0, rr, rb: rr + run * 1.15, hc: a.Hc, hr: a.H };
}
