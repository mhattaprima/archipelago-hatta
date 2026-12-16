import * as THREE from 'three';
import { waveCPU } from './sea.js';
import { PAL } from './shared.js';

const GAP = 2.1;
const MAX = 220;
const CLEAR = 2.4;
const MARCH = 2.8;

function dashTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#F4F5F6';
  g.beginPath();
  g.roundRect(0, 0, 64, 16, 8);
  g.fill();
  g.fillStyle = '#E0582B';
  g.beginPath();
  g.roundRect(4, 4, 56, 8, 4);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createCourse(scene, calm = null) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const dg = new THREE.PlaneGeometry(1.25, 0.34);
  dg.rotateX(-Math.PI / 2);
  const dm = new THREE.MeshBasicMaterial({ map: dashTexture(), transparent: true, depthWrite: false });
  const dashes = new THREE.InstancedMesh(dg, dm, MAX);
  dashes.count = 0;
  dashes.frustumCulled = false;
  dashes.renderOrder = 3;
  group.add(dashes);

  const ring = (r0, r1, color) => {
    const g = new THREE.RingGeometry(r0, r1, 56);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.renderOrder = 3;
    m.frustumCulled = false;
    m.userData.flat = Float32Array.from(g.attributes.position.array);
    group.add(m);
    return m;
  };
  const halo = ring(0.95, 1.62, PAL.paper);
  const mark = ring(1.08, 1.48, PAL.copper);
  const ping = ring(1.3, 1.48, PAL.copper);

  const M = new THREE.Matrix4();
  const W = {};
  let fade = 0;
  let phase = 0;
  let clock = 0;
  let pts = null;
  const STEP = 0.75;
  const shown = [];
  const line = [];
  const RT = [];
  const BOWP = [0, 0];
  const LF = [];
  const LT = [];
  let gx = NaN;
  let gz = NaN;

  function follow(route, dt) {
    const L = LF;
    L.length = 1;
    L[0] = 0;
    for (let i = 1; i < route.length; i++) {
      L.push(L[i - 1] + Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]));
    }
    const total = L[L.length - 1];
    const m = Math.min(400, Math.max(1, Math.ceil(total / STEP)));
    const e = route[route.length - 1];
    const fresh = Math.hypot(e[0] - gx, e[1] - gz) > 2 || !shown.length;
    gx = e[0];
    gz = e[1];
    const k = fresh ? 1 : 1 - Math.exp(-9 * dt);
    let seg = Math.max(1, route.length - 1);
    for (let j = 0; j <= m; j++) {
      const u = Math.max(0, total - j * STEP);
      while (seg > 1 && L[seg - 1] > u) seg--;
      const a = route[seg - 1] || route[0];
      const b = route[seg] || route[0];
      const f = (u - L[seg - 1]) / (L[seg] - L[seg - 1] || 1);
      const x = a[0] + (b[0] - a[0]) * f;
      const z = a[1] + (b[1] - a[1]) * f;
      if (j >= shown.length) shown.push([x, z]);
      else {
        shown[j][0] += (x - shown[j][0]) * k;
        shown[j][1] += (z - shown[j][1]) * k;
      }
    }
    shown.length = m + 1;
    shown[0][0] = e[0];
    shown[0][1] = e[1];
    shown[m][0] = route[0][0];
    shown[m][1] = route[0][1];
    line.length = m + 1;
    for (let j = 0; j <= m; j++) line[j] = shown[m - j];
    return line;
  }

  return {
    tick(ap, s, t, amp, dt) {
      if (ap) {
        BOWP[0] = s.x;
        BOWP[1] = s.z;
        RT.length = 1;
        RT[0] = BOWP;
        for (let q = ap.k; q < ap.path.length; q++) RT.push(ap.path[q]);
        pts = follow(RT, dt);
      } else if (pts) {
        if (pts === line) {
          pts = line.map((q) => q.slice());
          shown.length = 0;
          line.length = 0;
          gx = NaN;
        }
        pts[0][0] = s.x;
        pts[0][1] = s.z;
      }
      fade = Math.min(1, Math.max(0, fade + (ap ? dt * 4 : -dt * 3)));
      group.visible = fade > 0.01 && !!pts && pts.length > 1;
      if (!group.visible) {
        if (fade <= 0.01) pts = null;
        return;
      }
      phase = (phase + dt * MARCH) % GAP;
      clock += dt;

      const L = LT;
      L.length = 1;
      L[0] = 0;
      for (let i = 1; i < pts.length; i++) {
        L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      }
      const total = L[L.length - 1];
      let n = 0;
      let seg = 1;
      for (let u = CLEAR + phase; u < total - 1.7 && n < MAX; u += GAP) {
        while (seg < pts.length - 1 && L[seg] < u) seg++;
        const a = pts[seg - 1];
        const b = pts[seg];
        const k = (u - L[seg - 1]) / (L[seg] - L[seg - 1] || 1);
        const x = a[0] + (b[0] - a[0]) * k;
        const z = a[1] + (b[1] - a[1]) * k;
        waveCPU(x, z, t, W);
        M.makeRotationY(Math.atan2(-(b[1] - a[1]), b[0] - a[0]));
        M.setPosition(x, W.h * amp * (calm ? calm(x, z) : 1) + 0.16, z);
        dashes.setMatrixAt(n++, M);
      }
      dashes.count = n;
      dashes.instanceMatrix.needsUpdate = true;
      dm.opacity = fade;

      const e = pts[pts.length - 1];
      const beat = 0.5 + 0.5 * Math.sin(clock * 4);
      halo.material.opacity = 0.7 * fade;
      mark.material.opacity = fade;
      const p = (clock % 1.3) / 1.3;
      ping.material.opacity = fade * (1 - p) * 0.9;
      for (const [m, sc] of [
        [halo, 1 + 0.06 * beat],
        [mark, 1 + 0.06 * beat],
        [ping, 1 + p * 1.6],
      ]) {
        const flat = m.userData.flat;
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = e[0] + flat[i * 3] * sc;
          const z = e[1] + flat[i * 3 + 2] * sc;
          waveCPU(x, z, t, W);
          pos.setXYZ(i, x, W.h * amp * (calm ? calm(x, z) : 1) + 0.14, z);
        }
        pos.needsUpdate = true;
      }
    },
  };
}
