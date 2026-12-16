export function makeNav(sample, cx, cz, half) {
  const cs = 2.5;
  const n = Math.ceil((half * 2) / cs);
  const x0 = cx - half;
  const z0 = cz - half;
  const RING = Array.from({ length: 8 }, (_, a) => [Math.cos((a * Math.PI) / 4) * 1.7, Math.sin((a * Math.PI) / 4) * 1.7]);

  function floats(x, z) {
    if (sample(x, z) >= -0.9) return false;
    for (let a = 0; a < 8; a++) if (sample(x + RING[a][0], z + RING[a][1]) > -0.5) return false;
    return true;
  }

  const free = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    const z = z0 + (j + 0.5) * cs;
    for (let i = 0; i < n; i++) {
      free[j * n + i] = floats(x0 + (i + 0.5) * cs, z) ? 1 : 0;
    }
  }

  const cl = (v) => Math.max(0, Math.min(n - 1, v));
  const cellOf = (x, z) => cl(Math.floor((z - z0) / cs)) * n + cl(Math.floor((x - x0) / cs));
  const centre = (id) => [x0 + ((id % n) + 0.5) * cs, z0 + (((id / n) | 0) + 0.5) * cs];

  function nearestFree(id) {
    if (free[id]) return id;
    const i = id % n;
    const j = (id / n) | 0;
    for (let r = 1; r < 14; r++) {
      let best = -1;
      let bd = 1e9;
      for (let dj = -r; dj <= r; dj++) {
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
          const a = i + di;
          const b = j + dj;
          if (a < 0 || b < 0 || a >= n || b >= n || !free[b * n + a]) continue;
          const d = di * di + dj * dj;
          if (d < bd) {
            bd = d;
            best = b * n + a;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  function clear(a, b) {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const L = Math.hypot(dx, dz);
    const m = Math.ceil(L / 0.5);
    if (L < 1e-6) return true;
    const px = -dz / L;
    const pz = dx / L;
    for (let k = 1; k <= m; k++) {
      const x = a[0] + (dx * k) / m;
      const z = a[1] + (dz * k) / m;
      if (sample(x, z) > -0.7 || sample(x + px, z + pz) > -0.5 || sample(x - px, z - pz) > -0.5) return false;
    }
    return true;
  }

  function snap(x, z) {
    if (floats(x, z)) return [x, z];
    for (let r = 0.5; r <= 24; r += 0.5) {
      const m = Math.max(12, Math.round((r * Math.PI * 2) / 0.6));
      let best = null;
      let bd = 1e9;
      for (let a = 0; a < m; a++) {
        const t = (a / m) * Math.PI * 2;
        const px = x + Math.cos(t) * r;
        const pz = z + Math.sin(t) * r;
        if (!floats(px, pz)) continue;
        const d = (px - x) ** 2 + (pz - z) ** 2;
        if (d < bd) {
          bd = d;
          best = [px, pz];
        }
      }
      if (best) return best;
    }
    return [x, z];
  }

  function route(sx, sz, tx, tz) {
    const A = snap(sx, sz);
    const B = snap(tx, tz);
    if (clear(A, B)) return [A, B];
    const s = nearestFree(cellOf(A[0], A[1]));
    const t = nearestFree(cellOf(B[0], B[1]));
    if (s < 0 || t < 0) return [A, B];
    const N = n * n;
    const g = new Float32Array(N).fill(1e9);
    const prev = new Int32Array(N).fill(-1);
    const open = new Set([s]);
    const closed = new Uint8Array(N);
    const ti = t % n;
    const tj = (t / n) | 0;
    g[s] = 0;
    while (open.size) {
      let c = -1;
      let best = 1e9;
      for (const id of open) {
        const f = g[id] + Math.hypot((id % n) - ti, ((id / n) | 0) - tj);
        if (f < best) {
          best = f;
          c = id;
        }
      }
      if (c === t) break;
      open.delete(c);
      closed[c] = 1;
      const ci = c % n;
      const cj = (c / n) | 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const a = ci + di;
          const b = cj + dj;
          if (a < 0 || b < 0 || a >= n || b >= n) continue;
          const id = b * n + a;
          if (!free[id] || closed[id]) continue;
          if (di && dj && (!free[cj * n + a] || !free[b * n + ci])) continue;
          const ng = g[c] + (di && dj ? 1.414 : 1);
          if (ng < g[id]) {
            g[id] = ng;
            prev[id] = c;
            open.add(id);
          }
        }
      }
    }
    if (prev[t] < 0 && s !== t) return [A, B];
    const raw = [];
    for (let c = t; c >= 0; c = prev[c]) raw.push(centre(c));
    raw.reverse();
    raw[0] = A;
    raw[raw.length - 1] = B;
    const out = [raw[0]];
    for (let i = 0; i < raw.length - 1; ) {
      let j = raw.length - 1;
      while (j > i + 1 && !clear(raw[i], raw[j])) j--;
      out.push(raw[j]);
      i = j;
    }
    return out;
  }

  return { route, floats, snap };
}
