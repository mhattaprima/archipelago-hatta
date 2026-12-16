import * as THREE from 'three';
import { U, GLSL } from './shared.js';
import { RING } from './works.js';

function buildAuroraGeo() {
  const pos = [];
  const uv = [];
  const idx = [];
  const ribbons = [
    { cx: -6, cz: RING.cz - 8, rx: 56, rz: 48, a0: -2.4, a1: 0.75, y0: 15, h: 22, amp: 3.8, phase: 0.0 },
    { cx: 4, cz: RING.cz - 4, rx: 68, rz: 58, a0: -1.8, a1: 1.45, y0: 18, h: 26, amp: 4.5, phase: 2.1 },
    { cx: -12, cz: RING.cz + 6, rx: 46, rz: 42, a0: 0.2, a1: 3.1, y0: 16, h: 20, amp: 3.2, phase: 4.2 },
  ];
  const segs = 72;
  let vBase = 0;

  for (let rIdx = 0; rIdx < ribbons.length; rIdx++) {
    const rb = ribbons[rIdx];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = rb.a0 + (rb.a1 - rb.a0) * u;
      const fold = Math.sin(u * 15.0 + rb.phase) * rb.amp + Math.cos(u * 27.0 + rb.phase * 1.4) * (rb.amp * 0.45);
      const x = rb.cx + Math.cos(a) * (rb.rx + fold);
      const z = rb.cz + Math.sin(a) * (rb.rz + fold);
      const yWave = Math.sin(u * 9.0 + rb.phase) * 2.4;
      const topH = rb.h * (0.72 + 0.35 * Math.sin(u * Math.PI));

      pos.push(x, rb.y0 + yWave, z);
      uv.push(u, 0, rIdx);
      pos.push(x * 1.03, rb.y0 + yWave + topH, z * 1.03);
      uv.push(u, 1, rIdx);
    }
    for (let i = 0; i < segs; i++) {
      const a = vBase + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    vBase += (segs + 1) * 2;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(uv, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function buildRainbowGeo() {
  const pos = [];
  const uv = [];
  const idx = [];
  const segs = 80;
  const radius = 58;
  const bandW = 8.4;
  const cx = -4;
  const cy = -3.0;
  const cz = RING.cz - 2;
  const yaw = -0.52;
  const cY = Math.cos(yaw);
  const sY = Math.sin(yaw);

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const th = u * Math.PI;
    const ct = Math.cos(th);
    const st = Math.sin(th);
    for (let j = 0; j < 2; j++) {
      const r = radius + (j === 0 ? -bandW * 0.5 : bandW * 0.5);
      const lx = ct * r;
      const ly = st * r * 0.72;
      const wx = cx + lx * cY;
      const wz = cz - lx * sY;
      pos.push(wx, cy + ly, wz);
      uv.push(u, j);
    }
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    idx.push(a, c, b, b, c, d);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function createPhenomena() {
  const group = new THREE.Group();
  const uAurora = { value: 0 };
  const uRainbow = { value: 0 };
  const uAuroraGrow = { value: 1 };
  const uRainbowGrow = { value: 1 };

  const auroraMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uAurora, uAuroraGrow },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime;
      attribute vec3 aInfo;
      varying vec3 vInfo;
      varying vec3 vW;
      void main() {
        vec3 p = position;
        float wave = sin(aInfo.x * 16.0 + uTime * 0.75 + aInfo.z * 2.1) * 1.9;
        float wave2 = cos(aInfo.x * 26.0 - uTime * 0.55 + aInfo.z) * 1.1;
        p.x += (wave + wave2) * (0.4 + 0.6 * aInfo.y);
        p.z += cos(aInfo.x * 13.0 + uTime * 0.6) * 1.4 * aInfo.y;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vInfo = aInfo;
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${GLSL}
      uniform float uAurora;
      uniform float uAuroraGrow;
      varying vec3 vInfo;
      varying vec3 vW;
      void main() {
        if (uAurora < 0.005 || uAuroraGrow < 0.005) discard;
        float u = vInfo.x;
        float v = vInfo.y;
        float id = vInfo.z;
        float ribT = clamp((uAuroraGrow - id * 0.16) / 0.68, 0.0, 1.0);
        float spread = smoothstep(0.0, 0.25, ribT) * (1.0 - smoothstep(ribT * 1.15 - 0.2, ribT * 1.15, abs(u - 0.5) * 2.0));
        float riseMask = 1.0 - smoothstep(ribT * 1.15 - 0.22, ribT * 1.15, v);
        float unfurl = spread * riseMask;

        float ray1 = 0.5 + 0.5 * sin(u * 78.0 + uTime * 1.6 + id * 3.0);
        float ray2 = 0.5 + 0.5 * sin(u * 135.0 - uTime * 2.2 + id * 5.0);
        float rays = mix(0.45, 1.15, pow(ray1 * ray2, 0.75));
        float endFade = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.86, 1.0, u));
        float vertFade = smoothstep(0.0, 0.22, v) * pow(1.0 - smoothstep(0.28, 1.0, v), 1.25);

        vec3 cGreen = vec3(0.22, 0.96, 0.65);
        vec3 cAqua  = vec3(0.26, 0.85, 0.94);
        vec3 cViolet = vec3(0.65, 0.42, 0.98);
        vec3 col = mix(cGreen, cAqua, smoothstep(0.15, 0.55, v));
        col = mix(col, cViolet, smoothstep(0.55, 0.95, v));

        float distFade = 1.0 - smoothstep(190.0, 340.0, distance(cameraPosition, vW));
        float alpha = rays * endFade * vertFade * unfurl * 0.62 * uAurora * distFade;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }`,
  });

  const auroraMesh = new THREE.Mesh(buildAuroraGeo(), auroraMat);
  auroraMesh.frustumCulled = false;
  auroraMesh.renderOrder = 4;
  auroraMesh.visible = false;
  group.add(auroraMesh);

  const rainbowMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uRainbow, uRainbowGrow },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vW;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${GLSL}
      uniform float uRainbow;
      uniform float uRainbowGrow;
      varying vec2 vUv;
      varying vec3 vW;
      vec3 bandColor(float v) {
        vec3 b0 = vec3(0.95, 0.42, 0.36); // Coral Red
        vec3 b1 = vec3(0.98, 0.65, 0.30); // Tangerine
        vec3 b2 = vec3(0.99, 0.87, 0.42); // Sunlit Yellow
        vec3 b3 = vec3(0.45, 0.84, 0.56); // Mint Green
        vec3 b4 = vec3(0.35, 0.76, 0.94); // Sky Blue
        vec3 b5 = vec3(0.46, 0.54, 0.92); // Indigo/Periwinkle
        vec3 b6 = vec3(0.72, 0.50, 0.90); // Soft Violet
        float s = clamp(v, 0.0, 0.999) * 7.0;
        float k = fract(s);
        vec3 c = s < 1.0 ? b0 : s < 2.0 ? b1 : s < 3.0 ? b2 : s < 4.0 ? b3 : s < 5.0 ? b4 : s < 6.0 ? b5 : b6;
        vec3 n = s < 1.0 ? b1 : s < 2.0 ? b2 : s < 3.0 ? b3 : s < 4.0 ? b4 : s < 5.0 ? b5 : s < 6.0 ? b6 : b6;
        return mix(c, n, smoothstep(0.78, 1.0, k));
      }
      void main() {
        if (uRainbow < 0.005 || uRainbowGrow < 0.005) discard;
        float u = vUv.x;
        float v = vUv.y;
        float arcReveal = 1.0 - smoothstep(uRainbowGrow * 1.18 - 0.18, uRainbowGrow * 1.18, u);
        float tipGlow = exp(-pow((u - uRainbowGrow * 1.05) * 9.0, 2.0)) * step(uRainbowGrow, 0.96) * 0.35;
        vec3 col = bandColor(v) + vec3(0.28, 0.25, 0.20) * tipGlow;
        float edgeV = smoothstep(0.0, 0.08, v) * (1.0 - smoothstep(0.92, 1.0, v));
        float endFade = smoothstep(0.03, 0.16, u) * (1.0 - smoothstep(0.84, 0.97, u));
        float shimmer = 0.94 + 0.06 * sin(u * 24.0 - uTime * 1.4);
        col = fogPaper(col * shimmer, distance(cameraPosition, vW) * 0.45);
        float alpha = edgeV * endFade * arcReveal * 0.74 * uRainbow;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }`,
  });

  const rainbowMesh = new THREE.Mesh(buildRainbowGeo(), rainbowMat);
  rainbowMesh.frustumCulled = false;
  rainbowMesh.renderOrder = 4;
  rainbowMesh.visible = false;
  group.add(rainbowMesh);

  let surpriseOn = false;
  let growing = false;
  let growT = 1;

  return {
    group,
    setSurprise(active) {
      surpriseOn = !!active;
      if (surpriseOn) {
        growing = false;
        growT = 1;
        uAuroraGrow.value = 1;
        uRainbowGrow.value = 1;
      }
    },
    triggerScene(isNight) {
      surpriseOn = true;
      growing = true;
      growT = 0;
      if (isNight) {
        uAuroraGrow.value = 0;
        uRainbowGrow.value = 1;
      } else {
        uRainbowGrow.value = 0;
        uAuroraGrow.value = 1;
      }
    },
    isSurprise() {
      return surpriseOn;
    },
    tick(dt, _uTime, nightP) {
      if (growing) {
        growT = Math.min(1, growT + dt / 3.8);
        const s = growT * growT * (3 - 2 * growT);
        uRainbowGrow.value = Math.max(uRainbowGrow.value, s);
        uAuroraGrow.value = Math.max(uAuroraGrow.value, s);
        if (growT >= 1) growing = false;
      }
      const wantAurora = surpriseOn && nightP >= 0.45 ? 1 : 0;
      const wantRainbow = surpriseOn && nightP < 0.55 ? 1 : 0;
      const k = Math.min(1, dt * 3.5);
      uAurora.value += (wantAurora - uAurora.value) * k;
      uRainbow.value += (wantRainbow - uRainbow.value) * k;
      auroraMesh.visible = uAurora.value > 0.005;
      rainbowMesh.visible = uRainbow.value > 0.005;
    },
  };
}
