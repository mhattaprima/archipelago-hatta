import * as THREE from 'three';
import { U } from './shared.js';
import { createMountains } from './mountains.js';

export const SKY_PALETTES = {
  day: {
    sky: [0xCFE8F7, 0xA9D3F2, 0x86BDEB, 0x62A3DE],
    skyEdge: [2.6, 6.2, 11.5],
    rockLit: [0x8DAAD2, 0xA3BBDC, 0xBBCFE8],
    rockShade: [0x7392BD, 0x8DA8CE, 0xA6BCDC],
    snowLit: 0xF7FAFD,
    snowShade: 0xCBDAEE,
    foam: 0xF4F5F6,
    far1: 0xBFD9EE,
    far2: 0xCFE4F4,
    farK: [0.2, 0.42],
    horizon: 0xCFE8F7,
    under: [0xBBDDF4, 0x9CCBEE, 0x7FB6E6],
    cloud: [0xFFFFFF, 0xDCEAF7],
    mist: [0xE4F0FA, 0xFFFFFF],
  },
  night: {
    sky: [0x2B3F72, 0x22336A, 0x1A295A, 0x121D47],
    skyEdge: [2.6, 6.2, 11.5],
    rockLit: [0x1F2F5C, 0x27396A, 0x30457A],
    rockShade: [0x16224A, 0x1D2B58, 0x253668],
    snowLit: 0xA9B9DC,
    snowShade: 0x5E719F,
    foam: 0x7F93C2,
    far1: 0x1E2D58,
    far2: 0x24366A,
    farK: [0.22, 0.45],
    horizon: 0x2B3F72,
    under: [0x263A6C, 0x1F3064, 0x182656],
    cloud: [0x5A6EA2, 0x3B4E84],
    mist: [0x40548A, 0x5A6EA2],
  },
};

const DOME_VS = `
varying vec3 vDir;
void main() { vDir = position; gl_Position = (projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0)).xyww; }`;

const DOME_FS = `
uniform vec3 uBand[4]; uniform vec3 uEdge; uniform float uSkyK; uniform vec3 uPaper;
uniform vec3 uUnder[3]; uniform vec3 uCloudC[2]; uniform float uUnderOn; uniform float uNight;
uniform vec3 uMoon; uniform vec3 uMoonRest; uniform float uNite; uniform float uStarLine; uniform vec4 uDaw; uniform float uTime;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float el = degrees(asin(clamp(d.y, -1.0, 1.0))), az = atan(d.z, d.x);
  float px = max(fwidth(el), 1e-3);
  float lift = 0.0;
  if (uDaw.x > 0.0) { lift = uDaw.x * (0.5 + 0.5 * cos(az - uDaw.y)); lift *= lift; }
  float e0 = uEdge.x + 0.22 * sin(az * 2.0 + 0.7) + 0.12 * sin(az * 5.0 + 2.0) + 5.0 * lift;
  float e1 = uEdge.y + 0.30 * sin(az * 2.0 + 2.9) + 0.16 * sin(az * 4.0 + 0.4) + 6.5 * lift;
  float e2 = uEdge.z + 0.40 * sin(az * 3.0 + 1.3) + 0.20 * sin(az * 6.0 + 4.1) + 8.0 * lift;
  vec3 col = uBand[0];
  col = mix(col, uBand[1], smoothstep(-px, px, el - e0));
  col = mix(col, uBand[2], smoothstep(-px, px, el - e1));
  col = mix(col, uBand[3], smoothstep(-px, px, el - e2));
  if (uNite > 0.5) {
    vec3 cream = vec3(0.953, 0.925, 0.835);
    if (el > 5.0) {
      float azd = degrees(az);
      vec2 cell = floor(vec2(azd, el) / 3.4);
      vec2 h = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453);
      if (h.x <= 0.30) {
        vec2 sp = (cell + 0.2 + 0.6 * h) * 3.4;
        vec2 dd = vec2((azd - sp.x) * cos(radians(el)), el - sp.y);
        vec2 ad = abs(dd);
        float s = min(ad.x * 0.34 + ad.y, ad.y * 0.34 + ad.x);
        float h3 = fract(h.x * 13.7 + h.y * 7.1);
        float sc = smoothstep(0.0, 4.0, el - uStarLine - h.y * 16.0);
        float r0 = mix(0.10, 0.24, h3 * h3) * (1.0 + 0.18 * sin(uTime * (0.6 + h.y) + h.x * 30.0) * step(0.7, h.y)) * sc;
        float cr = dot(d, uMoonRest);
        float away = cr > 0.9848 ? smoothstep(7.0, 10.0, degrees(acos(min(cr, 1.0)))) : 1.0;
        float on = smoothstep(5.0, 8.0, el) * away * smoothstep(0.0, 0.15, sc);
        col = mix(col, cream, on * (1.0 - smoothstep(r0 - px * 0.7, r0 + px * 0.7, s)));
      }
    }
    float cm = dot(d, uMoon);
    if (cm > 0.999 && uMoon.y > -0.5) {
      float dm = degrees(acos(min(cm, 1.0)));
      float R = 1.6;
      vec3 rt = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0))), up = cross(rt, uMoon);
      vec2 mp = vec2(dot(d, rt), dot(d, up)) / radians(1.0);
      vec3 mc = cream;
      mc = mix(mc, vec3(0.84, 0.83, 0.79), 1.0 - smoothstep(0.42 - px, 0.42 + px, length(mp - vec2(-0.45, 0.35))));
      mc = mix(mc, vec3(0.86, 0.85, 0.80), 1.0 - smoothstep(0.30 - px, 0.30 + px, length(mp - vec2(0.55, -0.25))));
      mc = mix(mc, vec3(0.62, 0.66, 0.78), smoothstep(R - 0.16 - px, R - 0.16 + px, dm));
      col = mix(col, mc, 1.0 - smoothstep(R - px, R + px, dm));
    }
  }
  if (uUnderOn > 0.5 && el < 0.0) {
    float u0 = -4.5 + 0.5 * sin(az * 3.0 + 1.0), u1 = -15.0 + 1.2 * sin(az * 2.0 + 2.2), u2 = -36.0 + 2.5 * sin(az * 3.0 + 0.3);
    col = mix(col, uUnder[0], smoothstep(-px, px, u0 - el));
    col = mix(col, uUnder[1], smoothstep(-px, px, u1 - el));
    col = mix(col, uUnder[2], smoothstep(-px, px, u2 - el));
  }
  gl_FragColor = vec4(mix(uPaper, col, uSkyK), 1.0);
}`;

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createHorizon(scene, { phone = false } = {}) {
  const group = new THREE.Group();
  const un = {
    uBand: { value: [0, 0, 0, 0].map(() => new THREE.Color()) },
    uEdge: { value: new THREE.Vector3() },
    uSkyK: { value: 1 },
    uPaper: U.uPaper,
    uNight: U.uNight,
    uMoon: U.uMoon,
    uTime: U.uTime,
    uMoonRest: { value: new THREE.Vector3(0.308, 0.063, -0.949) },
    uStarLine: { value: -30 },
    uNite: { value: 0 },
    uDaw: { value: new THREE.Vector4() },
    uRise: { value: new THREE.Vector3(1, 1, 1) },
    uLight: U.uLight,
    uRockLit: { value: [0, 0, 0].map(() => new THREE.Color()) },
    uRockShade: { value: [0, 0, 0].map(() => new THREE.Color()) },
    uSnowLit: { value: new THREE.Color() },
    uSnowShade: { value: new THREE.Color() },
    uUnder: { value: [0, 0, 0].map(() => new THREE.Color()) },
    uCloudC: { value: [0, 0].map(() => new THREE.Color()) },
    uUnderOn: { value: 0 },
  };

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1100, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: un,
      vertexShader: DOME_VS,
      fragmentShader: DOME_FS,
      side: THREE.BackSide,
      depthTest: true,
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 10;
  group.add(dome);
  scene.add(group);

  const mountains = createMountains(scene, { phone, skyK: un.uSkyK });
  mountains.setRise(1);

  function setPalette(p) {
    const pal = typeof p === 'string' ? SKY_PALETTES[p] : p;
    pal.sky.forEach((h, i) => un.uBand.value[i].set(h));
    un.uEdge.value.set(...pal.skyEdge);
    pal.rockLit.forEach((h, i) => un.uRockLit.value[i].set(h));
    pal.rockShade.forEach((h, i) => un.uRockShade.value[i].set(h));
    un.uSnowLit.value.set(pal.snowLit);
    un.uSnowShade.value.set(pal.snowShade);
    pal.under.forEach((h, i) => un.uUnder.value[i].set(h));
    pal.cloud.forEach((h, i) => un.uCloudC.value[i].set(h));
    U.uFar1.value.set(pal.far1);
    U.uFar2.value.set(pal.far2);
    U.uFarK.value.set(pal.farK[0], pal.farK[1]);
    U.uHorizon.value.set(pal.horizon);
  }

  U.uMist.value = 0;
  U.uEdgeOn.value = 0;
  setPalette('day');

  let chartK = 0;
  let lastNow = 0;

  function tick(cam, vis, isChart = false) {
    dome.position.copy(cam.position);
    un.uSkyK.value = vis;
    un.uRise.value.set(sm(0.0, 0.7, vis), sm(0.12, 0.82, vis), sm(0.24, 0.94, vis));
    const now = performance.now();
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0.016;
    lastNow = now;
    chartK = isChart ? Math.min(1, chartK + dt / 0.5) : Math.max(0, chartK - dt / 0.75);
    mountains.setRise(sm(0, 1, vis));
    mountains.setChart(sm(0, 1, chartK));
  }

  return { group, mountains, tick, setPalette, uniforms: un };
}
