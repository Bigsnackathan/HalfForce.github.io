/* Rigid-body physics for things you can hit and pick up (cannon.js 0.6.2): the training dummy, the cut-off pieces and
   the sword. The static yard is built from the same shapes the walking collision uses (world.js), so every wall,
   fence rail, brace and barrel blocks bodies exactly where it blocks you. Groups: 1 static, 2 dummy, 4 sword, 8 hands. */
function makePhys(world) {
  const C = CANNON, V3 = THREE.Vector3;
  const W = new C.World();
  W.gravity.set(0, -9.81, 0);
  W.broadphase = new C.SAPBroadphase(W); W.broadphase.useBoundingBoxes = true;   // (by box, not by ball: a long wall is not near everything)
  W.allowSleep = true;
  W.solver.iterations = 12;
  W.defaultContactMaterial.friction = .5; W.defaultContactMaterial.restitution = .05;
  W.defaultContactMaterial.contactEquationStiffness = 1e7; W.defaultContactMaterial.contactEquationRelaxation = 3;
  const G = { STATIC: 1, DUMMY: 2, SWORD: 4, HAND: 8, PIECE: 16 };
  const ALL = 31;

  // ground and static yard
  const ground = new C.Body({ mass: 0, collisionFilterGroup: G.STATIC, collisionFilterMask: ALL });
  ground.addShape(new C.Plane()); ground.quaternion.setFromAxisAngle(new C.Vec3(1, 0, 0), -Math.PI / 2);
  ground.fx = { kind: 'static', mat: 'dirt' };
  W.addBody(ground);
  const p = new V3(), q = new THREE.Quaternion(), s = new V3(), m = new THREE.Matrix4();
  for (const S of world.SHAPES) {
    if (S.c.y > 9 || Math.abs(S.c.x) > 22 || Math.abs(S.c.z) > 22) continue;   // only what bodies can reach
    m.copy(S.inv).invert(); m.decompose(p, q, s);
    const b = new C.Body({ mass: 0, collisionFilterGroup: G.STATIC, collisionFilterMask: ALL });
    if (S.kind === 'box') b.addShape(new C.Box(new C.Vec3(S.p[0], S.p[1], S.p[2])));
    else if (S.kind === 'cyl') { const cy = new C.Cylinder(S.p[0], S.p[0], S.p[1] * 2, 12); const qq = new C.Quaternion(); qq.setFromAxisAngle(new C.Vec3(1, 0, 0), -Math.PI / 2); b.addShape(cy, new C.Vec3(), qq); }
    else continue;
    b.position.set(p.x, p.y, p.z); b.quaternion.set(q.x, q.y, q.z, q.w);
    b.fx = { kind: 'static', mat: S.mat || 'stone' };   // what the effects see when something hits it
    W.addBody(b);
  }
  /* Step in equal slices of at most 1/90 s that add up exactly to the frame time: no accumulator left over, so what
     you see each frame is exactly where the bodies are (no jitter when 60/72/90 Hz frames meet a fixed step).
     Callbacks in `before` run before every slice (the sword's drive); `after` after every slice (impact detection). */
  const before = [], after = [];
  const api = { h: 1 / 90, boost: false };
  function step(dt) {
    dt = Math.min(dt, 1 / 30);
    const n = Math.max(1, Math.ceil(dt * (api.boost ? 180 : 90) - 1e-6)), h = dt / n;
    api.h = h;
    for (let i = 0; i < n; i++) { for (const f of before) f(h); W.internalStep(h); W.time += h; for (const f of after) f(h); }
    return n;
  }
  /* Collision shapes that fit: a part is filled with a chain of balls along its length, each as wide as the part is
     there (measured from the model itself), so a forearm is round and tapers, a torso rolls over its shoulder and
     nothing hangs in the air on the corner of an invisible box. A thin slab (a slice) stays a box, to lie flat.
     Returns [{ r, c }] or null for a box. key: whole parts are the same on every monkey, so they are measured once. */
  const fits = {};
  function fit(obj, box, key) {
    if (key && fits[key]) return fits[key];
    const s = box.getSize(new V3()), ax = ['x', 'y', 'z'].sort((a, b) => s[b] - s[a]), [A, B, D] = ax;
    if (s[D] < s[B] * .55 || s[A] < .03) return null;
    const pts = [], inv = new THREE.Matrix4().copy(obj.matrixWorld).invert(), m = new THREE.Matrix4(), meshes = [];
    let total = 0; obj.updateMatrixWorld(true); obj.traverse(o => { if (o.isMesh && o.geometry.attributes.position) { meshes.push(o); total += o.geometry.attributes.position.count; } });
    const every = Math.max(1, Math.floor(total / 2500));
    for (const o of meshes) { const P = o.geometry.attributes.position; m.copy(inv).multiply(o.matrixWorld); for (let i = 0; i < P.count; i += every) pts.push(new V3().fromBufferAttribute(P, i).applyMatrix4(m)); }
    const n = Math.max(1, Math.min(4, Math.round(s[A] / s[D] * 1.25))), h = s[A] / n, out = [];
    for (let i = 0; i < n; i++) {
      const mid = box.min[A] + (i + .5) * h; let b0 = 1e9, b1 = -1e9, d0 = 1e9, d1 = -1e9, k = 0;
      for (const p of pts) if (Math.abs(p[A] - mid) < h * .55) { k++; b0 = Math.min(b0, p[B]); b1 = Math.max(b1, p[B]); d0 = Math.min(d0, p[D]); d1 = Math.max(d1, p[D]); }
      if (k < 8) continue;
      const hb = (b1 - b0) / 2, hd = (d1 - d0) / 2, r = Math.max(.012, Math.min(hb, hd)), wide = Math.max(hb, hd) - r, W = hb >= hd ? B : D, q = Math.min(2, 1 + Math.round(wide / r * .9));
      const a = s[A] > 2 * r ? Math.max(box.min[A] + r, Math.min(box.max[A] - r, mid)) : mid;
      for (let j = 0; j < q; j++) { const c = new V3(); c[A] = a; c[B] = (b0 + b1) / 2; c[D] = (d0 + d1) / 2; if (q > 1) c[W] += (j / (q - 1) * 2 - 1) * wide; out.push({ r, c }); }
    }
    const res = out.length ? out : null; if (key) fits[key] = res; return res;
  }
  // give a body the shape that fits its model
  function shape(body, obj, box, key) {
    const f = fit(obj, box, key), s = box.getSize(new V3()), c = box.getCenter(new V3());
    if (f) for (const b of f) body.addShape(new C.Sphere(b.r), new C.Vec3(b.c.x, b.c.y, b.c.z));
    else body.addShape(new C.Box(new C.Vec3(Math.max(.008, s.x / 2), Math.max(.008, s.y / 2), Math.max(.008, s.z / 2))), new C.Vec3(c.x, c.y, c.z));
  }
  /* Joint limits (cannon has none that hold up in a ragdoll). Each limited joint is a cone: b, a direction fixed in the
     child, may lean at most `max` from a, a direction fixed in the parent. Past that the two bodies are turned back,
     each by its share of the other's mass, and the joint always rubs a little, so limbs settle instead of whirling. */
  const limits = new Set(), va = new V3(), vb = new V3(), vn = new V3(), qa = new THREE.Quaternion();
  before.push(h => {
    for (const j of limits) {
      const A = j.A, B = j.B; if (A.sleepState === 2 && B.sleepState === 2) continue;
      const wa = A.angularVelocity, wb = B.angularVelocity, sb = A.mass / (A.mass + B.mass), sa = 1 - sb, f = Math.min(1, j.rub * h);
      const dx = (wb.x - wa.x) * f, dy = (wb.y - wa.y) * f, dz = (wb.z - wa.z) * f;
      wb.x -= dx * sb; wb.y -= dy * sb; wb.z -= dz * sb; wa.x += dx * sa; wa.y += dy * sa; wa.z += dz * sa;
      va.copy(j.a).applyQuaternion(qa.set(A.quaternion.x, A.quaternion.y, A.quaternion.z, A.quaternion.w)); vb.copy(j.b).applyQuaternion(qa.set(B.quaternion.x, B.quaternion.y, B.quaternion.z, B.quaternion.w));
      const over = Math.acos(Math.max(-1, Math.min(1, va.dot(vb)))) - j.max; if (over <= 0) continue;
      vn.crossVectors(vb, va); if (vn.lengthSq() < 1e-8) continue; vn.normalize();
      const rel = (wb.x - wa.x) * vn.x + (wb.y - wa.y) * vn.y + (wb.z - wa.z) * vn.z, dv = Math.min(12, over * 28) - rel; if (dv <= 0) continue;
      wb.x += vn.x * dv * sb; wb.y += vn.y * dv * sb; wb.z += vn.z * dv * sb; wa.x -= vn.x * dv * sa; wa.y -= vn.y * dv * sa; wa.z -= vn.z * dv * sa;
    }
  });
  const toV = v => new V3(v.x, v.y, v.z), toQ = qq => new THREE.Quaternion(qq.x, qq.y, qq.z, qq.w);
  return Object.assign(api, { W, G, ALL, shape, fit, limits, step, before, after, get STEP() { return api.h; }, toV, toQ });
}
