import * as THREE from 'three';
import { U, GLSL, LGT_N, LGT_K } from './shared.js';
import { rng, islandField } from './geo.js';

const V3 = THREE.Vector3;

const C = {
  paper: 0xF4F1E8,
  white: 0xFFFFFF,
  ink: 0x14204F,
  copper: 0xE0582B,
  copperDark: 0xB8421B,
  wood: 0xC98F5A,
  woodDark: 0x9C6B3F,
  plank: 0xE8CFA4,
  pane: 0xF8D98B,
  paneWarm: 0xFFE6A3,
  flame: 0xFF9F38,
  stone: 0xDCE3EC,
  stoneDark: 0xB7C3D4,
  slate: 0x5E6C84,
  teal: 0x358296,
  summer1: 0x56A16B,
  summer2: 0x73B877,
  summer3: 0x92CB84,
  autumn1: 0xE99D5E,
  autumn2: 0xD5744A,
  autumn3: 0xBA5640,
  winter1: 0xA8C0D8,
  winter2: 0xDDE8F2,
  winter3: 0xFFFFFF,
  spring1: 0xF2A9C0,
  spring2: 0xF7CFE0,
  spring3: 0x8FC77E,
  home1: 0x6BB074,
  home2: 0x92C67D,
  basalt: 0x3F4150,
  basaltDark: 0x292A36,
  basaltLight: 0x585B6E,
  lava: 0xFF5A1F,
  lavaBright: 0xFFC23D,
  smoke: 0xDCE2EC,
  vermilion: 0xC9341E,
  vermilionDark: 0x992415,
  gold: 0xE6B442,
  charcoal: 0x45434E,
};

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

const FACES = {
  px: { n: [1, 0, 0], q: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  nx: { n: [-1, 0, 0], q: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  py: { n: [0, 1, 0], q: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  ny: { n: [0, -1, 0], q: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
  pz: { n: [0, 0, 1], q: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  nz: { n: [0, 0, -1], q: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
};

function groundY(I, x, z) {
  const h = islandField(I, x, z);
  if (h <= 0.05) return null;
  return (Math.floor(h / 0.8) + 1) * 0.8;
}

function flatSpot(I, x, z, r = 0.9) {
  const y0 = groundY(I, x, z);
  if (y0 === null) return null;
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const yk = groundY(I, x + Math.cos(a) * r, z + Math.sin(a) * r);
    if (yk === null || Math.abs(yk - y0) > 0.1) return null;
  }
  return y0;
}

function createMeshBuilder() {
  const pos = [];
  const nor = [];
  const col = [];
  const bary = [];
  const lamp = [];
  const isl = [];
  const anim = []; // x: 0=none, 1=flutter, 2=spinY, 3=smoke, 4=sway, 5=spinLocalAxis, 6=flame
  const piv = [];
  const axis = [];

  const stack = [new THREE.Matrix4()];
  const top = () => stack[stack.length - 1];
  const P = (x, y, z) => new V3(x, y, z).applyMatrix4(top());
  const D = (x, y, z) => new V3(x, y, z).transformDirection(top()).normalize();

  let curIsl = 0;
  let curLamp = 0;
  let curAnim = [0, 0, 0, 0];
  let curPiv = [0, 0, 0];
  let curAxis = [0, 0, 1];

  function vert(X, N, c, bc) {
    pos.push(X.x, X.y, X.z);
    nor.push(N.x, N.y, N.z);
    col.push(c[0], c[1], c[2]);
    bary.push(bc[0], bc[1], bc[2]);
    lamp.push(curLamp);
    isl.push(curIsl);
    anim.push(curAnim[0], curAnim[1], curAnim[2], curAnim[3]);
    piv.push(curPiv[0], curPiv[1], curPiv[2]);
    axis.push(curAxis[0], curAxis[1], curAxis[2]);
  }

  function tri(p0, p1, p2, n0, n1, n2, c, e01, e12, e20) {
    const hx = e12 ? 0 : 1;
    const hy = e20 ? 0 : 1;
    const hz = e01 ? 0 : 1;
    vert(p0, n0, c, [1, hy, hz]);
    vert(p1, n1, c, [hx, 1, hz]);
    vert(p2, n2, c, [hx, hy, 1]);
  }

  function quad(a, b, c, d, na, nb, nc, nd, colArr, mask) {
    tri(a, b, c, na, nb, nc, colArr, mask & 1, mask & 2, 0);
    tri(a, c, d, na, nc, nd, colArr, 0, mask & 4, mask & 8);
  }

  const lights = Array.from({ length: LGT_N }, () => []);

  const b = {
    setIsland(idx) {
      curIsl = idx;
    },
    setAnim(kind = 0, speed = 1, phase = 0, amp = 1, pivotLocal = [0, 0, 0], axisLocal = [0, 0, 1]) {
      curAnim = [kind, speed, phase, amp];
      const wp = P(...pivotLocal);
      curPiv = [wp.x, wp.y, wp.z];
      const wa = D(...axisLocal);
      curAxis = [wa.x, wa.y, wa.z];
    },
    clearAnim() {
      curAnim = [0, 0, 0, 0];
      curPiv = [0, 0, 0];
      curAxis = [0, 0, 1];
    },
    withLamp(val, fn) {
      const prev = curLamp;
      curLamp = val;
      fn();
      curLamp = prev;
    },
    addLight(localPos, r = 6.2, colorIdx = 0) {
      const wp = P(...localPos);
      if (lights[curIsl] && lights[curIsl].length < LGT_K) {
        lights[curIsl].push({ x: wp.x, y: wp.y, z: wp.z, w: colorIdx * 16 + Math.min(15.5, r) });
      }
    },
    push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
      const m = new THREE.Matrix4().compose(
        new V3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
        new V3(1, 1, 1),
      );
      stack.push(top().clone().multiply(m));
    },
    pop() {
      stack.pop();
    },
    box(c, s, o = {}) {
      for (const f in FACES) {
        if (o.skip && o.skip.includes(f)) continue;
        const F = FACES[f];
        const p = F.q.map((k) => P(c[0] + (k[0] * s[0]) / 2, c[1] + (k[1] * s[1]) / 2, c[2] + (k[2] * s[2]) / 2));
        const n = D(...F.n);
        const ch = o.cols && o.cols[f] !== undefined ? o.cols[f] : o.col;
        quad(p[0], p[1], p[2], p[3], n, n, n, n, hex(ch), o.ink ?? 15);
      }
    },
    cyl(c, r, h, o = {}) {
      const n = o.seg || 10;
      const r2 = o.r2 ?? r;
      const colArr = hex(o.col);
      const capArr = hex(o.cap ?? o.col);
      const slope = (r - r2) / Math.max(0.001, h);
      const at = (a, y, rr) => P(c[0] + Math.cos(a) * rr, c[1] + y, c[2] + Math.sin(a) * rr);
      const nr = (a) => D(Math.cos(a), slope, Math.sin(a));
      const T = P(c[0], c[1] + h, c[2]);
      const B = P(c[0], c[1], c[2]);
      const up = D(0, 1, 0);
      const dn = D(0, -1, 0);
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2;
        const a1 = ((k + 1) / n) * Math.PI * 2;
        const b0 = at(a0, 0, r);
        const b1 = at(a1, 0, r);
        const t0 = at(a0, h, r2);
        const t1 = at(a1, h, r2);
        if (!o.noSide) quad(b1, b0, t0, t1, nr(a1), nr(a0), nr(a0), nr(a1), colArr, o.ink ?? 5);
        if (!o.noTop && r2 > 0.005) tri(T, t1, t0, up, up, up, capArr, 0, 1, 0);
        if (!o.noBot && r > 0.005) tri(B, b0, b1, dn, dn, dn, capArr, 0, 1, 0);
      }
    },
    prism(pts, z0, z1, o = {}) {
      let Q = pts.map((p) => new THREE.Vector2(p[0], p[1]));
      if (THREE.ShapeUtils.isClockWise(Q)) Q = Q.reverse();
      const n = Q.length;
      const tris = THREE.ShapeUtils.triangulateShape(Q, []);
      const colArr = hex(o.col);
      const fN = D(0, 0, 1);
      const bN = D(0, 0, -1);
      const inked = o.ink !== 0;
      const edge = (i, j) => inked && ((j - i + n) % n === 1 || (i - j + n) % n === 1);
      for (const [i, j, k] of tris) {
        const A2 = Q[i];
        const B2 = Q[j];
        const C2 = Q[k];
        const ccw = (B2.x - A2.x) * (C2.y - A2.y) - (B2.y - A2.y) * (C2.x - A2.x) > 0;
        const [a, bb, cc] = ccw ? [i, j, k] : [i, k, j];
        const Fp = (m) => P(Q[m].x, Q[m].y, z1);
        const Bp = (m) => P(Q[m].x, Q[m].y, z0);
        tri(Fp(a), Fp(bb), Fp(cc), fN, fN, fN, colArr, edge(a, bb), edge(bb, cc), edge(cc, a));
        tri(Bp(a), Bp(cc), Bp(bb), bN, bN, bN, colArr, edge(a, cc), edge(cc, bb), edge(bb, a));
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const A2 = Q[i];
        const B2 = Q[j];
        const L = Math.hypot(B2.x - A2.x, B2.y - A2.y) || 1;
        const nn = D((B2.y - A2.y) / L, -(B2.x - A2.x) / L, 0);
        quad(
          P(A2.x, A2.y, z0), P(B2.x, B2.y, z0), P(B2.x, B2.y, z1), P(A2.x, A2.y, z1),
          nn, nn, nn, nn, colArr, inked ? 15 : 0,
        );
      }
    },
    contactShadow(x, y, z, rx = 1.6, rz = 1.4) {
      b.push(x, y + 0.014, z, 0);
      b.box([0, 0, 0], [rx * 2, 0.02, rz * 2], { col: 0xB6C1D4, skip: 'ny', ink: 0 });
      b.pop();
    },
    lantern(x, y, z, h = 1.1) {
      b.cyl([x, y, z], 0.05, h, { col: C.ink, seg: 5, noBot: true, noTop: true });
      b.box([x, y + h + 0.02, z], [0.22, 0.04, 0.22], { col: C.ink });
      b.withLamp(1, () => {
        b.box([x, y + h + 0.16, z], [0.16, 0.24, 0.16], { col: C.pane, skip: 'ny,py' });
      });
      b.cyl([x, y + h + 0.28, z], 0.16, 0.12, { col: C.ink, r2: 0.02, seg: 4, noBot: true });
      b.addLight([x, y + h + 0.16, z], 5.2, 0);
    },
    campfire(x, y, z) {
      for (let k = 0; k < 6; k++) {
        const a = k * 1.047 + 0.3;
        b.box([x + Math.cos(a) * 0.3, y + 0.05, z + Math.sin(a) * 0.3], [0.16, 0.1, 0.14], { col: C.stoneDark, skip: 'ny' });
      }
      for (let k = 0; k < 3; k++) {
        b.push(x, y, z, k * 2.094);
        b.push(0.13, 0.02, 0, 0, 0, 0.75);
        b.box([0, 0.17, 0], [0.07, 0.36, 0.07], { col: C.woodDark, skip: 'ny' });
        b.pop();
        b.pop();
      }
      b.withLamp(2, () => {
        b.setAnim(6, 5.5, x + z, 0.16, [x, y + 0.08, z]);
        b.cyl([x, y + 0.08, z], 0.16, 0.38, { col: C.flame, r2: 0.02, seg: 5, noBot: true });
        b.cyl([x + 0.05, y + 0.08, z - 0.04], 0.09, 0.54, { col: C.paneWarm, r2: 0.01, seg: 4, noBot: true });
        b.clearAnim();
      });
      b.addLight([x, y + 0.45, z], 5.8, 0);
    },
    windmill(x, y, z, yaw = 0, s = 1) {
      b.push(x, y, z, yaw);
      b.cyl([0, 0, 0], 0.88 * s, 0.35 * s, { r2: 0.82 * s, col: C.stoneDark, seg: 8 });
      b.cyl([0, 0.35 * s, 0], 0.78 * s, 2.05 * s, { r2: 0.56 * s, col: C.paper, seg: 8 });
      b.cyl([0, 2.4 * s, 0], 0.62 * s, 0.55 * s, { r2: 0.06 * s, col: C.copper, seg: 8, noBot: true });
      b.box([0, 0.45 * s, 0.74 * s], [0.34 * s, 0.65 * s, 0.08 * s], { col: C.woodDark });
      b.withLamp(1, () => {
        b.box([0, 1.55 * s, 0.64 * s], [0.28 * s, 0.32 * s, 0.06 * s], { col: C.pane });
      });
      // Rotating hub + 4 sails around local Z
      b.push(0, 2.15 * s, 0.68 * s, 0);
      b.setAnim(5, 1.25, 0.4, 1, [0, 0, 0], [0, 0, 1]);
      b.cyl([0, 0, -0.08 * s], 0.1 * s, 0.18 * s, { col: C.ink, seg: 6 });
      for (let k = 0; k < 4; k++) {
        b.push(0, 0, 0, 0, 0, (k * Math.PI) / 2);
        b.box([0, 0.88 * s, 0.02 * s], [0.06 * s, 1.7 * s, 0.04 * s], { col: C.ink });
        b.box([0.19 * s, 1.05 * s, 0], [0.32 * s, 1.25 * s, 0.025 * s], { col: k % 2 ? C.paper : C.plank });
        b.pop();
      }
      b.clearAnim();
      b.pop();
      b.pop();
    },
    crane(x, y, z, yaw = 0) {
      b.push(x, y, z, yaw);
      b.box([0, 0.12, 0], [0.65, 0.24, 0.65], { col: C.stoneDark, skip: 'ny' });
      b.box([0, 1.1, 0], [0.16, 1.9, 0.16], { col: C.woodDark });
      b.push(0, 1.85, 0, 0, -0.45, 0);
      b.box([0, 0, 0.85], [0.12, 0.12, 1.9], { col: C.wood });
      b.pop();
      // Hanging cable & crate
      b.box([0, 1.78, 1.52], [0.03, 1.15, 0.03], { col: C.ink, ink: 0 });
      b.box([0, 1.15, 1.52], [0.42, 0.42, 0.42], { col: C.plank });
      b.pop();
    },
    crates(x, y, z, yaw = 0) {
      b.push(x, y, z, yaw);
      b.box([0, 0.2, 0], [0.44, 0.4, 0.44], { col: C.wood, skip: 'ny' });
      b.box([0.48, 0.16, 0.1], [0.34, 0.32, 0.34], { col: C.plank, skip: 'ny' });
      b.box([0.1, 0.54, 0.04], [0.3, 0.28, 0.3], { col: C.plank });
      b.cyl([-0.42, 0, 0.16], 0.18, 0.42, { r2: 0.16, col: C.woodDark, seg: 8, noBot: true });
      b.cyl([-0.42, 0.18, 0.16], 0.19, 0.05, { r2: 0.19, col: C.ink, seg: 8, noBot: true, noTop: true });
      b.pop();
    },
    bench(x, y, z, yaw = 0) {
      b.push(x, y, z, yaw);
      b.box([0, 0.24, 0], [0.92, 0.06, 0.34], { col: C.wood });
      b.box([0, 0.48, -0.14], [0.92, 0.26, 0.05], { col: C.plank });
      b.box([-0.36, 0.12, 0], [0.07, 0.24, 0.3], { col: C.ink, skip: 'ny' });
      b.box([0.36, 0.12, 0], [0.07, 0.24, 0.3], { col: C.ink, skip: 'ny' });
      b.pop();
    },
    signpost(x, y, z, yaw = 0) {
      b.push(x, y, z, yaw);
      b.cyl([0, 0, 0], 0.05, 1.15, { col: C.ink, seg: 5, noBot: true });
      b.box([0.16, 0.96, 0], [0.52, 0.16, 0.05], { col: C.plank });
      b.box([-0.14, 0.74, 0.04], [0.46, 0.15, 0.05], { col: C.copper });
      b.pop();
    },
    bunting(x0, y0, z0, x1, y1, z1, n = 6) {
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const px = x0 + (x1 - x0) * t;
        const pz = z0 + (z1 - z0) * t;
        const py = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 0.32;
        const ang = Math.atan2(x1 - x0, z1 - z0);
        b.push(px, py, pz, ang);
        b.prism([[-0.11, 0], [0.11, 0], [0, -0.22]], -0.015, 0.015, {
          col: i % 3 === 0 ? C.copper : i % 3 === 1 ? C.paper : C.ink,
          ink: 0,
        });
        b.pop();
      }
    },
    bridge(x, y, z, yaw = 0, len = 3.2) {
      b.push(x, y, z, yaw);
      const segs = 7;
      for (let i = 0; i < segs; i++) {
        const t = (i + 0.5) / segs - 0.5;
        const pz = t * len;
        const py = 0.24 * Math.cos(t * Math.PI) + 0.08;
        const rx = -t * 0.45;
        b.push(0, py, pz, 0, rx, 0);
        b.box([0, 0, 0], [1.1, 0.08, len / segs - 0.04], { col: i % 2 ? C.plank : C.wood });
        b.pop();
      }
      for (const sx of [-0.5, 0.5]) {
        for (const pz of [-len * 0.42, 0, len * 0.42]) {
          const py = 0.24 * Math.cos((pz / len) * Math.PI) + 0.08;
          b.box([sx, py + 0.26, pz], [0.07, 0.52, 0.07], { col: C.ink });
        }
        b.box([sx, 0.72, 0], [0.06, 0.06, len * 0.92], { col: C.woodDark });
      }
      b.pop();
    },
    rowboat(x, y, z, yaw = 0) {
      b.push(x, y, z, yaw);
      b.setAnim(4, 1.8, x + z, 0.025, [0, 0, 0]);
      b.box([0, 0.14, 0], [0.76, 0.22, 1.55], { col: C.wood });
      b.box([0, 0.28, 0.85], [0.36, 0.18, 0.32], { col: C.copper });
      b.box([0, 0.24, -0.05], [0.68, 0.06, 0.22], { col: C.plank });
      b.box([0, 0.24, 0.35], [0.62, 0.06, 0.2], { col: C.plank });
      // Oars
      b.box([0.42, 0.28, 0.05], [0.05, 0.04, 1.05], { col: C.ink });
      b.box([-0.42, 0.28, 0.05], [0.05, 0.04, 1.05], { col: C.ink });
      b.clearAnim();
      b.pop();
    },
    flowerCluster(x, y, z, colHex = C.spring1) {
      b.push(x, y, z, x * 1.1);
      b.cyl([0, 0, 0], 0.32, 0.24, { r2: 0.22, col: C.summer2, seg: 6, noBot: true });
      b.cyl([0.12, 0.18, 0.08], 0.14, 0.14, { r2: 0.08, col: colHex, seg: 5, noBot: true });
      b.cyl([-0.14, 0.16, -0.06], 0.12, 0.13, { r2: 0.07, col: C.paneWarm, seg: 5, noBot: true });
      b.pop();
    },
    puff(x, y, z, r, sy, cDark, cMid, cLight, seed = 0) {
      const phi = (1 + Math.sqrt(5)) / 2;
      const center = P(x, y, z);
      const R = rng(Math.round((seed + x * 13.7 + z * 29.3) * 997));
      const rawV = [
        [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
        [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
        [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
      ].map((p) => {
        const l = Math.hypot(p[0], p[1], p[2]);
        const k = (r * (0.85 + 0.28 * R())) / l;
        return P(x + p[0] * k, y + p[1] * k * sy, z + p[2] * k);
      });
      const faces = [
        [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
        [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
        [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
      ];
      const darkArr = hex(cDark);
      const midArr = hex(cMid);
      const lightArr = hex(cLight);
      const vAB = new V3();
      const vAC = new V3();
      const fn = new V3();
      const toC = new V3();
      for (let f = 0; f < faces.length; f++) {
        let [ia, ib, ic] = faces[f];
        let a = rawV[ia];
        let bPt = rawV[ib];
        let cPt = rawV[ic];
        vAB.subVectors(bPt, a);
        vAC.subVectors(cPt, a);
        fn.crossVectors(vAB, vAC).normalize();
        toC.copy(a).add(bPt).add(cPt).multiplyScalar(1 / 3).sub(center);
        if (fn.dot(toC) < 0) {
          const tmp = bPt;
          bPt = cPt;
          cPt = tmp;
          fn.negate();
        }
        const my = toC.y;
        const colArr = my > 0.24 * r * sy ? lightArr : my > -0.18 * r * sy ? midArr : darkArr;
        const rimEdge = Math.abs(my) < 0.25 * r * sy && f % 4 === 0 ? 1 : 0;
        tri(a, bPt, cPt, fn, fn, fn, colArr, rimEdge, 0, 0);
      }
    },
    pineTree(x, y, z, s = 1, c1 = C.summer1, c2 = C.summer2, c3 = C.summer3, { snowCap = false } = {}) {
      const ph = x * 0.7 + z * 1.1;
      const leanX = Math.sin(x * 2.1 + z) * 0.06 * s;
      const leanZ = Math.cos(z * 1.9 - x) * 0.06 * s;
      b.push(x, y, z, x * 1.3 + z * 0.7);
      // Tapered trunk
      b.cyl([0, 0, 0], 0.14 * s, 0.78 * s, { r2: 0.085 * s, col: C.woodDark, seg: 6, noBot: true });
      b.setAnim(4, 1.5, ph, 0.032, [0, 0.4 * s, 0]);
      const tiers = [
        { rad: 1.02 * s, h: 1.02 * s, y0: 0.52 * s, col: c1, rot: 0.0 },
        { rad: 0.84 * s, h: 0.96 * s, y0: 1.06 * s, col: c2, rot: 0.45 },
        { rad: 0.64 * s, h: 0.86 * s, y0: 1.62 * s, col: c2, rot: 0.9 },
        { rad: 0.44 * s, h: 0.76 * s, y0: 2.12 * s, col: snowCap ? C.white : c3, rot: 1.35 },
      ];
      tiers.forEach((tr, ti) => {
        const k = ti / 3;
        b.push(leanX * k, tr.y0, leanZ * k, tr.rot);
        b.cyl([0, 0, 0], tr.rad, tr.h, { r2: 0.04 * s, col: tr.col, seg: 7 });
        if (snowCap && ti < 3) {
          b.cyl([0, tr.h * 0.52, 0], tr.rad * 0.5, tr.h * 0.5, { r2: 0.035 * s, col: C.white, seg: 7, noBot: true });
        }
        b.pop();
      });
      b.clearAnim();
      b.pop();
    },
    roundTree(x, y, z, s = 1, c1 = C.summer1, c2 = C.summer2, c3 = C.summer3) {
      const ph = x * 0.9 + z * 0.6;
      const yaw = x * 1.7 + z * 2.3;
      b.push(x, y, z, yaw);
      // Main leaning lower trunk + upper fork
      b.cyl([0, 0, 0], 0.14 * s, 0.62 * s, { r2: 0.105 * s, col: C.woodDark, seg: 6, noBot: true });
      b.push(0, 0.55 * s, 0, 0, 0.12, -0.08);
      b.cyl([0, 0, 0], 0.105 * s, 0.55 * s, { r2: 0.075 * s, col: C.woodDark, seg: 6, noBot: true });
      // Angled woody bough
      b.push(0, 0.34 * s, 0, 0.6, 0.55, 0);
      b.cyl([0, 0, 0], 0.06 * s, 0.48 * s, { r2: 0.038 * s, col: C.woodDark, seg: 5, noBot: true });
      b.pop();
      b.setAnim(4, 1.35, ph, 0.028, [0, 0.5 * s, 0]);
      // Asymmetrical 3-puff faceted canopy
      b.puff(0.0, 0.92 * s, 0.0, 0.72 * s, 0.84, c1, c2, c3, ph + 1);
      b.puff(0.42 * s, 0.72 * s, 0.24 * s, 0.48 * s, 0.8, c1, c2, c3, ph + 7);
      b.puff(-0.24 * s, 1.24 * s, -0.14 * s, 0.44 * s, 0.88, c2, c2, c3, ph + 13);
      b.clearAnim();
      b.pop();
      b.pop();
    },
    rock(x, y, z, s = 1, colHex = C.stoneDark, colHex2 = C.stone) {
      b.push(x, y - 0.04 * s, z, x * 0.7 + z * 0.9);
      b.push(0, 0, 0, 0.2, 0.08, -0.06);
      b.cyl([0, 0, 0], 0.46 * s, 0.38 * s, { r2: 0.24 * s, col: colHex, cap: colHex2, seg: 6, noBot: true });
      b.pop();
      b.push(0.28 * s, 0, -0.14 * s, 1.1, -0.1, 0.12);
      b.cyl([0, 0, 0], 0.3 * s, 0.52 * s, { r2: 0.12 * s, col: colHex2, cap: colHex2, seg: 5, noBot: true });
      b.pop();
      b.push(-0.26 * s, 0, 0.2 * s, 2.3, 0.06, -0.1);
      b.cyl([0, 0, 0], 0.24 * s, 0.26 * s, { r2: 0.14 * s, col: colHex, seg: 5, noBot: true });
      b.pop();
      b.pop();
    },
    pier(x, y, z, yaw, len = 4.8, w = 1.35, withCrane = false) {
      b.push(x, y, z, yaw);
      const nPosts = 4;
      for (let i = 0; i < nPosts; i++) {
        const pz = 0.6 + (i / (nPosts - 1)) * (len - 0.8);
        for (const sx of [-1, 1]) {
          b.box([sx * (w * 0.44), -0.6, pz], [0.14, 1.5, 0.14], { col: C.woodDark, skip: 'ny' });
        }
      }
      const planks = 9;
      for (let i = 0; i < planks; i++) {
        const pz = (i + 0.5) * (len / planks);
        b.box([0, 0.12, pz], [w, 0.09, len / planks - 0.07], { col: i % 2 ? C.plank : C.wood });
      }
      b.lantern(-w * 0.42, 0.16, len - 0.35, 0.85);
      b.box([w * 0.4, 0.28, len - 0.3], [0.14, 0.24, 0.14], { col: C.ink });
      if (withCrane) b.crane(w * 0.25, 0.16, len * 0.55, 0.9);
      b.crates(-w * 0.18, 0.16, len * 0.3, 0.2);
      b.pop();
    },
    buildGeometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aBary', new THREE.Float32BufferAttribute(bary, 3));
      g.setAttribute('aLamp', new THREE.Float32BufferAttribute(lamp, 1));
      g.setAttribute('aIsl', new THREE.Float32BufferAttribute(isl, 1));
      g.setAttribute('aAnim', new THREE.Float32BufferAttribute(anim, 4));
      g.setAttribute('aPiv', new THREE.Float32BufferAttribute(piv, 3));
      g.setAttribute('aAxis', new THREE.Float32BufferAttribute(axis, 3));
      g.computeBoundingSphere();

      const arr = U.uLgt.value;
      arr.fill(0);
      for (let i = 0; i < LGT_N; i++) {
        const list = lights[i];
        for (let j = 0; j < list.length && j < LGT_K; j++) {
          const o = (i * LGT_K + j) * 4;
          arr[o] = list[j].x;
          arr[o + 1] = list[j].y;
          arr[o + 2] = list[j].z;
          arr[o + 3] = list[j].w;
        }
      }
      return g;
    },
  };
  return b;
}

function scatterProps(b, I, summit, { trees = 13, rocks = 5, flowers = 5, kind = 'pine', cols, snowCap = false, flowerCol = C.spring1, rockCol = C.stoneDark, rockCol2 = C.stone, reserved = [] }) {
  const R = rng(I.seed * 313 + 7);
  const placed = reserved.length ? [...reserved] : [[summit[0], summit[2], 3.8]];

  for (let t = 0; t < trees * 8 && placed.length < trees + 1 + reserved.length; t++) {
    const a = R() * Math.PI * 2;
    const rad = 2.8 + R() * (I.R * 0.72);
    const x = I.x + Math.cos(a) * rad;
    const z = I.z + Math.sin(a) * rad;
    const y = flatSpot(I, x, z, 0.7);
    if (y === null || y > summit[1] + 0.1) continue;
    if (placed.some(([px, pz, pr]) => Math.hypot(x - px, z - pz) < pr)) continue;
    placed.push([x, z, 1.35]);
    const sc = 0.8 + R() * 0.5;
    if (kind === 'pine') b.pineTree(x, y, z, sc, cols[0], cols[1], cols[2], { snowCap });
    else if (kind === 'round') b.roundTree(x, y, z, sc, cols[2] ?? cols[1], cols[1], cols[0]);
    else {
      if (R() < 0.55) b.pineTree(x, y, z, sc, cols[0], cols[1], cols[2], { snowCap });
      else b.roundTree(x, y, z, sc, cols[0], cols[1], cols[2]);
    }
  }

  for (let f = 0; f < flowers * 6; f++) {
    const a = R() * Math.PI * 2;
    const rad = 2.2 + R() * (I.R * 0.75);
    const x = I.x + Math.cos(a) * rad;
    const z = I.z + Math.sin(a) * rad;
    const y = flatSpot(I, x, z, 0.4);
    if (y === null) continue;
    if (placed.some(([px, pz]) => Math.hypot(x - px, z - pz) < 1.1)) continue;
    placed.push([x, z, 0.8]);
    b.flowerCluster(x, y, z, flowerCol);
    if (--flowers <= 0) break;
  }

  for (let r = 0; r < rocks * 6; r++) {
    const a = R() * Math.PI * 2;
    const rad = 2.5 + R() * (I.R * 0.78);
    const x = I.x + Math.cos(a) * rad;
    const z = I.z + Math.sin(a) * rad;
    const y = groundY(I, x, z);
    if (y === null || y > 2.6) continue;
    if (placed.some(([px, pz]) => Math.hypot(x - px, z - pz) < 1.25)) continue;
    placed.push([x, z, 1.0]);
    b.rock(x, y, z, 0.65 + R() * 0.6, rockCol, rockCol2);
    if (--rocks <= 0) break;
  }
}

function buildAtelier(b, I, summit) {
  const [, sy] = summit;
  const ax = I.x - 0.6;
  const az = I.z - 3.2;
  const yaw = -0.55;
  const reserved = [[ax, az, 4.0]];

  // Cottage chimney smoke puffs & night lights (static geometry comes from /models/atelier-cottage.glb)
  b.push(ax, sy, az, yaw);
  for (let k = 0; k < 4; k++) {
    b.setAnim(3, 0.65, k * 0.25, 1, [0.78, 3.16, -0.46]);
    b.cyl([0.78, 3.16, -0.46], 0.22 - k * 0.02, 0.22, { r2: 0.18, col: C.white, seg: 6 });
    b.clearAnim();
  }
  b.addLight([0, 1.3, 1.6], 6.8, 0);
  b.addLight([0, 1.5, -1.4], 5.5, 0);
  b.addLight([-2.2, 1.0, 0.5], 5.0, 0);
  b.pop();

  // Secondary Windmill placement metadata (geometry comes from /models/atelier-windmill.glb)
  let windmill = null;
  for (const ang of [0.15, 0.55, 1.0, 2.3]) {
    const wx = I.x + Math.cos(ang) * 4.5;
    const wz = I.z + Math.sin(ang) * 4.5;
    const wy = flatSpot(I, wx, wz, 1.1);
    if (wy !== null && Math.hypot(wx - ax, wz - az) >= 4.2) {
      windmill = { pos: [wx, wy, wz], yaw: -ang + 0.6, scale: 0.95 };
      reserved.push([wx, wz, 2.4]);
      break;
    }
  }

  // Pier + Crane + Moored Rowboat
  const pa = 0.85;
  const px = I.x + Math.cos(pa) * (I.R * 0.72);
  const pz = I.z + Math.sin(pa) * (I.R * 0.72);
  const pyaw = pa - Math.PI / 2 + 0.5;
  b.pier(px, 0.12, pz, pyaw, 4.8, 1.35, true);
  b.rowboat(px + Math.sin(pyaw) * 3.8 + 1.5, 0.02, pz + Math.cos(pyaw) * 3.8 + 0.9, pyaw + 0.3);

  scatterProps(b, I, summit, {
    trees: 12, rocks: 5, flowers: 5, kind: 'mix',
    cols: [C.summer1, C.summer2, C.summer3], flowerCol: C.copper, reserved,
  });

  return {
    anchor: [ax, sy, az],
    atelier: { pos: [ax, sy, az], yaw },
    windmill,
  };
}

function buildBeacon(b, I, summit) {
  const [, sy] = summit;
  const bx = I.x + 2.8;
  const bz = I.z - 2.6;
  const yaw = 0.75;
  const reserved = [[bx, bz, 3.6]];
  const beamOrigin = [bx, sy + 5.42, bz];

  // Keeper chimney smoke puffs & night lights (static geometry comes from /models/beacon-lighthouse.glb)
  b.push(bx, sy, bz, yaw);
  for (let k = 0; k < 3; k++) {
    b.setAnim(3, 0.55, k * 0.33, 1, [1.93, 2.08, 0.0]);
    b.cyl([1.93, 2.08, 0.0], 0.16, 0.16, { r2: 0.13, col: C.white, seg: 6 });
    b.clearAnim();
  }
  b.addLight([0, 5.42, 0], 10.5, 0);
  b.addLight([1.5, 0.9, 1.2], 6.0, 0);
  b.addLight([-1.5, 1.0, 1.0], 5.0, 0);
  b.pop();

  // Campfire + benches on an autumn terrace
  for (const ang of [2.5, 2.1, -2.5]) {
    const cx = I.x + Math.cos(ang) * 4.2;
    const cz = I.z + Math.sin(ang) * 4.2;
    const cy = flatSpot(I, cx, cz, 1.0);
    if (cy !== null && Math.hypot(cx - bx, cz - bz) >= 4.2) {
      b.campfire(cx, cy, cz);
      b.bench(cx + 0.95, cy, cz + 0.2, -Math.PI / 2);
      b.bench(cx - 0.95, cy, cz - 0.2, Math.PI / 2);
      reserved.push([cx, cz, 2.2]);
      break;
    }
  }

  // Supply jetty + moored rowboat
  const pa = -0.3;
  const px = I.x + Math.cos(pa) * (I.R * 0.7);
  const pz = I.z + Math.sin(pa) * (I.R * 0.7);
  const pyaw = pa - Math.PI / 2 + 0.4;
  b.pier(px, 0.12, pz, pyaw, 4.2, 1.2, false);
  b.rowboat(px + Math.sin(pyaw) * 3.4 + 1.2, 0.02, pz + Math.cos(pyaw) * 3.4 - 0.8, pyaw + 0.6);

  scatterProps(b, I, summit, {
    trees: 12, rocks: 6, flowers: 0, kind: 'round',
    cols: [C.autumn1, C.autumn2, C.autumn3], reserved,
  });

  return {
    beamOrigin,
    anchor: [bx, sy, bz],
    beacon: { pos: [bx, sy, bz], yaw },
  };
}

function buildCinema(b, I, summit) {
  const [, sy] = summit;
  const cx = I.x - 1.4;
  const cz = I.z + 1.4;
  const yaw = 0.85;
  const reserved = [
    [cx, cz, 4.2],
    [cx + Math.sin(yaw) * 2.8, cz + Math.cos(yaw) * 2.8, 2.4],
  ];

  // Night lights (static geometry comes from /models/cinema-hall.glb)
  b.push(cx, sy, cz, yaw);
  b.addLight([0, 1.6, 1.75], 7.0, 0);
  b.addLight([0, 1.4, 3.1], 6.5, 2);
  b.addLight([0, 2.2, 0], 5.5, 2);
  b.pop();

  // Arched Japanese footbridge placement metadata (geometry comes from /models/cinema-bridge.glb)
  let bridge = null;
  for (const ang of [0.35, -0.35, 1.2, 2.5]) {
    const bx = I.x + Math.cos(ang) * 5.0;
    const bz = I.z + Math.sin(ang) * 5.0;
    const by = flatSpot(I, bx, bz, 1.1);
    if (by !== null && Math.hypot(bx - cx, bz - cz) >= 4.8) {
      bridge = { pos: [bx, by, bz], yaw: ang + 0.5 };
      b.addLight([bx, by + 0.7, bz], 4.5, 0);
      reserved.push([bx, bz, 2.3]);
      break;
    }
  }

  scatterProps(b, I, summit, {
    trees: 14, rocks: 3, flowers: 0, kind: 'round',
    cols: [C.spring2, C.spring1, 0xDF8AA8], reserved,
  });

  return {
    anchor: [cx, sy, cz],
    cinema: { pos: [cx, sy, cz], yaw },
    bridge,
  };
}

function buildObservatory(b, I, summit) {
  const [, sy] = summit;
  const ox = I.x + 2.3;
  const oz = I.z + 1.0;
  const yaw = -1.05;
  const reserved = [[ox, oz, 3.9]];

  // Star-Chart Library chimney smoke puffs & night lights (static geometry comes from /models/frost-observatory.glb)
  b.push(ox, sy, oz, yaw);
  for (let k = 0; k < 3; k++) {
    b.setAnim(3, 0.5, k * 0.33, 1, [-2.47, 1.84, -0.65]);
    b.cyl([-2.47, 1.84, -0.65], 0.14, 0.14, { r2: 0.11, col: C.white, seg: 6 });
    b.clearAnim();
  }
  b.addLight([0, 1.4, 1.65], 6.8, 3);
  b.addLight([0, 2.4, 0], 5.8, 1);
  b.addLight([-2.0, 0.8, 0.6], 5.0, 0);
  b.pop();

  // Winter Campfire on nearby terrace
  for (const ang of [-2.4, -1.9, 2.7, -0.8]) {
    const cx = I.x + Math.cos(ang) * 4.2;
    const cz = I.z + Math.sin(ang) * 4.2;
    const cy = flatSpot(I, cx, cz, 0.95);
    if (cy !== null && Math.hypot(cx - ox, cz - oz) >= 4.2) {
      b.campfire(cx, cy, cz);
      b.bench(cx + 0.9, cy, cz, -Math.PI / 2);
      reserved.push([cx, cz, 2.0]);
      break;
    }
  }

  // Ice-shelf jetty + moored rowboat
  const pa = 2.4;
  const px = I.x + Math.cos(pa) * (I.R * 0.72);
  const pz = I.z + Math.sin(pa) * (I.R * 0.72);
  const pyaw = pa - Math.PI / 2 + 0.4;
  b.pier(px, 0.12, pz, pyaw, 4.1, 1.2, false);
  b.rowboat(px + Math.sin(pyaw) * 3.4 - 1.2, 0.02, pz + Math.cos(pyaw) * 3.4 + 0.9, pyaw - 0.5);

  scatterProps(b, I, summit, {
    trees: 13, rocks: 6, flowers: 0, kind: 'pine', snowCap: true,
    cols: [C.winter1, C.winter2, C.winter3], reserved,
  });

  return {
    anchor: [ox, sy, oz],
    observatory: { pos: [ox, sy, oz], yaw },
  };
}

function buildVolcanicPagoda(b, I, summit) {
  const [, sy] = summit;
  const vx = I.x + 3.2;
  const vz = I.z - 3.6;
  const px = I.x - 1.8;
  const pz = I.z + 0.6;
  const volcanoYaw = -1.35;
  const pagodaYaw = -1.15;
  const reserved = [
    [vx, vz, 4.5],
    [px, pz, 3.6],
    [px - 2.3, pz + 1.0, 2.2],
  ];

  // Volcano smoke plume, rising ember sparks, and night firelight (mesh itself comes from /models/volcano.glb)
  b.push(vx, sy, vz, volcanoYaw);
  for (let k = 0; k < 6; k++) {
    b.setAnim(3, 0.56, k * 0.167, 1, [0, 3.92, 0]);
    b.cyl([0, 3.92, 0], 0.42 - (k % 2) * 0.06, 0.36, { r2: 0.34, col: C.smoke, seg: 7 });
    b.clearAnim();
  }
  b.withLamp(3, () => {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const rx = Math.cos(a) * 0.28;
      const rz = Math.sin(a) * 0.28;
      b.setAnim(3, 0.85, k * 0.167 + 0.08, 1, [rx, 3.62, rz]);
      b.cyl([rx, 3.62, rz], 0.065, 0.12, { r2: 0.01, col: k % 2 ? C.lavaBright : C.lava, seg: 4, noBot: true });
      b.clearAnim();
    }
  });
  b.addLight([0, 4.1, 0], 12.0, 0);
  b.addLight([1.2, 1.8, 0.9], 7.5, 0);
  b.pop();

  // Pagoda warm night point lights (mesh itself comes from /models/volcanic-pagoda.glb)
  b.push(px, sy, pz, pagodaYaw);
  b.addLight([0, 1.4, 1.6], 7.5, 0);
  b.addLight([0, 3.8, 0], 6.8, 0);
  b.addLight([0, 1.0, 2.6], 5.5, 0);
  b.pop();

  // Shrine pier & single moored boat on calm coast
  const pxDock = I.x + 7.6;
  const pzDock = I.z + 4.8;
  b.pier(pxDock, 0.12, pzDock, 1.15, 4.6, 1.35, false);
  b.rowboat(pxDock + 2.4, 0.02, pzDock + 2.7, 1.3);

  scatterProps(b, I, summit, {
    trees: 10,
    rocks: 8,
    flowers: 0,
    kind: 'mix',
    cols: [C.autumn3, C.autumn2, C.charcoal],
    rockCol: C.basaltDark,
    rockCol2: C.basaltLight,
    reserved,
  });

  return {
    perch: [px, sy + 5.45, pz],
    volcanoPos: [vx, sy, vz],
    volcanoYaw,
    pagodaPos: [px, sy, pz],
    pagodaYaw,
  };
}

function createBeaconBeam(origin) {
  const geo = new THREE.ConeGeometry(5.5, 28, 20, 1, true);
  geo.translate(0, -14, 0);
  geo.rotateZ(Math.PI / 2);
  geo.rotateY(0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, uBeamA: { value: 0 }, uBeamForce: { value: -1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uBeamA;
      varying float vLen;
      varying vec3 vW;
      void main() {
        float ca = cos(uBeamA), sa = sin(uBeamA);
        vec3 p = position;
        vec3 rp = vec3(p.x * ca - p.z * sa, p.y - abs(p.x) * 0.08, p.x * sa + p.z * ca);
        vec4 w = modelMatrix * vec4(rp, 1.0);
        vLen = clamp(length(position.x) / 28.0, 0.0, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float uNight; uniform float uLampT; uniform float uBeamForce;
      varying float vLen;
      void main() {
        float vis = uBeamForce >= 0.0 ? uBeamForce : (uNight * smoothstep(0.25, 0.75, uLampT));
        if (vis < 0.01) discard;
        float alpha = uBeamForce >= 0.0 ? 0.42 : 0.26;
        float fade = (1.0 - smoothstep(0.1, 1.0, vLen)) * smoothstep(0.0, 0.08, vLen);
        gl_FragColor = vec4(1.0, 0.89, 0.58, fade * alpha * vis);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(origin[0], origin[1], origin[2]);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return { mesh, mat };
}

export function buildPlaces(entries) {
  const b = createMeshBuilder();
  const builders = {
    atelier: buildAtelier,
    beacon: buildBeacon,
    cinema: buildCinema,
    observatory: buildObservatory,
    volcano: buildVolcanicPagoda,
  };

  let beamOrigin = [34, 8, -32];
  let pagodaPerch = [-36, 10, -36];
  const heroMeta = {};
  const anchors = entries.map(({ data }) => data.summit);
  entries.forEach(({ I, data }, i) => {
    b.setIsland(i);
    const fn = builders[I.slug];
    if (fn) {
      const res = fn(b, I, data.summit);
      if (I.slug === 'atelier' && res) {
        anchors[i] = res.anchor;
        heroMeta.atelier = res.atelier;
        if (res.windmill) heroMeta.windmill = res.windmill;
      } else if (I.slug === 'beacon' && res) {
        beamOrigin = res.beamOrigin;
        anchors[i] = res.anchor;
        heroMeta.beacon = res.beacon;
      } else if (I.slug === 'cinema' && res) {
        anchors[i] = res.anchor;
        heroMeta.cinema = res.cinema;
        if (res.bridge) heroMeta.bridge = res.bridge;
      } else if (I.slug === 'observatory' && res) {
        anchors[i] = res.anchor;
        heroMeta.observatory = res.observatory;
      } else if (I.slug === 'volcano' && res) {
        pagodaPerch = res.perch;
        heroMeta.volcano = res;
        anchors[i] = res.perch;
      }
    }
  });

  const geo = b.buildGeometry();
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U },
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime;
      attribute vec3 aCol; attribute vec3 aBary; attribute float aLamp; attribute float aIsl;
      attribute vec4 aAnim; attribute vec3 aPiv; attribute vec3 aAxis;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying vec3 vBary; varying float vLamp; varying float vIsl;
      varying float vFade;

      vec3 rotAxis(vec3 p, vec3 ax, float a) {
        return p * cos(a) + cross(ax, p) * sin(a) + ax * dot(ax, p) * (1.0 - cos(a));
      }

      void main() {
        vec3 p = position;
        vFade = 1.0;
        float kind = aAnim.x;
        if (kind > 0.5 && kind < 1.5) {
          float dx = max(0.0, length(p.xz - aPiv.xz));
          p.z += sin(dx * 5.0 - uTime * 7.0 + aAnim.z) * 0.09 * dx * aAnim.w;
        } else if (kind >= 1.5 && kind < 2.5) {
          float ang = uTime * aAnim.y + aAnim.z;
          float ca = cos(ang), sa = sin(ang);
          vec3 d = p - aPiv;
          p = aPiv + vec3(d.x * ca - d.z * sa, d.y, d.x * sa + d.z * ca);
        } else if (kind >= 2.5 && kind < 3.5) {
          float t = fract(uTime * aAnim.y * 0.35 + aAnim.z);
          vec3 d = p - aPiv;
          float sc = (0.45 + 0.9 * t) * (1.0 - smoothstep(0.75, 1.0, t));
          p = aPiv + d * sc + vec3(sin(t * 6.0 + aAnim.z * 6.0) * 0.16, t * 2.1, -t * 0.35);
          vFade = 1.0 - smoothstep(0.68, 1.0, t);
        } else if (kind >= 3.5 && kind < 4.5) {
          float h = max(0.0, p.y - aPiv.y);
          float sw = sin(uTime * aAnim.y + aAnim.z) * aAnim.w * h;
          p.x += sw;
          p.z += sw * 0.5;
        } else if (kind >= 4.5 && kind < 5.5) {
          float ang = uTime * aAnim.y + aAnim.z;
          p = aPiv + rotAxis(p - aPiv, normalize(aAxis), ang);
        } else if (kind >= 5.5) {
          float h = max(0.0, p.y - aPiv.y);
          float fl = sin(uTime * aAnim.y + aAnim.z + h * 4.0) * aAnim.w * h;
          p.x += fl;
          p.y += cos(uTime * (aAnim.y * 1.3) + aAnim.z) * 0.06 * h;
        }
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vCol = aCol;
        vBary = aBary;
        vLamp = aLamp;
        vIsl = aIsl;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${GLSL}
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying vec3 vBary; varying float vLamp; varying float vIsl;
      varying float vFade;
      void main() {
        if (vFade < 0.05) discard;
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float l = clamp(dot(n, uLight), 0.0, 1.0);
        float stepL = smoothstep(0.16, 0.28, l) * 0.55 + smoothstep(0.60, 0.72, l) * 0.45;
        vec3 fill = mix(vec3(0.88, 0.91, 0.97), vec3(1.02, 1.01, 0.99), stepL);
        vec3 col = vCol * fill * cloudShade(vW);

        vec3 fw = max(fwidth(vBary), vec3(1e-4));
        vec3 edge3 = smoothstep(vec3(0.0), fw * 1.15, vBary);
        float edge = 1.0 - min(edge3.x, min(edge3.y, edge3.z));
        float dist = distance(cameraPosition, vW);
        float edgeFade = 1.0 - smoothstep(55.0, 145.0, dist);

        if (vLamp > 2.5) {
          vec3 lavaCol = mix(vCol * 1.15, vec3(1.0, 0.36, 0.08), 0.35);
          col = mix(lavaCol, lavaCol * 1.35, uNight * 0.65);
          col = fogOnly(col, dist);
        } else if (vLamp > 0.5) {
          float glow = smoothstep(0.18, 0.72, uLampT) * uNight;
          vec3 warm = vLamp > 1.5 ? vec3(1.0, 0.94, 0.72) : vec3(1.0, 0.84, 0.52);
          vec3 dayWin = mix(vec3(0.76, 0.86, 0.95), vCol, 0.45);
          col = mix(dayWin * fill, warm, max(glow, 0.15));
          col = fogOnly(col, dist);
        } else {
          col = mix(col, uInk * 0.95, edge * 0.65 * edgeFade);
          col = fogPaperLit(col, dist, vW, n, vIsl);
        }
        col = mix(uPaper, col, revealMask(vW.xz));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  const beam = createBeaconBeam(beamOrigin);

  return {
    mesh,
    beamMesh: beam.mesh,
    pagodaPerch,
    anchors,
    heroMeta,
    mat,
    setBeaconMorse(val) {
      beam.mat.uniforms.uBeamForce.value = val;
    },
    tick(dt) {
      beam.mat.uniforms.uBeamA.value += dt * 0.72;
    },
  };
}
