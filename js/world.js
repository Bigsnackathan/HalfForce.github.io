/* The static world, kept two ways:
   - BOXES: axis-aligned boxes for the quick desktop walker (capsule vs boxes, steps, gravity).
   - SHAPES: every solid as an exact signed-distance shape (oriented boxes, cylinders, cones, a pyramid) plus the
     ground plane. Hands, head and body are spheres swept against these by sphere tracing, so contact is exact on
     faces, edges and corners alike, at any angle: that is what the Gorilla Tag movement climbs on. */
function makeWorld() {
  const V3 = THREE.Vector3;
  const BOXES = [], SHAPES = [];
  const tmp = new V3(), q = new V3();

  // ----- shapes: each has a world->local matrix, a local sdf, and a bounding sphere for culling
  function addShape(kind, m4, params, bound, mat) {
    const inv = new THREE.Matrix4().copy(m4).invert();
    const c = new V3().setFromMatrixPosition(m4);
    SHAPES.push({ kind, inv, p: params, c, r: bound, mat: mat || 'stone' });
  }
  const W = {
    BOXES, SHAPES,
    solid(x, y0, z, w, h, d, mat) {
      BOXES.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0, y1: y0 + h, mat: mat || 'stone' });
      addShape('box', new THREE.Matrix4().makeTranslation(x, y0 + h / 2, z), [w / 2, h / 2, d / 2], Math.hypot(w, h, d) / 2, mat);
    },
    // a box with any orientation, from a three.js matrix (scale ignored)
    solidM(w, h, d, m4, mat) {
      const p = new V3(), qq = new THREE.Quaternion(), s = new V3(); m4.decompose(p, qq, s);
      addShape('box', new THREE.Matrix4().compose(p, qq, new V3(1, 1, 1)), [w / 2, h / 2, d / 2], Math.hypot(w, h, d) / 2, mat);
    },
    // upright cylinder, base at y0
    cylinder(x, y0, z, r, h, mat) {
      BOXES.push({ x0: x - r * .85, x1: x + r * .85, z0: z - r * .85, z1: z + r * .85, y0, y1: y0 + h, mat: mat || 'stone' });
      addShape('cyl', new THREE.Matrix4().makeTranslation(x, y0 + h / 2, z), [r, h / 2], Math.hypot(r, h / 2), mat);
    },
    // upright cone (or frustum) from radius r0 at y0 to r1 at y0 + h
    cone(x, y0, z, r0, r1, h, mat) {
      addShape('cone', new THREE.Matrix4().makeTranslation(x, y0 + h / 2, z), [h / 2, r0, r1], Math.hypot(Math.max(r0, r1), h / 2), mat);
    },
    // square pyramid, base side b (axis-aligned) at y0, apex height h
    pyramid(x, y0, z, b, h, mat) {
      addShape('pyr', new THREE.Matrix4().makeTranslation(x, y0, z), [b, h], Math.hypot(b * .71, h), mat);
    },
  };

  // ----- signed distance functions (Inigo Quilez's formulas), all in the shape's local space
  function sdBox(p, e) {
    const qx = Math.abs(p.x) - e[0], qy = Math.abs(p.y) - e[1], qz = Math.abs(p.z) - e[2];
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0);
  }
  function sdCyl(p, r, h) {
    const dx = Math.hypot(p.x, p.z) - r, dy = Math.abs(p.y) - h;
    return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  }
  function sdCone(p, h, r1, r2) {   // y from -h (radius r1) to +h (radius r2)
    const qx = Math.hypot(p.x, p.z), qy = p.y;
    const k1x = r2, k1y = h, k2x = r2 - r1, k2y = 2 * h;
    const cax = qx - Math.min(qx, qy < 0 ? r1 : r2), cay = Math.abs(qy) - h;
    const t = THREE.MathUtils.clamp(((k1x - qx) * k2x + (k1y - qy) * k2y) / (k2x * k2x + k2y * k2y), 0, 1);
    const cbx = qx - k1x + k2x * t, cby = qy - k1y + k2y * t;
    const s = (cbx < 0 && cay < 0) ? -1 : 1;
    return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby));
  }
  function sdPyramid(px, py, pz, h) {   // unit base centred at the origin, apex at height h
    const m2 = h * h + .25;
    px = Math.abs(px); pz = Math.abs(pz);
    if (pz > px) { const t = px; px = pz; pz = t; }
    px -= .5; pz -= .5;
    const qx = pz, qy = h * py - .5 * px, qz = h * px + .5 * py;
    const s = Math.max(-qx, 0);
    const t = THREE.MathUtils.clamp((qy - .5 * pz) / (m2 + .25), 0, 1);
    const a = m2 * (qx + s) * (qx + s) + qy * qy;
    const b = m2 * (qx + .5 * t) * (qx + .5 * t) + (qy - m2 * t) * (qy - m2 * t);
    const d2 = Math.min(qy, -qx * m2 - qy * .5) > 0 ? 0 : Math.min(a, b);
    return Math.sqrt((d2 + qz * qz) / m2) * Math.sign(Math.max(qz, -py));
  }
  function sdShape(S, p) {
    q.copy(p).applyMatrix4(S.inv);
    switch (S.kind) {
      case 'box': return sdBox(q, S.p);
      case 'cyl': return sdCyl(q, S.p[0], S.p[1]);
      case 'cone': return sdCone(q, S.p[0], S.p[1], S.p[2]);
      case 'pyr': { const b = S.p[0]; return sdPyramid(q.x / b, q.y / b, q.z / b, S.p[1] / b) * b; }
    }
    return 1e9;
  }

  // the shapes near a swept sphere, gathered once per query
  const near = [];
  function gather(a, b, r) {
    near.length = 0;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mz = (a.z + b.z) / 2, half = a.distanceTo(b) / 2 + r + .02;
    for (const S of SHAPES) { const dx = S.c.x - mx, dy = S.c.y - my, dz = S.c.z - mz; if (dx * dx + dy * dy + dz * dz < (S.r + half) ** 2) near.push(S); }
  }
  let hitShape = null;
  function sdf(p) {
    let d = p.y; hitShape = null;           // the ground plane
    for (const S of near) { const v = sdShape(S, p); if (v < d) { d = v; hitShape = S; } }
    return d;
  }
  // world sdf at a point (all shapes), and its gradient: the contact normal
  W.distance = (p, r) => { gather(p, p, r || .5); return sdf(p); };
  // many points near p at once: f is given a way to ask how far any of them is from the nearest surface
  W.patch = (p, r, f) => { gather(p, p, r); f(sdf); };
  const gp = new V3();
  function normalAt(p, out) {
    const e = 1e-3;
    out.set(
      sdf(gp.set(p.x + e, p.y, p.z)) - sdf(gp.set(p.x - e, p.y, p.z)),
      sdf(gp.set(p.x, p.y + e, p.z)) - sdf(gp.set(p.x, p.y - e, p.z)),
      sdf(gp.set(p.x, p.y, p.z + e)) - sdf(gp.set(p.x, p.y, p.z - e)));
    if (out.lengthSq() < 1e-12) out.set(0, 1, 0);
    return out.normalize();
  }

  /* Sweep a sphere (radius r) from a along move. Returns null if it travels freely, otherwise
     { t (0..1 of move), pos (centre at contact), n (surface normal), mat }. Surfaces it is already touching
     only stop it if it moves into them. */
  const sp = new V3(), dir = new V3(), nn = new V3();
  const SKIN = 1e-3;
  W.sphereCast = (a, move, r) => {
    const L = move.length();
    gather(a, tmp.copy(a).add(move), r);
    if (L < 1e-7) return null;
    dir.copy(move).divideScalar(L);
    let t = 0;
    for (let i = 0; i < 96; i++) {
      sp.copy(a).addScaledVector(dir, t);
      const d = sdf(sp) - r;
      if (d < SKIN) {
        normalAt(sp, nn);
        if (nn.dot(dir) < -1e-4) {
          const mat = hitShape ? hitShape.mat : 'dirt';
          return { t: t / L, pos: sp.clone(), n: nn.clone(), mat };
        }
        t += SKIN * 2;        // grazing or leaving the surface: let it go
      } else t += d;
      if (t >= L) return null;
    }
    return null;
  };

  /* Move a sphere as far as it can along move, sliding along whatever it meets (slide 0 = stop dead, 1 = full slide).
     Returns { pos, hit: last contact or null, normals: [...] }. */
  const cs = new V3(), rem = new V3();
  W.slide = (a, move, r, slide, iters) => {
    cs.copy(a); rem.copy(move);
    const normals = []; let last = null;
    for (let k = 0; k < (iters || 4); k++) {
      if (rem.lengthSq() < 1e-12) break;
      const h = W.sphereCast(cs, rem, r);
      if (!h) { cs.add(rem); break; }
      cs.copy(h.pos).addScaledVector(h.n, SKIN * .5);
      last = h; normals.push(h.n);
      rem.multiplyScalar(1 - h.t);
      rem.addScaledVector(h.n, -rem.dot(h.n)).multiplyScalar(slide);   // what's left, along the surface
    }
    return { pos: cs.clone(), hit: last, normals };
  };
  // push a sphere out of anything it overlaps (after a teleport or a big head move)
  W.depenetrate = (p, r) => {
    gather(p, p, r);
    for (let i = 0; i < 6; i++) {
      const d = sdf(p) - r;
      if (d >= 0) return false;
      normalAt(p, nn); p.addScaledVector(nn, -d + SKIN);
    }
    return true;
  };

  // ----- the quick walker (desktop): capsule vs axis-aligned boxes
  const STEP = .42;
  W.groundAt = (x, z, y, r) => {
    let g = 0, mat = 'dirt';
    for (const b of BOXES) {
      if (x + r * .5 < b.x0 || x - r * .5 > b.x1 || z + r * .5 < b.z0 || z - r * .5 > b.z1) continue;
      if (b.y1 <= y + STEP && b.y1 > g) { g = b.y1; mat = b.mat; }
    }
    return { y: g, mat };
  };
  W.collide = (p, r, h) => {
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const b of BOXES) {
        if (b.y1 <= p.y + STEP || b.y0 >= p.y + h) continue;
        const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
        let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 < 1e-8) {
          const o = [[p.x - b.x0, -1, 0], [b.x1 - p.x, 1, 0], [p.z - b.z0, 0, -1], [b.z1 - p.z, 0, 1]].sort((a, c) => a[0] - c[0])[0];
          p.x += o[1] * (o[0] + r); p.z += o[2] * (o[0] + r);
        } else { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
        moved = true;
      }
      if (!moved) break;
    }
  };
  return W;
}
