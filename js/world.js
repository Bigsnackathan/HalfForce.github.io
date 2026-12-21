/* The static world the player walks in: every solid the map makes is kept as an axis-aligned box (oriented ones
   as their bounding box only when nearly level, otherwise ignored for walking). The player is a vertical capsule:
   pushed out of walls sideways, stepping up onto anything up to STEP high, falling under gravity otherwise. */
function makeWorld() {
  const BOXES = [];
  const W = {
    BOXES,
    solid(x, y0, z, w, h, d, mat) { BOXES.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0, y1: y0 + h, mat: mat || 'stone' }); },
    solidM() { /* sloped and turned pieces (braces, shores) don't block walking */ },
    cylinder(x, y0, z, r, h, mat) { W.solid(x, y0, z, r * 2, h, r * 2, mat); },
  };
  const STEP = .42;
  // highest surface under a circle at (x, z), at or below y + STEP
  W.groundAt = (x, z, y, r) => {
    let g = 0, mat = 'dirt';
    for (const b of BOXES) {
      if (x + r * .5 < b.x0 || x - r * .5 > b.x1 || z + r * .5 < b.z0 || z - r * .5 > b.z1) continue;
      if (b.y1 <= y + STEP && b.y1 > g) { g = b.y1; mat = b.mat; }
    }
    return { y: g, mat };
  };
  // push a capsule (feet at p, radius r, height h) out of every box it overlaps that is too tall to step on
  W.collide = (p, r, h) => {
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const b of BOXES) {
        if (b.y1 <= p.y + STEP || b.y0 >= p.y + h) continue;
        const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
        let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 < 1e-8) {   // centre inside the box: leave by the nearest face
          const o = [[p.x - b.x0, -1, 0], [b.x1 - p.x, 1, 0], [p.z - b.z0, 0, -1], [b.z1 - p.z, 0, 1]].sort((a, c) => a[0] - c[0])[0];
          p.x += o[1] * (o[0] + r); p.z += o[2] * (o[0] + r);
        } else { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
        moved = true;
      }
      if (!moved) break;
    }
  };
  // a ray against the boxes (for teleport aiming): returns the nearest hit or null
  W.ray = (o, dir, max) => {
    let best = null;
    const test = (t, n, b) => { if (t > 0 && t < max && (!best || t < best.t)) best = { t, n, b }; };
    if (dir.y < -1e-4) test(-o.y / dir.y, 'up', null);
    for (const b of BOXES) {
      let t0 = 0, t1 = max, nrm = null;
      for (const [a, lo, hi] of [['x', b.x0, b.x1], ['y', b.y0, b.y1], ['z', b.z0, b.z1]]) {
        if (Math.abs(dir[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) { t0 = 1; t1 = 0; break; } continue; }
        let ta = (lo - o[a]) / dir[a], tb = (hi - o[a]) / dir[a], face = dir[a] > 0 ? 'lo' : 'hi';
        if (ta > tb) [ta, tb] = [tb, ta];
        if (ta > t0) { t0 = ta; nrm = a === 'y' ? (face === 'hi' ? 'up' : 'down') : 'side'; }
        if (tb < t1) t1 = tb;
        if (t0 > t1) break;
      }
      if (t0 <= t1 && t0 > 0) test(t0, nrm, b);
    }
    if (best) best.p = o.clone().addScaledVector(dir, best.t);
    return best;
  };
  return W;
}
