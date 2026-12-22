/* CharacterEffectController: the marks on characters and what they hold.
   Every part of the training dummy and of your own body, and the sword, has a SurfaceEffectController; marks are
   kept in the part's own frame, so they follow the procedural stance, your tracked hands, the walk cycle and the
   ragdoll without any per-frame work beyond one matrix per part. It also builds the list of moving surfaces the
   particles collide with (with their real meshes for precise hits).

   RagdollEffectIntegration: what happens when the dummy is cut. Both new pieces inherit the parent's marks (the
   stains are in the shared part frame, so each half keeps exactly the part of a mark that is on it), the cut faces
   get bleeding emitters that ride on the pieces as they tumble (emission point and direction transformed from the
   piece's frame every frame, the drops inherit the piece's velocity at that point), and blood runs from the cut
   face down whichever way is down right now. When pieces are removed (piece budget, reset) their controllers and
   emitters are released and their material clones freed. */
FX.CharacterEffectController = class {
  constructor(dms, clothing, Q) {
    this.dms = dms; this.clothing = clothing; this.Q = Q;
    this.ctrls = new Map();   // group → SurfaceEffectController
    this.tmpV = new THREE.Vector3(); this.tmpW = new THREE.Vector3();
  }
  attach(group, info) {
    let c = this.ctrls.get(group);
    if (!c) { c = new FX.SurfaceEffectController(group, this.dms, this.clothing, this.Q, info); this.ctrls.set(group, c); }
    return c;
  }
  attachMonkey(mk, tag) { for (const k in mk.P) this.attach(mk.P[k], { tag, name: k }); }
  get(group) { return this.ctrls.get(group); }
  // a new group made from an old one (a cut): its own controller, starting with a copy of the old one's marks
  fork(from, group, info) {
    const old = this.ctrls.get(from);
    const c = new FX.SurfaceEffectController(group, this.dms, this.clothing, this.Q, info || (old && old.info));
    if (old) c.copyFrom(old);
    this.ctrls.set(group, c); return c;
  }
  // world-space mark → the part's frame
  mark(group, point, worldDir, r, kind, strength, spatter, mesh) {
    const c = this.ctrls.get(group); if (!c) return null;
    const lp = c.toLocal(point, this.tmpV);
    let ld = null;
    if (worldDir) { ld = this.tmpW.copy(worldDir).transformDirection(c.U.uFxInv.value).multiplyScalar(worldDir.length()); }
    const surf = mesh ? this.clothing.surfOf(this.dms.origOf(mesh.material)) : undefined;
    return c.add(lp, ld, r, kind, strength, spatter, surf);
  }
  wetAt(group, point) { const c = this.ctrls.get(group); return c ? c.wetAt(c.toLocal(point, this.tmpV)) : 0; }
  clear(tag) { for (const c of this.ctrls.values()) if (!tag || c.info.tag === tag) c.clear(); }
  setQuality(Q) { this.Q = Q; for (const c of this.ctrls.values()) { c.Q = Q; c.setCap(); } }
  // once a frame: frames up to date; forget groups that left the scene
  update() {
    for (const [g, c] of this.ctrls) {
      if (!g.parent) { c.dispose(false); this.ctrls.delete(g); continue; }
      c.update();
    }
  }
  // the moving surfaces particles can hit
  movers(list, cache) {
    list.length = 0;
    for (const [g, c] of this.ctrls) {
      if (!g.visible || c.info.noHit) continue;
      let m = cache.get(g);
      if (!m) {
        const box = g.userData.box || SLICER.localBox(g), s = new THREE.Vector3(); box.getSize(s);
        m = { obj: g, ctrl: c, meshes: c.meshes, inv: new THREE.Matrix4(), box, c: new THREE.Vector3(), R: s.length() / 2 + .02 };
        cache.set(g, m);
      }
      m.meshes = c.meshes;
      list.push(m);
    }
    for (const g of cache.keys()) if (!this.ctrls.has(g)) cache.delete(g);
    return list;
  }
};

FX.RagdollEffectIntegration = class {
  constructor(character, particles, pools, Q, palette) {
    this.ch = character; this.ps = particles; this.Q = Q; this.pal = palette;
    this.pool = pools.create('emitters', FX.QUALITY.desktop.emitters, () => ({ obj: null, body: null, lp: new THREE.Vector3(), ln: new THREE.Vector3(), rate0: 0, tau: 1, age: 0, life: 0, acc: 0, phase: 0, run: 0, _i: -1 }));
    this.t = { p: new THREE.Vector3(), n: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), down: new THREE.Vector3() };
  }
  setQuality(Q) { this.Q = Q; this.pool.setLimit(Q.emitters); }
  // a cut: carry the marks over to both halves, and let the cut faces bleed
  onCut(ev) {
    ev.objs.forEach((obj, k) => {
      if (!obj) return;
      this.ch.fork(ev.from, obj);
      // the cut face on this piece: its centre and outward normal, in the piece's frame
      let cap = null, area = 0;
      obj.traverse(o => { if (o.isMesh && o.userData.cap) { const g = o.geometry; g.computeBoundingBox(); const s = new THREE.Vector3(); g.boundingBox.getSize(s); const a = s.x * s.y + s.y * s.z + s.z * s.x; if (a > area) { area = a; cap = o; } } });
      if (!cap) return;
      const g = cap.geometry, c = new THREE.Vector3(), nrm = new THREE.Vector3(), N = g.attributes.normal;
      g.boundingBox.getCenter(c);
      for (let i = 0; i < N.count; i++) nrm.x += N.getX(i), nrm.y += N.getY(i), nrm.z += N.getZ(i);
      if (nrm.lengthSq() < 1e-9) return;
      nrm.normalize();
      const size = Math.sqrt(area / 3);
      // the fresh face is wet with blood, pooling unevenly over it
      const cc = this.ch.get(obj);
      if (cc) for (let k = 0; k < 2; k++) cc.add(c.clone().addScaledVector(new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5), size * .5), null, size * FX.rand(.45, .8), 0, FX.rand(.4, .6), .8, 7);
      const E = this.pool.acquire(true); if (!E) return;
      E.obj = obj; E.body = ev.bodies ? ev.bodies[k] : null; E.lp.copy(c); E.ln.copy(nrm); E.size = size;
      E.age = 0; E.life = FX.rand(3, 6) * Math.min(1.4, .6 + size * 6); E.tau = FX.rand(.6, 1.4); E.rate0 = FX.rand(90, 170) * Math.min(1.5, .5 + size * 8); E.acc = 0; E.phase = Math.random() * 6; E.run = FX.rand(.05, .25);
    });
  }
  /* A bleeding point on a part (a gash, a stab wound): world point and outward direction now, kept in the part's frame
     so it rides with it. One emitter per wound: a second call close by makes it bleed harder and longer. */
  bleed(obj, point, out, size, rate, life, body) {
    obj.updateMatrixWorld();
    const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
    const lp = point.clone().applyMatrix4(inv), ln = out.clone().transformDirection(inv);
    for (const E of this.pool.live) if (E.obj === obj && E.lp.distanceTo(lp) < .04) {
      E.rate0 = Math.max(E.rate0 * Math.exp(-E.age / E.tau), rate); E.life = Math.max(E.life - E.age, life); E.age = 0; E.lp.lerp(lp, .5); E.size = Math.max(E.size, size); return E;
    }
    const E = this.pool.acquire(true); if (!E) return null;
    E.obj = obj; E.body = body || null; E.lp.copy(lp); E.ln.copy(ln); E.size = size;
    E.age = 0; E.life = life; E.tau = life * .45; E.rate0 = rate; E.acc = 0; E.phase = Math.random() * 6; E.run = FX.rand(.05, .2);
    return E;
  }
  update(dt) {
    const t = this.t, live = this.pool.live;
    for (let i = live.length - 1; i >= 0; i--) {
      const E = live[i];
      E.age += dt;
      if (!E.obj.parent || E.age > E.life) { this.pool.release(E); continue; }
      E.obj.updateMatrixWorld();
      t.p.copy(E.lp).applyMatrix4(E.obj.matrixWorld);
      t.n.copy(E.ln).transformDirection(E.obj.matrixWorld);
      // the piece's own velocity at the cut face (so the drops move with it)
      t.v.set(0, 0, 0);
      if (E.body) { const b = E.body; t.r.set(t.p.x - b.position.x, t.p.y - b.position.y, t.p.z - b.position.z); t.w.set(b.angularVelocity.x, b.angularVelocity.y, b.angularVelocity.z); t.v.set(b.velocity.x, b.velocity.y, b.velocity.z).add(t.w.cross(t.r)); }
      // pulsing, dying away
      const pulse = .55 + .45 * Math.sin(E.age * 8.5 + E.phase), rate = E.rate0 * Math.exp(-E.age / E.tau) * pulse;
      E.acc += rate * dt * this.Q.spawn;
      const n = Math.floor(E.acc); E.acc -= n;
      if (n > 0) this.ps.spawn('blood', t.p, { count: n, noLod: true, dir: t.n, spread: .7, speed: [.1, .7 + 1.4 * pulse * Math.exp(-E.age / E.tau)], size: [.0009, .0042], inherit: t.v, colors: this.pal.blood, jitter: E.size * .25 });
      // heavy drops running off the lowest edge of the wound and falling to the ground, steadily
      E.drip = (E.drip || 0) - dt;
      if (E.drip <= 0) {
        E.drip = FX.rand(.08, .22) / Math.max(.35, Math.exp(-E.age / (E.tau * 2)));
        const low = t.r.copy(t.p); low.y -= E.size * .45;
        this.ps.spawn('blood', low, { count: 1, min: 1, noLod: true, dir: t.down.set(0, -1, 0), spread: .25, speed: [0, .15], size: [.0028, .0048], sizeK: 1, inherit: t.v, colors: this.pal.blood });
      }
      // blood running from the cut face, downhill as the piece lies now
      E.run -= dt;
      if (E.run <= 0 && E.age < E.life * .8) {
        E.run = FX.rand(.18, .4);
        t.down.set(0, -1, 0);
        const along = t.down.addScaledVector(t.n, -t.down.dot(t.n));   // down, along the surface
        if (along.lengthSq() > .02) {
          along.normalize();
          const at = t.r.copy(t.p).addScaledVector(along, E.size * FX.rand(.5, 1.1)).addScaledVector(t.n, -.012);
          this.ch.mark(E.obj, at, along.clone().multiplyScalar(FX.rand(1, 2.4)), FX.rand(.018, .035), 0, .9, 0);
        }
      }
    }
  }
  clear() { this.pool.clear(); }
};
