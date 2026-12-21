/* ProceduralParticleSystem
   Every droplet and speck is simulated: velocity, gravity, quadratic air drag (small drops slow sooner), flutter for
   fibres, and collision with the yard (exact signed-distance shapes, swept so fast drops can't tunnel) and with moving
   surfaces (the dummy's pieces, the sword, your own body): those are hit-tested against their meshes, so a drop
   lands where the surface really is and leaves its mark in that surface's frame.
   Each burst is drawn from distributions (count, size power law, speed, cone), so no two hits look alike.
   Drawing: three instanced meshes (lit drops and specks, glowing sparks) = three draw calls however many particles;
   the drops are small, opaque and stretched along their velocity, so there is no blending and almost no overdraw.
   Particles come from a fixed pool; nothing is allocated per frame. */
FX.PTYPES = {
  // g: gravity scale · cd: drag (×1/r) · life [s] · land: what happens on a surface · mesh: lit or glow
  blood: { g: 1, cd: .00055, life: [3, 5], land: 'mark', mesh: 0, stretch: .055, bounce: 0 },
  gib: { g: 1, cd: .0003, life: [12, 20], land: 'rest', mesh: 0, stretch: 0, bounce: 0, wetMark: 1 },
  fluff: { g: .2, cd: .012, life: [6, 11], land: 'rest', mesh: 0, stretch: 0, bounce: 0, flutter: 2.2 },
  dust: { g: .08, cd: .02, life: [.5, 1.3], land: 'die', mesh: 0, stretch: 0, bounce: 0, flutter: .6, shrink: 1 },
  grit: { g: 1, cd: .0004, life: [1, 2], land: 'bounce', mesh: 0, stretch: 0, bounce: .35 },
  splinter: { g: 1, cd: .002, life: [1.5, 3], land: 'bounce', mesh: 0, stretch: 2.5, bounce: .25, fixedStretch: 1 },
  spark: { g: .8, cd: .0002, life: [.2, .55], land: 'bounce', mesh: 1, stretch: 1.2, bounce: .4, glow: 1, keepWidth: 1, maxStretch: 9 },
};

FX.ProceduralParticleSystem = class {
  constructor(scene, world, pools, Q) {
    this.world = world; this.Q = Q; this.movers = []; this.onLand = null; this.onMover = null; this.camPos = new THREE.Vector3();
    const cap = FX.QUALITY.desktop.particles;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const lit = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: .18, metalness: 0, envMapIntensity: 1 }), cap);
    const glow = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false }), 160);
    this.meshes = [lit, glow];
    for (const m of this.meshes) {
      m.setColorAt(0, new THREE.Color()); m.instanceColor.setUsage(THREE.DynamicDrawUsage);   // (sized by count: before count is zeroed)
      m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
    }
    this.pool = pools.create('particles', cap, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), col: new THREE.Color(), r: 0, r0: 0, age: 0, life: 1, T: null, safe: 0, rest: false, bounces: 0, sec: false, spin: new THREE.Quaternion(), _i: -1 }));
    this.ray = new THREE.Raycaster(); this.ray.layers.enableAll();
    this.tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), d: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), c: new THREE.Color() };
    this.raysLeft = 0;
  }
  setQuality(Q) { this.Q = Q; this.pool.setLimit(Q.particles); }
  // how much of a burst to make: the quality budget, and fewer far from the eye (LOD)
  lod(pos) { const d = pos.distanceTo(this.camPos); return this.Q.spawn * THREE.MathUtils.clamp(1.25 - d / 9, .25, 1); }
  /* A burst. o: { count, dir, spread (rad), speed: [a, b], size: [a, b] (radius, m), inherit: base velocity,
     colors: [THREE.Color, THREE.Color] (each particle a random mix), jitter (m, start offset), sec (secondary) } */
  spawn(type, pos, o) {
    const T = FX.PTYPES[type], n = Math.max(o.min || 0, Math.round(o.count * (o.noLod ? this.Q.spawn : this.lod(pos))));
    const d = this.tmp.d;
    for (let i = 0; i < n; i++) {
      const P = this.pool.acquire(); if (!P) return i;
      P.T = T; P.type = type; P.age = 0; P.life = FX.rand(T.life[0], T.life[1]); P.rest = false; P.bounces = 0; P.sec = !!o.sec; P.safe = 0;
      P.r = P.r0 = FX.randPow(o.size[0], o.size[1], o.sizeK || 2.2);
      P.p.copy(pos); if (o.jitter) P.p.x += FX.rand(-1, 1) * o.jitter, P.p.y += FX.rand(-1, 1) * o.jitter, P.p.z += FX.rand(-1, 1) * o.jitter;
      FX.cone(o.dir, o.spread, d);
      // the biggest drops are slowest: they come from the body of the spray, the fine mist from its edge
      const sizeT = (P.r - o.size[0]) / Math.max(1e-6, o.size[1] - o.size[0]);
      P.v.copy(d).multiplyScalar(FX.rand(o.speed[0], o.speed[1]) * (1.15 - .4 * sizeT));
      if (o.inherit) P.v.add(o.inherit);
      P.col.copy(o.colors[0]).lerp(o.colors[1], Math.random());
      if (T.fixedStretch) P.spin.setFromUnitVectors(this.tmp.up, FX.cone(this.tmp.up, Math.PI, this.tmp.a));
    }
    return n;
  }
  update(dt) {
    const live = this.pool.live, W = this.world, t = this.tmp;
    this.raysLeft = this.Q.rays;
    // the movers' frames for this frame
    for (const m of this.movers) { m.obj.updateMatrixWorld(); m.inv.copy(m.obj.matrixWorld).invert(); m.box.getCenter(m.c).applyMatrix4(m.obj.matrixWorld); }
    for (let i = live.length - 1; i >= 0; i--) {
      const P = live[i], T = P.T;
      P.age += dt;
      if (P.age > P.life) { this.pool.release(P); continue; }
      if (P.rest) continue;
      // forces
      P.v.y -= 9.81 * T.g * dt;
      const sp = P.v.length(); if (sp > 0) P.v.multiplyScalar(1 / (1 + T.cd / P.r * sp * dt));
      if (T.flutter) { P.v.x += FX.rand(-1, 1) * T.flutter * dt * 3; P.v.z += FX.rand(-1, 1) * T.flutter * dt * 3; P.v.y += FX.rand(-.5, 1) * T.flutter * dt; }
      if (T.shrink) P.r = P.r0 * (1 - P.age / P.life * .7);
      const move = t.a.copy(P.v).multiplyScalar(dt), L = move.length();
      // moving surfaces first (near the eye only: LOD)
      if (this.movers.length && P.p.distanceToSquared(this.camPos) < this.Q.moverDist * this.Q.moverDist && this.hitMovers(P, move, L)) continue;
      // the yard: free flight while the last measured clearance lasts, otherwise a swept test
      if (L < P.safe - P.r) { P.safe -= L; P.p.add(move); continue; }
      const h = W.sphereCast(P.p, move, P.r);
      if (!h) { P.p.add(move); P.safe = Math.min(.45, W.distance(P.p, .5)); continue; }
      P.p.copy(h.pos);
      this.land(P, h);
    }
    this.draw();
  }
  // a particle meeting the yard
  land(P, h) {
    const T = P.T, vn = -P.v.dot(h.n);
    if (this.onLand) this.onLand(P, h, vn);
    if (T.land === 'rest') { P.rest = true; P.p.addScaledVector(h.n, P.r * .5); P.v.set(0, 0, 0); return; }
    if (T.land === 'bounce' && P.bounces < 2 && vn > .4) {
      P.bounces++; P.v.addScaledVector(h.n, vn * (1 + T.bounce)); P.v.multiplyScalar(.55 + Math.random() * .2); P.p.addScaledVector(h.n, .002); P.safe = 0; return;
    }
    this.pool.release(P);
  }
  // swept test against the moving surfaces; true if the particle was used up
  hitMovers(P, move, L) {
    const t = this.tmp;
    for (const m of this.movers) {
      const R = m.R + P.r + L;
      if (P.p.distanceToSquared(m.c) > R * R) continue;
      // inside the part's box (in its own frame, a little grown) at the end of this step?
      t.b.copy(P.p).add(move).applyMatrix4(m.inv);
      const bx = m.box, g = P.r + .01;
      if (t.b.x < bx.min.x - g || t.b.x > bx.max.x + g || t.b.y < bx.min.y - g || t.b.y > bx.max.y + g || t.b.z < bx.min.z - g || t.b.z > bx.max.z + g) continue;
      if (this.raysLeft <= 0) return false;   // out of precise tests this frame: try again next frame
      this.raysLeft--;
      // find the real surface: along the drop's path, from a little behind it
      const dir = t.d.copy(move).divideScalar(L || 1);
      if (L < 1e-5) dir.set(0, -1, 0);
      this.ray.set(t.b.copy(P.p).addScaledVector(dir, -.04), dir); this.ray.near = 0; this.ray.far = L + .08 + P.r;
      const hit = this.ray.intersectObjects(m.meshes, false)[0];
      if (!hit) continue;
      const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : dir.clone().negate();
      if (this.onMover) this.onMover(P, m, hit.point, n, hit.object);
      if (P.T.land === 'bounce' && P.bounces < 2) { const vn = -P.v.dot(n); if (vn > 0) { P.bounces++; P.v.addScaledVector(n, vn * (1 + P.T.bounce)).multiplyScalar(.6); P.p.copy(hit.point).addScaledVector(n, .003); return true; } }
      this.pool.release(P);
      return true;
    }
    return false;
  }
  draw() {
    const t = this.tmp, k = [0, 0];
    for (const P of this.pool.live) {
      const T = P.T, mi = T.mesh, mesh = this.meshes[mi]; if (k[mi] >= mesh.instanceMatrix.count) continue;
      const sp = P.v.length();
      let s = 1;
      if (T.fixedStretch) { t.q.copy(P.spin); s = 1 + T.stretch; }
      else if (T.stretch && sp > .3 && !P.rest) { t.q.setFromUnitVectors(t.up, t.d.copy(P.v).divideScalar(sp)); s = 1 + Math.min(T.maxStretch || 3, sp * T.stretch / Math.max(P.r * 400, .4)); }
      else t.q.identity();
      // a drop stretched along its path keeps its volume
      const w = T.keepWidth ? P.r : P.r / Math.sqrt(s);
      t.m.compose(P.p, t.q, t.s.set(w, P.r * s, w));
      mesh.setMatrixAt(k[mi], t.m);
      if (T.glow) { const f = 1 - P.age / P.life; t.c.copy(P.col).multiplyScalar(.4 + 2.6 * f * f); mesh.setColorAt(k[mi], t.c); }
      else if (P.type === 'blood' && P.rest) mesh.setColorAt(k[mi], t.c.copy(P.col).multiplyScalar(.5));
      else mesh.setColorAt(k[mi], P.col);
      k[mi]++;
    }
    this.meshes.forEach((m, i) => { m.count = k[i]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  }
  clear() { this.pool.clear(); this.draw(); }
};
