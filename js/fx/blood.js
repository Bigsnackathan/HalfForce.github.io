/* Blood, as a liquid. Three things, none of them a picture:

   BloodVolume      how much blood is on each spot of a body part, and how wet it is, in a small 3D grid in that part's own
                    frame. Anything can add to it anywhere; the shader (materials.js) reads it where the surface is, so there
                    are no seams, it rides with the part, and both halves of a cut part keep what was on them.
   BloodRunners     drops crawling over a surface. Each one feels gravity as the part is lying right now, finds the real
                    surface under it, leaves some of itself behind (cloth drinks most of it, steel hardly any), prefers to
                    follow a wet path, sticks and slips, and hangs and falls off at an edge or an underside.
   BloodSheets      blood on the yard: tiles of 64 x 64 cells holding a depth in millimetres, laid where blood lands. It
                    spreads until its own skin holds it, finds the low spots, joins up with the pool beside it, runs down
                    walls, drips off edges, soaks into dirt and stays on stone. Hands and bodies push it aside. */
FX.BloodVolume = class {
  constructor(box, cap) {
    const g = .014, s = new THREE.Vector3(); this.min = box.min.clone().subScalar(g); box.getSize(s).addScalar(g * 2); const h = this.h = Math.max(.0052, Math.cbrt(s.x * s.y * s.z / cap)); this.n = [s.x, s.y, s.z].map(v => Math.min(200, Math.ceil(v / h) + 1)); this.size = new THREE.Vector3(...this.n).multiplyScalar(h);
    this.data = new Uint8Array(this.n[0] * this.n[1] * this.n[2] * 2); this.make(); this.dirty = null; this.t = 0; this.age = 0; this.any = false;
  }
  make() { const t = this.tex = new THREE.DataTexture3D(this.data, ...this.n); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.internalFormat = 'RG8'; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; }
  clone() { const c = Object.create(FX.BloodVolume.prototype); Object.assign(c, { min: this.min, h: this.h, n: this.n, size: this.size, data: this.data.slice(), dirty: null, t: 0, age: this.age, any: this.any }); c.make(); return c; }
  // a round dab: r (m), how much (0..1), up to a ceiling
  dab(p, r, much, top) {
    const h = this.h, n = this.n, D = this.data, cx = (p.x - this.min.x) / h - .5, cy = (p.y - this.min.y) / h - .5, cz = (p.z - this.min.z) / h - .5, R = Math.max(r / h, .95), R2 = R * R, W = R * 1.45, W2 = W * W, m = much * 255, T = (top || 1) * 255;
    const x0 = Math.max(0, Math.ceil(cx - W)), x1 = Math.min(n[0] - 1, Math.floor(cx + W)), y0 = Math.max(0, Math.ceil(cy - W)), y1 = Math.min(n[1] - 1, Math.floor(cy + W)), z0 = Math.max(0, Math.ceil(cz - W)), z1 = Math.min(n[2] - 1, Math.floor(cz + W)); if (x0 > x1 || y0 > y1 || z0 > z1) return;
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) { const a = (y - cy) * (y - cy) + (z - cz) * (z - cz); if (a > W2) continue; let i = ((z * n[1] + y) * n[0] + x0) * 2; for (let x = x0; x <= x1; x++, i += 2) { const d = a + (x - cx) * (x - cx); if (d > W2) continue; D[i + 1] = 255; if (d < R2) { const k = 1 - d / R2, v = D[i] + m * k; if (v > D[i]) D[i] = v > T ? Math.max(D[i], T) : v; } } }
    this.any = true; const q = this.dirty; if (!q) this.dirty = [x0, y0, z0, x1, y1, z1]; else { if (x0 < q[0]) q[0] = x0; if (y0 < q[1]) q[1] = y0; if (z0 < q[2]) q[2] = z0; if (x1 > q[3]) q[3] = x1; if (y1 > q[4]) q[4] = y1; if (z1 > q[5]) q[5] = z1; }
  }
  at(p) { const h = this.h, n = this.n, x = Math.round((p.x - this.min.x) / h - .5), y = Math.round((p.y - this.min.y) / h - .5), z = Math.round((p.z - this.min.z) / h - .5); return x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2] ? -1 : ((z * n[1] + y) * n[0] + x) * 2; }
  amount(p) { const i = this.at(p); return i < 0 ? 0 : this.data[i] / 255; }
  wet(p) { const i = this.at(p); return i < 0 ? 0 : Math.min(1, this.data[i] / 150) * this.data[i + 1] / 255; }
  // only the box that changed goes to the graphics card
  send(renderer) {
    const q = this.dirty; if (!q) return; this.dirty = null; const P = renderer.properties.get(this.tex); if (!P.__webglTexture) { this.tex.needsUpdate = true; return; }
    const gl = renderer.getContext(), n = this.n; renderer.state.bindTexture(gl.TEXTURE_3D, P.__webglTexture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, n[0]); gl.pixelStorei(gl.UNPACK_IMAGE_HEIGHT, n[1]); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, q[0]); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, q[1]); gl.pixelStorei(gl.UNPACK_SKIP_IMAGES, q[2]);
    gl.texSubImage3D(gl.TEXTURE_3D, 0, q[0], q[1], q[2], q[3] - q[0] + 1, q[4] - q[1] + 1, q[5] - q[2] + 1, gl.RG, gl.UNSIGNED_BYTE, this.data); for (const k of ['ROW_LENGTH', 'IMAGE_HEIGHT', 'SKIP_PIXELS', 'SKIP_ROWS', 'SKIP_IMAGES']) gl.pixelStorei(gl['UNPACK_' + k], 0);
  }
  // it dries: a little less wet every few seconds
  dry() { const D = this.data; for (let i = 1; i < D.length; i += 2) if (D[i]) D[i] = D[i] * .94 | 0; const n = this.n; this.dirty = [0, 0, 0, n[0] - 1, n[1] - 1, n[2] - 1]; }
  clear() { this.data.fill(0); this.any = false; const n = this.n; this.dirty = [0, 0, 0, n[0] - 1, n[1] - 1, n[2] - 1]; }
  dispose() { this.tex.dispose(); }
};
FX.NO_BLOOD = null; FX.noBlood = () => { if (!FX.NO_BLOOD) { const t = FX.NO_BLOOD = new THREE.DataTexture3D(new Uint8Array(2), 1, 1, 1); t.format = THREE.RGFormat; t.internalFormat = 'RG8'; t.type = THREE.UnsignedByteType; t.unpackAlignment = 1; t.needsUpdate = true; } return FX.NO_BLOOD; };

/* ---------- drops running over things ---------- */
// by surface (materials.js): how fast, how much it drinks per metre, how wide a trail
FX.RUN = { 0: [.085, 2.1, 1.3], 1: [.13, 1.3, .95], 2: [.085, 1.9, 1.05], 3: [.24, .8, .85], 4: [.05, 4, 1.5], 5: [.2, .7, .85], 6: [.04, 5, 1.4], 7: [.12, .7, 1], 8: [.12, .7, 1] };
FX.BloodRunners = class {
  constructor(ch, ps, sheets, world, pools, pal) {
    this.ch = ch; this.ps = ps; this.sheets = sheets; this.world = world; this.pal = pal; this.amount = 1;
    this.pool = pools.create('runners', FX.QUALITY.desktop.runners, () => ({ c: null, p: new THREE.Vector3(), n: new THREE.Vector3(), w: new THREE.Vector3(), nw: new THREE.Vector3(), d: new THREE.Vector3(), was: new THREE.Vector3(), v: 0, vol: 0, surf: 0, seed: 0, age: 0, far: 0, hang: 0, gone: 0, slow: 0, _i: -1 }));
    this.ray = new THREE.Raycaster(); this.ray.layers.enableAll(); const v = () => new THREE.Vector3(); this.t = { g: v(), s: v(), d: v(), o: v(), a: v(), q: v(), dn: v(), m: new THREE.Matrix4() }; this.beads = []; this.casts = 0;
  }
  setQuality(Q) { this.pool.setLimit(Q.runners); }
  // where a ray meets a part: { point, normal (world), surf }
  meet(c, from, dir, far) { this.casts++; const R = this.ray; R.set(from, dir); R.near = 0; R.far = far; let best = null; for (const m of c.meshes) { if (!m.parent || m.userData.lid) continue; const h = R.intersectObject(m, false)[0]; if (h && h.face && (!best || h.distance < best.distance)) best = h; } return best; }
  /* start one on a part, at a world point with the surface facing n. vol: 1 is a good fat drop */
  start(group, at, n, vol) {
    const c = this.ch.get(group); if (!c || !group.visible || this.amount < .05) return null; const t = this.t, h = this.meet(c, t.o.copy(at).addScaledVector(n, .02), t.d.copy(n).negate(), .06); if (!h) return null;
    // somebody is running right here: join him
    c.toLocal(h.point, t.q); for (const r of this.pool.live) if (r.c === c && r.p.distanceToSquared(t.q) < 6e-5) { r.vol = Math.min(2.4, r.vol + vol * .8); return r; }
    const r = this.pool.acquire(); if (!r) return null; r.c = c; r.p.copy(t.q); r.n.copy(h.face.normal).normalize(); r.w.copy(h.point); r.nw.copy(h.face.normal).transformDirection(h.object.matrixWorld); r.surf = this.ch.clothing.surfOf(this.ch.dms.origOf(h.object.material)); r.vol = vol * FX.rand(.75, 1.25); r.v = 0; r.d.set(0, 0, 0); r.was.copy(h.point); r.seed = Math.random() * 99; r.age = r.far = r.hang = r.slow = 0; return r;
  }
  drip(r, vol, v) { const s = .0021 + .0024 * Math.cbrt(Math.min(1.6, vol)); this.ps.spawn('blood', r.w, { count: 1, min: 1, noLod: true, dir: this.t.dn.set(0, -1, 0), spread: .05, speed: [0, .04], size: [s * .92, s], sizeK: 1, inherit: v || null, colors: this.pal.blood }); }
  end(r) { this.pool.release(r); }
  update(dt, time) {
    const t = this.t, L = this.pool.live, near = this.beads; near.length = 0; this.casts = 0; if (!(dt > 0)) { return; }
    for (let i = L.length - 1; i >= 0; i--) {
      const r = L[i], c = r.c; r.age += dt; if (!c.group.parent || !c.group.visible || !this.ch.ctrls.has(c.group) || r.age > 45) { this.end(r); continue; }
      const M = c.group.matrixWorld, inv = c.U.uFxInv.value, vol = c.volume(), K = FX.RUN[r.surf] || FX.RUN[0]; r.w.copy(r.p).applyMatrix4(M); r.nw.copy(r.n).transformDirection(M);
      const sp = t.a.copy(r.w).sub(r.was).divideScalar(dt); r.was.copy(r.w); const quick = sp.length();
      // whipped about: it's thrown off
      if (quick > 3.2 && quick < 40 && r.vol > .15 && Math.random() < dt * 14) { this.drip(r, r.vol * .5, sp.multiplyScalar(.85)); r.vol *= .55; }
      // lying on the ground: it goes into the pool
      if ((i + (time * 60 | 0)) % 6 === 0 && this.world.distance(r.w, .05) < .011) { this.sheets.pour(r.w, r.vol * 1100, .02); this.end(r); continue; }
      const down = t.g.set(0, -1, 0).addScaledVector(r.nw, r.nw.y), s = down.length();      // gravity along the surface
      if (r.nw.y < -.55 || s < .1) {                                                          // underneath, or on the flat: it gathers
        r.v *= Math.max(0, 1 - dt * 9); if (r.nw.y < -.3) { r.hang += dt * (.6 + r.vol); if (r.hang > .5 && r.vol > .2) { const k = Math.min(r.vol, .55); this.drip(r, k); r.vol -= k; r.hang = FX.rand(-.5, .1); if (r.vol < .12) { this.end(r); continue; } } }
        else { vol.dab(r.p, .009 + .006 * r.vol, dt * .8, .95); r.vol -= dt * .22; if (r.vol < .08) { this.end(r); continue; } }
        if (r.nw.y < -.985 || s < .03) { near.push(r); continue; }
      } else r.hang = 0;
      down.divideScalar(s || 1); const side = t.s.crossVectors(r.nw, down);
      // which way: down, wandering a little, and drawn to where it's wet already
      const q = r.far * 55 + r.seed * 17, wob = (Math.sin(q) + .7 * Math.sin(q * 2.3 + 1.7) + .5 * Math.sin(q * .37 + r.seed)) * .24; let pull = 0, path = 0; if (vol.any) { t.q.copy(r.w).addScaledVector(down, .015); path = vol.wet(c.toLocal(t.q, t.o)); const a = vol.wet(c.toLocal(t.o.copy(t.q).addScaledVector(side, .008), t.o)), b = vol.wet(c.toLocal(t.o.copy(t.q).addScaledVector(side, -.008), t.o)); pull = (a - b) * .7; }
      const dir = t.d.copy(down).addScaledVector(side, wob * (1 - path * .7) + pull).normalize(); if (r.far > .004) dir.lerp(r.d, Math.min(.85, dt ? .55 : 0)).normalize(); r.d.copy(dir);
      // stick and slip: the bigger it is the faster, and it catches
      const grip = .5 + .5 * Math.sin(r.far * 130 + r.seed * 5) * Math.sin(r.age * 2.1 + r.seed), want = K[0] * s * Math.pow(Math.max(.02, r.vol), .75) * (.25 + 1.25 * grip) * (1 + path * 1.3); r.v += (want - r.v) * Math.min(1, dt * 7); const step = r.v * dt; r.slow += step;
      if (r.slow > .0026) {
        const mv = Math.min(r.slow, .012); r.slow = 0; r.far += mv; let h = this.meet(c, t.o.copy(r.w).addScaledVector(dir, mv).addScaledVector(r.nw, .011), t.q.copy(r.nw).negate(), .034);
        if (!h) h = this.meet(c, t.o.copy(r.w).addScaledVector(dir, mv + .009).addScaledVector(r.nw, -.009), t.q.copy(dir).negate().addScaledVector(r.nw, -.25).normalize(), .034);   // round the corner
        if (!h) { if (r.vol > .1) { this.drip(r, r.vol); } this.end(r); continue; }
        r.w.copy(h.point); r.was.copy(r.w); c.toLocal(h.point, r.p); r.n.lerp(h.face.normal, .6).normalize(); r.nw.copy(r.n).transformDirection(M); if ((r.age * 9 | 0) % 2 === 0) r.surf = this.ch.clothing.surfOf(this.ch.dms.origOf(h.object.material));
        const wide = (.0033 + .0042 * Math.cbrt(r.vol)) * K[2]; vol.dab(r.p, wide, K[1] > 3 ? .34 : .26, .55 + .3 * Math.min(1, r.vol)); r.vol -= mv * K[1] * (path > .4 ? .32 : 1) * (.5 + .5 * r.vol);
        // now and then it forks
        if (r.vol > .9 && Math.random() < mv * 5) { const f = this.pool.acquire(); if (f) { f.c = c; f.p.copy(r.p); f.n.copy(r.n); f.w.copy(r.w); f.nw.copy(r.nw); f.was.copy(r.w); f.d.copy(side).multiplyScalar(Math.random() < .5 ? 1 : -1).add(dir).normalize(); f.surf = r.surf; f.vol = r.vol * .4; f.v = r.v; f.seed = Math.random() * 99; f.age = f.hang = f.slow = 0; f.far = .01; r.vol *= .6; } }
        if (r.vol < .05) { vol.dab(r.p, wide * 1.2, .3, .85); this.end(r); continue; }
      }
      near.push(r);
    }
    // the fat head of each, drawn with the other drops
  }
  // the runners' heads as lit beads (particles.js draws them)
  draw(put, scaleOf) { const t = this.t, up = t.a, q = this.q || (this.q = new THREE.Quaternion()), m = t.m, b = t.o; for (const r of this.beads) { if (r.vol < .12 || r._i < 0) continue; const s = (.0021 + .0021 * Math.cbrt(r.vol)) * (r.surf === 0 || r.surf === 4 ? .8 : 1); up.copy(r.d.lengthSq() > .5 ? r.d : b.set(0, -1, 0)).addScaledVector(r.nw, -up.dot(r.nw)).normalize(); if (up.lengthSq() < .5) continue; b.crossVectors(up, r.nw).normalize(); m.makeBasis(b, up, r.nw); q.setFromRotationMatrix(m); const hang = Math.max(0, Math.min(1, r.hang * 1.6)); put(b.copy(r.w).addScaledVector(r.nw, s * .12), q, s * .95, s * (1.25 + Math.min(.8, r.v * 9)), s * (.55 + hang * 1.1), this.pal.blood[1]); } }
  clear() { this.pool.clear(); this.beads.length = 0; }
};

/* ---------- blood on the ground and the walls ---------- */
FX.SHEET = { N: 64, S: .48, ROW: 8 };
FX.BloodSheets = class {
  constructor(scene, world, dms, ps, renderer, pal) {
    const { N, S, ROW } = FX.SHEET; this.N = N; this.S = S; this.cell = S / N; this.world = world; this.dms = dms; this.ps = ps; this.pal = pal; this.renderer = renderer; this.cap = ROW * ROW; this.limit = this.cap; this.tiles = new Map(); this.list = []; this.free = Array.from({ length: this.cap }, (_, i) => this.cap - 1 - i); this.turn = 0; this.bad = new Map();
    const W = ROW * (N + 2); this.W = W; this.atlas = new THREE.DataTexture(new Float32Array(W * W * 2), W, W, THREE.RGFormat, THREE.FloatType); this.atlas.internalFormat = 'RG16F'; this.atlas.minFilter = this.atlas.magFilter = THREE.LinearFilter; this.atlas.needsUpdate = true; this.buf = new Float32Array((N + 2) * (N + 2) * 2);
    const geo = new THREE.PlaneGeometry(1, 1), cap = this.cap; this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aS', this.a);
    const mat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -20, roughness: .5, metalness: 0, envMapIntensity: .7 }), U = { uSheet: { value: this.atlas }, uW: { value: W }, uN: { value: N } };
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, dms.G, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS; varying vec4 vS; varying vec2 vC; varying vec3 vP;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvS = aS; vC = uv; transformed.xy *= ${(S * 1.004).toFixed(4)}; vP = (instanceMatrix * vec4(transformed, 1.)).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFxTime, uFxOct, uW, uN; uniform highp sampler2D uSheet; varying vec4 vS; varying vec2 vC; varying vec3 vP; float shH = 0.;\n' + FX.GLSL_NOISE).replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + FX.SHEET_GLSL)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); float hx = dFdx(shH), hy = dFdy(shH); vec3 gx = cross(sy, normal), gy = cross(normal, sx); float det = dot(sx, gx); normal = normalize(abs(det) * normal - sign(det) * (hx * gx + hy * gy)); }`);
    }; mat.customProgramCacheKey = () => 'fxsheet1';
    const m = this.mesh = new THREE.InstancedMesh(geo, mat, cap); m.frustumCulled = false; m.count = 0; m.receiveShadow = true; m.renderOrder = 2; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); const v = () => new THREE.Vector3(); this.t = { a: v(), b: v(), c: v(), x: v(), y: v(), n: v() };
  }
  setQuality(Q) { this.limit = Math.min(this.cap, Q.sheets); this.per = Q.sheetSteps; while (this.list.length > this.limit) this.drop(this.poorest()); }
  poorest() { let b = null, s = 1e9; for (const T of this.list) { const k = T.sum + (T.awake ? 40 : 0); if (k < s) { s = k; b = T; } } return b; }
  drop(T) { this.tiles.delete(T.key); this.list.splice(this.list.indexOf(T), 1); this.a.setXYZW(T.slot, 0, 0, 0, 0); this.mesh.setMatrixAt(T.slot, new THREE.Matrix4().makeScale(0, 0, 0)); this.mesh.instanceMatrix.needsUpdate = true; this.free.push(T.slot); }
  // the flat face a point is on: its own axes, and where the point is on them
  frame(p, n, out) { const t = this.t; if (n.y > .999) { t.x.set(1, 0, 0); t.y.set(0, 0, -1); } else { t.x.set(n.z, 0, -n.x); if (t.x.lengthSq() < 1e-4) t.x.set(1, 0, 0); t.x.normalize(); t.y.crossVectors(n, t.x).normalize(); } out.u = p.dot(t.x); out.v = p.dot(t.y); out.d = p.dot(n); return out; }
  tile(p, n, make, mat) {
    const f = this.frame(p, n, this.f || (this.f = {})), S = this.S, U = Math.floor(f.u / S), V = Math.floor(f.v / S), q = v => Math.round(v * 50), key = `${q(n.x)},${q(n.y)},${q(n.z)},${Math.round(f.d * 60)},${U},${V}`; let T = this.tiles.get(key); if (T || !make) return T || null; if (this.bad.has(key)) return null;
    const x = this.t.x.clone(), y = this.t.y.clone(), N = this.N, c = this.cell; if (n.y < .999 && !this.flat(p, n, x, y)) return null;   // (a post, a barrel: drops.js marks them instead)
    if (!this.free.length || this.list.length >= this.limit) { const o = this.poorest(); if (!o || o.sum > 25) return null; this.drop(o); }
    const o = x.clone().multiplyScalar(U * S).addScaledVector(y, V * S).addScaledVector(n, f.d), M = 17, ok = new Uint8Array(N * N), sup = new Uint8Array(M * M); this.world.patch(p, S, d => { for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = d(this.t.a.copy(o).addScaledVector(x, i / (M - 1) * S).addScaledVector(y, j / (M - 1) * S).addScaledVector(n, .014)); sup[j * M + i] = k > .008 && k < .0185 ? 1 : 0; } }); let good = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = sup[Math.round((j + .5) / N * (M - 1)) * M + Math.round((i + .5) / N * (M - 1))]; ok[j * N + i] = k; good += k; } if (good < N * 2) { this.bad.set(key, 1); if (this.bad.size > 400) this.bad.clear(); return null; }
    const slot = this.free.pop(), soft = mat === 'dirt', bed = new Float32Array(N * N); T = { key, slot, n: n.clone(), x, y, o, U, V, base: key.slice(0, key.lastIndexOf(',', key.lastIndexOf(',') - 1)), H: new Float32Array(N * N), D: new Float32Array(N * N), B: bed, ok, mat, surf: FX.SURF_ID[mat] === undefined ? 1 : FX.SURF_ID[mat], soak: soft ? .02 : mat === 'wood' ? .0022 : .0008, tilt: Math.max(0, Math.min(1, y.y)), sum: 0, awake: true, still: 0, send: true, near: {}, down: 0, last: this.time || 0 };
    // the lie of the ground: gentle dips it can gather in (the same on both sides of a tile's edge)
    const w = soft ? .75 : .34, g = (a, b) => Math.sin(a * 5.3 + 1.1) * Math.sin(b * 6.1 + .4) * .5 + Math.sin(a * 17 + b * 9) * Math.sin(b * 21 - a * 6) * .32 + Math.sin(a * 47 + 2) * Math.sin(b * 43 + a * 13) * .18; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) bed[j * N + i] = w * g(U * S + (i + .5) * c, V * S + (j + .5) * c);
    this.tiles.set(key, T); this.list.push(T); this.a.setXYZW(slot, (slot % FX.SHEET.ROW) * (N + 2) + 1, (slot / FX.SHEET.ROW | 0) * (N + 2) + 1, T.surf, 1); this.a.needsUpdate = true; this.mesh.setMatrixAt(slot, new THREE.Matrix4().makeBasis(x, y, n).setPosition(o.clone().addScaledVector(x, S / 2).addScaledVector(y, S / 2).addScaledVector(n, .0042))); this.mesh.instanceMatrix.needsUpdate = true; this.mesh.count = Math.max(this.mesh.count, slot + 1); return T;
  }
  flat(p, n, x, y) { const t = this.t; for (const [a, b] of [[.03, 0], [-.03, 0], [0, .03], [0, -.03]]) { t.b.copy(p).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(n, .02); const h = this.world.sphereCast(t.b, t.c.copy(n).multiplyScalar(-.035), .002); if (h && h.n.dot(n) < .998) return false; } return true; }
  /* blood arriving at p: mm3 of it, over a round of radius r, drawn out along tan. False if there's nothing flat to lie on */
  pour(p, mm3, r, n, tan, mat, film) {
    if (!n) { const h = this.world.sphereCast(this.t.a.copy(p).setY(p.y + .03), this.t.b.set(0, -.08, 0), .002); if (!h) return false; n = h.n; mat = h.mat; p = this.t.c.copy(p).setY(h.pos.y - .002).clone(); }
    if (n.y > .99) n = this.up || (this.up = new THREE.Vector3(0, 1, 0)); const T0 = this.tile(p, n, true, mat || 'dirt'); if (!T0) return false; const f = this.f = this.frame(p, T0.n, {}), c = this.cell, N = this.N, S = this.S; let tu = 0, tv = 0, el = 1; if (tan) { tu = tan.dot(T0.x); tv = tan.dot(T0.y); const l = Math.hypot(tu, tv); if (l > .02) { tu /= l; tv /= l; el = 1 + Math.min(2.6, l); } }
    const R = Math.max(r, c * .8), Re = R * el, i0 = Math.floor((f.u - Re) / c), i1 = Math.floor((f.u + Re) / c), j0 = Math.floor((f.v - Re) / c), j1 = Math.floor((f.v + Re) / c); let W = 0; const cells = []; const ph = Math.random() * 6.3, lob = 3 + (Math.random() * 4 | 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const du = (i + .5) * c - f.u, dv = (j + .5) * c - f.v, al = du * tu + dv * tv, d2 = (du * du + dv * dv - al * al * (1 - 1 / (el * el))) / (R * R), an = Math.atan2(dv, du), k = 1 - d2 * (1 + .3 * Math.sin(an * lob + ph)); if (k <= 0) continue; W += k; cells.push(i, j, k); } if (!W) return false;
    const h = mm3 / (W * c * c * 1e6); for (let q = 0; q < cells.length; q += 3) { const U = Math.floor(cells[q] / N), V = Math.floor(cells[q + 1] / N), T = U === T0.U && V === T0.V ? T0 : this.beside(T0, U, V, true); if (!T) continue; const k = (cells[q + 1] - V * N) * N + cells[q] - U * N; if (!T.ok[k]) continue; const a = film ? Math.max(0, film * cells[q + 2] - T.H[k]) : h * cells[q + 2]; T.H[k] = Math.min(9, T.H[k] + a); T.D[k] = Math.min(1, T.D[k] + .1 + .5 * Math.min(1, a)); T.sum += a; T.awake = T.send = true; T.still = 0; T.i0 = T.j0 = 0; T.i1 = T.j1 = N; } return true;
  }
  beside(T, U, V, make) { const key = `${T.base},${U},${V}`; const q = this.tiles.get(key); if (q || !make) return q || null; const S = this.S, t = this.t, p = t.b.copy(T.o).addScaledVector(T.x, (U - T.U + .5) * S).addScaledVector(T.y, (V - T.V + .5) * S).clone(); return this.tile(p, T.n, true, T.mat); }
  depth(p, n) { const T = this.tile(p, n || this.up || (this.up = new THREE.Vector3(0, 1, 0)), false); if (!T) return 0; const f = this.f, c = this.cell, N = this.N, i = Math.floor(f.u / c) - T.U * N, j = Math.floor(f.v / c) - T.V * N; return i < 0 || j < 0 || i >= N || j >= N ? 0 : T.H[j * N + i]; }
  // something set down in it: pushed out from under, some of it taken away. Gives back how much came off (mm)
  press(p, r, n) {
    n = n || this.up || (this.up = new THREE.Vector3(0, 1, 0)); const T = this.tile(p, n, false); if (!T) return 0; const f = this.f, c = this.cell, N = this.N, ci = f.u / c - T.U * N, cj = f.v / c - T.V * N, R = r / c, ring = []; let took = 0, cells = 0, out = 0; for (let j = Math.max(0, Math.floor(cj - R * 1.5)); j < Math.min(N, cj + R * 1.5); j++) for (let i = Math.max(0, Math.floor(ci - R * 1.5)); i < Math.min(N, ci + R * 1.5); i++) { const d = Math.hypot(i + .5 - ci, j + .5 - cj) / R, k = j * N + i; if (d < 1) { const h = T.H[k]; if (h > .05) { const mv = h * .7; T.H[k] -= mv; took += mv * .2; out += mv * .8; } cells++; } else if (d < 1.5 && T.ok[k]) ring.push(k); }
    if (out > .01) { for (const k of ring) T.H[k] += out / ring.length; T.awake = T.send = true; T.still = 0; } return cells ? took / cells * 5 : 0;
  }
  update(dt) {
    const L = this.list; if (!L.length || !(dt > 0)) return; const gl = this.renderer.getContext(); this.time = (this.time || 0) + dt; let done = 0; const n = L.length;
    for (let k = 0; k < n && done < this.per; k++) { const T = L[(this.turn + k) % n]; if (!T || !T.awake) continue; const h = Math.min(.12, this.time - (T.last === undefined ? this.time - dt : T.last)); if (h < .028) continue; T.last = this.time; this.flow(T, h); done++; } this.turn = (this.turn + 1) % Math.max(1, L.length);
    let sent = 0; for (const T of L) if (T.send && sent < this.per + 2) { this.send(T, gl); sent++; }
  }
  flow(T, dt) {
    const N = this.N, H = T.H, B = T.B, ok = T.ok, D = T.D, wall = T.tilt, k = Math.min(.23, dt * 5.5), hold = T.surf < .5 ? .5 : .62; let moved = 0, sum = 0;
    // reaching the edge of the tile: the next one is laid
    if (wall < .5 && (T.tick = (T.tick || 0) + 1) % 4 === 0) for (const [u, v, s, d] of [[1, 0, N - 1, N], [-1, 0, 0, N], [0, 1, (N - 1) * N, 1], [0, -1, 0, 1]]) { let m = 0; for (let q = 0; q < N; q++) m = Math.max(m, H[s + q * d]); if (m > hold * .8 && !this.beside(T, T.U + u, T.V + v)) { const nt = this.beside(T, T.U + u, T.V + v, true); if (nt) nt.awake = true; } if (!this.tiles.has(T.key)) return; }
    const I0 = Math.max(0, (T.i0 === undefined ? 0 : T.i0) - 2), I1 = Math.min(N - 1, (T.i1 === undefined ? N : T.i1) + 2), J0 = Math.max(0, (T.j0 === undefined ? 0 : T.j0) - 2), J1 = Math.min(N - 1, (T.j1 === undefined ? N : T.j1) + 2);
    const R = this.beside(T, T.U + 1, T.V), A = this.beside(T, T.U, T.V + 1), pair = (Ta, a, Tb, b) => { const h1 = Ta.H[a], h2 = Tb.H[b], d = h1 + Ta.B[a] - h2 - Tb.B[b]; const from = d > 0 ? h1 : h2; if (from < .06) return; const lim = from > hold ? .05 : (d > 0 ? h2 : h1) > .05 ? .12 : hold; const e = Math.abs(d) - lim; if (e <= 0) return; let q = Math.min(e * k, from * .22); if (d < 0) q = -q; Ta.H[a] = h1 - q; Tb.H[b] = h2 + q; moved += Math.abs(q); };
    if (wall < .5) { if (T.tick % 2) for (let j = J0; j < Math.min(J1, N - 1); j++) for (let i = I0; i < Math.min(I1, N - 1); i++) { const a = j * N + i; if (ok[a] && ok[a + N + 1]) pair(T, a, T, a + N + 1); if (ok[a + 1] && ok[a + N]) pair(T, a + 1, T, a + N); }
      const rs = R && R.H, as = A && A.H; for (let j = rs || as ? 0 : J0; j <= (rs || as ? N - 1 : J1); j++) for (let i = rs || as ? 0 : I0; i <= (rs || as ? N - 1 : I1); i++) { const a = j * N + i; if (!ok[a]) continue; if (i < N - 1) { if (ok[a + 1]) pair(T, a, T, a + 1); } else if (R && R.ok[j * N]) { const m = moved; pair(T, a, R, j * N); if (moved > m) { R.awake = R.send = true; R.i0 = R.j0 = 0; R.j1 = N; R.still = 0; } } if (j < N - 1) { if (ok[a + N]) pair(T, a, T, a + N); } else if (A && A.ok[i]) { const m = moved; pair(T, a, A, i); if (moved > m) { A.awake = A.send = true; A.i0 = A.j0 = 0; A.i1 = N; A.still = 0; } } } }
    else {   // a wall: what's too thick to cling slides down it, in tongues
      const Bn = this.beside(T, T.U, T.V - 1, false), tm = this.time; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * N + i, h = H[a]; if (h < .08 || !ok[a]) continue; const lane = .08 + .2 * Math.abs(Math.sin((T.U * N + i) * 1.9 + Math.sin((T.V * N + j) * .21) * 1.3)), e = h - lane; if (e <= 0) continue; const q = Math.min(h * .5, e * dt * (9 + 26 * Math.min(1, h))); moved += q; H[a] -= q; const down = j > 0 ? a - N : -1; if (down >= 0 && ok[down]) { H[down] += q; if (D[down] < .7) D[down] = Math.min(.7, D[down] + q * 3); const s = i > 0 && i < N - 1 ? (H[down - 1] > H[down + 1] ? -1 : 1) : 0; if (s && ok[down + s] && H[down + s] > .15) { H[down + s] += q * .3; H[down] -= q * .3; } } else if (down < 0 && Bn && Bn.ok[(N - 1) * N + i]) { Bn.H[(N - 1) * N + i] += q; Bn.awake = Bn.send = true; Bn.still = 0; } else { T.down += q; if (down < 0 && !Bn && T.down > .5) { const P = this.t.c.copy(T.o).addScaledVector(T.x, (i + .5) * this.cell).addScaledVector(T.y, -.5 * this.cell); T.down = 0; if (!this.pour(P.clone(), 60, .006, T.n, null, T.mat)) this.fall(P.clone().addScaledVector(T.n, .006)); } else if (T.down > 1.2) { T.down = 0; this.fall(T.o.clone().addScaledVector(T.x, (i + .5) * this.cell).addScaledVector(T.y, (j - .5) * this.cell).addScaledVector(T.n, .008)); } } } }
    // over an edge, into the ground, into the air
    const so = T.soak * dt; let i0 = N, i1 = 0, j0 = N, j1 = 0; for (let a = 0; a < H.length; a++) { let h = H[a]; if (h <= 0) continue; { const x = a % N, y = a / N | 0; if (x < i0) i0 = x; if (x > i1) i1 = x; if (y < j0) j0 = y; if (y > j1) j1 = y; } const s = Math.min(h, so * (.6 + h * .4) + dt * .0004); h -= s; if (D[a] < 1) D[a] = Math.min(1, D[a] + s * (T.surf < .5 ? 1.6 : .8)); if (h < .004) h = 0; H[a] = h; sum += h; }
    if (wall < .5 && T.o.y > .06) { const i = Math.random() * N | 0; for (let j = 0; j < N; j++) for (const a of [j * N + i, i * N + j]) if (H[a] > .55 && ok[a]) { const x = a % N, y = a / N | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= N || Y >= N || ok[Y * N + X]) continue; const q = H[a] * .5; H[a] -= q; T.down += q; if (T.down > 1) { T.down = 0; this.fall(T.o.clone().addScaledVector(T.x, (X + dx + .5) * this.cell).addScaledVector(T.y, (Y + dy + .5) * this.cell).addScaledVector(T.n, -.004)); } break; } } }
    T.i0 = i0; T.i1 = i1; T.j0 = j0; T.j1 = j1; T.sum = sum; T.send = true; T.still = moved < .02 ? T.still + dt : 0; if (T.still > 1.5 && (T.soak < .01 || sum < .5)) T.awake = false;
  }
  fall(p) { this.ps.spawn('blood', p, { count: 1, min: 1, noLod: true, dir: this.t.a.set(0, -1, 0), spread: .1, speed: [0, .05], size: [.0026, .0038], sizeK: 1, colors: this.pal.blood }); }
  send(T, gl) {
    T.send = false; const N = this.N, M = N + 2, b = this.buf, near = [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([u, v]) => this.tiles.get(`${T.base},${T.U + u},${T.V + v}`)); for (let j = -1; j <= N; j++) for (let i = -1; i <= N; i++) { let t = T, x = i, y = j; if (i < 0 && near[0]) { t = near[0]; x = N - 1; } else if (i >= N && near[1]) { t = near[1]; x = 0; } if (j < 0 && t === T && near[2]) { t = near[2]; y = N - 1; } else if (j >= N && t === T && near[3]) { t = near[3]; y = 0; } x = Math.max(0, Math.min(N - 1, x)); y = Math.max(0, Math.min(N - 1, y)); const a = y * N + x, k = ((j + 1) * M + i + 1) * 2; b[k] = t.ok[a] ? t.H[a] : 0; b[k + 1] = t.ok[a] ? t.D[a] : 0; }
    const X = (T.slot % FX.SHEET.ROW) * M, Y = (T.slot / FX.SHEET.ROW | 0) * M, P = this.renderer.properties.get(this.atlas), A = this.atlas.image.data; for (let j = 0; j < M; j++) A.set(b.subarray(j * M * 2, (j + 1) * M * 2), ((Y + j) * this.W + X) * 2); if (!P.__webglTexture) { this.atlas.needsUpdate = true; return; }
    this.renderer.state.bindTexture(gl.TEXTURE_2D, P.__webglTexture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, X, Y, M, M, gl.RG, gl.FLOAT, b);
  }
  clear() { while (this.list.length) this.drop(this.list[0]); this.mesh.count = 0; this.a.needsUpdate = true; }
};
FX.SHEET_GLSL = `
{
  if (vS.w < .5) discard;
  vec2 q = vS.xy + clamp(vC, 0., 1.) * uN; float n = fxN(vP * 130.), n2 = uFxOct > 1.5 ? fxN(vP * 420. + 5.) : .5;
  vec2 t = texture2D(uSheet, (q + vec2(n - .5, n2 - .5) * .5) / uW).rg; float h = t.r, st = t.g;
  float L = smoothstep(.08, .24, h + (n - .5) * .05), K = smoothstep(.10, .5, st + (n - .5) * .42 + (n2 - .5) * .18); if (max(L, K) < .01) discard;
  bool dirt = vS.z < .5, wood = vS.z > 1.5 && vS.z < 2.5;
  // what has soaked in: dull and dark; what still lies on top: a wet, bright skin, near black where it's deep
  vec3 stain = dirt ? vec3(.038, .0095, .0065) : wood ? vec3(.075, .009, .006) : vec3(.12, .012, .009); vec3 wet = mix(vec3(.135, .0036, .0028), vec3(.046, .0011, .0013), smoothstep(.12, 1.3, h));
  float a = max(K * (dirt ? .82 : .74), L * mix(.86, .985, smoothstep(.1, .6, h)));
  diffuseColor = vec4(mix(stain, wet, L), a); roughnessFactor = mix(dirt ? .93 : .7, .1, L * smoothstep(.12, .6, h)); metalnessFactor = 0.;
  shH = smoothstep(.05, .9, h) * .0011;
}`;
