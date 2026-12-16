import * as THREE from 'three';
import { U, GLSL } from './shared.js';
import { DH, worldHeight } from './geo.js';
import { RING } from './works.js';

const HEAD = (n) => `
uniform float uRiseA[${n}];
attribute float aIsl;`;

const TOP_VS = (n) => `
${HEAD(n)}
attribute float aTone; attribute vec3 aCol;
varying vec3 vW; varying float vRise; varying float vTone; varying vec3 vCol; varying float vIsl;
void main() {
  vRise = uRiseA[int(aIsl + 0.5)]; vTone = aTone; vCol = aCol; vIsl = aIsl;
  vec4 w = modelMatrix * vec4(position.x, position.y * vRise, position.z, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const TOP_FS = `
${GLSL}
varying vec3 vW; varying float vRise; varying float vTone; varying vec3 vCol; varying float vIsl;
float stackTop(float h) { return h > 0.0 ? (floor(h / ${DH.toFixed(3)}) + 1.0) * ${DH.toFixed(3)} : -9.0; }
void main() {
  float d = distance(cameraPosition, vW);
  vec2 L = normalize(uLight.xz);
  float tE = uLight.y / length(uLight.xz);
  float sh = 0.0;
  for (int i = 1; i <= 5; i++) {
    float s = float(i) * 0.36;
    float t = stackTop(landAt(vW.xz + L * s)) * vRise;
    sh = max(sh, step(vW.y + 0.02 + s * tE, t));
  }
  float hs = (vW.x - vW.z) * 1.6;
  float hf = max(fwidth(hs), 1e-5);
  float hl = 1.0 - smoothstep(0.45 * uLineScale, 1.2 * uLineScale, abs(fract(hs) - 0.5) / hf);
  hl *= 1.0 - smoothstep(0.12, 0.3, hf);
  vec3 col = vCol * (1.0 - vTone);
  col = mix(col, uInk, sh * (0.12 + hl * 0.17));
  col *= cloudShade(vW);
  col = fogPaperLit(col, d, vW, vec3(0.0, 1.0, 0.0), vIsl);
  col = mix(uPaper, col, revealMask(vW.xz));
  gl_FragColor = vec4(col, 1.0);
}`;

const WALL_VS = (n) => `
${HEAD(n)}
attribute vec3 aCol;
varying vec3 vW; varying vec3 vN; varying float vRise; varying vec3 vCol; varying float vIsl;
void main() {
  vRise = uRiseA[int(aIsl + 0.5)]; vCol = aCol; vIsl = aIsl;
  vec4 w = modelMatrix * vec4(position.x, position.y * vRise, position.z, 1.0); vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const WALL_FS = `
${GLSL}
varying vec3 vW; varying vec3 vN; varying float vRise; varying vec3 vCol; varying float vIsl;
void main() {
  float l = clamp(dot(normalize(vN), uLight), 0.0, 1.0);
  float stepL = smoothstep(0.12, 0.48, l);
  float k = fract(max(vW.y, 0.0) / (${DH.toFixed(3)} * max(vRise, 0.05)));
  vec3 col = mix(mix(vCol * 0.80, uInk, 0.14), vCol * 0.99, stepL);
  col = mix(col, uInk, (1.0 - smoothstep(0.0, 0.16, k)) * 0.14);
  col = mix(col, vec3(1.0, 0.995, 0.98), smoothstep(0.90, 1.0, k) * (0.04 + 0.05 * stepL));
  col *= cloudShade(vW);
  col = fogPaperLit(col, distance(cameraPosition, vW), vW, normalize(vN), vIsl);
  col = mix(uPaper, col, revealMask(vW.xz));
  gl_FragColor = vec4(col, 1.0);
}`;

const RIB_VS = (n) => `
${HEAD(n)}
uniform float uPxWorld;
attribute vec2 aIn; attribute float aSide; attribute float aInk;
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position.x, position.y * uRiseA[int(aIsl + 0.5)], position.z, 1.0);
  float d = distance(cameraPosition, w.xyz);
  w.xz += aIn * aSide * aInk * clamp(70.0 / d, 0.35, 1.0) * uPxWorld * d;
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const RIB_FS = `
${GLSL}
varying vec3 vW;
void main() {
  float dd = distance(cameraPosition, vW);
  vec3 inkCol = mix(uInk, vec3(0.24, 0.34, 0.56), smoothstep(65.0, 195.0, dd));
  vec3 col = mix(uPaper, inkCol, 0.96 * mix(1.0, 0.58, smoothstep(90.0, 320.0, dd)));
  col = fogPaper(col, dd);
  col = mix(uPaper, col, revealMask(vW.xz));
  gl_FragColor = vec4(col, 1.0);
}`;

function pushTop(pos, shape, y) {
  const contour = shape.outer.map(([x, z]) => new THREE.Vector2(x, z));
  const holes = shape.holes.map((h) => h.map(([x, z]) => new THREE.Vector2(x, z)));
  const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
  const all = contour.concat(...holes);
  for (const [a, b, c] of tris) {
    const A = all[a];
    const B = all[b];
    const C = all[c];
    const cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
    if (cr < 0) pos.push(A.x, y, A.y, B.x, y, B.y, C.x, y, C.y);
    else pos.push(A.x, y, A.y, C.x, y, C.y, B.x, y, B.y);
  }
}

function normals(loop) {
  const n = loop.length;
  const N = [];
  for (let i = 0; i < n; i++) {
    const p = loop[(i - 1 + n) % n];
    const q = loop[(i + 1) % n];
    const dx = q[0] - p[0];
    const dz = q[1] - p[1];
    const l = Math.hypot(dx, dz) || 1;
    N.push([dz / l, -dx / l]);
  }
  return N;
}

function pushWall(pos, nor, loop, y0, y1) {
  const n = loop.length;
  const N = normals(loop);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = loop[i];
    const b = loop[j];
    const na = N[i];
    const nb = N[j];
    pos.push(a[0], y0, a[1], a[0], y1, a[1], b[0], y0, b[1], b[0], y0, b[1], a[0], y1, a[1], b[0], y1, b[1]);
    nor.push(na[0], 0, na[1], na[0], 0, na[1], nb[0], 0, nb[1], nb[0], 0, nb[1], na[0], 0, na[1], nb[0], 0, nb[1]);
  }
}

function pushRibbon(R, loop, y) {
  const n = loop.length;
  const N = normals(loop);
  const base = R.pos.length / 3;
  for (let i = 0; i <= n; i++) {
    const k = i % n;
    const a = loop[k];
    R.pos.push(a[0], y, a[1], a[0], y, a[1]);
    R.inw.push(-N[k][0], -N[k][1], -N[k][0], -N[k][1]);
    R.side.push(0, 1);
  }
  for (let i = 0; i < n; i++) {
    const v = base + i * 2;
    R.idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
  }
}

function geo(attrs, index) {
  const g = new THREE.BufferGeometry();
  for (const [name, arr, size] of attrs) g.setAttribute(name, new THREE.Float32BufferAttribute(arr, size));
  if (index) g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

export const SEASONS = ['summer', 'autumn', 'winter', 'spring'];

export const LAND = {
  summer: [0xF2DFAF, 0xB9DE98, 0x92CB84, 0x6EB676, 0x56A16B],
  autumn: [0xEBD9B4, 0xF2C47F, 0xE99D5E, 0xD5744A, 0xBA5640],
  winter: [0xC5D2DE, 0xDDE6EF, 0xEDF2F8, 0xF7FAFD, 0xFFFFFF],
  spring: [0xF0E3C2, 0xC8E6A4, 0xA9D892, 0xF2C2D2, 0xF8DCE6],
  volcanic: [0x6F6768, 0x57525A, 0x45434E, 0x3A3A47, 0x2F303D],
  home: [0xF3E4BD, 0xCDE6A6, 0xB9DC98, 0xA3D088, 0x92C67D],
};

const hex3 = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

function layerCol(season, li, n) {
  const ramp = LAND[season] || LAND.summer;
  if (li === 0) return hex3(ramp[0]);
  const t = n > 2 ? (li - 1) / (n - 2) : 1;
  return hex3(ramp[1 + Math.round(t * (ramp.length - 2))]);
}

const sstep = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function dataTex(data, res, format) {
  const tex = new THREE.DataTexture(data, res, res, format, THREE.UnsignedByteType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

export function bakeSeasons(islands, x0, z0, size, res = 64) {
  const data = new Uint8Array(res * res * 4);
  const cs = size / res;
  const ang = islands.map((I) => Math.atan2(I.x / RING.rx, (I.z - RING.cz) / RING.rz) / (2 * Math.PI));
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const x = x0 + (i + 0.5) * cs;
      const z = z0 + (j + 0.5) * cs;
      const w = [0, 0, 0, 0];
      const qx = x / RING.rx;
      const qz = (z - RING.cz) / RING.rz;
      const a = Math.atan2(qx, qz) / (2 * Math.PI);
      islands.forEach((I, n) => {
        const sea = I.season === 'home' ? 'summer' : I.season === 'volcanic' ? 'autumn' : I.season;
        const k = SEASONS.indexOf(sea);
        if (k < 0) return;
        let d = a - ang[n];
        d -= Math.round(d);
        w[k] += Math.exp(-((d / 0.14) ** 2));
      });
      const t = w[0] + w[1] + w[2] + w[3] || 1;
      const f = sstep(0.12, 0.6, Math.hypot(qx, qz));
      for (let k = 0; k < 4; k++) {
        data[(j * res + i) * 4 + k] = Math.round((0.25 + (w[k] / t - 0.25) * f) * 255);
      }
    }
  }
  return dataTex(data, res, THREE.RGBAFormat);
}

export function bakeOpenSea(islands, x0, z0, size, res = 128) {
  const data = new Uint8Array(res * res);
  const cs = size / res;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const x = x0 + (i + 0.5) * cs;
      const z = z0 + (j + 0.5) * cs;
      let d = 1e9;
      for (const I of islands) d = Math.min(d, Math.hypot(x - I.x, z - I.z) - I.R);
      data[j * res + i] = Math.round(Math.min(1, Math.max(0, d / 48)) * 255);
    }
  }
  return dataTex(data, res, THREE.RedFormat);
}

export function bakeLand(islands, x0, z0, size, res = 256) {
  const cs = size / res;
  const f32 = new Float32Array(res * res);
  const h16 = new Uint16Array(res * res);
  for (let j = 0; j < res; j++) {
    const z = z0 + (j + 0.5) * cs;
    for (let i = 0; i < res; i++) {
      const v = worldHeight(islands, x0 + (i + 0.5) * cs, z);
      f32[j * res + i] = v;
      h16[j * res + i] = THREE.DataUtils.toHalfFloat(v);
    }
  }
  const tex = new THREE.DataTexture(h16, res, res, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  const sample = (x, z) => {
    const fx = (x - x0) / cs - 0.5;
    const fz = (z - z0) / cs - 0.5;
    const i = Math.max(0, Math.min(res - 2, Math.floor(fx)));
    const j = Math.max(0, Math.min(res - 2, Math.floor(fz)));
    const tx = Math.min(1, Math.max(0, fx - i));
    const tz = Math.min(1, Math.max(0, fz - j));
    const a = f32[j * res + i];
    const b = f32[j * res + i + 1];
    const c = f32[(j + 1) * res + i];
    const d = f32[(j + 1) * res + i + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  };
  return { tex, sample, box: new THREE.Vector4(x0, z0, 1 / size, 1 / size) };
}

export function buildWorld(entries) {
  const n = entries.length;
  const rise = new Float32Array(n).fill(1);
  const T = { pos: [], isl: [], tone: [], col: [] };
  const Wl = { pos: [], nor: [], isl: [], col: [] };
  const R = { pos: [], inw: [], side: [], idx: [], isl: [], ink: [] };
  const summits = [];
  const fill = (arr, v, count) => {
    for (let k = 0; k < count; k++) arr.push(v);
  };

  entries.forEach(({ I, data }, i) => {
    const t0 = T.pos.length;
    const nl = data.layers.length;
    for (let li = nl - 1; li >= 0; li--) {
      const c0 = T.pos.length;
      for (const sh of data.layers[li].shapes) pushTop(T.pos, sh, data.layers[li].top);
      const c = layerCol(I.season, li, nl);
      for (let k = (T.pos.length - c0) / 3; k > 0; k--) T.col.push(c[0], c[1], c[2]);
    }
    const tc = (T.pos.length - t0) / 3;
    fill(T.isl, i, tc);
    fill(T.tone, I.tone ?? 0, tc);

    const w0 = Wl.pos.length;
    const r0 = R.pos.length;
    data.layers.forEach((L, li) => {
      const c0 = Wl.pos.length;
      const c = layerCol(I.season, li, nl);
      for (const sh of L.shapes) {
        for (const loop of [sh.outer, ...sh.holes]) {
          pushWall(Wl.pos, Wl.nor, loop, L.bottom, L.top);
          pushRibbon(R, loop, L.top + 0.012);
        }
      }
      for (let k = (Wl.pos.length - c0) / 3; k > 0; k--) Wl.col.push(c[0], c[1], c[2]);
    });
    fill(Wl.isl, i, (Wl.pos.length - w0) / 3);
    const rc = (R.pos.length - r0) / 3;
    fill(R.isl, i, rc);
    fill(R.ink, I.ink ?? 1.4, rc);

    const base = data.summit;
    summits.push(new THREE.Vector3(base[0], base[1], base[2]));
  });

  const own = { uRiseA: { value: rise } };
  const uni = { ...U, ...own };
  const mk = (vs, fs, extra = {}) => new THREE.ShaderMaterial({ uniforms: uni, vertexShader: vs, fragmentShader: fs, ...extra });
  const topMat = mk(TOP_VS(n), TOP_FS);
  const wallMat = mk(WALL_VS(n), WALL_FS);
  const ribMat = mk(RIB_VS(n), RIB_FS, {
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });

  const group = new THREE.Group();
  const meshes = [
    new THREE.Mesh(geo([['position', T.pos, 3], ['aIsl', T.isl, 1], ['aTone', T.tone, 1], ['aCol', T.col, 3]]), topMat),
    new THREE.Mesh(geo([['position', Wl.pos, 3], ['normal', Wl.nor, 3], ['aIsl', Wl.isl, 1], ['aCol', Wl.col, 3]]), wallMat),
    new THREE.Mesh(geo([['position', R.pos, 3], ['aIn', R.inw, 2], ['aSide', R.side, 1], ['aIsl', R.isl, 1], ['aInk', R.ink, 1]], R.idx), ribMat),
  ];
  for (const m of meshes) group.add(m);

  return { group, summits, rise, mats: [topMat, wallMat, ribMat] };
}
