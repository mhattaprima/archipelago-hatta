import * as THREE from 'three';
import { U, GLSL } from './shared.js';

const K = 1.35;
const EK = Math.exp(-2 * K);

export const WAVES = [
  [-28, 13.5, 0.3],
  [-12, 8.6, 0.11],
  [-50, 5.9, 0.05],
  [12, 4.1, 0.022],
  [-34, 2.9, 0.012],
  [70, 19, 0.1],
].map(([a, l, amp], i) => {
  const r = (a * Math.PI) / 180;
  const k = (2 * Math.PI) / l;
  return { dx: Math.cos(r), dz: Math.sin(r), k, amp, om: Math.sqrt(9.8 * k) * 0.55, ph: i * 1.7 };
});

export function waveCPU(x, z, t, out = {}) {
  let h = 0;
  let gx = 0;
  let gz = 0;
  for (const w of WAVES) {
    const ph = w.k * (w.dx * x + w.dz * z) - w.om * t + w.ph;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    const e = Math.exp(K * (s - 1));
    h += w.amp * (((e - EK) / (1 - EK)) * 2 - 1);
    const d = ((w.amp * 2) / (1 - EK)) * K * c * e * w.k;
    gx += d * w.dx;
    gz += d * w.dz;
  }
  out.h = h;
  out.gx = gx;
  out.gz = gz;
  return out;
}

export const shelterCPU = (land) => {
  const t = Math.min(1, Math.max(0, (land + 0.5) / -3.5));
  return 0.3 + 0.7 * t * t * (3 - 2 * t);
};

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : v.toFixed(6));
const SMALL = 4;
const waveLine = (w) => `
  ph = ${f(w.k)} * dot(vec2(${f(w.dx)}, ${f(w.dz)}), p) - ${f(w.om)} * t + ${f(w.ph)};
  s = sin(ph); c = cos(ph); e = exp(${f(K)} * (s - 1.0));
  hx = ${f(w.amp)} * ((e - ${f(EK)}) / ${f(1 - EK)} * 2.0 - 1.0);
  d = ${f(((w.amp * 2) / (1 - EK)) * K * w.k)} * c * e;`;

const WAVE_GLSL = `
vec3 waveHG(vec2 p, float t, float lod) {
  vec3 r = vec3(0.0); float ph; float s; float c; float e; float d; float hx;
  ${WAVES.slice(0, SMALL)
    .map(
      (w) => `${waveLine(w)}
  r += vec3(hx, d * ${f(w.dx)}, d * ${f(w.dz)});`,
    )
    .join('')}
  if (lod > 0.0) {${WAVES.slice(SMALL)
    .map(
      (w) => `${waveLine(w)}
    r += vec3(hx, d * ${f(w.dx)}, d * ${f(w.dz)}) * lod;`,
    )
    .join('')}
  }
  return r;
}
uniform vec4 uWake[16];
uniform vec4 uTouch[8];
uniform float uWakeN; uniform float uTouchN; uniform vec3 uRipB;
float disturb(vec2 p) {
  float h = 0.0;
  if (uWakeN + uTouchN < 0.5 || distance(p, uRipB.xy) > uRipB.z) return 0.0;
  for (int i = 0; i < 16; i++) {
    if (float(i) >= uWakeN) break;
    vec4 w = uWake[i];
    float x = distance(p, w.xy) - w.z;
    if (abs(x) < 4.3) h += exp(-x * x * 0.5) * w.w * sin(x * 3.2);
  }
  for (int i = 0; i < 8; i++) {
    if (float(i) >= uTouchN) break;
    vec4 w = uTouch[i];
    float x = distance(p, w.xy) - w.z;
    if (abs(x) < 4.5) h += exp(-x * x * 0.45) * w.w * sin(x * 3.0);
  }
  return h;
}
float shelter(float land) { return mix(0.3, 1.0, smoothstep(-0.5, -4.0, land)); }
`;

const SEA = {
  summer: [0xA8E8D8, 0x6CD3CC, 0x34B0C0, 0x168FB0, 0x13809F, 0x10718F],
  autumn: [0xB4CFE8, 0x84A8D6, 0x5580C0, 0x3563A8, 0x2F5A9C, 0x2A518F],
  winter: [0xDCEEF5, 0xB2CFE2, 0x86A7C8, 0x6585AC, 0x5B7BA2, 0x527197],
  spring: [0xC9DDF6, 0x9CBDEE, 0x7198DF, 0x4F74CC, 0x4769BE, 0x3F5EB0],
};

const v3 = (h) =>
  `vec3(${(((h >> 16) & 255) / 255).toFixed(4)}, ${(((h >> 8) & 255) / 255).toFixed(4)}, ${((h & 255) / 255).toFixed(4)})`;

const SEA_GLSL = `
vec3 bandCol(int k, vec4 w) {
  ${[0, 1, 2, 3, 4, 5]
    .map(
      (k) =>
        `if (k == ${k}) return w.x * ${v3(SEA.summer[k])} + w.y * ${v3(SEA.autumn[k])} + w.z * ${v3(SEA.winter[k])} + w.w * ${v3(SEA.spring[k])};`,
    )
    .join('\n  ')}
  return vec3(0.0);
}
vec3 seaCol(float depth, float open, vec4 w) {
  float fw = max(fwidth(depth), 1e-4), fo = max(fwidth(open), 1e-4);
  vec3 c = bandCol(0, w); float cut = 0.0, deep = 0.0;
  ${[
    [1, 0.9],
    [2, 2.2],
    [3, 3.7],
  ]
    .map(
      ([k, e]) =>
        `{ float u = (depth - ${e.toFixed(2)}) / fw; deep = smoothstep(-0.6, 0.6, u); c = mix(c, bandCol(${k}, w), deep); cut = max(cut, deep * (1.0 - smoothstep(1.2, 2.6, u))); }`,
    )
    .join('\n  ')}
  ${[
    [4, 9],
    [5, 21],
  ]
    .map(
      ([k, e]) =>
        `{ float u = (open - ${e.toFixed(1)}) / fo, t = smoothstep(-0.6, 0.6, u) * deep; c = mix(c, bandCol(${k}, w), t); cut = max(cut, t * (1.0 - smoothstep(1.2, 2.6, u))); }`,
    )
    .join('\n  ')}
  return c * (1.0 - 0.07 * cut);
}
vec2 fhash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float floe(vec2 p, float t, out float rim) {
  const float S = 0.62;
  vec2 drift = vec2(t * 0.012, t * 0.005);
  vec2 x = p * S + drift;
  vec2 n = floor(x), f = fract(x);
  float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), r = g + fhash(n + g) * 0.8 + 0.1 - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = n + g; } else if (d < d2) d2 = d;
  }
  float e = sqrt(d2) - sqrt(d1);
  vec2 cw = (id + 0.5 - drift) / S;
  float dep = -landAt(cw);
  float dens = smoothstep(0.35, 0.75, seasonAt(cw).z) * step(0.9, dep) * mix(0.62, 0.0, smoothstep(2.4, 4.6, dep));
  float on = step(1.0 - dens, fhash(id + 3.7).x);
  float aa = max(fwidth(e), 1e-4);
  rim = on * (1.0 - smoothstep(0.17, 0.17 + aa * 1.5, e)) * smoothstep(0.11 - aa, 0.11 + aa, e);
  return on * smoothstep(0.17 - aa, 0.17 + aa, e);
}
float glint(vec2 p, float t) {
  vec2 q = p * 0.7, id = floor(q), f = fract(q) - 0.5;
  vec2 h = fhash(id + 11.3);
  vec2 d = abs(f - (h - 0.5) * 0.5);
  float ph = fract(h.y * 7.31 + t * (0.11 + h.x * 0.09));
  float a = smoothstep(0.0, 0.06, ph) * (1.0 - smoothstep(0.06, 0.26, ph));
  float s = min(d.x * 0.34 + d.y, d.y * 0.34 + d.x);
  float aa = max(fwidth(s), 1e-4);
  return 1.0 - smoothstep(0.075 * a - aa, 0.075 * a + aa, s);
}
`;

function radialGrid(rings, segs, rmax) {
  const pos = [0, 0, 0];
  for (let j = 1; j <= rings; j++) {
    const r = rmax * Math.pow(j / rings, 2.35);
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    }
  }
  const idx = [];
  for (let i = 0; i < segs; i++) idx.push(0, 1 + ((i + 1) % segs), 1 + i);
  for (let j = 1; j < rings; j++) {
    const a0 = 1 + (j - 1) * segs;
    const b0 = 1 + j * segs;
    for (let i = 0; i < segs; i++) {
      const i1 = (i + 1) % segs;
      idx.push(a0 + i, a0 + i1, b0 + i, a0 + i1, b0 + i1, b0 + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function createSea({ phone = false } = {}) {
  const uniforms = {
    ...U,
    uCenter: { value: new THREE.Vector2() },
    uStep: { value: 0.12 },
    uFront: { value: 0 },
    uWake: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) },
    uTouch: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uWakeN: { value: 0 },
    uTouchN: { value: 0 },
    uRipB: { value: new THREE.Vector3() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      ${GLSL}
      ${WAVE_GLSL}
      uniform vec2 uCenter;
      varying vec3 vW;
      void main() {
        vec2 p = position.xz + uCenter;
        float land = landAt(p);
        float far = 1.0 - smoothstep(70.0, 170.0, length(position.xz));
        float lod = 1.0 - smoothstep(55.0, 80.0, distance(cameraPosition, vec3(p.x, 0.0, p.y)));
        float h = far > 0.0001 ? waveHG(p, uSeaTime, lod).x * uAmp * shelter(land) * far : 0.0;
        vW = vec3(p.x, h, p.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: `
      ${GLSL}
      ${WAVE_GLSL}
      ${SEA_GLSL}
      uniform float uStep; uniform float uFlood; uniform float uFront; uniform vec2 uCenter;
      varying vec3 vW;
      void main() {
        vec2 p = vW.xz;
        float dist = distance(cameraPosition, vW);
        float land = landAt(p);
        float flood = 1.0 - smoothstep(uFlood - 14.0, uFlood, distance(p, uRevealC));
        float roadK = smoothstep(-0.06, 0.012, uMoon.y);
        float s = 0.0, fw = 1.0, dh = 0.0, h = 0.0, lit = 0.5, line = 0.0;
        vec3 hg = vec3(0.0);
        if (dist < max(135.0, uFogFar * 0.38) || land > -1.0 || roadK > 0.0) {
          hg = waveHG(p, uSeaTime, 1.0 - smoothstep(55.0, 80.0, dist)) * (uAmp * shelter(land));
          dh = disturb(p);
          h = hg.x + dh;
          s = h / uStep;
          fw = max(fwidth(s), 1e-5);
          float dpx = abs(fract(s) - 0.5) / fw;
          vec3 n = normalize(vec3(-hg.y, 1.0, -hg.z));
          lit = clamp(dot(n, uLight), 0.0, 1.0);
          float wpx = mix(1.6, 0.75, smoothstep(0.5, 0.85, lit)) * uLineScale * (1.0 - 0.4 * uFreeze);
          line = 1.0 - smoothstep(wpx * 0.5 - 0.55, wpx * 0.5 + 0.55, dpx);
          line *= 1.0 - smoothstep(0.16, 0.42, fw);
          line *= 1.0 - smoothstep(uFogNear * 0.3, uFogFar * 0.36, dist);
          line *= mix(0.62, 0.4, uFreeze) * flood;
        }

        float ring = 0.0;
        if (land > -3.35 && land < -0.04) {
          float s2 = land / 0.62 - uSeaTime * 0.16 * (1.0 - uFreeze);
          float fw2 = max(fwidth(s2), 1e-5);
          float rw = 1.1 * uLineScale;
          ring = 1.0 - smoothstep(rw * 0.5 - 0.5, rw * 0.5 + 0.5, abs(fract(s2) - 0.5) / fw2);
          ring *= smoothstep(-3.1, -1.8, land) * (1.0 - smoothstep(-0.4, -0.08, land));
          ring *= (1.0 - smoothstep(0.3, 0.7, fw2)) * revealMask(p) * 0.75;
        }

        float dl = 0.0;
        if (abs(land + 3.7) < 0.9) {
          float fw3 = max(fwidth(land), 1e-5);
          dl = 1.0 - smoothstep(0.4 * uLineScale, 1.1 * uLineScale, abs(land + 3.7) / fw3);
          float dotc = fract((p.x * 0.7071 + p.y * 0.7071) * 1.25);
          dl *= step(0.55, dotc) * revealMask(p) * 0.55 * (1.0 - smoothstep(0.25, 0.6, fw3 * 2.0));
        }

        vec4 sw = seasonAt(p);
        vec3 col = mix(uPaper, seaCol(-land, openAt(p), sw), flood);
        vec3 lc = mix(uInk, uPaper, flood);
        float foam = smoothstep(h - 0.55, h - 0.14, land) * flood;
        float grid = 0.0;
        if (uFront > 0.001) {
          vec2 gq = p / 12.0;
          vec2 gw = max(fwidth(gq), vec2(1e-5));
          vec2 gd = abs(fract(gq) - 0.5) / gw;
          grid = 1.0 - smoothstep(0.35 * uLineScale, 1.0 * uLineScale, min(gd.x, gd.y));
          grid *= uFront * revealMask(p) * 0.35 * (1.0 - smoothstep(0.2, 0.5, max(gw.x, gw.y)));
        }
        col = mix(col, lc, clamp(max(max(line, ring), dl), 0.0, 1.0) * mix(0.92, 0.85, flood));
        if (sw.z > 0.26 && flood > 0.0 && land < -0.9 && land > -6.5) {
          float rim, fl = floe(p, uSeaTime, rim);
          float k = smoothstep(-0.9, -1.4, land) * flood;
          col = mix(col, mix(uInk, uPaper, 0.55), rim * k * 0.6);
          col = mix(col, uPaper, fl * k);
        }
        float crest = smoothstep(0.84, 0.94, lit) * smoothstep(0.03, 0.14, hg.x) * flood * (1.0 - smoothstep(42.0, 130.0, dist)) * (1.0 - uFreeze * 0.4);
        col = mix(col, uPaper, crest * (0.18 + 0.10 * sw.x));
        if ((sw.x > 0.25 || sw.z > 0.45) && dist < 74.0 && land < -1.0) {
          float gk = max(sw.x, sw.z * 0.52);
          float gl = glint(p, uSeaTime) * smoothstep(0.25, 0.72, gk) * (1.0 - smoothstep(42.0, 74.0, dist)) * flood;
          col = mix(col, vec3(1.0), gl);
        }
        float coastAO = 1.0 - 0.07 * smoothstep(-1.1, -0.06, land) * (1.0 - foam) * flood;
        col *= coastAO;
        float wakeFoam = smoothstep(0.036, 0.13, abs(dh)) * flood;
        col = mix(col, uPaper, wakeFoam * 0.70);
        col = mix(col, uPaper, foam * 0.9);
        col = mix(col, col * cloudShade(vec3(p.x, 0.0, p.y)), flood);
        col = mix(col, uInk, grid * 0.92);
        col = fogPaper(col, dist);
        if (roadK > 0.0 && land < -0.3) {
          vec3 rv = reflect(normalize(vW - cameraPosition), normalize(vec3(-hg.y * 2.4, 1.0, -hg.z * 2.4)));
          float rk = (dot(rv, normalize(uMoon)) - 0.978) / 0.018;
          float bb = mix(fract(s * 0.5 + 0.5), 0.5, smoothstep(0.18, 0.45, fw));
          float shp = rk - abs(bb - 0.5) * 1.3;
          float saa = max(fwidth(shp), 1e-3);
          float road = smoothstep(0.32 - saa, 0.32 + saa, shp) * (1.0 - line * 1.4) * flood * (1.0 - wakeFoam);
          col = mix(col, vec3(0.93, 0.90, 0.80), clamp(road, 0.0, 1.0) * roadK);
        }
        col = mix(col, uHorizon, smoothstep(320.0, 460.0, distance(p, uCenter)));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });

  const geo = phone ? radialGrid(80, 128, 520) : radialGrid(100, 150, 520);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  const wakes = [];
  const touches = [];
  const WAKE_LIFE = 3.2;
  const TOUCH_LIFE = 6.0;

  function pack(list, arr, speed, decay, gain, B) {
    list.forEach((w, i) => {
      const r = w.age * speed;
      arr[i].set(w.x, w.z, r, w.s * Math.exp(-w.age * decay) * gain);
      B[0] = Math.min(B[0], w.x - r);
      B[1] = Math.min(B[1], w.z - r);
      B[2] = Math.max(B[2], w.x + r);
      B[3] = Math.max(B[3], w.z + r);
    });
  }

  return {
    mesh,
    uniforms,
    addWake(x, z, s) {
      if (wakes.length >= 16) wakes.shift();
      wakes.push({ x, z, s, age: 0 });
    },
    addTouch(x, z, s = 1) {
      if (touches.length >= 8) touches.shift();
      touches.push({ x, z, s, age: 0 });
    },
    tick(dt) {
      for (const w of wakes) w.age += dt;
      for (const w of touches) w.age += dt;
      while (wakes.length && wakes[0].age > WAKE_LIFE) wakes.shift();
      while (touches.length && touches[0].age > TOUCH_LIFE) touches.shift();
      const B = [1e9, 1e9, -1e9, -1e9];
      pack(wakes, uniforms.uWake.value, 2.4, 0.9, 0.075, B);
      pack(touches, uniforms.uTouch.value, 5.0, 0.6, 0.34, B);
      uniforms.uWakeN.value = wakes.length;
      uniforms.uTouchN.value = touches.length;
      if (wakes.length + touches.length) {
        uniforms.uRipB.value.set((B[0] + B[2]) / 2, (B[1] + B[3]) / 2, Math.hypot(B[2] - B[0], B[3] - B[1]) / 2 + 4.6);
      }
    },
  };
}
