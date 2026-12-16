import * as THREE from 'three';
import { U, GLSL } from './shared.js';
import { ISLANDS, RING } from './works.js';
import { shoreGap } from './shore.js';

export const BASIN_RX = 88;
export const BASIN_RZ = 102;

function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hex3 = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

const PALETTES = {
  south: [0xd9bf94, 0xc3d59c, 0x7fb46e, 0xf2e6c8].map(hex3),
  east: [0xd1aa7a, 0xc66b46, 0xaa4736, 0xe8b57d].map(hex3),
  north: [0x9eaaba, 0xc9d5e2, 0xebf2fa, 0xf7fbff].map(hex3),
  west: [0x9fb89f, 0xcbe3bb, 0xf4c8d4, 0xfcebf0].map(hex3),
};

const SEA_OUTER = {
  south: hex3(0x10718F),
  east: hex3(0x2A518F),
  north: hex3(0x527197),
  west: hex3(0x3F5EB0),
};

export function seasonalWeights(x, z) {
  const ang = Math.atan2(x / 92, (z - RING.cz) / 108);
  const s = Math.pow(Math.max(0, Math.cos(ang)), 1.5);
  const e = Math.pow(Math.max(0, Math.sin(ang)), 1.5);
  const n = Math.pow(Math.max(0, -Math.cos(ang)), 1.5);
  const w = Math.pow(Math.max(0, -Math.sin(ang)), 1.5);
  const sum = s + e + n + w || 1;
  return { s: s / sum, e: e / sum, n: n / sum, w: w / sum };
}

export function tierColor(weights, idx) {
  const S = PALETTES.south[idx];
  const E = PALETTES.east[idx];
  const N = PALETTES.north[idx];
  const W = PALETTES.west[idx];
  return [
    S[0] * weights.s + E[0] * weights.e + N[0] * weights.n + W[0] * weights.w,
    S[1] * weights.s + E[1] * weights.e + N[1] * weights.n + W[1] * weights.w,
    S[2] * weights.s + E[2] * weights.e + N[2] * weights.n + W[2] * weights.w,
  ];
}

export function waterEdgeColor(weights) {
  return [
    SEA_OUTER.south[0] * weights.s + SEA_OUTER.east[0] * weights.e + SEA_OUTER.north[0] * weights.n + SEA_OUTER.west[0] * weights.w,
    SEA_OUTER.south[1] * weights.s + SEA_OUTER.east[1] * weights.e + SEA_OUTER.north[1] * weights.n + SEA_OUTER.west[1] * weights.w,
    SEA_OUTER.south[2] * weights.s + SEA_OUTER.east[2] * weights.e + SEA_OUTER.north[2] * weights.n + SEA_OUTER.west[2] * weights.w,
  ];
}

const RIM_VS = `
${GLSL}
attribute vec3 aCol;
attribute vec3 aBary;
attribute vec4 aMeta;
varying vec3 vW;
varying vec3 vN;
varying vec3 vCol;
varying vec3 vBary;
varying vec4 vMeta;
void main() {
  vec3 p = position;
  if (aMeta.x < -0.5 && aMeta.y > 0.45) {
    float wave = sin(uSeaTime * 1.9 + aMeta.z * 6.28318) * (1.0 - uFreeze);
    float dx = sin(aMeta.w), dz = cos(aMeta.w);
    p.x += dx * (0.18 * wave);
    p.z += dz * (0.18 * wave);
  }
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vCol = aCol;
  vBary = aBary;
  vMeta = aMeta;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const RIM_FS = `
${GLSL}
varying vec3 vW;
varying vec3 vN;
varying vec3 vCol;
varying vec3 vBary;
varying vec4 vMeta;
void main() {
  float d = distance(cameraPosition, vW);
  vec3 fwBary = max(fwidth(vBary), vec3(1e-5));
  vec3 cs = cloudShade(vW);

  if (vMeta.x < -0.5) {
    float pulse = 0.5 + 0.5 * sin(uSeaTime * 2.0 + vMeta.z * 6.28318) * (1.0 - uFreeze);
    float lip = 1.0 - smoothstep(0.14 + 0.12 * pulse, 0.28 + 0.14 * pulse, vMeta.y);
    float halo = 1.0 - smoothstep(0.22, 0.90, vMeta.y);
    vec3 shallow = mix(vCol, vec3(0.56, 0.82, 0.90), 0.42);
    vec3 col = mix(vCol, shallow, halo * 0.85);
    col = mix(col, uPaper, lip * 0.82);
    col *= cs;
    col = fogPaper(col, d);
    col = mix(uPaper, col, revealMask(vW.xz));
    gl_FragColor = vec4(col, 1.0);
    return;
  }

  vec3 n = normalize(vN);
  float l = clamp(dot(n, uLight), 0.0, 1.0);
  vec3 col = vCol;

  if (vMeta.x > 0.5) {
    col *= 0.97 + 0.04 * l;
  } else {
    float stepL = smoothstep(0.12, 0.48, l);
    vec3 darkSide = mix(col * 0.80, uInk, 0.14);
    col = mix(darkSide, col * 0.98, stepL);
    col = mix(col, uInk, (1.0 - smoothstep(0.0, 0.16, vMeta.y)) * 0.13);
    col = mix(col, vec3(1.0, 0.995, 0.98), smoothstep(0.90, 1.0, vMeta.y) * (0.04 + 0.05 * stepL));
  }

  vec3 q = vBary / fwBary;
  float e = min(min(q.x, q.y), q.z), w = 0.9 * uLineScale;
  float ink = (1.0 - smoothstep(w - 0.6, w + 0.6, e)) * (1.0 - smoothstep(180.0, 420.0, d));
  vec3 inkCol = mix(uInk, vec3(0.24, 0.34, 0.56), smoothstep(65.0, 185.0, d));
  col = mix(col, inkCol, ink * 0.88);

  col *= cs;
  col = fogPaper(col, d);
  col = mix(uPaper, col, revealMask(vW.xz));
  gl_FragColor = vec4(col, 1.0);
}`;

function segDist2D(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz;
  if (l2 < 1e-8) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

function rockClearsStopsAndPeers(x, z, rBase, elong, stopList, placedRocks) {
  const maxExt = rBase * Math.max(1, elong) * 1.15;
  for (const isl of ISLANDS) {
    if (Math.hypot(x - isl.x, z - isl.z) < maxExt + isl.R + 10.0) return false;
  }
  const minCenter3 = 18.0 + rBase * 0.5;
  const minCenterXZ = 17.0 + maxExt;
  for (const st of stopList) {
    if (!st || !st.pos) continue;
    const p = st.pos;
    if (Math.hypot(x - p.x, p.y, z - p.z) < minCenter3) return false;
    if (p.y < 65) {
      if (Math.hypot(x - p.x, z - p.z) < (p.y < 26 ? minCenterXZ : 16.0 + rBase * 1.1)) return false;
      if (st.target && segDist2D(x, z, p.x, p.z, st.target.x, st.target.z) < maxExt + 3.5) return false;
    }
  }
  for (const peer of placedRocks) {
    const peerExt = peer.rBase * Math.max(1, peer.elong) * 1.15;
    if (Math.hypot(x - peer.x, z - peer.z) < maxExt + peerExt + 5.0) return false;
  }
  return true;
}

function resolveRockPlacement(x0, z0, rBase, elong, isSkerry, stopList, placedRocks) {
  if (rockClearsStopsAndPeers(x0, z0, rBase, elong, stopList, placedRocks)) return { x: x0, z: z0 };
  const dx = x0;
  const dz = z0 - RING.cz;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const maxPush = isSkerry ? 10 : 22;
  for (let push = 2; push <= maxPush; push += 2) {
    const nx = x0 + ux * push;
    const nz = z0 + uz * push;
    if (isSkerry && Math.hypot(nx / 84, (nz - RING.cz) / 98) > 1.0) break;
    if (rockClearsStopsAndPeers(nx, nz, rBase, elong, stopList, placedRocks)) return { x: nx, z: nz };
  }
  return null;
}

export function createRim(scene, stops, { border = true, rocks = border } = {}) {
  const r = rng(9137);
  const stopList = Array.isArray(stops) ? stops : [];
  const placements = [];

  const PERIM_N = rocks ? 18 : 0;
  for (let i = 0; i < PERIM_N; i++) {
    const t = ((i + 0.5 + (r() - 0.5) * 0.35) / PERIM_N) * Math.PI * 2;
    const isHeadland = i % 2 === 0;
    const cornerTuck = 1 - 0.11 * Math.pow(Math.sin(t * 2), 2);
    const rx = (isHeadland ? 92 + r() * 8 : 89 + r() * 7) * cornerTuck;
    const rz = isHeadland ? 106 + r() * 8 : 103 + r() * 7;
    const x0 = Math.sin(t) * rx;
    const z0 = RING.cz + Math.cos(t) * rz;
    const rBase = isHeadland ? 5.6 + r() * 1.8 : 3.8 + r() * 1.2;
    const elong = isHeadland ? 1.3 : 1.15;
    const placed = resolveRockPlacement(x0, z0, rBase, elong, false, stopList, placements);
    if (!placed) continue;
    const levels = isHeadland ? 3 : 2;
    const stepH = isHeadland ? 1.05 + r() * 0.25 : 0.85 + r() * 0.22;
    placements.push({
      x: placed.x,
      z: placed.z,
      rBase,
      levels,
      stepH,
      sides: isHeadland ? 10 : 8,
      elong,
      rot: Math.atan2(placed.x, placed.z - RING.cz) + (r() - 0.5) * 0.4,
      p1: r() * Math.PI * 2,
      p2: r() * Math.PI * 2,
      seed: r(),
      isSkerry: false,
    });
  }

  const SKERRY_N = rocks ? 6 : 0;
  for (let i = 0; i < SKERRY_N; i++) {
    const t = ((i + 0.35 + (r() - 0.5) * 0.35) / SKERRY_N) * Math.PI * 2;
    const cornerTuck = 1 - 0.1 * Math.pow(Math.sin(t * 2), 2);
    const rx = (73 + r() * 8) * cornerTuck;
    const rz = 85 + r() * 8;
    const x0 = Math.sin(t) * rx;
    const z0 = RING.cz + Math.cos(t) * rz;
    const rBase = 2.2 + r() * 0.7;
    const placed = resolveRockPlacement(x0, z0, rBase, 1.14, true, stopList, placements);
    if (!placed) continue;
    placements.push({
      x: placed.x,
      z: placed.z,
      rBase,
      levels: i % 2 === 0 ? 2 : 1,
      stepH: 0.62 + r() * 0.16,
      sides: 8,
      elong: 1.14,
      rot: t + (r() - 0.5) * 0.6,
      p1: r() * Math.PI * 2,
      p2: r() * Math.PI * 2,
      seed: r(),
      isSkerry: true,
    });
  }

  const pos = [];
  const nor = [];
  const col = [];
  const bary = [];
  const meta = [];

  function pushVert(vx, vy, vz, nx, ny, nz, c, bc, m) {
    pos.push(vx, vy, vz);
    nor.push(nx, ny, nz);
    col.push(c[0], c[1], c[2]);
    bary.push(bc[0], bc[1], bc[2]);
    meta.push(m[0], m[1], m[2], m[3]);
  }

  function pushTri(p0, p1, p2, n0, n1, n2, c, e01, e12, e20, m0, m1, m2) {
    const hx = e12 ? 0 : 1;
    const hy = e20 ? 0 : 1;
    const hz = e01 ? 0 : 1;
    pushVert(p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], c, [1, hy, hz], m0);
    pushVert(p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], c, [hx, 1, hz], m1);
    pushVert(p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], c, [hx, hy, 1], m2);
  }

  function pushQuad(a, b, c, d, n, colRGB, e01, e12, e23, e30, ma, mb, mc, md) {
    pushTri(a, b, c, n, n, n, colRGB, e01, e12, 0, ma, mb, mc);
    pushTri(a, c, d, n, n, n, colRGB, 0, e23, e30, ma, mc, md);
  }

  function faceNormal(a, b, c) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }

  for (const rock of placements) {
    const weights = seasonalWeights(rock.x, rock.z);
    const cosR = Math.cos(rock.rot);
    const sinR = Math.sin(rock.rot);
    const n = rock.sides;

    const ringData = (scale, ox, oz) => {
      const pts = [];
      const rads = [];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const wobble = 0.84 + 0.14 * Math.sin(2 * a + rock.p1) + 0.08 * Math.cos(3 * a + rock.p2);
        const rr = rock.rBase * wobble * scale;
        const lx = Math.cos(a) * rr * rock.elong + ox;
        const lz = Math.sin(a) * rr + oz;
        const wx = rock.x + lx * cosR - lz * sinR;
        const wz = rock.z + lx * sinR + lz * cosR;
        pts.push([wx, wz]);
        rads.push(Math.atan2(wx - rock.x, wz - rock.z));
      }
      const cx = rock.x + ox * cosR - oz * sinR;
      const cz = rock.z + ox * sinR + oz * cosR;
      return { pts, rads, cx, cz };
    };

    const inner = ringData(0.95, 0, 0);
    const outer = ringData(1.24, 0, 0);
    const seaCol = waterEdgeColor(weights);
    const up = [0, 1, 0];
    for (let k = 0; k < n; k++) {
      const kn = (k + 1) % n;
      const ia = [inner.pts[k][0], 0.14, inner.pts[k][1]];
      const ib = [inner.pts[kn][0], 0.14, inner.pts[kn][1]];
      const oa = [outer.pts[k][0], -0.34, outer.pts[k][1]];
      const ob = [outer.pts[kn][0], -0.34, outer.pts[kn][1]];
      const mIa = [-1, 0, rock.seed, inner.rads[k]];
      const mIb = [-1, 0, rock.seed, inner.rads[kn]];
      const mOa = [-1, 1, rock.seed, outer.rads[k]];
      const mOb = [-1, 1, rock.seed, outer.rads[kn]];
      pushTri(ia, ob, oa, up, up, up, seaCol, 0, 0, 0, mIa, mOb, mOa);
      pushTri(ia, ib, ob, up, up, up, seaCol, 0, 0, 0, mIa, mIb, mOb);
    }

    const dirX = Math.cos(rock.p1) * rock.rBase * 0.12;
    const dirZ = Math.sin(rock.p1) * rock.rBase * 0.12;
    const scales = rock.levels === 3 ? [1.0, 0.72, 0.44] : rock.levels === 2 ? [1.0, 0.62] : [1.0];
    let prevY = -2.2;

    for (let li = 0; li < rock.levels; li++) {
      const sc = scales[li];
      const frac = li / Math.max(1, rock.levels - 1);
      const tier = ringData(sc, dirX * frac, dirZ * frac);
      const topY = (li + 1) * rock.stepH * (rock.isSkerry ? 1 : 0.92);
      const tierCol = tierColor(weights, Math.min(3, li + (rock.isSkerry ? 1 : 0)));

      for (let k = 0; k < n; k++) {
        const kn = (k + 1) % n;
        const a = [tier.pts[k][0], prevY, tier.pts[k][1]];
        const b = [tier.pts[kn][0], prevY, tier.pts[kn][1]];
        const c = [tier.pts[kn][0], topY, tier.pts[kn][1]];
        const d = [tier.pts[k][0], topY, tier.pts[k][1]];
        const cornerInk = k % 3 === 0 ? 1 : 0;
        pushQuad(
          a, d, c, b, faceNormal(a, d, c), tierCol, cornerInk, 1, 0, 0,
          [0, 0, rock.seed, 0], [0, 1, rock.seed, 0], [0, 1, rock.seed, 0], [0, 0, rock.seed, 0],
        );
      }

      const center = [tier.cx, topY, tier.cz];
      const capN = [0, 1, 0];
      const capM = [1, 1, rock.seed, 0];
      for (let k = 0; k < n; k++) {
        const kn = (k + 1) % n;
        const p1 = [tier.pts[k][0], topY, tier.pts[k][1]];
        const p2 = [tier.pts[kn][0], topY, tier.pts[kn][1]];
        pushTri(center, p2, p1, capN, capN, capN, tierCol, 0, 1, 0, capM, capM, capM);
      }
      prevY = topY - 0.04;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aBary', new THREE.Float32BufferAttribute(bary, 3));
  geo.setAttribute('aMeta', new THREE.Float32BufferAttribute(meta, 4));
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: RIM_VS,
    fragmentShader: RIM_FS,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ArchipelagoRim';
  mesh.renderOrder = 0;
  mesh.frustumCulled = false;
  if (rocks && scene && typeof scene.add === 'function') scene.add(mesh);

  let cueClock = 0;
  let lastCue = -10;

  function triggerCue(s, sea, sfx, note, msg) {
    if (cueClock - lastCue < 1.4) return;
    lastCue = cueClock;
    if (sea && typeof sea.addTouch === 'function') sea.addTouch(s.x, s.z, 0.75);
    if (typeof sfx === 'function') sfx('drop', 0.55);
    else if (sfx && typeof sfx.play === 'function') sfx.play('drop', 0.55);
    if (typeof note === 'function') note(msg);
  }

  function reflectState(s, nx, nz, rest, tangKeep, keepHeading = false) {
    const hasV = Number.isFinite(s.vx) && Number.isFinite(s.vz);
    const spd = Number.isFinite(s.speed) ? s.speed : 0;
    const hdg = Number.isFinite(s.heading) ? s.heading : 0;
    const fx = Math.cos(hdg);
    const fz = -Math.sin(hdg);
    let vx = hasV ? s.vx : fx * spd;
    let vz = hasV ? s.vz : fz * spd;

    const vOut = vx * nx + vz * nz;
    if (vOut <= 0) return 0;

    const tx = vx - vOut * nx;
    const tz = vz - vOut * nz;
    vx = tx * tangKeep - nx * vOut * rest;
    vz = tz * tangKeep - nz * vOut * rest;

    if (hasV) {
      s.vx = vx;
      s.vz = vz;
    }
    const mag = Math.hypot(vx, vz);
    if (Number.isFinite(s.speed)) s.speed = spd >= 0 ? mag : -mag;
    if (!keepHeading && Number.isFinite(s.heading) && mag > 0.2) {
      s.heading = spd >= 0 ? Math.atan2(-vz, vx) : Math.atan2(vz, -vx);
    }
    return vOut;
  }

  const rockColliders = placements.map((rock) => ({
    x: rock.x,
    z: rock.z,
    rx: rock.rBase * rock.elong * 1.06 + 1.55,
    rz: rock.rBase * 1.06 + 1.55,
    cosR: Math.cos(-rock.rot),
    sinR: Math.sin(-rock.rot),
    isSkerry: !!rock.isSkerry,
  }));

  const C_SHALLOW = 6;
  const C_SLOW = 1.4;
  const touchAt = new WeakMap();
  const freshTouch = (rk) => {
    const t = touchAt.get(rk);
    touchAt.set(rk, cueClock);
    return t === undefined || cueClock - t > 0.5;
  };

  function constrainBoat(s, dt, sea, sfx, note) {
    if (!s) return;
    cueClock += Math.max(0, Number.isFinite(dt) ? dt : 0.016);
    const cz = RING.cz;

    for (let pass = 0; pass < 2; pass++) {
      for (const rk of rockColliders) {
        const dx = s.x - rk.x;
        const dz = s.z - rk.z;
        const lx = dx * rk.cosR - dz * rk.sinR;
        const lz = dx * rk.sinR + dz * rk.cosR;
        const u = Math.hypot(lx / rk.rx, lz / rk.rz);
        const sh = rk.isSkerry ? 2.6 : C_SHALLOW;
        if (pass === 0 && u >= 1 && u < 1 + sh / Math.min(rk.rx, rk.rz)) {
          const gx = lx / (rk.rx * rk.rx);
          const gz = lz / (rk.rz * rk.rz);
          const gl = Math.hypot(gx, gz) || 1;
          const gap = (u - 1) / (gl / u);
          if (gap < sh) {
            const nx = (gx * rk.cosR + gz * rk.sinR) / gl;
            const nz = (-gx * rk.sinR + gz * rk.cosR) / gl;
            const spd = Number.isFinite(s.speed) ? s.speed : 0;
            const hdg = Number.isFinite(s.heading) ? s.heading : 0;
            const vIn = -(Math.cos(hdg) * nx - Math.sin(hdg) * nz) * spd;
            const cap = C_SLOW + (13 - C_SLOW) * (gap / sh);
            if (vIn > cap) s.speed = spd * (cap / vIn);
          }
        }
        if (u < 1) {
          let lnx;
          let lnz;
          if (u > 1e-4) {
            const pLx = (lx / u) * 1.0001;
            const pLz = (lz / u) * 1.0001;
            const wx = pLx * rk.cosR + pLz * rk.sinR;
            const wz = -pLx * rk.sinR + pLz * rk.cosR;
            s.x = rk.x + wx;
            s.z = rk.z + wz;
            const gx = lx / (rk.rx * rk.rx);
            const gz = lz / (rk.rz * rk.rz);
            const gl = Math.hypot(gx, gz) || 1;
            lnx = gx / gl;
            lnz = gz / gl;
          } else {
            const ix = -rk.x;
            const iz = cz - rk.z;
            const il = Math.hypot(ix, iz) || 1;
            s.x = rk.x + (ix / il) * rk.rx * 1.004;
            s.z = rk.z + (iz / il) * rk.rz * 1.004;
            lnx = ix / il;
            lnz = iz / il;
            const hitV = reflectState(s, -lnx, -lnz, 0, 1, true);
            if (freshTouch(rk) && hitV > 0.4) triggerCue(s, sea, sfx, note, rk.isSkerry ? 'Reef shallows — steering clear' : 'Coastal rocks — steering clear');
            continue;
          }
          const nx = lnx * rk.cosR + lnz * rk.sinR;
          const nz = -lnx * rk.sinR + lnz * rk.cosR;
          const hitV = reflectState(s, -nx, -nz, 0, 1, true);
          if (freshTouch(rk) && hitV > 0.4) triggerCue(s, sea, sfx, note, rk.isSkerry ? 'Reef shallows — steering clear' : 'Coastal rocks — steering clear');
        }
      }

      if (border) shoreRest(s, sea, sfx);
    }
  }

  const SHALLOW = 8;
  const REST = 2.4;
  const BOW = 1.7;
  const BOW_GAP = 0.9;
  const OUT = [0, 0];
  const OUT2 = [0, 0];
  let shoreTouch = -10;

  function shoreRest(s, sea, sfx) {
    let g = shoreGap(s.x, s.z, OUT);
    if (!Number.isFinite(g)) return;
    const hdg = Number.isFinite(s.heading) ? s.heading : 0;
    const spd = Number.isFinite(s.speed) ? s.speed : 0;
    const fx = Math.cos(hdg);
    const fz = -Math.sin(hdg);
    const dir = spd >= 0 ? 1 : -1;
    const ex = s.x + fx * BOW * dir;
    const ez = s.z + fz * BOW * dir;
    const ge = shoreGap(ex, ez, OUT2);
    const push = Math.max(0, REST - g, BOW_GAP - ge);
    if (push > 0) {
      const nx = ge < g ? OUT2[0] : OUT[0];
      const nz = ge < g ? OUT2[1] : OUT[1];
      s.x -= nx * push;
      s.z -= nz * push;
      const hitV = reflectState(s, nx, nz, 0, 0.7, true);
      if (hitV > 1.5 && cueClock - shoreTouch > 1.4) {
        shoreTouch = cueClock;
        if (sea && typeof sea.addTouch === 'function') sea.addTouch(ex, ez, 0.6);
        if (typeof sfx === 'function') sfx('drop', 0.35);
      }
      g = REST;
    }
    if (g < SHALLOW) {
      const vOut = (fx * OUT[0] + fz * OUT[1]) * spd;
      if (vOut > 0) {
        const cap = 1.4 + 11.6 * Math.max(0, (Math.min(g, SHALLOW) - REST) / (SHALLOW - REST));
        if (Math.abs(spd) > cap) s.speed = cap * dir;
      }
    }
  }

  return { mesh, constrainBoat, colliders: rockColliders };
}
