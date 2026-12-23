/* Procedural effects: shared core.
   - FX.QUALITY: separate budgets for VR (Quest 3S) and desktop; switched when a VR session starts or ends.
   - EffectPoolingManager: fixed-size pools allocated once (no garbage while playing), with live limits that follow
     the quality setting and counters for what was dropped.
   - ImpactDetectionSystem: turns physics contacts into structured impact events and is the one bus every effect
     system listens to. Each event carries:
       { type, pos, normal (from a into b), relVel (a relative to b), speed, normalSpeed, intensity (0..1),
         a: { body, kind, mat, obj }, b: { ... } }
     `a` is always the more interesting side (sword > dummy > hand > static). Other sources (cuts, hand plants, the
     VR hands) emit their own typed events onto the same bus. */
const FX = window.FX || (window.FX = {});

FX.QUALITY = {
  // particles: live droplets/specks · decals: marks on the yard · stains: marks per body part · spawn: emission scale
  // octaves: noise detail in the surface shaders · emitters: bleeding cut faces · rays: precise surface hits per frame
  // moverDist: beyond this distance from the eye particles skip moving surfaces (LOD)
  desktop: { name: 'desktop', particles: 900, decals: 320, stains: 10, spawn: 1, octaves: 2, emitters: 22, rays: 16, moverDist: 14, farDecal: 0, runners: 60, sheets: 60, sheetSteps: 14, voxels: 130000 },
  vr: { name: 'vr', particles: 450, decals: 240, stains: 9, spawn: .8, octaves: 1, emitters: 14, rays: 10, moverDist: 8, farDecal: .012, runners: 26, sheets: 30, sheetSteps: 4, voxels: 60000 },
};
FX.STAIN_MAX = 10;   // the shader's array size (the live cap is QUALITY.stains)

FX.rand = (a, b) => a + Math.random() * (b - a);
// sizes: many small, few big (a power law), so no two bursts look alike
FX.randPow = (a, b, k) => a * Math.pow(b / a, Math.pow(Math.random(), k || 2));
// a random direction within `spread` radians of `dir`
FX.cone = (() => {
  const t = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
  return (dir, spread, out) => {
    const z = 1 - Math.random() * (1 - Math.cos(spread)), phi = Math.random() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    w.copy(dir).normalize();
    t.set(Math.abs(w.x) < .9 ? 1 : 0, Math.abs(w.x) < .9 ? 0 : 1, 0).cross(w).normalize(); u.crossVectors(w, t);
    return out.copy(w).multiplyScalar(z).addScaledVector(t, s * Math.cos(phi)).addScaledVector(u, s * Math.sin(phi));
  };
})();

/* ---------- EffectPoolingManager ---------- */
FX.Pool = class {
  constructor(name, cap, make) {
    this.name = name; this.cap = cap; this.limit = cap; this.free = []; this.live = []; this.dropped = 0;
    for (let i = 0; i < cap; i++) this.free.push(make(i));
  }
  // null when the live limit is reached (unless steal: then the oldest live item is recycled)
  acquire(steal) {
    if (this.live.length >= this.limit || !this.free.length) {
      if (!steal || !this.live.length) { this.dropped++; return null; }
      let o = this.live[0]; for (const x of this.live) if (x.born < o.born) o = x;
      this.release(o);
    }
    const o = this.free.pop(); o._i = this.live.length; o.born = performance.now(); this.live.push(o); return o;
  }
  release(o) {
    const i = o._i; if (i < 0 || this.live[i] !== o) return;
    const last = this.live.pop(); if (last !== o) { this.live[i] = last; last._i = i; }
    o._i = -1; this.free.push(o);
  }
  setLimit(n) { this.limit = Math.min(n, this.cap); while (this.live.length > this.limit) this.release(this.live[this.live.length - 1]); }
  clear() { while (this.live.length) this.release(this.live[this.live.length - 1]); }
};
FX.EffectPoolingManager = class {
  constructor() { this.pools = {}; }
  create(name, cap, make) { return (this.pools[name] = new FX.Pool(name, cap, make)); }
  stats() { const o = {}; for (const k in this.pools) { const p = this.pools[k]; o[k] = { live: p.live.length, limit: p.limit, cap: p.cap, dropped: p.dropped }; } return o; }
};

/* ---------- ImpactDetectionSystem ---------- */
FX.ImpactDetectionSystem = class {
  constructor(phys) {
    this.phys = phys; this.handlers = []; this.queue = [];
    this.seen = new Map();     // pair key → step index it was last touching
    this.frame = new Map();    // pair key → the strongest contact this frame
    this.cool = new Map();     // pair key → time of its last event
    this.stepN = 0; this.count = 0;
    phys.after.push(() => this.scan());
  }
  on(fn) { this.handlers.push(fn); }
  emit(ev) { this.queue.push(ev); }
  static rank(fx) { return !fx ? -1 : fx.kind === 'sword' ? 3 : fx.kind === 'dummy' ? 2 : fx.kind === 'hand' ? 1 : 0; }
  // after every physics slice: find contacts that just began (or hit much harder than before)
  scan() {
    const W = this.phys.W, n = ++this.stepN;
    for (const c of W.contacts) {
      const bi = c.bi, bj = c.bj;
      if (!bi.fx && !bj.fx) continue;
      const key = bi.id < bj.id ? bi.id * 100000 + bj.id : bj.id * 100000 + bi.id;
      const was = this.seen.get(key); this.seen.set(key, n);
      let vn = 0; try { vn = c.getImpactVelocityAlongNormal(); } catch (e) { continue; }
      if (!(vn > .3)) continue;
      const fresh = was === undefined || was < n - 1;
      const prev = this.frame.get(key);
      if (!fresh && !(prev && prev.fresh) && vn < 2.2) continue;   // resting or sliding contact: not an impact
      if (prev && prev.vn >= vn) continue;
      this.frame.set(key, { c, bi, bj, vn, fresh,
        p: new THREE.Vector3(bj.position.x + c.rj.x, bj.position.y + c.rj.y, bj.position.z + c.rj.z),
        ni: new THREE.Vector3(c.ni.x, c.ni.y, c.ni.z),
        vi: bi.getVelocityAtWorldPoint(new CANNON.Vec3(bi.position.x + c.ri.x, bi.position.y + c.ri.y, bi.position.z + c.ri.z), new CANNON.Vec3()),
        vj: bj.getVelocityAtWorldPoint(new CANNON.Vec3(bj.position.x + c.rj.x, bj.position.y + c.rj.y, bj.position.z + c.rj.z), new CANNON.Vec3()) });
    }
    if (n % 600 === 0) for (const [k, v] of this.seen) if (v < n - 2) this.seen.delete(k);   // forget old pairs
  }
  // once a frame, after physics: build the events and hand them to every listener
  flush() {
    const now = performance.now();
    for (const [key, f] of this.frame) {
      if (now - (this.cool.get(key) || -1e9) < 90) continue;
      this.cool.set(key, now);
      let A = f.bi, B = f.bj, flip = false;
      if (FX.ImpactDetectionSystem.rank(f.bj.fx) > FX.ImpactDetectionSystem.rank(f.bi.fx)) { A = f.bj; B = f.bi; flip = true; }
      const va = flip ? f.vj : f.vi, vb = flip ? f.vi : f.vj;
      const relVel = new THREE.Vector3(va.x - vb.x, va.y - vb.y, va.z - vb.z);
      const normal = f.ni.clone(); if (flip) normal.negate();          // from a into b
      const ma = A.mass || 0, mb = B.mass || 0, mEff = ma && mb ? ma * mb / (ma + mb) : (ma || mb || 1);
      const ke = .5 * mEff * f.vn * f.vn;
      this.queue.push({ type: 'contact', pos: f.p, normal, relVel, speed: relVel.length(), normalSpeed: f.vn, intensity: 1 - Math.exp(-ke / 12),
        a: { body: A, kind: A.fx ? A.fx.kind : 'other', mat: A.fx ? A.fx.mat : 'stone', obj: A.fx && A.fx.obj },
        b: { body: B, kind: B.fx ? B.fx.kind : 'other', mat: B.fx ? B.fx.mat : 'stone', obj: B.fx && B.fx.obj } });
    }
    this.frame.clear();
    if (this.cool.size > 400) for (const [k, t] of this.cool) if (now - t > 2000) this.cool.delete(k);
    const q = this.queue; this.queue = [];
    this.count += q.length;
    for (const ev of q) for (const h of this.handlers) h(ev);
    return q.length;
  }
};
