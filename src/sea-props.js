import * as THREE from 'three';
import { U, GLSL, PAL } from './shared.js';
import { waveCPU } from './sea.js';
import { RING } from './works.js';

function propMat({ double = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U },
    side: double ? THREE.DoubleSide : THREE.FrontSide,
    vertexShader: `
      attribute vec3 aCol; attribute float aShade; attribute float aLamp;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vShade; varying float vLamp;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vCol = aCol;
        vShade = aShade;
        vLamp = aLamp;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${GLSL}
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vShade; varying float vLamp;
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float l = clamp(dot(n, uLight), 0.0, 1.0);
        float stepL = smoothstep(0.16, 0.28, l) * 0.55 + smoothstep(0.60, 0.72, l) * 0.45;
        vec3 fill = mix(vec3(0.90, 0.93, 0.985), vec3(1.02, 1.01, 0.99), stepL);
        vec3 col;
        float dist = distance(cameraPosition, vW);
        if (vLamp > 0.5) {
          float pulse = 0.5 + 0.5 * sin(uTime * 3.2 + vLamp * 1.7);
          float glow = smoothstep(0.18, 0.72, uLampT) * uNight * (0.45 + 0.55 * pulse);
          col = mix(vCol * fill, vec3(1.0, 0.84, 0.45), max(glow, 0.15));
          col = fogOnly(col, dist);
        } else {
          col = vCol * (1.0 - vShade * (1.0 - stepL)) * fill;
          col *= cloudShade(vW);
          col = fogPaper(col, dist);
        }
        col = mix(uPaper, col, revealMask(vW.xz));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function mergeParts(parts) {
  const pos = [];
  const nor = [];
  const col = [];
  const sh = [];
  const lmp = [];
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
    const sVal = part.shade ?? 0.18;
    const lVal = part.lamp ?? 0;
    for (let i = 0; i < ap.count; i++) {
      p0.fromBufferAttribute(ap, i).applyMatrix4(m);
      n0.fromBufferAttribute(an, i).applyMatrix3(nm).normalize();
      pos.push(p0.x, p0.y, p0.z);
      nor.push(n0.x, n0.y, n0.z);
      col.push(cTmp.r, cTmp.g, cTmp.b);
      sh.push(sVal);
      lmp.push(lVal);
    }
    if (g !== part.geo) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('aShade', new THREE.Float32BufferAttribute(sh, 1));
  out.setAttribute('aLamp', new THREE.Float32BufferAttribute(lmp, 1));
  out.computeBoundingSphere();
  return out;
}

function makeSail(pts) {
  const [a, b, c] = pts.map((p) => new THREE.Vector3(...p));
  const pos = [];
  const n = 4;
  const P = (u, v) =>
    a
      .clone()
      .multiplyScalar(1 - u - v)
      .add(b.clone().multiplyScalar(u))
      .add(c.clone().multiplyScalar(v));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n - i; j++) {
      const u0 = i / n;
      const v0 = j / n;
      const d = 1 / n;
      const belly = (u, v) => Math.sin(Math.min(1, u + v) * Math.PI) * 0.14;
      const pt = (u, v) => {
        const q = P(u, v);
        q.z += belly(u, v);
        return q.toArray();
      };
      pos.push(...pt(u0, v0), ...pt(u0 + d, v0), ...pt(u0, v0 + d));
      if (j < n - i - 1) pos.push(...pt(u0 + d, v0), ...pt(u0 + d, v0 + d), ...pt(u0, v0 + d));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function buildBuoyGeo(lampPhase) {
  return mergeParts([
    { geo: new THREE.CylinderGeometry(0.45, 0.56, 0.34, 8), pos: [0, 0.04, 0], col: PAL.copper, shade: 0.2 },
    { geo: new THREE.CylinderGeometry(0.32, 0.42, 0.22, 8), pos: [0, 0.32, 0], col: PAL.paper, shade: 0.12 },
    { geo: new THREE.CylinderGeometry(0.06, 0.12, 0.95, 6), pos: [0, 0.85, 0], col: PAL.ink, shade: 0.28 },
    { geo: new THREE.BoxGeometry(0.32, 0.05, 0.32), pos: [0, 1.18, 0], col: PAL.ink, shade: 0.25 },
    { geo: new THREE.BoxGeometry(0.18, 0.2, 0.18), pos: [0, 1.32, 0], col: 0xF8D98B, shade: 0, lamp: lampPhase },
    { geo: new THREE.ConeGeometry(0.18, 0.16, 4), pos: [0, 1.48, 0], ry: Math.PI / 4, col: PAL.copper, shade: 0.2 },
  ]);
}

function buildAISailboatGeo() {
  return mergeParts([
    // Sleek paper-cut hull
    { geo: new THREE.BoxGeometry(1.75, 0.22, 0.54), pos: [0, 0.02, 0], col: PAL.ink, shade: 0.28 },
    { geo: new THREE.ConeGeometry(0.28, 0.65, 4), pos: [1.18, 0.04, 0], rz: -Math.PI / 2, rx: Math.PI / 4, col: PAL.ink, shade: 0.28 },
    { geo: new THREE.BoxGeometry(1.65, 0.08, 0.48), pos: [0.02, 0.16, 0], col: PAL.paper, shade: 0.1 },
    { geo: new THREE.BoxGeometry(0.75, 0.16, 0.32), pos: [-0.1, 0.24, 0], col: PAL.copper, shade: 0.2 },
    // Mast & boom
    { geo: new THREE.CylinderGeometry(0.03, 0.04, 2.35, 5), pos: [0.1, 1.32, 0], col: PAL.ink, shade: 0.25 },
    { geo: new THREE.CylinderGeometry(0.025, 0.025, 1.05, 5), pos: [-0.42, 0.58, 0], rz: Math.PI / 2, col: PAL.ink, shade: 0.25 },
    // Billowing Mainsail & Copper Jib
    { geo: makeSail([[-0.88, 0.62, 0], [0.08, 0.62, 0], [0.08, 2.38, 0]]), col: 0xFFFFFF, shade: 0.08 },
    { geo: makeSail([[0.14, 0.45, 0], [1.16, 0.26, 0], [0.14, 2.1, 0]]), col: PAL.copper, shade: 0.16 },
  ]);
}

function buildSeaStackGeo(hasArch = false) {
  const parts = [
    { geo: new THREE.CylinderGeometry(2.4, 3.3, 0.85, 7), pos: [0, 0.2, 0], col: 0xB8C5D6, shade: 0.18 },
    { geo: new THREE.CylinderGeometry(1.75, 2.3, 0.85, 7), pos: [0.25, 0.95, -0.15], col: 0xDCE3EC, shade: 0.14 },
  ];
  if (hasArch) {
    parts.push(
      { geo: new THREE.CylinderGeometry(0.7, 1.1, 2.1, 6), pos: [-1.1, 1.35, 0], col: 0xC6D2E2, shade: 0.16 },
      { geo: new THREE.CylinderGeometry(0.65, 1.0, 2.1, 6), pos: [1.1, 1.35, 0], col: 0xC6D2E2, shade: 0.16 },
      { geo: new THREE.BoxGeometry(3.2, 0.65, 1.25), pos: [0, 2.45, 0], col: 0xEDF2F8, shade: 0.12 },
      { geo: new THREE.BoxGeometry(2.6, 0.32, 0.95), pos: [0, 2.92, 0], col: 0x6EB676, shade: 0.14 },
    );
  } else {
    parts.push(
      { geo: new THREE.CylinderGeometry(1.05, 1.65, 1.0, 6), pos: [0.1, 1.85, 0.1], col: 0xEDF2F8, shade: 0.12 },
      { geo: new THREE.CylinderGeometry(0.55, 0.9, 0.7, 6), pos: [0.15, 2.65, 0.05], col: 0x92CB84, shade: 0.14 },
      { geo: new THREE.BoxGeometry(0.18, 0.22, 0.18), pos: [0.15, 3.12, 0.05], col: 0xF8D98B, shade: 0, lamp: 2.5 },
    );
  }
  return mergeParts(parts);
}

function buildWreckGeo() {
  const parts = [
    { geo: new THREE.BoxGeometry(3.2, 0.42, 1.05), pos: [0, 0.12, 0], rz: 0.24, ry: 0.35, col: 0x8F623B, shade: 0.24 },
    { geo: new THREE.BoxGeometry(1.1, 0.35, 0.85), pos: [-0.8, 0.38, 0.1], rz: 0.28, ry: 0.35, col: PAL.copper, shade: 0.22 },
    { geo: new THREE.CylinderGeometry(0.06, 0.09, 2.1, 5), pos: [0.35, 0.85, 0], rz: -0.42, ry: 0.35, col: PAL.ink, shade: 0.28 },
    { geo: new THREE.BoxGeometry(1.25, 0.06, 0.08), pos: [0.65, 1.3, 0], rz: 0.15, ry: 0.5, col: 0xB88250, shade: 0.2 },
  ];
  for (let i = -2; i <= 2; i++) {
    parts.push({ geo: new THREE.BoxGeometry(0.1, 0.6, 1.25), pos: [i * 0.5, 0.26, 0], rz: 0.24, ry: 0.35, col: 0x6E4829, shade: 0.26 });
  }
  return mergeParts(parts);
}

export function createSeaProps({ land, sea }) {
  const group = new THREE.Group();
  const mat = propMat({ double: true });

  // 1. 6 Navigation Buoys placed cleanly in open sea channels
  const buoyCoords = [
    [9, -18],
    [16, -54],
    [-4, -68],
    [-20, -40],
    [32, -62],
    [-12, -104],
  ];
  const buoys = [];
  buoyCoords.forEach(([x, z], idx) => {
    if (land.sample(x, z) > -1.2) return;
    const mesh = new THREE.Mesh(buildBuoyGeo(1.0 + idx * 0.9), mat);
    mesh.position.set(x, 0, z);
    mesh.renderOrder = 2;
    group.add(mesh);
    buoys.push({ mesh, x, z, ph: idx * 1.4 });
  });

  // 2. 4 Rocky Sea-Stacks & Natural Sea Arch around outer reef channels
  const stackCoords = [
    [54, -52, true],
    [-58, -56, false],
    [4, -114, true],
    [-54, -18, false],
  ];
  stackCoords.forEach(([x, z, arch], idx) => {
    if (land.sample(x, z) > -1.4) return;
    const mesh = new THREE.Mesh(buildSeaStackGeo(arch), mat);
    mesh.position.set(x, -0.15, z);
    mesh.rotation.y = idx * 1.1;
    mesh.renderOrder = 2;
    group.add(mesh);
  });

  // 3. 2 Half-Submerged Wooden Shipwrecks
  const wreckCoords = [
    [48, -102, 0.8],
    [-52, -98, -0.6],
  ];
  wreckCoords.forEach(([x, z, ry]) => {
    if (land.sample(x, z) > -1.2) return;
    const mesh = new THREE.Mesh(buildWreckGeo(), mat);
    mesh.position.set(x, -0.05, z);
    mesh.rotation.y = ry;
    mesh.renderOrder = 2;
    group.add(mesh);
  });

  // 4. 4 Cruising AI Paper-Cut Sailboats sailing clean elliptical sea-lanes
  const boatGeo = buildAISailboatGeo();
  const cruisers = [
    { cx: 4, cz: -52, rx: 14, rz: 18, speed: 0.24, ph: 0.3, scale: 0.95 },
    { cx: 10, cz: -46, rx: 46, rz: 58, speed: -0.11, ph: 2.1, scale: 1.05 },
    { cx: -6, cz: -56, rx: 52, rz: 54, speed: 0.095, ph: 4.2, scale: 0.9 },
    { cx: 0, cz: -52, rx: 20, rz: 26, speed: -0.19, ph: 5.1, scale: 0.85 },
  ].map((c, idx) => {
    const mesh = new THREE.Mesh(boatGeo, mat);
    mesh.scale.setScalar(c.scale);
    mesh.renderOrder = 2;
    group.add(mesh);
    return { ...c, mesh, wakeAcc: idx * 0.3, prevX: c.cx + c.rx, prevZ: c.cz };
  });

  const wv = {};
  function tick(dt, t, amp) {
    for (const b of buoys) {
      waveCPU(b.x, b.z, t, wv);
      b.mesh.position.y = wv.h * amp * 0.9;
      b.mesh.rotation.z = -wv.gx * 0.45 + Math.sin(t * 1.8 + b.ph) * 0.06;
      b.mesh.rotation.x = wv.gz * 0.45 + Math.cos(t * 1.5 + b.ph) * 0.06;
    }

    for (const c of cruisers) {
      const a = c.ph + t * c.speed;
      const x = c.cx + Math.cos(a) * c.rx;
      const z = c.cz + Math.sin(a) * c.rz;
      const dx = -Math.sin(a) * c.rx * c.speed;
      const dz = Math.cos(a) * c.rz * c.speed;
      const heading = Math.atan2(-dz, dx);

      // Skip wake/render if passing near shore
      const safe = land.sample(x, z) < -0.9;
      c.mesh.visible = safe;
      if (!safe) continue;

      waveCPU(x, z, t, wv);
      c.mesh.position.set(x, wv.h * amp * 0.92 + 0.03, z);
      c.mesh.rotation.y = heading;
      c.mesh.rotation.z = Math.atan(wv.gx * Math.cos(heading) - wv.gz * Math.sin(heading)) * 0.55;
      c.mesh.rotation.x = 0.07 * Math.sign(c.speed) + Math.sin(t * 2.1 + c.ph) * 0.03;

      c.wakeAcc += dt;
      if (c.wakeAcc > 0.72 && sea) {
        c.wakeAcc = 0;
        sea.addWake(x - Math.cos(heading) * 1.2, z + Math.sin(heading) * 1.2, 0.55);
      }
    }
  }

  return { group, tick };
}
