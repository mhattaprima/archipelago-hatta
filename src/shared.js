import * as THREE from 'three';

export const PAL = { paper: 0xF4F5F6, ink: 0x14204F, copper: 0xE0582B };
export const CLOUD_SLANT = [0.4, 0.5];
export const EDGE = { cx: 0, cz: -52, rx: 108, rz: 118 };

export const LGT_N = 5;
export const LGT_K = 8;

export const U = {
  uTime: { value: 0 },
  uSeaTime: { value: 0 },
  uAmp: { value: 1 },
  uFreeze: { value: 0 },
  uRevealR: { value: 220 },
  uRevealC: { value: new THREE.Vector2(0, -52) },
  uFlood: { value: 260 },
  uFogNear: { value: 78 },
  uFogFar: { value: 240 },
  uLand: { value: null },
  uSeason: { value: null },
  uOpen: { value: null },
  uCloud: { value: null },
  uCloudK: { value: 0.85 },
  uLandBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uOpenBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uLight: { value: new THREE.Vector3(-0.5, 0.55, -0.62).normalize() },
  uPaper: { value: new THREE.Color(PAL.paper) },
  uInk: { value: new THREE.Color(PAL.ink) },
  uCopper: { value: new THREE.Color(PAL.copper) },
  uLineScale: { value: 1 },
  uPxWorld: { value: 0.001 },
  uMist: { value: 0 },
  uFar1: { value: new THREE.Color(0xBFD9EE) },
  uFar2: { value: new THREE.Color(0xCFE4F4) },
  uFarK: { value: new THREE.Vector2(0.16, 0.24) },
  uHorizon: { value: new THREE.Color(0xCFE8F7) },
  uEdge: { value: new THREE.Vector4(EDGE.cx, EDGE.cz, 1 / EDGE.rx, 1 / EDGE.rz) },
  uEdgeOn: { value: 0 },
  uNight: { value: 0 },
  uNightP: { value: new THREE.Color(0x16214A) },
  uNightA: { value: new THREE.Vector3(0.36, 0.42, 0.58) },
  uLampT: { value: 0 },
  uMoon: { value: new THREE.Vector3(0.308, 0.063, -0.949) },
  uLgt: { value: new Float32Array(LGT_N * LGT_K * 4) },
  uLgtC: {
    value: [
      new THREE.Color(1.0, 0.86, 0.6),
      new THREE.Color(1.0, 0.97, 0.88),
      new THREE.Color(0.9, 0.78, 1.0),
      new THREE.Color(0.72, 0.95, 1.0),
    ],
  },
};

export const GLSL = `
uniform vec3 uPaper; uniform vec3 uInk; uniform vec3 uCopper;
uniform float uFogNear; uniform float uFogFar;
uniform sampler2D uLand; uniform vec4 uLandBox; uniform sampler2D uSeason; uniform sampler2D uOpen; uniform vec4 uOpenBox;
uniform sampler2D uCloud; uniform float uCloudK;
uniform float uRevealR; uniform vec2 uRevealC;
uniform vec3 uLight;
uniform float uTime; uniform float uSeaTime; uniform float uAmp; uniform float uFreeze;
uniform float uLineScale; uniform float uPxWorld;
float landAt(vec2 p) { vec2 uv = (p - uLandBox.xy) * uLandBox.zw; return texture2D(uLand, clamp(uv, 0.0, 1.0)).r; }
vec4 seasonAt(vec2 p) { vec2 uv = (p - uLandBox.xy) * uLandBox.zw; return texture2D(uSeason, clamp(uv, 0.0, 1.0)); }
float openAt(vec2 p) { vec2 uv = (p - uOpenBox.xy) * uOpenBox.zw; return texture2D(uOpen, clamp(uv, 0.0, 1.0)).r * 48.0; }
uniform float uMist; uniform vec3 uFar1; uniform vec3 uFar2; uniform vec2 uFarK; uniform vec3 uHorizon;
uniform vec4 uEdge; uniform float uEdgeOn;
float edgeAt(vec2 p) { return length((p - uEdge.xy) * uEdge.zw); }
float laneHash(float n) { n = fract(n * 0.1031); n *= n + 33.33; n *= n + n; return fract(n); }
uniform float uNight; uniform vec3 uNightP; uniform vec3 uNightA; uniform float uLampT; uniform vec3 uMoon;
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
vec3 fogPaper(vec3 c, float d) { return fogOnly(nightGrade(c), d); }
uniform vec4 uLgt[${LGT_N * LGT_K}]; uniform vec3 uLgtC[4];
vec3 fogPaperLit(vec3 c, float d, vec3 w, vec3 n, float isl) {
  if (uNight <= 0.0) return fogOnly(c, d);
  vec3 g = nightGrade(c);
  float on = uNight * smoothstep(0.25, 0.7, uLampT) * (1.0 - smoothstep(95.0, 150.0, d));
  if (on > 0.0) {
    int b0 = int(isl + 0.5) * ${LGT_K};
    float k = 0.0; vec3 tint = vec3(0.0);
    for (int j = 0; j < ${LGT_K}; j++) {
      vec4 L = uLgt[b0 + j];
      if (L.w <= 0.0) break;
      float r = mod(L.w, 16.0);
      vec3 dv = L.xyz - w; float dd = length(dv);
      float q = 1.0 - dd / max(r, 0.001);
      float f = (0.3 * smoothstep(0.0, 0.03, q) + 0.7 * smoothstep(0.4, 0.43, q)) * step(0.02, r);
      f *= smoothstep(-0.45, -0.15, dot(n, dv) / max(dd, 0.001));
      tint += uLgtC[int(clamp(L.w / 16.0, 0.0, 3.5))] * f; k += f;
    }
    if (k > 0.0) {
      tint /= k;
      g = mix(g, c * mix(vec3(1.0), tint, 0.6) + tint * 0.03, min(k, 1.0) * on);
    }
  }
  return fogOnly(g, d);
}
const vec2 CLOUD_SLANT = vec2(${CLOUD_SLANT[0].toFixed(3)}, ${CLOUD_SLANT[1].toFixed(3)});
vec3 cloudShade(vec3 w) {
  if (uCloudK <= 0.0) return vec3(1.0);
  vec2 uv = (w.xz + CLOUD_SLANT * max(w.y, 0.0) - uLandBox.xy) * uLandBox.zw;
  float s = smoothstep(0.3, 0.7, texture2D(uCloud, clamp(uv, 0.0, 1.0)).r) * uCloudK;
  vec3 sunLift = mix(vec3(1.0), vec3(1.015, 1.006, 0.992), uCloudK);
  return mix(sunLift, vec3(0.83, 0.87, 0.95), s);
}
float revealMask(vec2 p) { return 1.0 - smoothstep(uRevealR - 6.0, uRevealR, distance(p, uRevealC)); }
`;

export function cardMat(color, { shade = 0, side = THREE.FrontSide, flutter = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uColor: { value: new THREE.Color(color) }, uShade: { value: shade } },
    side,
    defines: flutter ? { FLUTTER: 1 } : {},
    vertexShader: `
      uniform float uTime;
      varying vec3 vW; varying vec3 vN;
      void main() {
        vec3 p = position;
        #ifdef FLUTTER
          float k = max(p.x, 0.0);
          p.z += sin(p.x * 5.0 - uTime * 7.0) * 0.09 * k;
        #endif
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${GLSL}
      uniform vec3 uColor; uniform float uShade;
      varying vec3 vW; varying vec3 vN;
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float l = clamp(dot(n, uLight), 0.0, 1.0);
        float stepL = smoothstep(0.16, 0.28, l) * 0.55 + smoothstep(0.60, 0.72, l) * 0.45;
        vec3 fill = mix(vec3(0.90, 0.93, 0.985), vec3(1.02, 1.01, 0.99), stepL);
        vec3 col = uColor * (1.0 - uShade * (1.0 - stepL)) * fill;
        col *= cloudShade(vW);
        col = fogPaper(col, distance(cameraPosition, vW));
        col = mix(uPaper, col, revealMask(vW.xz));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}
