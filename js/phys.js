/* Rigid-body physics for things you can hit and pick up (cannon.js 0.6.2): the training dummy, the cut-off pieces and
   the sword. The static yard is built from the same shapes the walking collision uses (world.js), so every wall,
   fence rail, brace and barrel blocks bodies exactly where it blocks you. Groups: 1 static, 2 dummy, 4 sword, 8 hands. */
function makePhys(world) {
  const C = CANNON, V3 = THREE.Vector3;
  const W = new C.World();
  W.gravity.set(0, -9.81, 0);
  W.broadphase = new C.SAPBroadphase(W);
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
  const api = { h: 1 / 90 };
  function step(dt) {
    dt = Math.min(dt, 1 / 30);
    const n = Math.max(1, Math.ceil(dt * 90 - 1e-6)), h = dt / n;
    api.h = h;
    for (let i = 0; i < n; i++) { for (const f of before) f(h); W.internalStep(h); W.time += h; for (const f of after) f(h); }
    return n;
  }
  const toV = v => new V3(v.x, v.y, v.z), toQ = qq => new THREE.Quaternion(qq.x, qq.y, qq.z, qq.w);
  return Object.assign(api, { W, G, ALL, step, before, after, get STEP() { return api.h; }, toV, toQ });
}
