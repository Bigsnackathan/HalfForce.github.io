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
    const s = c.add(lp, ld, r, kind, strength, spatter, surf);
    if (kind === 0 && this.runners && r > .012 && strength > .6 && Math.random() < .18 + r * 9) this.runners.start(group, point, this.tmpW.copy(this.outward(group, point)), .25 + r * 11);   // enough of it, and it starts to run
    return s;
  }
  outward(group, point) { const b = group.userData.box, v = this.tmpO || (this.tmpO = new THREE.Vector3()), c = this.ctrls.get(group); if (b) { b.getCenter(v); c.toLocal(point, this.tmpV); v.set(this.tmpV.x - v.x, (this.tmpV.y - v.y) * .4, this.tmpV.z - v.z); if (v.lengthSq() < 1e-8) v.set(0, 0, 1); v.normalize().transformDirection(group.matrixWorld); } else v.set(0, 1, 0); return v; }
  wetAt(group, point) { const c = this.ctrls.get(group); return c ? c.wetAt(c.toLocal(point, this.tmpV)) : 0; }
  clear(tag) { for (const c of this.ctrls.values()) if (!tag || c.info.tag === tag) c.clear(); }
  setQuality(Q) { this.Q = Q; for (const c of this.ctrls.values()) { c.Q = Q; c.setCap(); } }
  // once a frame: frames up to date; forget groups that left the scene. New blood goes to the graphics card; old blood dries
  update(renderer, dt) {
    for (const [g, c] of this.ctrls) {
      if (!g.parent) { c.dispose(false); this.ctrls.delete(g); continue; }
      c.update(); const v = c.vol; if (v && v.any) { v.t += dt || 0; if (v.t > 6) { v.t = Math.random(); v.dry(); } v.wait = (v.wait || 0) - (dt || 0); if (v.dirty && v.wait <= 0 && g.visible) { v.wait = .04; v.send(renderer); } }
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
      const sec = obj.userData.section; if (!sec) return;
      const c = sec.centre.clone(), nrm = sec.normal.clone(), size = sec.size;
      for (const a of (ev.arteries && ev.arteries[k]) || []) this.spurt(obj, a.p, nrm, a.r, ev.bodies ? ev.bodies[k] : null);
      // the fresh face is wet with blood, pooling unevenly over it
      const cc = this.ch.get(obj);
      if (cc) for (let k = 0; k < 2; k++) cc.add(c.clone().addScaledVector(new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5), size * .5), null, size * FX.rand(.3, .5), 0, FX.rand(.35, .55), .8, 7);
      if (cc && size > .03) cc.add(c.clone().addScaledVector(nrm, -size * .1), null, size * FX.rand(.68, .8), 0, 1, .8, 0);   // and it soaks back into the cloth round the edge
      const E = this.pool.acquire(true); if (!E) return;
      E.rim = null; E.jet = 0; E.obj = obj; E.body = ev.bodies ? ev.bodies[k] : null; E.lp.copy(c); E.ln.copy(nrm); E.size = size;
      E.age = 0; E.life = FX.rand(3, 6) * Math.min(1.4, .6 + size * 6); E.tau = FX.rand(.6, 1.4); E.rate0 = FX.rand(90, 170) * Math.min(1.5, .5 + size * 8); E.acc = 0; E.phase = Math.random() * 6; E.run = FX.rand(.05, .25);
    });
  }
  /* A cut artery: a tight jet in beats of the heart, strong at first, sinking to a trickle as the pressure goes.
     p, n: where and which way, in the part's frame. */
  spurt(obj, p, n, r, body) {
    const E = this.pool.acquire(true); if (!E) return null;
    E.chain = {}; E.obj = obj; E.body = body || null; E.lp.copy(p); E.ln.copy(n); E.size = .006; E.jet = Math.min(1.35, .7 + r * 60);
    E.age = 0; E.life = FX.rand(6, 9); E.tau = FX.rand(2.2, 3.4); E.rate0 = 190; E.acc = 0; E.phase = Math.random() * 6; E.run = FX.rand(.1, .3); E.drip = 0; return E;
  }
  /* A bleeding point on a part (a gash, a stab wound): world point and outward direction now, kept in the part's frame
     so it rides with it. One emitter per wound: a second call close by makes it bleed harder and longer. */
  bleed(obj, point, out, size, rate, life, body) {
    obj.updateMatrixWorld();
    const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
    const lp = point.clone().applyMatrix4(inv), ln = out.clone().transformDirection(inv);
    for (const E of this.pool.live) if (!E.jet && E.obj === obj && E.lp.distanceTo(lp) < .04) {
      E.rate0 = Math.max(E.rate0 * Math.exp(-E.age / E.tau), rate); E.life = Math.max(E.life - E.age, life); E.age = 0; E.lp.lerp(lp, .5); E.size = Math.max(E.size, size); return E;
    }
    const E = this.pool.acquire(true); if (!E) return null;
    E.rim = null; E.jet = 0; E.obj = obj; E.body = body || null; E.lp.copy(lp); E.ln.copy(ln); E.size = size;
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
      if (E.jet) {
        const beat = Math.pow(Math.max(0, Math.sin(E.age * (9.5 - 2.5 * Math.min(1, E.age / 5)) + E.phase)), 2.2), press = Math.exp(-E.age / E.tau) * E.jet;
        this.ps.spawn('blood', t.p, { count: 1, min: 1, noLod: true, dir: t.n, spread: .035, speed: [press * (.75 + 2.5 * beat) + .1, press * (.8 + 2.6 * beat) + .12], size: [.0026, .0044], sizeK: 1, inherit: t.v, colors: this.pal.artery || this.pal.blood, chain: E.chain });   // the stream itself, unbroken
        E.acc += .55 * E.rate0 * (.12 + beat) * Math.min(1, press + .15) * dt * this.Q.spawn; const n = Math.floor(E.acc); E.acc -= n;
        if (n > 0) this.ps.spawn('blood', t.p, { count: n, noLod: true, dir: t.n, spread: .1 + .25 * (1 - Math.min(1, press)), speed: [press * (.6 + 2.2 * beat), press * (.9 + 2.9 * beat) + .15], size: [.0014, .0046], sizeK: 1.2, inherit: t.v, colors: this.pal.artery, jitter: .0015 });
        continue;
      }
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
      // lying on something: it seeps straight out into it, and the pool grows for as long as it bleeds
      E.seep = (E.seep || 0) - dt; const RN = this.ch.runners; if (RN && E.seep <= 0) { E.seep = .11; let q = t.p; if (E.rim) { const o = E.rim[Math.random() * E.rim.length | 0]; q = (this.sq || (this.sq = new THREE.Vector3())).copy(o.p).applyMatrix4(E.obj.matrixWorld); }
        const v = E.body ? E.body.velocity.length() : 0; if (v < 1.2) { const h = RN.world.sphereCast(q, t.w.set(0, -.13, 0), .002); if (h && h.n.y > .8) RN.sheets.pour(h.pos.clone().addScaledVector(h.n, -.002), .11 * 9500 * Math.min(1.7, .35 + E.size * 11) * Math.exp(-E.age / (E.tau * 1.3)) * RN.amount, .018 + .012 * Math.random(), h.n, null, h.mat); } }
      E.run -= dt;
      if (E.run <= 0 && E.age < E.life * .8) {
        E.run = E.rim ? FX.rand(.05, .16) : FX.rand(.14, .34);
        t.down.set(0, -1, 0);
        const along = t.down.addScaledVector(t.n, -t.down.dot(t.n));   // down, along the surface
        if (along.lengthSq() > .02) {
          along.normalize();
          const at = t.r.copy(t.p).addScaledVector(along, E.size * FX.rand(.5, 1.1)).addScaledVector(t.n, -.012);
          const R = this.ch.runners, k = Math.exp(-E.age / (E.tau * 1.6)); if (R) { if (E.rim) { let b = null, s = -9; for (let q = 0; q < 5; q++) { const o = E.rim[Math.random() * E.rim.length | 0], y = -t.w.copy(o.n).transformDirection(E.obj.matrixWorld).y * .2 - at.copy(o.p).applyMatrix4(E.obj.matrixWorld).y * 4; if (y > s) { s = y; b = o; } } if (b) R.start(E.obj, at.copy(b.p).applyMatrix4(E.obj.matrixWorld), t.w.copy(b.n).transformDirection(E.obj.matrixWorld), FX.rand(.5, 1.5) * (.35 + .65 * k)); } else R.start(E.obj, at.addScaledVector(t.n, .012), t.w.copy(t.n), FX.rand(.35, 1.1) * (.35 + .65 * k)); }
        }
      }
    }
  }
  clear() { this.pool.clear(); }
};
