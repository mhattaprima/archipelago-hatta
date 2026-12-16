import * as THREE from 'three';
import { U, GLSL, CLOUD_SLANT } from './shared.js';
import { LAND_BOX } from './works.js';
import { rng } from './geo.js';

const RES = 128;
const CELL = LAND_BOX.size / RES;
const RANGE = 4.5;
const SPAN = { x0: -78, x1: 78, z0: -132, z1: 24 };
const EDGE = 20;
const NF = 10;

function quad() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

function footprint(R) {
  const f = [];
  for (const [u, r] of [[-0.58, 0.6], [0.04, 0.72], [0.62, 0.56]]) {
    f.push({ u: u + (R() - 0.5) * 0.16, w: (R() - 0.5) * 0.2, r: r + (R() - 0.5) * 0.1 });
  }
  const a0 = R() * Math.PI * 2;
  for (let k = 0; k < NF - 3; k++) {
    const a = a0 + (k / (NF - 3)) * Math.PI * 2 + (R() - 0.5) * 0.5;
    f.push({ u: Math.cos(a) * 1.1, w: Math.sin(a) * 0.64, r: 0.32 + R() * 0.12 });
  }
  return f;
}

export function createSky({ phone = false } = {}) {
  const group = new THREE.Group();
  const R = rng(4242);

  const N = phone ? 5 : 7;
  const clouds = [];
  for (let i = 0; i < N; i++) {
    const s = 4.2 + R() * 3.0;
    const puffs = [];
    for (let k = 0; k < 5; k++) {
      const u = -0.95 + (k / 4) * 1.9 + (R() - 0.5) * 0.2;
      const mid = 1 - Math.abs(u);
      puffs.push({ u, v: 0.02 + mid * 0.38 + R() * 0.1, r: 0.34 + mid * 0.24 + R() * 0.08 });
    }
    clouds.push({ x: 0, z: 0, h: 13.5 + R() * 5, s, puffs, foot: footprint(R), v: 0.9 + R() * 0.5, j: R(), j2: R(), f: 1, k: 1 });
  }

  const cg = quad();
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aFade = new THREE.InstancedBufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage);
  cg.setAttribute('aPos', aPos);
  cg.setAttribute('aFade', aFade);
  cg.setAttribute('aIdx', new THREE.InstancedBufferAttribute(new Float32Array(clouds.map((c, i) => i)), 1));
  for (let k = 0; k < 5; k++) {
    const a = new Float32Array(N * 4);
    clouds.forEach((c, i) => {
      const p = c.puffs[k];
      a.set([p.u, p.v, 0, p.r], i * 4);
    });
    cg.setAttribute('aP' + k, new THREE.InstancedBufferAttribute(a, 4));
  }
  cg.instanceCount = N;

  const uVis = { value: 1 };
  const uSteep = { value: 0 };
  const uWind = { value: new THREE.Vector2(0, -1) };
  const uLuw = { value: new THREE.Vector2() };
  const uFoot = { value: [] };
  for (const c of clouds) for (const p of c.foot) uFoot.value.push(new THREE.Vector4(p.u, p.w, p.r, 0));

  const cloudMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uVis, uSteep, uWind, uLuw, uFoot },
    defines: { NC: N, NF },
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uSteep; uniform vec2 uWind;
      attribute vec4 aPos; attribute float aFade; attribute float aIdx;
      attribute vec4 aP0; attribute vec4 aP1; attribute vec4 aP2; attribute vec4 aP3; attribute vec4 aP4;
      varying vec2 vQ; varying vec4 vP0; varying vec4 vP1; varying vec4 vP2; varying vec4 vP3; varying vec4 vP4;
      varying float vDist; varying float vFade; varying float vIdx; varying vec3 vW;
      void main() {
        vQ = position.xy * 1.85;
        vec3 w;
        if (uSteep > 0.5) {
          vec2 o = (uWind * vQ.x + vec2(-uWind.y, uWind.x) * vQ.y) * aPos.w;
          w = aPos.xyz + vec3(o.x, 0.0, o.y);
        } else {
          vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          w = aPos.xyz + (r * vQ.x + u * vQ.y) * aPos.w;
        }
        vDist = distance(aPos.xyz, cameraPosition); vFade = aFade; vIdx = aIdx; vW = w;
        vP0 = aP0; vP1 = aP1; vP2 = aP2; vP3 = aP3; vP4 = aP4;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: `
      ${GLSL}
      uniform float uVis; uniform float uSteep; uniform vec2 uLuw; uniform vec4 uFoot[NC * NF];
      varying vec2 vQ; varying vec4 vP0; varying vec4 vP1; varying vec4 vP2; varying vec4 vP3; varying vec4 vP4;
      varying float vDist; varying float vFade; varying float vIdx; varying vec3 vW;
      float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
      float side(vec2 q) {
        float d = vP0.w - length(q - vP0.xy);
        d = max(d, vP1.w - length(q - vP1.xy)); d = max(d, vP2.w - length(q - vP2.xy));
        d = max(d, vP3.w - length(q - vP3.xy)); d = max(d, vP4.w - length(q - vP4.xy));
        return min(d, q.y + 0.18);
      }
      float edge(float d) {
        float px = max(fwidth(d), 1e-4), hw = 0.6 * uLineScale;
        return 1.0 - smoothstep(hw * px, (hw + 1.0) * px, abs(d));
      }
      void main() {
        vec3 col; float a;
        if (uSteep > 0.5) {
          int base = int(vIdx + 0.5) * NF;
          vec2 q1 = vQ - uLuw * 0.06, q2 = vQ - uLuw * 0.12;
          float d0 = -1e3, d1 = -1e3, d2 = -1e3;
          for (int k = 0; k < NF; k++) {
            vec4 p = uFoot[base + k];
            d0 = smax(d0, p.z - length(vQ - p.xy), 0.05);
            d1 = smax(d1, p.z - 0.13 - length(q1 - p.xy * 0.86), 0.2);
            if (k < 3) d2 = smax(d2, p.z - 0.26 - length(q2 - p.xy * 0.75), 0.3);
          }
          float px = max(fwidth(d0), 1e-4);
          float c0 = smoothstep(-px, px, d0), c1 = smoothstep(-px, px, d1), c2 = smoothstep(-px, px, d2);
          col = vec3(0.74, 0.80, 0.88);
          col = mix(col, vec3(0.88, 0.91, 0.95), c1);
          col = mix(col, vec3(0.995, 0.997, 1.0), c2);
          col = mix(col, uInk, max(edge(d0) * 0.62, max(edge(d1) * c0, edge(d2) * c1) * 0.2));
          vec2 g = vW.xz + (vW.xz - cameraPosition.xz) * vW.y / max(cameraPosition.y - vW.y, 1.0);
          float isle = 1.0 - smoothstep(1.0, 6.0, openAt(g));
          a = c0 * mix(0.92, 0.3, isle);
        } else {
          vec2 q = vQ - vec2(0.0, 0.2);
          float d = side(q);
          float db = side(q - vec2(0.09, -0.11));
          float px = max(fwidth(d), 1e-4);
          float front = smoothstep(-px, px, d), back = smoothstep(-px, px, db);
          col = mix(vec3(0.82, 0.88, 0.95), vec3(1.0, 0.996, 0.988), front);
          col = mix(col, mix(uInk, vec3(0.26, 0.36, 0.58), 0.45), (1.0 - smoothstep(0.5 * px, 1.6 * px, abs(d))) * 0.42);
          a = max(front, back);
        }
        a *= uVis * vFade * smoothstep(22.0, 44.0, vDist) * smoothstep(0.0, 0.5, abs(uSteep * 2.0 - 1.0));
        if (a < 0.01) discard;
        gl_FragColor = vec4(fogPaper(col, vDist * 0.78), a);
      }`,
  });

  const cloudMesh = new THREE.Mesh(cg, cloudMat);
  cloudMesh.frustumCulled = false;
  cloudMesh.renderOrder = 5;
  group.add(cloudMesh);

  let wideNow = null;
  const L = new THREE.Vector2(U.uLight.value.x, U.uLight.value.z).normalize();

  function lay(wide) {
    wideNow = wide;
    const wx = wide ? 0 : 1;
    const wz = wide ? -1 : 0;
    uWind.value.set(wx, wz);
    uLuw.value.set(L.x * wx + L.y * wz, L.x * -wz + L.y * wx);
    clouds.forEach((c, i) => {
      const lane = (i + 0.2 + c.j * 0.6) / N;
      const along = (((i * 3) % N) + c.j2) / N;
      if (wide) {
        c.x = -50 + lane * 100;
        c.z = SPAN.z1 - along * (SPAN.z1 - SPAN.z0);
      } else {
        c.z = -115 + lane * 125;
        c.x = SPAN.x0 + along * (SPAN.x1 - SPAN.x0);
      }
    });
  }

  const shade = new Uint8Array(RES * RES);
  const shadowTex = new THREE.DataTexture(shade, RES, RES, THREE.RedFormat, THREE.UnsignedByteType);
  shadowTex.minFilter = shadowTex.magFilter = THREE.LinearFilter;
  shadowTex.wrapS = shadowTex.wrapT = THREE.ClampToEdgeWrapping;
  shadowTex.generateMipmaps = false;
  shadowTex.unpackAlignment = 1;

  function rasterShadows() {
    shade.fill(0);
    const wx = uWind.value.x;
    const wz = uWind.value.y;
    for (const c of clouds) {
      const f = c.f * c.k;
      if (f <= 0.02) continue;
      const fx = c.x + CLOUD_SLANT[0] * c.h;
      const fz = c.z + CLOUD_SLANT[1] * c.h;
      for (const p of c.foot) {
        const px = fx + (p.u * wx - p.w * wz) * c.s;
        const pz = fz + (p.u * wz + p.w * wx) * c.s;
        const pr = p.r * c.s * f;
        const reach = pr + RANGE * 0.5;
        const r2 = reach * reach;
        const i0 = Math.max(1, Math.floor((px - reach - LAND_BOX.x0) / CELL));
        const i1 = Math.min(RES - 2, Math.ceil((px + reach - LAND_BOX.x0) / CELL));
        const j0 = Math.max(1, Math.floor((pz - reach - LAND_BOX.z0) / CELL));
        const j1 = Math.min(RES - 2, Math.ceil((pz + reach - LAND_BOX.z0) / CELL));
        for (let j = j0; j <= j1; j++) {
          const z = LAND_BOX.z0 + (j + 0.5) * CELL - pz;
          const z2 = z * z;
          if (z2 >= r2) continue;
          const row = j * RES;
          for (let i = i0; i <= i1; i++) {
            const x = LAND_BOX.x0 + (i + 0.5) * CELL - px;
            const d2 = x * x + z2;
            if (d2 >= r2) continue;
            const v = 0.5 + (pr - Math.sqrt(d2)) / RANGE;
            if (v <= 0) continue;
            const b = v >= 1 ? 255 : Math.round(v * 255);
            const o = row + i;
            if (b > shade[o]) shade[o] = b;
          }
        }
      }
    }
    shadowTex.needsUpdate = true;
  }
  U.uCloud.value = shadowTex;

  const M = phone ? 140 : 280;
  const wg = quad();
  const seeds = new Float32Array(M * 4);
  for (let i = 0; i < M * 4; i++) seeds[i] = R();
  wg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  wg.instanceCount = M;
  const uWx = { value: new THREE.Vector4(0, 0, -52, 70) };
  const wxMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uWx, uVis, uWind },
    vertexShader: `
      uniform sampler2D uSeason; uniform vec4 uLandBox; uniform float uSeaTime; uniform vec4 uWx; uniform float uVis;
      uniform vec2 uWind;
      attribute vec4 aSeed;
      varying vec2 vQ; varying float vKind; varying float vTone; varying float vDist;
      vec4 seasonAt(vec2 p) { vec2 uv = (p - uLandBox.xy) * uLandBox.zw; return texture2D(uSeason, clamp(uv, 0.0, 1.0)); }
      void main() {
        float S = uWx.w, t = uSeaTime;
        vec3 p = vec3((aSeed.x - 0.5) * 400.0, aSeed.y * 16.0, (aSeed.z - 0.5) * 400.0);
        p.xz += uWind * t * 0.9;
        vec2 rel = mod(p.xz - uWx.yz + 0.5 * S, S) - 0.5 * S;
        vec3 c = vec3(uWx.y + rel.x, 0.0, uWx.z + rel.y);
        vec4 sw = clamp((seasonAt(c.xz) - 0.35) / 0.45, 0.0, 1.0);
        float r = aSeed.w, kind = r < sw.z ? 0.0 : r < sw.z + sw.y ? 1.0 : r < sw.z + sw.y + sw.w ? 2.0 : 3.0;
        float fall = kind == 0.0 ? 0.9 : kind == 1.0 ? 1.5 : 0.8;
        c.y = mod(p.y - t * fall * (0.8 + aSeed.x * 0.4), 16.0);
        c.x += sin(t * (0.6 + aSeed.z) + aSeed.y * 6.283) * (kind == 0.0 ? 0.6 : 1.4);
        c.z += cos(t * (0.5 + aSeed.x) + aSeed.w * 6.283) * 0.8;
        vDist = distance(cameraPosition, c);
        vec3 fwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        float steep = smoothstep(0.45, 0.8, -fwd.y);
        float big = mix(1.0, clamp(vDist / 30.0, 1.0, 3.5), steep);
        float size = (kind == 0.0 ? 0.075 : kind == 1.0 ? 0.2 : 0.16) * big * step(kind, 2.5) * uVis;
        size *= smoothstep(3.0, 7.0, vDist) * step(aSeed.y, mix(1.0, 0.5, steep));
        vec3 rr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 uu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float spin = t * (1.5 + aSeed.y * 2.0) + aSeed.x * 6.283;
        vec2 k2 = kind == 0.0 ? vec2(1.0) : vec2(0.25 + 0.75 * abs(cos(spin)), 1.0);
        float ang = aSeed.z * 6.283 + t * 0.6 * (aSeed.w - 0.5);
        mat2 rot = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
        vec2 o = rot * (position.xy * k2);
        vQ = position.xy; vKind = kind; vTone = fract(aSeed.w * 7.13 + aSeed.y * 3.1);
        gl_Position = projectionMatrix * viewMatrix * vec4(c + (rr * o.x + uu * o.y) * size, 1.0);
      }`,
    fragmentShader: `
      ${GLSL}
      varying vec2 vQ; varying float vKind; varying float vTone; varying float vDist;
      void main() {
        vec2 q = vQ;
        float d; vec3 col;
        if (vKind < 0.5) { d = 1.0 - length(q); col = mix(vec3(0.74, 0.81, 0.9), vec3(1.0), smoothstep(0.0, 0.45, d)); }
        else if (vKind < 1.5) {
          d = 1.0 - length(vec2(q.x * 1.8, q.y)) - 0.25 * abs(q.y);
          col = vTone < 0.33 ? vec3(0.949, 0.769, 0.498) : vTone < 0.66 ? vec3(0.914, 0.616, 0.369) : vec3(0.835, 0.455, 0.290);
        } else {
          d = min(1.0 - length(vec2(q.x * 1.45, q.y)), length(q - vec2(0.0, 1.05)) - 0.38);
          col = vTone < 0.5 ? vec3(0.949, 0.761, 0.824) : vec3(0.973, 0.863, 0.902);
        }
        float px = max(fwidth(d), 1e-3);
        if (smoothstep(-px, px, d) < 0.5) discard;
        if (vKind > 0.5) col = mix(col, uInk, (1.0 - smoothstep(0.0, 2.2 * px, d)) * 0.45);
        gl_FragColor = vec4(fogPaper(col, vDist), 1.0);
      }`,
  });

  const wxMesh = new THREE.Mesh(wg, wxMat);
  wxMesh.frustumCulled = false;
  wxMesh.renderOrder = 4;
  group.add(wxMesh);

  const _v = new THREE.Vector3();
  const _u = new THREE.Vector3();
  const _f = new THREE.Vector3();
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  let acc = 1;
  let firstTick = true;

  function tick(dt, vis, target, camDist, cam, holes, W, H, wide) {
    if (wide !== wideNow) lay(wide);
    uVis.value = vis;
    U.uCloudK.value = vis;
    uSteep.value = smooth(0.6, 0.8, _f.setFromMatrixColumn(cam.matrixWorld, 2).y);
    const flat = uSteep.value > 0.5;
    const wx = uWind.value.x;
    const wz = uWind.value.y;
    const focal = H / (2 * Math.tan((cam.fov * Math.PI) / 360));
    _u.setFromMatrixColumn(cam.matrixWorld, 1);

    clouds.forEach((c, i) => {
      c.x += wx * c.v * dt;
      c.z += wz * c.v * dt;
      if (wide) {
        if (c.z < SPAN.z0) c.z += SPAN.z1 - SPAN.z0;
        c.f = Math.max(0, Math.min(1, (c.z - SPAN.z0) / EDGE, (SPAN.z1 - c.z) / EDGE));
      } else {
        if (c.x > SPAN.x1) c.x -= SPAN.x1 - SPAN.x0;
        c.f = Math.max(0, Math.min(1, (c.x - SPAN.x0) / EDGE, (SPAN.x1 - c.x) / EDGE));
      }
      let clear = 1;
      _v.set(c.x, c.h, c.z);
      if (!flat) _v.addScaledVector(_u, 0.7 * c.s);
      const dist = _v.distanceTo(cam.position);
      const rx = ((flat ? 1.5 : 1.7) * c.s * focal) / dist;
      const ry = flat ? rx : rx * 0.5;
      _v.project(cam);
      const sx = (_v.x * 0.5 + 0.5) * W;
      const sy = (0.5 - _v.y * 0.5) * H;
      if (!flat && _v.z < 1 && sy - ry * 0.72 < 6) clear = 0;
      if (clear && holes && holes.length && _v.z < 1) {
        for (const r of holes) {
          if (sx + rx > r.l && sx - rx < r.r && sy + ry > r.t && sy - ry < r.b) clear = 0;
        }
      }
      c.k = firstTick ? clear : c.k + (clear - c.k) * Math.min(1, dt * 2.5);
      aPos.array.set([c.x, c.h, c.z, c.s], i * 4);
      aFade.array[i] = c.f * c.k;
    });
    firstTick = false;
    aPos.needsUpdate = aFade.needsUpdate = true;
    acc += dt;
    if (acc > 1 / 12) {
      acc = 0;
      rasterShadows();
    }
    uWx.value.set(0, target.x, target.z, Math.min(200, Math.max(70, camDist * 1.35)));
  }

  lay(true);
  rasterShadows();
  return { group, tick };
}
