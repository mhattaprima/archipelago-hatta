import * as THREE from 'three';
import { U, GLSL, PAL } from './shared.js';
import { waveCPU } from './sea.js';

const STERN = -1.45;
const BOW = 1.7;
const BEAM = 0.52;
export const BOAT_SCALE = 1.2;
export const STERN_OFFSET = -STERN * BOAT_SCALE;

function hullOutline(k = 1) {
  const side = [];
  for (let i = 0; i <= 26; i++) {
    const x = STERN + (i / 26) * (BOW - STERN);
    const u = Math.max(0, (x - 0.05) / (BOW - 0.05));
    const w =
      x < 0.05
        ? BEAM - 0.06 * Math.pow((0.05 - x) / (0.05 - STERN), 2)
        : BEAM * Math.pow(Math.max(0, 1 - Math.pow(u, 1.8)), 0.72);
    side.push([x * (k < 1 ? 0.985 : 1), w * k]);
  }
  return side.concat(side.slice(0, -1).reverse().map(([x, w]) => [x, -w]));
}

function slab(outline, y0, y1) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

function sheet(points) {
  const [a, b, c] = points.map((p) => new THREE.Vector3(...p));
  const pos = [];
  const n = 5;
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
      pos.push(...P(u0, v0).toArray(), ...P(u0 + d, v0).toArray(), ...P(u0, v0 + d).toArray());
      if (j < n - i - 1) {
        pos.push(...P(u0 + d, v0).toArray(), ...P(u0 + d, v0 + d).toArray(), ...P(u0, v0 + d).toArray());
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function boatMat({ side = THREE.FrontSide, flutter = false, lamp = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U },
    side,
    defines: { ...(flutter ? { FLUTTER: 1 } : {}), ...(lamp ? { LAMP: 1 } : {}) },
    vertexShader: `
      uniform float uTime;
      attribute vec3 aCol; attribute float aShade;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vShade;
      void main() {
        vec3 p = position;
        #ifdef FLUTTER
          float k = max(p.x, 0.0);
          p.z += sin(p.x * 5.0 - uTime * 7.0) * 0.09 * k;
        #endif
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vCol = aCol;
        vShade = aShade;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${GLSL}
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vShade;
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float l = clamp(dot(n, uLight), 0.0, 1.0);
        float stepL = smoothstep(0.16, 0.28, l) * 0.55 + smoothstep(0.60, 0.72, l) * 0.45;
        vec3 fill = mix(vec3(0.90, 0.93, 0.985), vec3(1.02, 1.01, 0.99), stepL);
        #ifdef LAMP
          float glow = smoothstep(0.18, 0.72, uLampT) * uNight;
          vec3 col = mix(vCol * fill, vec3(1.0, 0.88, 0.54), max(glow, 0.15));
          col = fogOnly(col, distance(cameraPosition, vW));
        #else
          vec3 col = vCol * (1.0 - vShade * (1.0 - stepL)) * fill;
          col *= cloudShade(vW);
          col = fogPaper(col, distance(cameraPosition, vW));
        #endif
        col = mix(uPaper, col, revealMask(vW.xz));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function mergeColored(parts) {
  const pos = [];
  const nor = [];
  const col = [];
  const sh = [];
  const pt = [];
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
    const mats = Array.isArray(part.mat) ? part.mat : [part.mat];
    const groups = g.groups && g.groups.length ? g.groups : [{ start: 0, count: ap.count, materialIndex: 0 }];
    for (const grp of groups) {
      const spec = mats[grp.materialIndex || 0] || mats[0];
      cTmp.setHex(spec.col);
      const sVal = spec.shade ?? 0.16;
      const end = Math.min(ap.count, grp.start + grp.count);
      for (let i = grp.start; i < end; i++) {
        p0.fromBufferAttribute(ap, i).applyMatrix4(m);
        n0.fromBufferAttribute(an, i).applyMatrix3(nm).normalize();
        pos.push(p0.x, p0.y, p0.z);
        nor.push(n0.x, n0.y, n0.z);
        col.push(cTmp.r, cTmp.g, cTmp.b);
        sh.push(sVal);
        pt.push(part.id || 0);
      }
    }
    if (g !== part.geo) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('aShade', new THREE.Float32BufferAttribute(sh, 1));
  out.setAttribute('aPart', new THREE.Float32BufferAttribute(pt, 1));
  out.computeBoundingSphere();
  return out;
}

function skipperMat() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uFace: { value: new THREE.Vector4(0, 0, 0, 0) } },
    vertexShader: `
      attribute vec3 aCol; attribute float aShade; attribute float aPart;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vShade; varying vec3 vL; varying float vPart;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz; vL = position; vPart = aPart;
        vN = normalize(mat3(modelMatrix) * normal);
        vCol = aCol; vShade = aShade;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${GLSL}
      uniform vec4 uFace;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vShade; varying vec3 vL; varying float vPart;
      void main() {
        vec3 n = normalize(vN);
        float l = clamp(dot(n, uLight), 0.0, 1.0);
        float stepL = smoothstep(0.16, 0.28, l) * 0.55 + smoothstep(0.60, 0.72, l) * 0.45;
        vec3 fill = mix(vec3(0.90, 0.93, 0.985), vec3(1.02, 1.01, 0.99), stepL);
        vec3 base = vCol;
        float face = 0.0;
        if (vPart > 0.5 && vL.x > 0.03) {
          vec2 q = vec2(vL.z, vL.y - 0.13);
          float open = 1.0 - 0.92 * uFace.x;
          vec3 navy = vec3(0.118, 0.165, 0.29);
          for (int k = 0; k < 2; k++) {
            float sx = k == 0 ? 1.0 : -1.0;
            vec2 ch = (q - vec2(sx * 0.082, -0.04)) / vec2(0.021, 0.016);
            float cd = length(ch), ca = fwidth(cd) + 0.001;
            base = mix(base, vec3(0.945, 0.56, 0.53), (1.0 - smoothstep(1.0 - ca, 1.0 + ca, cd)) * 0.85);
            vec2 c = vec2(sx * 0.055 + uFace.y * 0.013, 0.008);
            vec2 e = (q - c) / vec2(0.017, 0.029 * open + 0.003);
            float d = length(e), ea = fwidth(d) + 0.001;
            float eye = 1.0 - smoothstep(1.0 - ea, 1.0 + ea, d);
            float g = 1.0 - smoothstep(0.6, 1.3, length((q - c - vec2(0.005, 0.012 * open)) / vec2(0.0065, 0.0065 * open + 0.0006)));
            base = mix(base, navy, eye);
            base = mix(base, vec3(1.0), eye * g * step(0.5, open));
            face = max(face, eye);
          }
          vec2 m = q - vec2(uFace.y * 0.007, -0.046);
          float ar = abs(length(m - vec2(0.0, 0.013)) - 0.019), aw = fwidth(ar) + 0.0005;
          float smile = (1.0 - smoothstep(0.0032 - aw, 0.0032 + aw, ar)) * step(m.y, 0.001) * step(abs(m.x), 0.0145);
          base = mix(base, vec3(0.50, 0.17, 0.21), smile);
          face = max(face, smile);
        }
        vec3 col = base * (1.0 - vShade * (1.0 - stepL)) * fill;
        float rim = 1.0 - abs(dot(n, normalize(cameraPosition - vW)));
        col = mix(col, uInk, smoothstep(0.74, 0.8, rim) * 0.8 * (1.0 - face));
        col *= cloudShade(vW);
        col = fogPaper(col, distance(cameraPosition, vW));
        col = mix(uPaper, col, revealMask(vW.xz));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function origamiCaptain(ink, paper, copper, scarfMat, solidMat) {
  const mat = skipperMat();
  const oil = { col: 0xF7C63D, shade: 0.16 };
  const oilDk = { col: 0xE2A421, shade: 0.2 };
  const skin = { col: 0xFCE2CA, shade: 0.1 };
  const hair = { col: 0x1E2A4A, shade: 0.22 };
  const TAU = Math.PI * 2;
  const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const ball = (r, s = [1, 1, 1], ws = 12, hs = 8) => {
    const g = new THREE.SphereGeometry(r, ws, hs);
    g.scale(s[0], s[1], s[2]);
    return g;
  };
  const limb = (rTop, rBot, len, seg = 10) => new THREE.CylinderGeometry(rTop, rBot, len, seg);

  const tiller = new THREE.Group();
  tiller.position.set(-1.46, 0.44, -0.04);
  tiller.add(
    new THREE.Mesh(
      mergeColored([
        { geo: new THREE.BoxGeometry(0.42, 0.045, 0.045), pos: [0.2, 0.03, -0.06], ry: 0.28, rz: 0.1, mat: ink },
        { geo: new THREE.BoxGeometry(0.12, 0.055, 0.055), pos: [0.38, 0.055, -0.12], ry: 0.28, mat: copper },
      ]),
      solidMat,
    ),
  );

  const captain = new THREE.Group();
  captain.position.set(-1.17, 0.33, -0.2);
  captain.scale.setScalar(1.3);
  const COAT = [
    [0.001, 0.0], [0.186, 0.0], [0.196, 0.014], [0.19, 0.045], [0.172, 0.09],
    [0.15, 0.15], [0.128, 0.2], [0.112, 0.235], [0.09, 0.258], [0.06, 0.27], [0.001, 0.275],
  ];
  const coatR = (y) => {
    for (let i = 2; i < COAT.length; i++) {
      if (y <= COAT[i][1]) {
        const [r0, y0] = COAT[i - 1];
        const [r1, y1] = COAT[i];
        return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
      }
    }
    return 0;
  };
  captain.add(
    new THREE.Mesh(
      mergeColored([
        { geo: lathe(COAT), mat: oil },
        { geo: lathe([[0.184, 0.0], [0.201, 0.004], [0.201, 0.03], [0.186, 0.037]]), mat: oilDk },
        { geo: ball(0.014, [0.5, 1, 1], 8, 6), pos: [coatR(0.165) + 0.002, 0.165, 0], mat: ink },
        { geo: ball(0.014, [0.5, 1, 1], 8, 6), pos: [coatR(0.095) + 0.002, 0.095, 0], mat: ink },
        { geo: lathe([[0.1, 0.236], [0.124, 0.24], [0.128, 0.256], [0.12, 0.272], [0.094, 0.277]]), mat: copper },
      ]),
      mat,
    ),
  );

  const legsSit = new THREE.Group();
  legsSit.add(
    new THREE.Mesh(
      mergeColored(
        [1, -1].flatMap((sd) => [
          { geo: limb(0.037, 0.037, 0.15), pos: [0.15, 0.037, sd * 0.062], rz: Math.PI / 2, mat: oilDk },
          { geo: ball(0.039), pos: [0.226, 0.037, sd * 0.062], mat: oilDk },
          { geo: limb(0.037, 0.041, 0.125), pos: [0.226, -0.035, sd * 0.062], mat: ink },
          { geo: ball(0.043, [1.3, 0.6, 0.95]), pos: [0.25, -0.097, sd * 0.062], mat: ink },
        ]),
      ),
      mat,
    ),
  );
  captain.add(legsSit);

  const head = new THREE.Group();
  head.position.set(0.006, 0.25, 0);
  const HS = [1, 0.94, 1.06];
  const bob = new THREE.SphereGeometry(0.158, 20, 10, Math.PI + 0.98, TAU - 1.96, 0, 2.02);
  bob.scale(...HS);
  const fringe = new THREE.SphereGeometry(0.1535, 14, 4, Math.PI - 1.02, 2.04, 0.55, 0.71);
  fringe.scale(...HS);
  head.add(
    new THREE.Mesh(
      mergeColored([
        { geo: ball(0.148, HS, 22, 16), pos: [0, 0.13, 0], mat: skin, id: 1 },
        { geo: bob, pos: [0, 0.13, 0], mat: hair },
        { geo: fringe, pos: [0, 0.13, 0], mat: hair },
      ]),
      mat,
    ),
  );

  const hat = new THREE.Group();
  hat.position.set(0, 0.212, 0);
  hat.rotation.z = 0.24;
  const brim = lathe(
    [
      [0.001, -0.004], [0.13, -0.006], [0.195, -0.02], [0.232, -0.038], [0.24, -0.038],
      [0.237, -0.029], [0.195, -0.008], [0.13, 0.008], [0.001, 0.01],
    ],
    24,
  );
  brim.scale(1.15, 1, 1);
  hat.add(
    new THREE.Mesh(
      mergeColored([
        { geo: brim, pos: [-0.085, 0, 0], mat: oil },
        {
          geo: lathe([
            [0.146, 0.0], [0.147, 0.02], [0.138, 0.05], [0.115, 0.078],
            [0.078, 0.098], [0.035, 0.108], [0.001, 0.11],
          ], 22),
          mat: oil,
        },
        { geo: lathe([[0.14, 0.004], [0.152, 0.008], [0.152, 0.032], [0.138, 0.038]], 22), mat: copper },
        { geo: ball(0.02, [1, 0.7, 1], 8, 6), pos: [0, 0.112, 0], mat: oilDk },
      ]),
      mat,
    ),
  );
  head.add(hat);
  captain.add(head);

  const arms = [1, -1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(0.008, 0.212, side * 0.118);
    arm.add(
      new THREE.Mesh(
        mergeColored([
          { geo: ball(0.036), pos: [0, 0, 0], mat: oil },
          { geo: limb(0.031, 0.036, 0.14), pos: [0, -0.07, 0], mat: oil },
          { geo: limb(0.039, 0.039, 0.022), pos: [0, -0.136, 0], mat: oilDk },
          { geo: ball(0.036, [1, 1.1, 1]), pos: [0, -0.172, 0], mat: paper },
        ]),
        mat,
      ),
    );
    captain.add(arm);
    return arm;
  });

  const scarf = new THREE.Group();
  scarf.position.set(-0.118, 0.25, 0);
  scarf.rotation.y = Math.PI;
  const flagSpec = { col: PAL.copper, shade: 0.15 };
  scarf.add(
    new THREE.Mesh(
      mergeColored([
        { geo: sheet([[0, 0, 0], [0, 0.07, 0], [0.26, 0.03, 0.02]]), mat: flagSpec },
        { geo: sheet([[0, -0.008, 0], [0, 0.05, -0.014], [0.2, -0.016, -0.03]]), mat: flagSpec },
      ]),
      scarfMat,
    ),
  );
  captain.add(scarf);

  return { tiller, captain, head, hat, arms, scarf, face: mat.uniforms.uFace.value };
}

export function createBoat() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const deck = { col: PAL.paper, shade: 0.1 };
  const ink = { col: PAL.ink, shade: 0.3 };
  const copper = { col: PAL.copper, shade: 0.22 };
  const glass = { col: 0xBFD6E8, shade: 0.18 };
  const solidMat = boatMat({ side: THREE.FrontSide });
  const flagMat = boatMat({ side: THREE.DoubleSide, flutter: true });

  const fallbackGroup = new THREE.Group();
  body.add(fallbackGroup);

  fallbackGroup.add(
    new THREE.Mesh(
      mergeColored([
        { geo: slab(hullOutline(0.9), -0.3, -0.04), mat: [ink, ink] },
        { geo: slab(hullOutline(), -0.04, 0.05), mat: [copper, copper] },
        { geo: slab(hullOutline(), 0.05, 0.17), mat: [deck, ink] },
        { geo: slab([[0.42, 0.1], [1.42, 0.035], [1.42, -0.035], [0.42, -0.1]], 0.17, 0.19), mat: [copper, copper] },
        { geo: slab([[-0.18, 0.22], [0.24, 0.22], [0.24, -0.22], [-0.18, -0.22]], 0.17, 0.42), mat: [deck, ink] },
        { geo: new THREE.BoxGeometry(0.035, 0.3, 0.56), pos: [0.3, 0.52, 0], rz: 0.55, mat: glass },
        { geo: new THREE.BoxGeometry(0.3, 0.2, 0.66), pos: [-0.5, 0.27, 0], mat: ink },
        { geo: slab([[-1.36, 0.42], [-1.02, 0.42], [-1.02, -0.42], [-1.36, -0.42]], 0.17, 0.33), mat: [deck, ink] },
        { geo: new THREE.BoxGeometry(0.34, 0.4, 0.3), pos: [-1.62, 0.38, 0], mat: copper },
        { geo: new THREE.BoxGeometry(0.12, 0.55, 0.1), pos: [-1.6, -0.05, 0], mat: ink },
        { geo: new THREE.CylinderGeometry(0.02, 0.024, 0.95, 5), pos: [-1.2, 0.64, 0.3], mat: ink },
        { geo: new THREE.CylinderGeometry(0.02, 0.02, 0.22, 5), pos: [1.45, 0.28, 0], mat: ink },
        { geo: new THREE.CylinderGeometry(0.075, 0.065, 0.04, 6), pos: [1.45, 0.49, 0], mat: ink },
        { geo: new THREE.TorusGeometry(0.11, 0.032, 6, 14), pos: [-0.1, 0.28, 0.36], mat: copper },
        { geo: new THREE.TorusGeometry(0.11, 0.032, 6, 14), pos: [-0.1, 0.28, -0.36], mat: copper },
      ]),
      solidMat,
    ),
  );

  const bowLampMat = boatMat({ side: THREE.FrontSide, lamp: true });
  fallbackGroup.add(
    new THREE.Mesh(
      mergeColored([{ geo: new THREE.BoxGeometry(0.09, 0.12, 0.09), pos: [1.45, 0.42, 0], mat: { col: 0xF8D98B, shade: 0 } }]),
      bowLampMat,
    ),
  );

  const cap = origamiCaptain(ink, deck, copper, flagMat, solidMat);
  body.add(cap.tiller);
  body.add(cap.captain);

  const flagSpec = { col: PAL.copper, shade: 0.15 };
  const flag = new THREE.Mesh(mergeColored([{ geo: sheet([[0, 0, 0], [0, 0.3, 0], [0.55, 0.15, 0]]), mat: flagSpec }]), flagMat);
  flag.position.set(-1.2, 0.8, 0.3);
  flag.rotation.y = Math.PI;
  body.add(flag);

  const shGeo = new THREE.CircleGeometry(1, 14);
  shGeo.rotateX(-Math.PI / 2);
  const shMat = new THREE.MeshBasicMaterial({ color: 0x101c42, transparent: true, opacity: 0.26, depthWrite: false });
  const shadow = new THREE.Mesh(shGeo, shMat);
  shadow.scale.set(1.62, 1, 0.6);
  shadow.renderOrder = 2;
  root.add(shadow);

  root.scale.setScalar(BOAT_SCALE);

  const s = { x: 0, z: 6, heading: Math.PI / 2, speed: 0, turn: 0, roll: 0, pitch: 0 };
  const w = {};
  let capT = 0;
  let waveT = 1.0;
  let waveSide = -1;
  let sailed = false;
  let lookA = 0;
  let blinkT = 2;
  let blinkK = 0;

  let hullModel = null;
  const api = {
    root,
    s,
    eye: null,
    setHullModel(sceneObj) {
      if (!sceneObj) return;
      fallbackGroup.visible = false;
      if (hullModel) body.remove(hullModel);
      hullModel = sceneObj;
      body.add(hullModel);
      flag.position.set(-1.2, 0.84, 0.32);
    },
    wave() {
      waveT = capT;
    },
    float(t, amp, dt) {
      root.position.set(s.x, 0, s.z);
      root.rotation.y = s.heading;
      waveCPU(s.x, s.z, t, w);

      const fx = Math.cos(s.heading);
      const fz = -Math.sin(s.heading);
      const gAlong = (w.gx * fx + w.gz * fz) * amp;
      const gAcross = (-w.gx * fz + w.gz * fx) * amp;
      const plane = Math.min(1, Math.max(0, (Math.abs(s.speed) - 2) / 8));
      const targetPitch = Math.atan(gAlong) * 0.8 * (1 - 0.5 * plane) + plane * 0.12;
      const spTurn = Math.min(1, Math.abs(s.speed) / 5.5);
      const heel = s.turn * spTurn * (0.14 + 0.12 * Math.abs(s.turn));
      const targetRoll = -Math.atan(gAcross) * 0.8 + heel;
      const k = 1 - Math.exp(-dt * 9);
      s.pitch += (targetPitch - s.pitch) * k;
      s.roll += (targetRoll - s.roll) * k;

      const waterY = w.h * amp * 0.92;
      body.position.y = waterY + 0.04 + plane * 0.08 + plane * 0.025 * Math.sin(t * 11);
      body.rotation.set(s.roll, 0, s.pitch, 'YXZ');

      shadow.position.y = waterY + 0.03;

      const wind = Math.min(1, Math.abs(s.speed) / 13);
      cap.tiller.rotation.y = -s.turn * 0.45;
      cap.captain.rotation.set(-s.turn * spTurn * 0.16, 0, -0.04 * wind);
      cap.hat.rotation.x = s.turn * 0.14;
      capT += dt;
      const sp0 = Math.abs(s.speed);
      if (sp0 > 3) sailed = true;
      else if (sailed && sp0 < 0.8) {
        sailed = false;
        waveT = capT + 0.15;
      }

      const wv = capT - waveT;
      const up = wv > 0 && wv < 1.9 ? Math.min(1, wv / 0.2) * Math.min(1, (1.9 - wv) / 0.28) : 0;
      const ease = up * up * (3 - 2 * up);
      const rest = 1 - Math.min(1, sp0 / 2.5);
      if (wv <= 0 || wv > 1.9) {
        const eye = api.eye;
        waveSide = eye && (eye.x - s.x) * Math.sin(s.heading) + (eye.z - s.z) * Math.cos(s.heading) >= 0 ? 1 : -1;
      }
      for (let i = 0; i < 2; i++) {
        const side = i ? -1 : 1;
        const arm = cap.arms[i];
        const e = side === waveSide ? ease : 0;
        const rz0 = side > 0 ? -1.0 : 0.42;
        const rx0 = side > 0 ? 0.1 : 0.16;
        const top = 2.3 + 0.34 * Math.sin(wv * 13.5);
        arm.rotation.z = rz0 * (1 - e);
        arm.rotation.x = -side * (rx0 * (1 - e) + e * top);
      }
      lookA += (rest * 0.42 * Math.sin(capT * 0.5) - waveSide * ease * 0.55 - s.turn * 0.3 * (1 - rest) - lookA) * Math.min(1, dt * 5);
      cap.head.rotation.y = lookA;
      cap.head.rotation.z = 0.16 + rest * 0.045 * Math.sin(capT * 1.3) + ease * 0.08 * Math.sin(wv * 13.5 + 0.6);
      cap.head.rotation.x = -ease * 0.12;
      blinkT -= dt;
      if (blinkT < 0) {
        blinkT = 1.8 + Math.random() * 4.2;
        blinkK = 0.15;
      }
      blinkK -= dt;
      cap.face.set(blinkK > 0 ? 1 : 0, Math.max(-1, Math.min(1, lookA * 1.6)), 0, 0);
      cap.scarf.scale.set(0.55 + 0.7 * wind, 1, 0.65 + 0.95 * wind);
      cap.scarf.rotation.z = 0.24 * (1 - Math.min(1, wind * 1.2)) + Math.sin(t * (7 + 10 * wind)) * (0.04 + 0.09 * wind);
      cap.scarf.rotation.y = Math.PI + 0.32 * (1 - 0.35 * wind) + s.turn * 0.28 + Math.cos(t * (6 + 8 * wind)) * (0.04 + 0.08 * wind);
    },
  };
  return api;
}
