import * as THREE from 'three';
import { U, GLSL } from './shared.js';
import { islandField, rng } from './geo.js';
import { waveCPU } from './sea.js';
import { RING } from './works.js';

function mergeSimple(parts) {
  const pos = [];
  const nor = [];
  const col = [];
  const wing = [];
  const m = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const p0 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3(1, 1, 1);
  const cTmp = new THREE.Color();

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const ap = g.attributes.position;
    const an = g.attributes.normal;
    p0.set(...(part.pos || [0, 0, 0]));
    e.set(part.rx || 0, part.ry || 0, part.rz || 0, 'XYZ');
    q.setFromEuler(e);
    m.compose(p0, q, sc);
    nm.getNormalMatrix(m);
    cTmp.setHex(part.col);
    const wVal = part.wing ?? 0;
    for (let i = 0; i < ap.count; i++) {
      p0.fromBufferAttribute(ap, i).applyMatrix4(m);
      n0.fromBufferAttribute(an, i).applyMatrix3(nm).normalize();
      pos.push(p0.x, p0.y, p0.z);
      nor.push(n0.x, n0.y, n0.z);
      col.push(cTmp.r, cTmp.g, cTmp.b);
      wing.push(wVal);
    }
    if (g !== part.geo) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
  out.computeBoundingSphere();
  return out;
}

function animalMat(islIndex) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uIsl: { value: islIndex } },
    side: THREE.FrontSide,
    vertexShader: `
      attribute vec3 aCol;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vCol = aCol;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${GLSL}
      uniform float uIsl;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol;
      void main() {
        vec3 n = normalize(vN);
        float l = clamp(dot(n, uLight), 0.0, 1.0);
        float stepL = smoothstep(0.16, 0.28, l) * 0.55 + smoothstep(0.60, 0.72, l) * 0.45;
        vec3 fill = mix(vec3(0.90, 0.93, 0.985), vec3(1.02, 1.01, 0.99), stepL);
        vec3 col = vCol * fill * cloudShade(vW);
        float rim = 1.0 - abs(dot(n, normalize(cameraPosition - vW)));
        col = mix(col, uInk, smoothstep(0.76, 0.84, rim) * 0.65);
        col = fogPaperLit(col, distance(cameraPosition, vW), vW, n, uIsl);
        col = mix(uPaper, col, revealMask(vW.xz));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function wildlifeMat({ gull = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U },
    side: THREE.DoubleSide,
    defines: gull ? { GULL: 1 } : {},
    vertexShader: `
      uniform float uTime;
      attribute vec3 aCol; attribute float aWing;
      #ifdef GULL
        attribute vec4 aGull; // x: phase, y: theta0, z: omega, w: radius
        attribute vec2 aCen;
      #endif
      varying vec3 vW; varying vec3 vN; varying vec3 vCol;
      void main() {
        vec3 p = position;
        vec3 n = normal;
        #ifdef GULL
          float flap = sin(uTime * 6.5 + aGull.x) * 0.42;
          if (abs(aWing) > 0.5) {
            p.y += abs(p.x) * sin(flap) * 0.75;
            p.x *= cos(flap * 0.4);
          }
          float th = aGull.y + uTime * aGull.z;
          float rx = aGull.w;
          float rz = aGull.w * 0.85;
          vec3 c = vec3(aCen.x + cos(th) * rx, 9.5 + sin(uTime * 1.1 + aGull.x) * 0.85 + mod(aGull.x * 2.3, 4.5), aCen.y + sin(th) * rz);
          float h = atan(sin(th) * rx * aGull.z, cos(th) * rz * aGull.z);
          float ch = cos(h), sh = sin(h);
          vec3 rp = vec3(p.x * ch - p.z * sh, p.y, p.x * sh + p.z * ch) + c;
          vec3 rn = vec3(n.x * ch - n.z * sh, n.y, n.x * sh + n.z * ch);
          vW = rp; vN = rn; vCol = aCol;
          gl_Position = projectionMatrix * viewMatrix * vec4(rp, 1.0);
        #else
          vec4 w = modelMatrix * vec4(p, 1.0);
          vW = w.xyz;
          vN = normalize(mat3(modelMatrix) * n);
          vCol = aCol;
          gl_Position = projectionMatrix * viewMatrix * w;
        #endif
      }`,
    fragmentShader: `
      ${GLSL}
      varying vec3 vW; varying vec3 vN; varying vec3 vCol;
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float l = clamp(dot(n, uLight), 0.0, 1.0);
        float stepL = smoothstep(0.16, 0.28, l) * 0.55 + smoothstep(0.60, 0.72, l) * 0.45;
        vec3 fill = mix(vec3(0.90, 0.93, 0.985), vec3(1.02, 1.01, 0.99), stepL);
        vec3 col = vCol * fill * cloudShade(vW);
        col = fogPaper(col, distance(cameraPosition, vW));
        col = mix(uPaper, col, revealMask(vW.xz));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function dragonBodyMat() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U },
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 aCol;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vCol = aCol;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${GLSL}
      varying vec3 vW; varying vec3 vN; varying vec3 vCol;
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        vec3 viewDir = normalize(cameraPosition - vW);
        float l = clamp(dot(n, uLight), 0.0, 1.0);
        float stepL = smoothstep(0.14, 0.24, l) * 0.48 + smoothstep(0.50, 0.64, l) * 0.34 + smoothstep(0.80, 0.90, l) * 0.18;
        vec3 fill = mix(vec3(0.86, 0.90, 0.96), vec3(1.04, 1.02, 0.99), stepL);
        vec3 halfV = normalize(uLight + viewDir);
        float spec = pow(max(dot(n, halfV), 0.0), 18.0);
        float specBand = smoothstep(0.55, 0.72, spec) * 0.38;
        float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
        vec3 col = vCol * fill * cloudShade(vW) + vec3(1.0, 0.93, 0.72) * specBand;
        col += mix(vec3(0.95, 0.95, 1.0), vec3(1.0, 0.85, 0.55), uNight) * fres * 0.28;
        float rim = smoothstep(0.76, 0.85, 1.0 - max(dot(n, viewDir), 0.0));
        col = mix(col, uInk * 0.92, rim * 0.45);
        col = fogPaper(col, distance(cameraPosition, vW));
        col = mix(uPaper, col, revealMask(vW.xz));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

const ell = (r, sx, sy, sz, ws = 9, hs = 7) => {
  const g = new THREE.SphereGeometry(r, ws, hs);
  g.scale(sx, sy, sz);
  return g;
};

// 1. Summer Meadow: Fluffy Sheep (face +Z)
function buildSheepGeo() {
  const fleece = 0xFFFFFF;
  const shade = 0xEEF1F6;
  const face = 0x1E2436;
  return mergeSimple([
    // Sculpted cloud fleece cluster
    { geo: ell(0.24, 0.95, 0.92, 1.28, 10, 8), pos: [0, 0.34, 0], col: fleece },
    { geo: new THREE.SphereGeometry(0.18, 8, 6), pos: [-0.12, 0.35, 0.08], col: shade },
    { geo: new THREE.SphereGeometry(0.18, 8, 6), pos: [0.12, 0.35, -0.06], col: shade },
    { geo: new THREE.SphereGeometry(0.16, 8, 6), pos: [-0.1, 0.34, -0.14], col: fleece },
    { geo: new THREE.SphereGeometry(0.16, 8, 6), pos: [0.11, 0.36, 0.11], col: fleece },
    { geo: new THREE.SphereGeometry(0.15, 7, 6), pos: [0, 0.46, 0.14], col: fleece },
    { geo: new THREE.SphereGeometry(0.14, 7, 6), pos: [0, 0.44, -0.12], col: fleece },
    // Fluffy tail
    { geo: new THREE.SphereGeometry(0.085, 6, 5), pos: [0, 0.38, -0.34], col: shade },
    // Dark oval face & snout + drooping ears
    { geo: ell(0.125, 0.95, 0.92, 1.18, 9, 7), pos: [0, 0.42, 0.33], col: face },
    { geo: new THREE.SphereGeometry(0.065, 6, 5), pos: [0, 0.39, 0.44], col: 0x2B334B },
    { geo: ell(0.08, 1.3, 0.48, 0.65, 6, 5), pos: [-0.14, 0.42, 0.3], rz: 0.42, col: face },
    { geo: ell(0.08, 1.3, 0.48, 0.65, 6, 5), pos: [0.14, 0.42, 0.3], rz: -0.42, col: face },
    // 4 tapered legs + hooves
    { geo: new THREE.CylinderGeometry(0.04, 0.028, 0.22, 6), pos: [-0.1, 0.11, 0.17], col: face },
    { geo: new THREE.CylinderGeometry(0.04, 0.028, 0.22, 6), pos: [0.1, 0.11, 0.17], col: face },
    { geo: new THREE.CylinderGeometry(0.04, 0.028, 0.22, 6), pos: [-0.1, 0.11, -0.17], col: face },
    { geo: new THREE.CylinderGeometry(0.04, 0.028, 0.22, 6), pos: [0.1, 0.11, -0.17], col: face },
  ]);
}

// 2. Autumn Savanna: Sculpted Spotted Giraffe (face +Z)
function buildGiraffeGeo() {
  const coat = 0xE8B24B;
  const spot = 0xA6532A;
  const dark = 0x4A2B1D;
  const muzzle = 0xF7DFB2;
  return mergeSimple([
    // Sculpted sloping torso, chest & haunch
    { geo: ell(0.24, 0.72, 0.78, 1.48, 10, 8), pos: [0, 0.72, 0], rx: -0.16, col: coat },
    { geo: ell(0.18, 0.78, 0.85, 0.9, 8, 6), pos: [0, 0.78, 0.22], col: coat },
    { geo: ell(0.17, 0.75, 0.82, 0.85, 8, 6), pos: [0, 0.68, -0.22], col: coat },
    // Organic saddle patches
    { geo: ell(0.17, 1.02, 0.62, 0.78, 8, 6), pos: [0, 0.78, -0.06], col: spot },
    { geo: ell(0.15, 1.04, 0.52, 0.65, 8, 6), pos: [0, 0.72, 0.15], col: spot },
    // Slender tapered neck & dorsal mane crest
    { geo: new THREE.CylinderGeometry(0.075, 0.125, 0.92, 8), pos: [0, 1.25, 0.35], rx: 0.22, col: coat },
    { geo: new THREE.BoxGeometry(0.04, 0.72, 0.055), pos: [0, 1.28, 0.26], rx: 0.22, col: dark },
    { geo: ell(0.085, 1.15, 0.75, 1.15, 7, 5), pos: [0, 1.14, 0.34], rx: 0.22, col: spot },
    { geo: ell(0.075, 1.15, 0.75, 1.1, 7, 5), pos: [0, 1.42, 0.4], rx: 0.22, col: spot },
    // Sculpted head & tapered cream muzzle
    { geo: ell(0.11, 0.82, 0.78, 1.25, 9, 7), pos: [0, 1.7, 0.48], rx: 0.12, col: coat },
    { geo: ell(0.078, 0.88, 0.74, 1.08, 8, 6), pos: [0, 1.66, 0.62], rx: 0.12, col: muzzle },
    // Ears & tufted ossicone horns
    { geo: ell(0.065, 1.3, 0.42, 0.55, 6, 5), pos: [-0.11, 1.75, 0.42], rz: 0.35, col: coat },
    { geo: ell(0.065, 1.3, 0.42, 0.55, 6, 5), pos: [0.11, 1.75, 0.42], rz: -0.35, col: coat },
    { geo: new THREE.CylinderGeometry(0.018, 0.024, 0.15, 5), pos: [-0.05, 1.83, 0.45], col: coat },
    { geo: new THREE.CylinderGeometry(0.018, 0.024, 0.15, 5), pos: [0.05, 1.83, 0.45], col: coat },
    { geo: new THREE.SphereGeometry(0.028, 6, 5), pos: [-0.05, 1.91, 0.45], col: dark },
    { geo: new THREE.SphereGeometry(0.028, 6, 5), pos: [0.05, 1.91, 0.45], col: dark },
    // 4 slender legs + hooves
    { geo: new THREE.CylinderGeometry(0.044, 0.028, 0.64, 6), pos: [-0.11, 0.32, 0.24], col: coat },
    { geo: new THREE.CylinderGeometry(0.044, 0.028, 0.64, 6), pos: [0.11, 0.32, 0.24], col: coat },
    { geo: new THREE.CylinderGeometry(0.044, 0.028, 0.58, 6), pos: [-0.11, 0.29, -0.24], col: coat },
    { geo: new THREE.CylinderGeometry(0.044, 0.028, 0.58, 6), pos: [0.11, 0.29, -0.24], col: coat },
    { geo: new THREE.CylinderGeometry(0.032, 0.036, 0.05, 6), pos: [-0.11, 0.025, 0.24], col: dark },
    { geo: new THREE.CylinderGeometry(0.032, 0.036, 0.05, 6), pos: [0.11, 0.025, 0.24], col: dark },
    { geo: new THREE.CylinderGeometry(0.032, 0.036, 0.05, 6), pos: [-0.11, 0.025, -0.24], col: dark },
    { geo: new THREE.CylinderGeometry(0.032, 0.036, 0.05, 6), pos: [0.11, 0.025, -0.24], col: dark },
    // Swishing tufted tail
    { geo: new THREE.CylinderGeometry(0.018, 0.014, 0.34, 5), pos: [0, 0.54, -0.4], rx: -0.28, col: coat },
    { geo: new THREE.SphereGeometry(0.038, 6, 5), pos: [0, 0.37, -0.46], col: dark },
  ]);
}

// 3. Spring Cherry Blossoms: Graceful Sakura Sika Deer / Fawn (face +Z)
function buildDeerGeo(withAntlers = true) {
  const coat = 0xC98F5A;
  const cream = 0xF7EFE2;
  const hoof = 0x262D42;
  const parts = [
    // Sculpted oval body & pale belly
    { geo: ell(0.165, 0.78, 0.82, 1.75, 10, 8), pos: [0, 0.48, 0], col: coat },
    { geo: ell(0.125, 0.72, 0.55, 1.45, 8, 6), pos: [0, 0.4, 0.02], col: cream },
    // Dappled white spots & fluffy tail
    { geo: new THREE.SphereGeometry(0.045, 6, 5), pos: [-0.11, 0.54, 0.06], col: cream },
    { geo: new THREE.SphereGeometry(0.042, 6, 5), pos: [0.11, 0.51, -0.08], col: cream },
    { geo: new THREE.SphereGeometry(0.04, 6, 5), pos: [-0.1, 0.48, -0.14], col: cream },
    { geo: new THREE.SphereGeometry(0.042, 6, 5), pos: [0.1, 0.55, 0.08], col: cream },
    { geo: new THREE.SphereGeometry(0.075, 6, 5), pos: [0, 0.54, -0.31], col: 0xFFFFFF },
    // Arched neck & sculpted head
    { geo: new THREE.CylinderGeometry(0.065, 0.095, 0.38, 7), pos: [0, 0.72, 0.24], rx: 0.28, col: coat },
    { geo: ell(0.095, 0.82, 0.78, 1.28, 9, 7), pos: [0, 0.91, 0.35], rx: 0.14, col: coat },
    { geo: ell(0.055, 0.82, 0.72, 0.95, 7, 5), pos: [0, 0.89, 0.47], col: cream },
    { geo: new THREE.SphereGeometry(0.03, 6, 5), pos: [0, 0.91, 0.52], col: hoof },
    // Alert leaf-shaped ears
    { geo: ell(0.06, 1.25, 0.5, 0.5, 6, 5), pos: [-0.1, 1.0, 0.27], rz: 0.48, col: coat },
    { geo: ell(0.06, 1.25, 0.5, 0.5, 6, 5), pos: [0.1, 1.0, 0.27], rz: -0.48, col: coat },
    // 4 slender legs + hooves
    { geo: new THREE.CylinderGeometry(0.032, 0.022, 0.38, 6), pos: [-0.08, 0.19, 0.2], col: coat },
    { geo: new THREE.CylinderGeometry(0.032, 0.022, 0.38, 6), pos: [0.08, 0.19, 0.2], col: coat },
    { geo: new THREE.CylinderGeometry(0.032, 0.022, 0.38, 6), pos: [-0.08, 0.19, -0.2], col: coat },
    { geo: new THREE.CylinderGeometry(0.032, 0.022, 0.38, 6), pos: [0.08, 0.19, -0.2], col: coat },
    { geo: new THREE.CylinderGeometry(0.024, 0.028, 0.04, 6), pos: [-0.08, 0.02, 0.2], col: hoof },
    { geo: new THREE.CylinderGeometry(0.024, 0.028, 0.04, 6), pos: [0.08, 0.02, 0.2], col: hoof },
    { geo: new THREE.CylinderGeometry(0.024, 0.028, 0.04, 6), pos: [-0.08, 0.02, -0.2], col: hoof },
    { geo: new THREE.CylinderGeometry(0.024, 0.028, 0.04, 6), pos: [0.08, 0.02, -0.2], col: hoof },
  ];
  if (withAntlers) {
    parts.push(
      { geo: new THREE.CylinderGeometry(0.015, 0.02, 0.26, 5), pos: [-0.07, 1.08, 0.28], rz: 0.35, col: 0x6E4829 },
      { geo: new THREE.CylinderGeometry(0.015, 0.02, 0.26, 5), pos: [0.07, 1.08, 0.28], rz: -0.35, col: 0x6E4829 },
      { geo: new THREE.CylinderGeometry(0.011, 0.013, 0.14, 4), pos: [-0.12, 1.15, 0.34], rx: 0.55, col: 0x6E4829 },
      { geo: new THREE.CylinderGeometry(0.011, 0.013, 0.14, 4), pos: [0.12, 1.15, 0.34], rx: 0.55, col: 0x6E4829 },
      { geo: new THREE.CylinderGeometry(0.009, 0.011, 0.1, 4), pos: [-0.11, 1.21, 0.25], rx: -0.35, col: 0x6E4829 },
      { geo: new THREE.CylinderGeometry(0.009, 0.011, 0.1, 4), pos: [0.11, 1.21, 0.25], rx: -0.35, col: 0x6E4829 },
    );
  }
  return mergeSimple(parts);
}

// 4. Winter Floes: Plump Penguins & Sculpted Arctic Polar Bears
function buildPenguinGeo(isChick = false) {
  const coat = isChick ? 0x64748B : 0x1E2436;
  const belly = 0xF7FAFD;
  const orange = 0xF28C28;
  return mergeSimple([
    // Plump tapered egg body
    { geo: ell(0.2, 0.92, 1.38, 0.9, 10, 8), pos: [0, 0.3, 0], col: coat },
    // White front belly & cheeks
    { geo: ell(0.16, 0.85, 1.3, 0.65, 9, 7), pos: [0, 0.28, 0.08], col: belly },
    { geo: ell(0.11, 1.05, 0.72, 0.72, 8, 6), pos: [0, 0.53, 0.05], col: belly },
    // Glossy head crown
    { geo: new THREE.SphereGeometry(0.145, 9, 7), pos: [0, 0.57, 0], col: coat },
    // Swept flippers
    { geo: ell(0.14, 0.25, 1.15, 0.45, 7, 5), pos: [-0.18, 0.32, 0.02], rz: 0.32, col: coat },
    { geo: ell(0.14, 0.25, 1.15, 0.45, 7, 5), pos: [0.18, 0.32, 0.02], rz: -0.32, col: coat },
    // Crisp beak & webbed orange feet
    { geo: new THREE.ConeGeometry(0.048, 0.14, 5), pos: [0, 0.56, 0.18], rx: Math.PI / 2, col: orange },
    { geo: ell(0.065, 0.85, 0.32, 1.25, 6, 5), pos: [-0.08, 0.02, 0.07], ry: 0.22, col: orange },
    { geo: ell(0.065, 0.85, 0.32, 1.25, 6, 5), pos: [0.08, 0.02, 0.07], ry: -0.22, col: orange },
  ]);
}

function buildPolarBearGeo() {
  const fur = 0xF7FAFD;
  const shade = 0xDCE6F0;
  const nose = 0x14204F;
  return mergeSimple([
    // Sculpted barrel torso & Arctic shoulder hump
    { geo: ell(0.26, 0.92, 0.86, 1.72, 10, 8), pos: [0, 0.45, 0], col: fur },
    { geo: ell(0.21, 0.9, 0.9, 0.95, 9, 7), pos: [0, 0.53, 0.22], col: fur },
    // Thick arched neck & rounded skull + muzzle
    { geo: new THREE.CylinderGeometry(0.15, 0.2, 0.28, 8), pos: [0, 0.54, 0.42], rx: 0.55, col: fur },
    { geo: ell(0.17, 0.96, 0.92, 1.08, 9, 7), pos: [0, 0.55, 0.55], col: fur },
    { geo: ell(0.095, 0.92, 0.82, 1.18, 8, 6), pos: [0, 0.49, 0.72], col: shade },
    { geo: new THREE.SphereGeometry(0.042, 6, 5), pos: [0, 0.53, 0.83], col: nose },
    // Cupped rounded ears & stub tail
    { geo: new THREE.SphereGeometry(0.062, 6, 5), pos: [-0.13, 0.7, 0.47], col: shade },
    { geo: new THREE.SphereGeometry(0.062, 6, 5), pos: [0.13, 0.7, 0.47], col: shade },
    { geo: new THREE.SphereGeometry(0.085, 6, 5), pos: [0, 0.52, -0.45], col: fur },
    // 4 sturdy cylindrical legs & broad paws
    { geo: new THREE.CylinderGeometry(0.08, 0.072, 0.28, 7), pos: [-0.15, 0.14, 0.28], col: shade },
    { geo: new THREE.CylinderGeometry(0.08, 0.072, 0.28, 7), pos: [0.15, 0.14, 0.28], col: shade },
    { geo: new THREE.CylinderGeometry(0.08, 0.072, 0.28, 7), pos: [-0.15, 0.14, -0.28], col: shade },
    { geo: new THREE.CylinderGeometry(0.08, 0.072, 0.28, 7), pos: [0.15, 0.14, -0.28], col: shade },
    { geo: ell(0.085, 0.92, 0.45, 1.15, 6, 5), pos: [-0.15, 0.03, 0.31], col: fur },
    { geo: ell(0.085, 0.92, 0.45, 1.15, 6, 5), pos: [0.15, 0.03, 0.31], col: fur },
    { geo: ell(0.085, 0.92, 0.45, 1.15, 6, 5), pos: [-0.15, 0.03, -0.25], col: fur },
    { geo: ell(0.085, 0.92, 0.45, 1.15, 6, 5), pos: [0.15, 0.03, -0.25], col: fur },
  ]);
}

// 5. Volcanic Pagoda: Articulated 3D Asian Dragon (Naga Asia)
function buildDragonHeadGeo() {
  const red = 0xC9341E;
  const darkRed = 0x992415;
  const gold = 0xF0C04A;
  const horn = 0xFFE382;
  const eye = 0xFFE875;
  const ink = 0x14204F;
  return mergeSimple([
    // Skull & upper snout facing +Z
    { geo: new THREE.SphereGeometry(0.28, 9, 7), pos: [0, 0.06, -0.1], col: red },
    { geo: new THREE.BoxGeometry(0.38, 0.24, 0.56), pos: [0, 0.02, 0.2], col: red },
    { geo: new THREE.BoxGeometry(0.28, 0.12, 0.46), pos: [0, -0.12, 0.22], col: gold },
    { geo: new THREE.BoxGeometry(0.32, 0.08, 0.14), pos: [0, 0.14, 0.44], col: darkRed },
    // Swept-back golden antlers
    { geo: new THREE.ConeGeometry(0.055, 0.58, 5), pos: [-0.15, 0.34, -0.34], rx: -0.82, rz: 0.22, col: horn },
    { geo: new THREE.ConeGeometry(0.055, 0.58, 5), pos: [0.15, 0.34, -0.34], rx: -0.82, rz: -0.22, col: horn },
    { geo: new THREE.ConeGeometry(0.032, 0.26, 4), pos: [-0.22, 0.4, -0.26], rx: -0.45, rz: 0.45, col: gold },
    { geo: new THREE.ConeGeometry(0.032, 0.26, 4), pos: [0.22, 0.4, -0.26], rx: -0.45, rz: -0.45, col: gold },
    // Flowing golden whiskers
    { geo: new THREE.CylinderGeometry(0.014, 0.008, 0.54, 4), pos: [-0.28, -0.02, 0.3], ry: 0.35, rz: 1.25, col: horn },
    { geo: new THREE.CylinderGeometry(0.014, 0.008, 0.54, 4), pos: [0.28, -0.02, 0.3], ry: -0.35, rz: -1.25, col: horn },
    // Amber eyes & dark pupils
    { geo: new THREE.SphereGeometry(0.068, 6, 5), pos: [-0.18, 0.13, 0.12], col: eye },
    { geo: new THREE.SphereGeometry(0.068, 6, 5), pos: [0.18, 0.13, 0.12], col: eye },
    { geo: new THREE.SphereGeometry(0.035, 5, 4), pos: [-0.21, 0.13, 0.17], col: ink },
    { geo: new THREE.SphereGeometry(0.035, 5, 4), pos: [0.21, 0.13, 0.17], col: ink },
    // Mane crest behind head
    { geo: new THREE.ConeGeometry(0.16, 0.36, 4), pos: [0, 0.22, -0.32], rx: -0.95, col: gold },
  ]);
}

function buildDragonLegGeo(side = 1) {
  return mergeSimple([
    { geo: new THREE.BoxGeometry(0.11, 0.22, 0.14), pos: [side * 0.08, -0.08, -0.02], rx: 0.45, rz: side * 0.5, col: 0xC92D1A },
    { geo: new THREE.CylinderGeometry(0.045, 0.032, 0.24, 5), pos: [side * 0.16, -0.22, 0.04], rx: -0.45, rz: side * 0.2, col: 0x8B1D12 },
    { geo: new THREE.ConeGeometry(0.03, 0.14, 4), pos: [side * 0.18, -0.34, 0.12], rx: 1.35, col: 0xFFE382 },
    { geo: new THREE.ConeGeometry(0.025, 0.12, 4), pos: [side * 0.23, -0.33, 0.08], rx: 1.25, rz: -side * 0.35, col: 0xF0C04A },
    { geo: new THREE.ConeGeometry(0.025, 0.12, 4), pos: [side * 0.12, -0.33, 0.09], rx: 1.25, rz: side * 0.35, col: 0xF0C04A },
  ]);
}

function buildDragonTailGeo() {
  const taper = new THREE.ConeGeometry(0.15, 0.65, 6);
  taper.rotateX(-Math.PI / 2);
  return mergeSimple([
    { geo: taper, pos: [0, 0, -0.08], col: 0xC9341E },
    { geo: new THREE.ConeGeometry(0.18, 0.42, 4), pos: [0, 0.04, -0.45], rx: -Math.PI / 2, col: 0xF0C04A },
    { geo: new THREE.ConeGeometry(0.11, 0.32, 4), pos: [-0.08, 0.1, -0.4], rx: -1.25, rz: 0.4, col: 0xFF5A1F },
    { geo: new THREE.ConeGeometry(0.11, 0.32, 4), pos: [0.08, 0.1, -0.4], rx: -1.25, rz: -0.4, col: 0xFF5A1F },
  ]);
}

// Ocean & Air Wildlife
function buildDolphinGeo() {
  const body = new THREE.SphereGeometry(0.28, 12, 8);
  body.scale(2.6, 0.85, 0.78);
  const snout = new THREE.ConeGeometry(0.13, 0.48, 8);
  snout.rotateZ(-Math.PI / 2);
  const dorsal = new THREE.ConeGeometry(0.16, 0.42, 4);
  const fluke = new THREE.BoxGeometry(0.18, 0.05, 0.7);
  return mergeSimple([
    { geo: body, pos: [0, 0, 0], col: 0x7F96BC },
    { geo: snout, pos: [0.78, -0.04, 0], col: 0x7F96BC },
    { geo: dorsal, pos: [-0.04, 0.28, 0], rz: 0.35, col: 0x566C94 },
    { geo: fluke, pos: [-0.76, 0.02, 0], col: 0x566C94 },
  ]);
}

function buildWhaleGeo() {
  const body = new THREE.SphereGeometry(1.15, 16, 10);
  body.scale(2.8, 0.95, 1.1);
  const fin = new THREE.ConeGeometry(0.32, 0.75, 4);
  return mergeSimple([
    { geo: body, pos: [0, 0, 0], col: 0x43567D },
    { geo: fin, pos: [-0.9, 0.95, 0], rz: 0.4, col: 0x35476B },
  ]);
}

function buildFlukeGeo() {
  return mergeSimple([
    { geo: new THREE.BoxGeometry(0.45, 0.6, 0.42), pos: [0, 0.25, 0], col: 0x43567D },
    { geo: new THREE.BoxGeometry(0.22, 0.16, 2.3), pos: [-0.1, 0.6, 0], ry: 0.12, col: 0x35476B },
  ]);
}

function buildSpoutGeo() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push({
      geo: new THREE.SphereGeometry(0.26, 7, 6),
      pos: [Math.cos(a) * 0.35, 1.4 + (i % 2) * 0.25, Math.sin(a) * 0.35],
      col: 0xFFFFFF,
    });
  }
  parts.push({ geo: new THREE.CylinderGeometry(0.36, 0.12, 1.45, 7), pos: [0, 0.72, 0], col: 0xEDF2F8 });
  return mergeSimple(parts);
}

function buildGullGeo() {
  return mergeSimple([
    { geo: new THREE.SphereGeometry(0.14, 8, 6), pos: [0, 0, 0], col: 0xFFFFFF, wing: 0 },
    { geo: new THREE.ConeGeometry(0.06, 0.24, 5), pos: [0, 0, 0.24], rx: Math.PI / 2, col: 0xF2C14E, wing: 0 },
    { geo: new THREE.BoxGeometry(0.24, 0.04, 0.22), pos: [0, 0.02, -0.22], col: 0xDCE3EC, wing: 0 },
    { geo: new THREE.BoxGeometry(0.58, 0.035, 0.22), pos: [-0.34, 0.04, 0.02], ry: 0.18, col: 0xFFFFFF, wing: -1 },
    { geo: new THREE.BoxGeometry(0.22, 0.035, 0.18), pos: [-0.66, 0.04, -0.02], ry: 0.25, col: 0x4A5468, wing: -1 },
    { geo: new THREE.BoxGeometry(0.58, 0.035, 0.22), pos: [0.34, 0.04, 0.02], ry: -0.18, col: 0xFFFFFF, wing: 1 },
    { geo: new THREE.BoxGeometry(0.22, 0.035, 0.18), pos: [0.66, 0.04, -0.02], ry: -0.25, col: 0x4A5468, wing: 1 },
  ]);
}

function findSameTerracePaths(I, summit, R, count, minRad = 2.8, maxRadFrac = 0.68, stepLen = 2.6) {
  const [sx, sy, sz] = summit;
  const terraceY = (x, z) => {
    const h = islandField(I, x, z);
    if (h <= 0.25) return null;
    return (Math.floor(h / 0.8) + 1) * 0.8;
  };
  const validPt = (x, z, wantY = null) => {
    const y = terraceY(x, z);
    if (y === null) return null;
    if (wantY !== null && Math.abs(y - wantY) > 0.05) return null;
    if (Math.hypot(x - sx, z - sz) < 3.6) return null;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const yk = terraceY(x + Math.cos(a) * 0.55, z + Math.sin(a) * 0.55);
      if (yk === null || Math.abs(yk - y) > 0.05) return null;
    }
    return y;
  };

  const paths = [];
  for (let tries = 0; tries < count * 45 && paths.length < count; tries++) {
    const a = R() * Math.PI * 2;
    const rad = minRad + R() * (I.R * maxRadFrac - minRad);
    const x0 = I.x + Math.cos(a) * rad;
    const z0 = I.z + Math.sin(a) * rad;
    const y = validPt(x0, z0);
    if (y === null) continue;
    if (paths.some((p) => Math.hypot(x0 - p.p0[0], z0 - p.p0[2]) < 1.35)) continue;

    const dirA = R() * Math.PI * 2;
    const x1 = x0 + Math.cos(dirA) * stepLen;
    const z1 = z0 + Math.sin(dirA) * stepLen;
    const xm = (x0 + x1) * 0.5;
    const zm = (z0 + z1) * 0.5;
    if (validPt(xm, zm, y) !== null && validPt(x1, z1, y) !== null) {
      paths.push({ p0: [x0, y, z0], p1: [x1, y, z1] });
    }
  }
  while (paths.length < count) {
    const a = (paths.length / Math.max(1, count)) * Math.PI * 2;
    const x = sx + Math.cos(a) * 2.5;
    const z = sz + Math.sin(a) * 2.5;
    paths.push({ p0: [x, sy, z], p1: [x + 0.6, sy, z + 0.6] });
  }
  return paths;
}

export function createLife({ islands, entries, land, sea, pagodaPerch = [-36, 10, -36], anchors = null }) {
  const group = new THREE.Group();
  const R = rng(777);

  const landActors = [];
  const spawnLandActor = (geo, mat, path, opts) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.setScalar(opts.scale ?? 1);
    mesh.renderOrder = 3;
    group.add(mesh);
    landActors.push({
      mesh,
      p0: path.p0,
      p1: path.p1,
      t: R(),
      dir: R() < 0.5 ? 1 : -1,
      speed: opts.speed ?? 0.22,
      pause: R() * 1.2,
      phase: R() * 6.28,
      kind: opts.kind,
      baseScale: opts.scale ?? 1,
    });
  };

  // 1. Island 0 (Atelier Cove - Summer): 5 Fluffy Sheep / Lambs
  if (entries[0]) {
    const { I, data } = entries[0];
    const mat0 = animalMat(0);
    const sheepGeo = buildSheepGeo();
    const paths = findSameTerracePaths(I, anchors?.[0] || data.summit, R, 5, 2.8, 0.68, 2.2);
    paths.forEach((p, idx) => {
      spawnLandActor(sheepGeo, mat0, p, { kind: 'sheep', scale: idx >= 3 ? 0.78 : 1.05, speed: 0.18 + R() * 0.08 });
    });
  }

  // 2. Island 1 (Beacon Point - Autumn Savanna): 4 Giraffes (3 adults + 1 calf)
  if (entries[1]) {
    const { I, data } = entries[1];
    const mat1 = animalMat(1);
    const giraffeGeo = buildGiraffeGeo();
    const paths = findSameTerracePaths(I, anchors?.[1] || data.summit, R, 4, 2.9, 0.68, 2.6);
    paths.forEach((p, idx) => {
      spawnLandActor(giraffeGeo, mat1, p, { kind: 'giraffe', scale: idx === 3 ? 0.72 : 1.0, speed: 0.14 + R() * 0.05 });
    });
  }

  // 3. Island 2 (Cinema Bay - Spring Sakura): 4 Sakura Sika Deer & Fawns
  if (entries[2]) {
    const { I, data } = entries[2];
    const mat2 = animalMat(2);
    const stagGeo = buildDeerGeo(true);
    const fawnGeo = buildDeerGeo(false);
    const paths = findSameTerracePaths(I, anchors?.[2] || data.summit, R, 4, 3.0, 0.7, 2.8);
    paths.forEach((p, idx) => {
      spawnLandActor(idx < 2 ? stagGeo : fawnGeo, mat2, p, {
        kind: 'deer',
        scale: idx < 2 ? 1.05 : 0.78,
        speed: 0.25 + R() * 0.1,
      });
    });
  }

  // 4. Island 3 (Frost Observatory - Winter): 6 Penguins + 2 Polar Bears
  if (entries[3]) {
    const { I, data } = entries[3];
    const mat3 = animalMat(3);
    const pengAdult = buildPenguinGeo(false);
    const pengChick = buildPenguinGeo(true);
    const bearGeo = buildPolarBearGeo();
    const pPaths = findSameTerracePaths(I, anchors?.[3] || data.summit, R, 6, 3.0, 0.72, 1.8);
    pPaths.forEach((p, idx) => {
      spawnLandActor(idx >= 4 ? pengChick : pengAdult, mat3, p, {
        kind: 'penguin',
        scale: idx >= 4 ? 0.76 : 0.98,
        speed: 0.22 + R() * 0.1,
      });
    });
    const bPaths = findSameTerracePaths(I, anchors?.[3] || data.summit, R, 2, 3.2, 0.65, 2.4);
    bPaths.forEach((p) => {
      spawnLandActor(bearGeo, mat3, p, { kind: 'bear', scale: 1.08, speed: 0.13 + R() * 0.04 });
    });
  }

  // 5. Island 4 (Volcanic Pagoda): Sculpted Head + Continuous 48-Ring Smooth Tubular Asian Dragon
  const dMat = dragonBodyMat();
  const SPINE_N = 48;
  const RAD_N = 10;

  // Dynamic continuous tube geometry
  const bodyPos = new Float32Array(SPINE_N * RAD_N * 3);
  const bodyNor = new Float32Array(SPINE_N * RAD_N * 3);
  const bodyCol = new Float32Array(SPINE_N * RAD_N * 3);
  const bodyIdx = [];
  const cTmpD = new THREE.Color();
  const spineRadii = new Float32Array(SPINE_N);
  for (let i = 0; i < SPINE_N; i++) {
    const u = i / (SPINE_N - 1);
    const rBase = u < 0.12 ? 0.21 + (u / 0.12) * 0.07 : 0.28 * Math.pow(1 - (u - 0.12) / 0.88, 0.72);
    spineRadii[i] = Math.max(0.038, rBase);
    for (let j = 0; j < RAD_N; j++) {
      const a = (j / RAD_N) * Math.PI * 2;
      const isBelly = Math.sin(a) < -0.32;
      const hex = isBelly ? (i % 2 === 0 ? 0xF4CF68 : 0xE3BC54) : (i % 2 === 0 ? 0xC92D1A : 0xAA2113);
      cTmpD.setHex(hex);
      const off = (i * RAD_N + j) * 3;
      bodyCol[off] = cTmpD.r;
      bodyCol[off + 1] = cTmpD.g;
      bodyCol[off + 2] = cTmpD.b;
    }
  }
  for (let i = 0; i < SPINE_N - 1; i++) {
    for (let j = 0; j < RAD_N; j++) {
      const jn = (j + 1) % RAD_N;
      const a = i * RAD_N + j;
      const b = i * RAD_N + jn;
      const c = (i + 1) * RAD_N + j;
      const d = (i + 1) * RAD_N + jn;
      bodyIdx.push(a, c, d, a, d, b);
    }
  }
  const bodyGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(bodyPos, 3);
  const norAttr = new THREE.BufferAttribute(bodyNor, 3);
  bodyGeo.setAttribute('position', posAttr);
  bodyGeo.setAttribute('normal', norAttr);
  bodyGeo.setAttribute('aCol', new THREE.BufferAttribute(bodyCol, 3));
  bodyGeo.setIndex(bodyIdx);
  const dragBodyMesh = new THREE.Mesh(bodyGeo, dMat);
  dragBodyMesh.frustumCulled = false;
  dragBodyMesh.renderOrder = 5;
  group.add(dragBodyMesh);

  // Continuous serrated golden dorsal crest fin ribbon
  const finSegs = SPINE_N - 1;
  const finPos = new Float32Array(finSegs * 9);
  const finNor = new Float32Array(finSegs * 9);
  const finCol = new Float32Array(finSegs * 9);
  for (let i = 0; i < finSegs; i++) {
    cTmpD.setHex(i % 2 === 0 ? 0xF5CE5E : 0xE8B744);
    for (let v = 0; v < 3; v++) {
      const o = (i * 3 + v) * 3;
      finCol[o] = cTmpD.r;
      finCol[o + 1] = cTmpD.g;
      finCol[o + 2] = cTmpD.b;
    }
  }
  const finGeo = new THREE.BufferGeometry();
  const finPosAttr = new THREE.BufferAttribute(finPos, 3);
  const finNorAttr = new THREE.BufferAttribute(finNor, 3);
  finGeo.setAttribute('position', finPosAttr);
  finGeo.setAttribute('normal', finNorAttr);
  finGeo.setAttribute('aCol', new THREE.BufferAttribute(finCol, 3));
  const dragFinMesh = new THREE.Mesh(finGeo, dMat);
  dragFinMesh.frustumCulled = false;
  dragFinMesh.renderOrder = 5;
  group.add(dragFinMesh);

  // Head anchor group (starts with procedural fallback, upgraded cleanly when dragon-head.glb loads)
  const dragonHeadGroup = new THREE.Group();
  dragonHeadGroup.renderOrder = 5;
  group.add(dragonHeadGroup);
  const fallbackHead = new THREE.Mesh(buildDragonHeadGeo(), dMat);
  fallbackHead.scale.setScalar(1.06);
  fallbackHead.frustumCulled = false;
  dragonHeadGroup.add(fallbackHead);

  function setDragonHead(headScene) {
    while (dragonHeadGroup.children.length) dragonHeadGroup.remove(dragonHeadGroup.children[0]);
    headScene.scale.setScalar(1.12);
    dragonHeadGroup.add(headScene);
  }

  // 4 Articulated Legs (front & hind pairs at spine indices 11 & 30)
  const dragLegs = [
    { idx: 11, side: -1, mesh: new THREE.Mesh(buildDragonLegGeo(-1), dMat) },
    { idx: 11, side: 1, mesh: new THREE.Mesh(buildDragonLegGeo(1), dMat) },
    { idx: 30, side: -1, mesh: new THREE.Mesh(buildDragonLegGeo(-1), dMat) },
    { idx: 30, side: 1, mesh: new THREE.Mesh(buildDragonLegGeo(1), dMat) },
  ];
  dragLegs.forEach((lg) => {
    lg.mesh.frustumCulled = false;
    lg.mesh.renderOrder = 5;
    group.add(lg.mesh);
  });

  // Flaming tail plume attached to tail tip
  const dragTail = new THREE.Mesh(buildDragonTailGeo(), dMat);
  dragTail.scale.setScalar(0.95);
  dragTail.frustumCulled = false;
  dragTail.renderOrder = 5;
  group.add(dragTail);

  const spinePts = Array.from({ length: SPINE_N }, () => new THREE.Vector3());
  const spineRight = Array.from({ length: SPINE_N }, () => new THREE.Vector3());
  const spineUp = Array.from({ length: SPINE_N }, () => new THREE.Vector3());
  const spineTan = Array.from({ length: SPINE_N }, () => new THREE.Vector3());

  const DRAG_CYCLE = 28.0;
  const DRAG_START_ANG = Math.atan2((pagodaPerch[2] - RING.cz) / RING.rz, pagodaPerch[0] / RING.rx);
  const sstep = (a, b, x) => {
    const t0 = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t0 * t0 * (3 - 2 * t0);
  };
  const dragonFlyFactor = (time) => {
    const p = ((time % DRAG_CYCLE) + DRAG_CYCLE) % DRAG_CYCLE;
    if (p < 9.5 || p >= 27.5) return 0;
    if (p < 12.0) return sstep(9.5, 12.0, p);
    if (p > 24.5) return 1 - sstep(24.5, 27.5, p);
    return 1;
  };
  const dragonPerchPos = (u, time, out) => {
    const theta = time * 0.22 + 0.65 - u * 7.8;
    const rad = u < 0.05 ? 0.92 : 0.86 + u * 0.36;
    const yOff = 1.15 - u * 2.4 + Math.sin(time * 1.8 - u * 5.2) * (u < 0.05 ? 0.08 : 0.04);
    return out.set(
      pagodaPerch[0] + Math.cos(theta) * rad,
      pagodaPerch[1] + yOff,
      pagodaPerch[2] + Math.sin(theta) * rad,
    );
  };
  const dragonFlightPos = (u, time, flyW, out) => {
    const p = ((time % DRAG_CYCLE) + DRAG_CYCLE) % DRAG_CYCLE;
    const uRaw = p <= 9.5 ? 0 : p >= 27.5 ? 1 : (p - 9.5) / 18.0;
    const uk = Math.min(1, Math.max(0, uRaw - u * 0.036));
    const ang = DRAG_START_ANG + uk * Math.PI * 2;
    const wave = Math.sin(time * 4.4 - u * 8.5) * 0.78 * flyW;
    const nx = Math.cos(ang);
    const nz = Math.sin(ang);
    const rx = RING.rx * 0.96 + wave;
    const rz = RING.rz * 0.96 + wave;
    const altArc = Math.sin(uRaw * Math.PI) * 3.8;
    const yFly = pagodaPerch[1] + 5.5 + altArc + Math.cos(time * 3.6 - u * 7.5) * 0.44 * flyW;
    return out.set(nx * rx, yFly, RING.cz + nz * rz);
  };
  const dTmpP = new THREE.Vector3();
  const dTmpF = new THREE.Vector3();
  const dLook = new THREE.Vector3();
  const dWorldUp = new THREE.Vector3(0, 1, 0);
  const dAltUp = new THREE.Vector3(1, 0, 0);
  const dScratchA = new THREE.Vector3();
  const dScratchB = new THREE.Vector3();

  // 6. 4 Leaping Dolphins (2 pods of 2)
  const wMat = wildlifeMat();
  const dolphinGeo = buildDolphinGeo();
  const dolphins = [
    { cx: 10, cz: -24, rx: 5.5, rz: 4.5, speed: 0.55, ph: 0 },
    { cx: 10, cz: -24, rx: 5.5, rz: 4.5, speed: 0.55, ph: 0.45 },
    { cx: 12, cz: -70, rx: 5.0, rz: 5.5, speed: -0.5, ph: 1.8 },
    { cx: 12, cz: -70, rx: 5.0, rz: 5.5, speed: -0.5, ph: 2.25 },
  ].map((d) => {
    const mesh = new THREE.Mesh(dolphinGeo, wMat);
    mesh.scale.setScalar(0.9);
    mesh.renderOrder = 3;
    group.add(mesh);
    return { ...d, mesh, wasUp: false };
  });

  // 7. Surfacing Whale + Fluke + Spout in the deep channel
  const whaleMesh = new THREE.Mesh(buildWhaleGeo(), wMat);
  const flukeMesh = new THREE.Mesh(buildFlukeGeo(), wMat);
  const spoutMesh = new THREE.Mesh(buildSpoutGeo(), wMat);
  [whaleMesh, flukeMesh, spoutMesh].forEach((m) => {
    m.renderOrder = 3;
    group.add(m);
  });
  const whaleSpot = { x: -2, z: -56, yaw: 0.55 };

  // 8. 12 Articulated 3D Flapping Seagulls circling the islands
  const GULL_N = 12;
  const baseGull = buildGullGeo();
  const gullGeo = new THREE.InstancedBufferGeometry();
  gullGeo.setAttribute('position', baseGull.attributes.position);
  gullGeo.setAttribute('normal', baseGull.attributes.normal);
  gullGeo.setAttribute('aCol', baseGull.attributes.aCol);
  gullGeo.setAttribute('aWing', baseGull.attributes.aWing);

  const aGull = new Float32Array(GULL_N * 4);
  const aCen = new Float32Array(GULL_N * 2);
  for (let i = 0; i < GULL_N; i++) {
    const isl = islands[i % islands.length];
    aGull.set([R() * 6.28, R() * 6.28, (0.22 + R() * 0.16) * (i % 2 ? 1 : -1), isl.R + 4 + R() * 8], i * 4);
    aCen.set([isl.x, isl.z], i * 2);
  }
  gullGeo.setAttribute('aGull', new THREE.InstancedBufferAttribute(aGull, 4));
  gullGeo.setAttribute('aCen', new THREE.InstancedBufferAttribute(aCen, 2));
  gullGeo.instanceCount = GULL_N;

  const gullMesh = new THREE.Mesh(gullGeo, wildlifeMat({ gull: true }));
  gullMesh.frustumCulled = false;
  gullMesh.renderOrder = 5;
  group.add(gullMesh);

  const wv = {};
  let whaleTimer = 0;
  let dragonTimeOffset = 0;
  let lastDragonT = 0;
  let sheepBoostT = 0;

  function triggerSheepFrolic(dur = 4.5) {
    sheepBoostT = Math.max(sheepBoostT, dur);
  }

  function summonDragon(curTime) {
    const dtDrag = curTime + dragonTimeOffset;
    const p = ((dtDrag % DRAG_CYCLE) + DRAG_CYCLE) % DRAG_CYCLE;
    if (p < 9.5) {
      dragonTimeOffset += 9.6 - p;
    } else if (p >= 24.0) {
      dragonTimeOffset += DRAG_CYCLE - p + 9.6;
    }
  }

  function getDragonPose(outHead, outLook, outMid) {
    if (outHead) outHead.copy(spinePts[0]);
    if (outLook) outLook.copy(dLook);
    if (outMid) outMid.copy(spinePts[Math.min(10, SPINE_N - 1)]);
    const ff = dragonFlyFactor(lastDragonT);
    return { flying: ff > 0.05, flyFactor: ff };
  }

  function tick(dt, t, amp) {
    sheepBoostT = Math.max(0, sheepBoostT - dt);
    // Tick biome-specific land animals
    for (const a of landActors) {
      const frolic = a.kind === 'sheep' && sheepBoostT > 0;
      if (frolic) a.pause = 0;
      if (a.pause > 0) {
        a.pause -= dt;
      } else {
        a.t += a.dir * a.speed * (frolic ? 2.3 : 1) * dt;
        a.phase += dt * (frolic ? 13.5 : a.kind === 'giraffe' ? 5.2 : a.kind === 'bear' ? 4.8 : 8.2);
        if (a.t >= 1) {
          a.t = 1;
          a.dir = -1;
          a.pause = frolic ? 0 : 1.0 + R() * 1.8;
        } else if (a.t <= 0) {
          a.t = 0;
          a.dir = 1;
          a.pause = frolic ? 0 : 1.0 + R() * 1.8;
        }
      }

      const x = a.p0[0] + (a.p1[0] - a.p0[0]) * a.t;
      const y = a.p0[1] + (a.p1[1] - a.p0[1]) * a.t;
      const z = a.p0[2] + (a.p1[2] - a.p0[2]) * a.t;
      const baseYaw = Math.atan2((a.p1[0] - a.p0[0]) * a.dir, (a.p1[2] - a.p0[2]) * a.dir);

      let hop = 0;
      let roll = 0;
      let pitch = 0;
      let yaw = baseYaw;

      if (a.pause > 0) {
        if (a.kind === 'sheep') pitch = Math.max(0, Math.sin(t * 2.5 + a.phase)) * 0.28;
        else if (a.kind === 'deer') yaw = baseYaw + Math.sin(t * 1.8 + a.phase) * 0.35;
      } else {
        if (a.kind === 'sheep' || a.kind === 'deer') {
          hop = Math.abs(Math.sin(a.phase)) * (frolic ? 0.22 : a.kind === 'deer' ? 0.14 : 0.08);
          pitch = Math.cos(a.phase) * 0.06;
        } else if (a.kind === 'penguin') {
          hop = Math.max(0, Math.sin(a.phase)) * 0.11;
          roll = Math.sin(a.phase) * 0.16;
        } else if (a.kind === 'bear' || a.kind === 'giraffe') {
          roll = Math.sin(a.phase) * 0.06;
        }
      }

      a.mesh.position.set(x, y + hop, z);
      a.mesh.rotation.set(pitch, yaw, roll, 'YXZ');
    }

    // Tick Continuous 48-Ring Asian Dragon
    const tDrag = t + dragonTimeOffset;
    lastDragonT = tDrag;
    for (let i = 0; i < SPINE_N; i++) {
      const u = i / (SPINE_N - 1);
      const flyW = dragonFlyFactor(tDrag - u * 0.68);
      dragonPerchPos(u, tDrag, dTmpP);
      if (flyW <= 0.001) {
        spinePts[i].copy(dTmpP);
      } else if (flyW >= 0.999) {
        dragonFlightPos(u, tDrag, flyW, spinePts[i]);
      } else {
        dragonFlightPos(u, tDrag, flyW, dTmpF);
        spinePts[i].copy(dTmpP).lerp(dTmpF, flyW);
      }
    }

    // Build Frenet frames + update tubular body vertices & normals
    for (let i = 0; i < SPINE_N; i++) {
      const tan = spineTan[i];
      if (i === 0) tan.subVectors(spinePts[0], spinePts[1]);
      else if (i === SPINE_N - 1) tan.subVectors(spinePts[SPINE_N - 2], spinePts[SPINE_N - 1]);
      else tan.subVectors(spinePts[i - 1], spinePts[i + 1]);
      if (tan.lengthSq() < 1e-6) tan.set(0, 0, 1);
      else tan.normalize();

      const right = spineRight[i];
      right.crossVectors(Math.abs(tan.y) > 0.92 ? dAltUp : dWorldUp, tan).normalize();
      const up = spineUp[i];
      up.crossVectors(tan, right).normalize();

      const r = spineRadii[i];
      const p = spinePts[i];
      for (let j = 0; j < RAD_N; j++) {
        const a = (j / RAD_N) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const nx = right.x * ca + up.x * sa;
        const ny = right.y * ca + up.y * sa;
        const nz = right.z * ca + up.z * sa;
        const off = (i * RAD_N + j) * 3;
        bodyNor[off] = nx;
        bodyNor[off + 1] = ny;
        bodyNor[off + 2] = nz;
        bodyPos[off] = p.x + nx * r;
        bodyPos[off + 1] = p.y + ny * r * 0.92;
        bodyPos[off + 2] = p.z + nz * r;
      }
    }
    posAttr.needsUpdate = true;
    norAttr.needsUpdate = true;

    // Update continuous serrated golden dorsal fin ribbon
    for (let i = 0; i < finSegs; i++) {
      const p0 = spinePts[i];
      const p1 = spinePts[i + 1];
      const u0 = spineUp[i];
      const u1 = spineUp[i + 1];
      const r0 = spineRadii[i] * 0.82;
      const r1 = spineRadii[i + 1] * 0.82;
      const crest = 0.08 + spineRadii[i] * 0.88;
      const o = i * 9;
      finPos[o] = p0.x + u0.x * r0;
      finPos[o + 1] = p0.y + u0.y * r0;
      finPos[o + 2] = p0.z + u0.z * r0;
      finPos[o + 3] = p1.x + u1.x * r1;
      finPos[o + 4] = p1.y + u1.y * r1;
      finPos[o + 5] = p1.z + u1.z * r1;
      finPos[o + 6] = (p0.x + p1.x) * 0.5 + u0.x * (r0 + crest) - spineTan[i].x * 0.07;
      finPos[o + 7] = (p0.y + p1.y) * 0.5 + u0.y * (r0 + crest) - spineTan[i].y * 0.07;
      finPos[o + 8] = (p0.z + p1.z) * 0.5 + u0.z * (r0 + crest) - spineTan[i].z * 0.07;

      const rr = spineRight[i];
      for (let v = 0; v < 3; v++) {
        finNor[o + v * 3] = rr.x;
        finNor[o + v * 3 + 1] = rr.y;
        finNor[o + v * 3 + 2] = rr.z;
      }
    }
    finPosAttr.needsUpdate = true;
    finNorAttr.needsUpdate = true;

    // Update sculpted dragon head orientation & position
    const flyHead = dragonFlyFactor(tDrag);
    dragonPerchPos(0, tDrag + 0.14, dTmpP);
    if (flyHead > 0.001) {
      dragonFlightPos(0, tDrag + 0.14, flyHead, dTmpF);
      dLook.copy(dTmpP).lerp(dTmpF, flyHead);
    } else {
      dLook.copy(dTmpP);
    }
    dragonHeadGroup.position.copy(spinePts[0]);
    dragonHeadGroup.lookAt(dLook);

    // Update 4 articulated legs & flaming tail tip
    for (const lg of dragLegs) {
      const p = spinePts[lg.idx];
      const r = spineRadii[lg.idx];
      const right = spineRight[lg.idx];
      const up = spineUp[lg.idx];
      const flyL = dragonFlyFactor(tDrag - (lg.idx / (SPINE_N - 1)) * 0.68);
      lg.mesh.position.set(
        p.x + right.x * lg.side * r * 0.65 - up.x * r * 0.35,
        p.y + right.y * lg.side * r * 0.65 - up.y * r * 0.35,
        p.z + right.z * lg.side * r * 0.65 - up.z * r * 0.35,
      );
      dScratchA.copy(lg.mesh.position).add(spineTan[lg.idx]);
      lg.mesh.lookAt(dScratchA);
      lg.mesh.rotateX(Math.sin(tDrag * 6.0 + lg.idx + lg.side) * 0.25 * flyL);
    }

    const tailPt = spinePts[SPINE_N - 1];
    dragTail.position.copy(tailPt);
    dScratchB.copy(tailPt).add(spineTan[SPINE_N - 1]);
    dragTail.lookAt(dScratchB);

    // Tick leaping dolphins
    for (const d of dolphins) {
      const a = d.ph + t * d.speed;
      const x = d.cx + Math.cos(a) * d.rx;
      const z = d.cz + Math.sin(a) * d.rz;
      const dx = -Math.sin(a) * d.rx * d.speed;
      const dz = Math.cos(a) * d.rz * d.speed;
      const yaw = Math.atan2(-dz, dx);
      const cycle = Math.sin(t * 2.2 + d.ph * 2.0);
      const jump = cycle > 0.15 ? Math.sin(((cycle - 0.15) / 0.85) * Math.PI) : -0.5;
      waveCPU(x, z, t, wv);
      const wy = wv.h * amp;
      d.mesh.position.set(x, wy + jump * 1.45 - 0.15, z);
      d.mesh.rotation.y = yaw;
      d.mesh.rotation.z = Math.cos(((cycle - 0.15) / 0.85) * Math.PI) * 0.65 * (cycle > 0.15 ? 1 : 0);

      const isUp = jump > 0.05;
      if (d.wasUp && !isUp && sea && land.sample(x, z) < -0.8) {
        sea.addTouch(x, z, 0.55);
      }
      d.wasUp = isUp;
    }

    // Tick surfacing whale cycle (14s loop)
    whaleTimer = (whaleTimer + dt) % 14;
    const wt = whaleTimer;
    waveCPU(whaleSpot.x, whaleSpot.z, t, wv);
    const wy = wv.h * amp;
    const backArc = wt < 5.5 ? Math.sin((wt / 5.5) * Math.PI) : 0;
    whaleMesh.visible = backArc > 0.05;
    whaleMesh.position.set(whaleSpot.x, wy - 0.7 + backArc * 1.05, whaleSpot.z);
    whaleMesh.rotation.y = whaleSpot.yaw;
    whaleMesh.rotation.z = Math.cos((wt / 5.5) * Math.PI) * 0.22;

    const spoutT = wt > 1.2 && wt < 3.6 ? (wt - 1.2) / 2.4 : -1;
    spoutMesh.visible = spoutT >= 0;
    if (spoutMesh.visible) {
      const spScale = Math.sin(spoutT * Math.PI);
      spoutMesh.position.set(whaleSpot.x + 1.4, wy + 0.55, whaleSpot.z - 0.8);
      spoutMesh.scale.set(0.8 + spScale * 0.5, spScale * 1.25, 0.8 + spScale * 0.5);
    }

    const flukeArc = wt > 4.6 && wt < 8.4 ? Math.sin(((wt - 4.6) / 3.8) * Math.PI) : 0;
    flukeMesh.visible = flukeArc > 0.04;
    flukeMesh.position.set(whaleSpot.x - 2.4, wy - 0.55 + flukeArc * 1.35, whaleSpot.z + 1.4);
    flukeMesh.rotation.y = whaleSpot.yaw;
    flukeMesh.rotation.z = -0.3 + flukeArc * 0.4;
  }

  return { group, tick, setDragonHead, summonDragon, getDragonPose, triggerSheepFrolic };
}
