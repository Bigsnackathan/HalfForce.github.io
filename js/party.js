/* Playing together, on top: the other players' bodies, and everything you can do to each other.
   Every player runs his own game. He says where he is thirty times a second, and the others draw him a moment in the past
   (just long enough that the next message has always arrived), so he moves smoothly whatever the connection does.
   Whoever strikes decides that it hit, because he saw it hit; whoever is struck checks that it was possible, takes the
   damage and says when he is dead. A death is the same on every screen: the body falls where he stood, cut where he was
   cut (it borrows the training dummy's insides, dummy.js). */
function makeParty(o) {   // o: { scene, camera, renderer, world, phys, dummy, props, sword, gun, avatar, fx, market, bank, snd, buzz, vr(), started(), eye(), realm(), court(), menu(), put(pos, yaw), shove(v), nudge(dx, dz), hold(v), vault(v), fresh(), equip() }
  const V3 = THREE.Vector3, Q = THREE.Quaternion, C = CANNON, B = o.bank, S = () => B.S, D = MONKEY.D, now = VAULT.now, SERIF = 'Georgia, "Times New Roman", serif', clamp = THREE.MathUtils.clamp, UP = new V3(0, 1, 0), ZERO = new V3();
  const FOE = 32, WIN = 10, foes = new Map(), me = { hp: 100, dead: 0, safe: 0, hurt: 0, k: 0, d: 0, flash: 0, by: null, struck: new Map(), held: null }; let live = false, hz = 0, sentInfo = '', won = 0, banner = null, corpseAt = 0, joinedAt = 0;
  const arr = v => [Math.round(v.x * 1000) / 1000, Math.round(v.y * 1000) / 1000, Math.round(v.z * 1000) / 1000], vec = a => Array.isArray(a) && a.length === 3 && a.every(n => typeof n === 'number' && isFinite(n) && Math.abs(n) < 400) ? new V3(a[0], a[1], a[2]) : null, unit = a => { const v = vec(a); return v && v.lengthSq() > 1e-6 ? v.normalize() : null; };
  const net = makeNet({ join: arrived, leave: left, msg: heard, bin: moved, changed: () => { o.menu().redraw(); }, info: () => ({ name: S().name, friends: S().friends }) });

  /* ---------- who's who ---------- */
  const BAD = /n[i1]gg|f[a4]g+[o0]t|k[i1]ke|c[u]nt|r[a4]pe|h[i1]tler|nazi|p[e3]d[o0]/i, clean = (n, king) => { n = String(n || '').replace(/[^A-Za-z0-9 '\-]/g, '').slice(0, 14).trim(); return !n || BAD.test(n.replace(/[ '\-]/g, '')) || (OWNER.reserved(n) && !king) ? 'Player' : king ? OWNER.NAME : n; };
  function myInfo() { const s = S(), gun = !s.sidearm ? 'none' : s.gun || 'hf9'; return { k: 'me', n: s.name, i: s.me, fur: s.fur, cloth: s.cloth, on: s.on, arm: s.arm, gun, certs: OWNER.on ? [] : s.certs.slice(-12) }; }
  function tellInfo(p) { const m = myInfo(); if (p) { net.send(m, p); return; } const j = JSON.stringify(m); if (j !== sentInfo) { sentInfo = j; net.send(m); } }
  async function info(f, m) {
    f.raw = m; const king = f.king, ok = new Set(); if (!king && Array.isArray(m.certs)) for (const c of m.certs.slice(0, 12)) { const g = typeof c === 'string' && await OWNER.open(c); if (g && g.i) ok.add(g.i); } if (!foes.has(f.id) || f.raw !== m) return;
    const own = id => { const d = ARMS.by[id]; return d && (d.tier < 5 || king || ok.has(id)) ? id : 'longsword'; }, gun = m.gun === 'none' ? null : ARSENAL.by[m.gun] && (king || ok.has(m.gun)) ? m.gun : 'hf9', on = {}; for (const s of WEAR.SLOTS) { const id = m.on && m.on[s]; on[s] = WEAR.by[id] && WEAR.by[id].slot === s ? id : null; }
    f.name = clean(m.n, king); f.pid = /^[A-Z0-9]{12}$/.test(m.i) ? m.i : null; f.look = { fur: clamp(m.fur | 0, 0, WEAR.FURS.length - 1), cloth: clamp(m.cloth | 0, 0, WEAR.CLOTHS.length - 1), on }; f.w.dress(on); f.w.dye(f.look.fur, f.look.cloth); const lk = f.look.fur + '/' + f.look.cloth; if (lk !== f.lk) { f.lk = lk; if (f.flat) detail(f, true); flatten(f); } f.w.root.traverse(q => { q.castShadow = false; });
    const arm = own(m.arm); if (arm !== f.arm) { f.arm = arm; if (f.blade) kill(f.blade); f.blade = ARMS.model(arm); f.root.add(f.blade); foeBlade(f); } if (gun !== f.gun) { f.gun = gun; if (f.piece) f.root.remove(f.piece); f.piece = gun ? gun === 'hf9' || gun === 'gilded' ? o.gun.likeness(gun === 'gilded') : ARSENAL.model(gun) : null; if (f.piece) { f.piece.traverse(q => { q.castShadow = false; }); f.root.add(f.piece); } } f.tagKey = ''; o.menu().redraw();
  }
  const kill = g => { if (g.parent) g.parent.remove(g); g.traverse(q => { if (q.isMesh) q.geometry.dispose(); }); };

  /* ---------- a body for each of them ---------- */
  const card = (w, h, W, H, par) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false })); par.add(m); return { m, g: c.getContext('2d'), t, W, H }; };
  function arrived(p) {
    if (!live) { live = true; o.dummy.vanish(); o.realm().show(); joinedAt = now(); }
    const root = new THREE.Group(); o.scene.add(root); const mk = MONKEY.make(root, o.renderer, { stretch: 1.9 }), av = { P: mk.P, HEAD_LAYER: 0, torsoPos: new V3(0, -9, 0), torsoQuat: new Q(), K: 1 };
    const f = { id: p.id, p, root, mk, av, w: WEAR.wardrobe(root, av), name: '…', king: false, look: { fur: 0, cloth: 0, on: {} }, arm: '', gun: '', snaps: [], off: null, jit: 0, delay: 90, hp: 100, dead: false, safe: false, k: 0, d: 0, vel: new V3(), last: new V3(), K: 1, level: 'yard', seen: false, clash: 0, cool: 0, busy: { n: 0, t: now() }, ch: null, tag: card(.5, .19, 512, 194, root), tagKey: '', props: 0 };
    const h = { pos: new V3(0, .3, 0), quat: new Q(), grip: .8, trig: .75 }; for (let i = 0; i < 20; i++) mk.pose({ headPos: new V3(0, .8, 0), headQuat: new Q(), torsoPos: new V3(0, .35, 0), torsoQuat: new Q(), hands: [h, h] }, .05); root.updateMatrixWorld(true); for (const n of ['handL', 'handR']) MONKEY.bake(mk.P[n]);   // (fists: one mesh each)
    for (const n in mk.P) { mk.P[n].userData.box = SLICER.localBox(mk.P[n]); } root.visible = false; o.fx.ch.attachMonkey(mk, 'foe'); f.tag.m.renderOrder = 7; foes.set(p.id, f);
    f.ch = net.secret(); net.send({ k: 'who', c: f.ch }, p); tellInfo(p); if (net.leader() === net.me) net.send({ k: 'sc', L: board().map(r => [r.id, r.k, r.d]) }, p); shareProps(p);
    if (foes.size === 1 && !net.room.made) respawn(true); feed(null, 'someone is coming in'); o.snd.door(); o.menu().redraw();
  }
  function left(p, why) {
    const f = foes.get(p.id); if (!f) return; foes.delete(p.id); feed(f, why === 'lost' ? 'lost connection' : why === 'blocked' ? 'is blocked' : 'left'); if (f.body) o.phys.W.removeBody(f.body); for (const n in f.mk.P) f.root.remove(f.mk.P[n]); o.scene.remove(f.root); f.root.traverse(q => { if (q.isMesh && !q.geometry.userData.shared && !q.userData.src) q.geometry.dispose(); }); f.tag.t.dispose(); if (me.held && me.held.by === p.id) me.held = null; for (const i of [0, 1]) if (grabs[i] && grabs[i].f === f) grabs[i] = null;
    for (const q of loose) if (q.owner === p.id) { if (net.leader() === net.me) claim(q); else q.owner = null; } o.menu().redraw();
    if (!foes.size) { live = false; setTimeout(() => { if (!live) { o.fresh(); o.realm().show(); } }, 1200); me.hp = 100; if (me.dead) respawn(); }
  }
  /* From more than a couple of metres a player is drawn as one skinned mesh to each material (five or so draws instead of
     forty, and again for each eye and the shadows). Close to, he's his real parts, which can wear blood. */
  const skinM = new Map(), skinOf = m => { let k = skinM.get(m); if (!k) { k = m.clone(); k.skinning = true; k.onBeforeCompile = m.onBeforeCompile; skinM.set(m, k); } return k; };
  function flatten(f) {
    if (f.flat) { for (const m of f.flat) { f.root.remove(m); m.geometry.dispose(); } if (f.sk) f.sk.dispose(); } const names = Object.keys(f.mk.P), sets = new Map(); f.fine = []; f.root.updateMatrixWorld(true);
    names.forEach((n, bi) => { const part = f.mk.P[n], inv = new THREE.Matrix4().copy(part.matrixWorld).invert(); part.traverse(m => { if (!m.isMesh || m.userData.src || (!m.visible && !(f.hid && f.hid.has(m)))) return; f.fine.push(m); const mat = o.fx.dms.origOf(m.material) || m.material; if (!sets.has(mat)) sets.set(mat, []); sets.get(mat).push([m, bi, inv.clone().multiply(m.matrixWorld)]); }); });
    f.hid = new Set(f.fine); f.sk = new THREE.Skeleton(names.map(n => f.mk.P[n]), names.map(() => new THREE.Matrix4())); f.flat = []; const v = new V3(), nm = new THREE.Matrix3();
    for (const [mat, L] of sets) { let n = 0; for (const [m] of L) n += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), Cc = mat.vertexColors ? new Float32Array(n * 3).fill(1) : null, I = new Uint8Array(n * 4), W = new Uint8Array(n * 4); let at = 0;
      for (const [m, bi, mx] of L) { const g = m.geometry, ix = g.index, a = g.attributes, c = ix ? ix.count : a.position.count; nm.getNormalMatrix(mx); for (let i = 0; i < c; i++, at++) { const j = ix ? ix.getX(i) : i; v.fromBufferAttribute(a.position, j).applyMatrix4(mx); P[at * 3] = v.x; P[at * 3 + 1] = v.y; P[at * 3 + 2] = v.z; if (a.normal) { v.fromBufferAttribute(a.normal, j).applyMatrix3(nm).normalize(); N[at * 3] = v.x; N[at * 3 + 1] = v.y; N[at * 3 + 2] = v.z; } if (a.uv) { U[at * 2] = a.uv.getX(j); U[at * 2 + 1] = a.uv.getY(j); } if (Cc && a.color) { Cc[at * 3] = a.color.getX(j); Cc[at * 3 + 1] = a.color.getY(j); Cc[at * 3 + 2] = a.color.getZ(j); } I[at * 4] = bi; W[at * 4] = 255; } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); if (Cc) g.setAttribute('color', new THREE.BufferAttribute(Cc, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4, true));
      const s = new THREE.SkinnedMesh(g, skinOf(mat)); s.bindMode = 'detached'; s.bind(f.sk, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = s.receiveShadow = true; f.root.add(s); f.flat.push(s); }
    f.near = null;
  }
  function detail(f, near) { if (f.near === near || !f.flat) return; f.near = near; for (const m of f.fine) m.visible = near; for (const m of f.flat) m.visible = !near; }
  // his blade is solid to yours
  function foeBlade(f) {
    if (f.body) { o.phys.W.removeBody(f.body); f.body = null; } const d = ARMS.by[f.arm], L = d.L, k = f.K, h = !!L.haft, y0 = L.BLADE0 * k, y1 = L.TIP * k, b = f.body = new C.Body({ mass: 0, type: C.Body.KINEMATIC, collisionFilterGroup: FOE, collisionFilterMask: 0 });
    b.addShape(new C.Box(new C.Vec3(d.w * .8 * k, (y1 - y0) / 2, (h ? .03 : .013) * k)), new C.Vec3(0, (y0 + y1) / 2, 0)); if (h) b.addShape(new C.Box(new C.Vec3(.017 * k, (y0 - L.GRIP1 * k) / 2, .017 * k)), new C.Vec3(0, (y0 + L.GRIP1 * k) / 2, 0)); else b.addShape(new C.Box(new C.Vec3(.1 * k, .012 * k, .014 * k)), new C.Vec3(0, L.GUARD * k, 0));
    b.position.set(0, -90, 0); b.fx = { kind: 'foe', mat: 'metal' }; b.foe = f; f.bk = k; o.phys.W.addBody(b);
    b.addEventListener('collide', e => { if (e.body !== o.sword.body) return; let v = 0; try { v = Math.abs(e.contact.getImpactVelocityAlongNormal()); } catch (er) {} const t = now(); if (v < .5) return; const was = t - f.clash; f.clash = t; if (was < 160) return; const c = e.contact, at = new V3(c.bi.position.x + c.ri.x, c.bi.position.y + c.ri.y, c.bi.position.z + c.ri.z); clash(at, v); net.send({ k: 'clash', p: arr(at), v: Math.round(v * 10) / 10 }); });
  }
  o.sword.body.collisionFilterMask |= FOE;
  function clash(at, v) { const k = Math.min(1, v / 6), n = o.eye().clone().sub(at).normalize(); o.fx.emit({ type: 'bullet', pos: at, n, mat: 'metal', dir: n.clone().negate(), loose: true }); o.snd.clash(k, far(at)); if (o.sword.S.state === 'held') o.buzz(.4 + .6 * k, 45); }
  const far = p => 1 / (1 + Math.max(0, p.distanceTo(o.eye()) - 1) * .22);

  /* ---------- where everyone is: 70-odd bytes, thirty times a second ---------- */
  const buf = new DataView(new ArrayBuffer(96)), qv = new V3(), base = l => l === 'market' ? o.market.O : ZERO;
  const wq = (at, q) => { const a = [q.x, q.y, q.z, q.w]; let m = 0; for (let i = 1; i < 4; i++) if (Math.abs(a[i]) > Math.abs(a[m])) m = i; const s = a[m] < 0 ? -1 : 1; let u = m; for (let i = 0; i < 4; i++) if (i !== m) u = u * 1024 + Math.round(clamp(a[i] * s * .70710678 + .5, 0, 1) * 1023); buf.setUint32(at, u >>> 0); }, rq = (d, at) => { let u = d.getUint32(at); const c = [u & 1023, (u >>> 10) & 1023, (u >>> 20) & 1023], m = u >>> 30, a = [0, 0, 0, 0]; let s = 0; for (let i = 3; i >= 0; i--) if (i !== m) { const v = (c.shift() / 1023 - .5) * 1.41421356; a[i] = v; s += v * v; } a[m] = Math.sqrt(Math.max(0, 1 - s)); return new Q(a[0], a[1], a[2], a[3]).normalize(); };
  const i16 = v => clamp(Math.round(v), -32767, 32767) || 0, wp = (at, v, k) => { buf.setInt16(at, i16(v.x * k)); buf.setInt16(at + 2, i16(v.y * k)); buf.setInt16(at + 4, i16(v.z * k)); }, rp = (d, at, k) => new V3(d.getInt16(at) / k, d.getInt16(at + 2) / k, d.getInt16(at + 4) / k);
  function speak() {
    const P = o.avatar.P, K = POW.size, l = o.realm().level, O = base(l), h = P.head.position, sw = o.sword.S, g = o.gun, k = 8000 / Math.max(1, K);
    buf.setUint8(0, 1); buf.setUint32(1, now() >>> 0); buf.setUint8(5, (l === 'market' ? 1 : 0) | (o.vr() ? 2 : 0) | (me.dead ? 4 : 0) | (sw.state === 'held' ? 8 : 0) | (g.worn || g.S.where === 'hand' ? 16 : 0) | (now() < me.safe ? 32 : 0) | (document.hidden ? 64 : 0)); buf.setUint8(6, Math.round(me.hp)); buf.setUint8(7, Math.round(K * 50));
    wp(8, qv.copy(h).sub(O), 1000); wq(14, P.head.quaternion); wp(18, qv.copy(o.avatar.torsoPos).sub(h), k); wq(24, o.avatar.torsoQuat); wp(28, qv.copy(P.handL.position).sub(h), k); wq(34, P.handL.quaternion); wp(38, qv.copy(P.handR.position).sub(h), k); wq(44, P.handR.quaternion); wp(48, qv.copy(sw.pos).sub(O), 1000); wq(54, sw.quat); wp(58, qv.copy(g.S.pos).sub(O), 1000); wq(64, g.S.quat); net.bin(buf.buffer.slice(0, 68));
  }
  function moved(p, d) {
    const f = foes.get(p.id); if (!f || d.byteLength < 3) return; if (d.getUint8(0) === 2) { hearProps(f, d); return; } if (d.getUint8(0) !== 1 || d.byteLength !== 68) return;
    const t = d.getUint32(1), n = now(), lag = n - t, L = f.snaps; if (f.off === null || Math.abs(lag - f.off) > 4000) { f.off = lag; L.length = 0; } else f.off = lag < f.off ? lag : f.off + (lag - f.off) * .004; f.jit += (Math.abs(lag - f.off) - f.jit) * .06; if (L.length && t <= L[L.length - 1].t) return;
    const b = d.getUint8(5), l = b & 1 ? 'market' : 'yard', O = base(l), K = clamp(d.getUint8(7) / 50, .4, 5), k = 8000 / Math.max(1, K), h = rp(d, 8, 1000).add(O), s = { t, l, K: f.king ? K : 1, hp: d.getUint8(6), dead: !!(b & 4), held: !!(b & 8), gun: !!(b & 16), safe: !!(b & 32), away: !!(b & 64), h, hq: rq(d, 14), tp: rp(d, 18, k).add(h), tq: rq(d, 24), l0: rp(d, 28, k).add(h), l1: rq(d, 34), r0: rp(d, 38, k).add(h), r1: rq(d, 44), s0: rp(d, 48, 1000).add(O), s1: rq(d, 54), g0: rp(d, 58, 1000).add(O), g1: rq(d, 64) };
    if (f.kd && !s.dead) { if (n - f.kd > 700) f.kd = 0; else s.dead = true; } L.push(s); if (L.length > 24) L.shift();
  }
  const H = [{ pos: new V3(), quat: new Q(), grip: .8, trig: .8 }, { pos: new V3(), quat: new Q(), grip: .8, trig: .8 }], hp = new V3(), hq = new Q(), v0 = new V3(), v1 = new V3(), v2 = new V3(), q0 = new Q();
  function show(f, dt) {
    const L = f.snaps, n = now(); f.delay += (clamp(62 + f.jit * 2.4, 66, 260) - f.delay) * Math.min(1, dt * 1.5); if (!L.length) { f.root.visible = false; return; }
    const T = n - f.off - f.delay; while (L.length > 2 && L[1].t <= T) L.shift(); let a = L[0], b = L[1] || a, u = b.t > a.t ? (T - a.t) / (b.t - a.t) : 0; if (L.length < 2 || T < a.t) u = Math.max(0, L.length < 2 ? 0 : u); u = Math.min(u, 1 + Math.min(.12, .12) * 1000 / Math.max(16, b.t - a.t)); if (b.l !== a.l || a.h.distanceTo(b.h) > 2.5 * b.K || b.t - a.t > 700) { a = b; u = 0; }   // (a jump is a jump; past the last word he keeps going for an eighth of a second)
    const mix = (o1, x, y) => o1.copy(x).lerp(y, u), rot = (o1, x, y) => o1.copy(x).slerp(y, Math.min(1.5, u)); f.now = b; f.level = b.l; f.hp = b.hp; f.dead = b.dead; f.safe = b.safe; f.away = b.away; if (Math.abs(f.K - b.K) > .01) { f.K = f.av.K = b.K; if (f.arm) foeBlade(f); }
    const see = b.l === o.realm().level && !b.dead; f.root.visible = see; f.seen = see; mix(hp, a.h, b.h); if (dt > 0) { v0.copy(hp).sub(f.last).divideScalar(dt); if (v0.length() > 25) v0.set(0, 0, 0); f.vel.lerp(v0, .35); } f.last.copy(hp);
    if (!see) { if (f.body) { f.body.collisionFilterMask = 0; f.body.position.y = -90; } return; }
    rot(hq, a.hq, b.hq); mix(f.av.torsoPos, a.tp, b.tp); rot(f.av.torsoQuat, a.tq, b.tq); mix(H[0].pos, a.l0, b.l0); rot(H[0].quat, a.l1, b.l1); mix(H[1].pos, a.r0, b.r0); rot(H[1].quat, a.r1, b.r1); f.mk.pose({ headPos: hp, headQuat: hq, torsoPos: f.av.torsoPos, torsoQuat: f.av.torsoQuat, hands: H, K: f.K }, dt); f.w.update(dt);
    if (f.blade) { mix(f.blade.position, a.s0, b.s0); rot(f.blade.quaternion, a.s1, b.s1); f.blade.scale.setScalar(f.K); const y = f.body, solid = b.held && dt > 0; if (y) { const p = f.blade.position, q = f.blade.quaternion; if (solid && y.collisionFilterMask) { y.velocity.set(clamp((p.x - y.position.x) / dt, -14, 14), clamp((p.y - y.position.y) / dt, -14, 14), clamp((p.z - y.position.z) / dt, -14, 14)); } else y.velocity.set(0, 0, 0); y.position.set(p.x, solid ? p.y : -90, p.z); y.quaternion.set(q.x, q.y, q.z, q.w); y.collisionFilterMask = solid && !me.dead ? o.phys.G.SWORD : 0; y.aabbNeedsUpdate = true; } }
    if (f.piece) { f.piece.visible = b.gun; mix(f.piece.position, a.g0, b.g0); rot(f.piece.quaternion, a.g1, b.g1); f.piece.scale.setScalar(f.K); }
    if (f.crown) { f.crown.position.copy(hp); f.crown.position.y += (f.look.on.hat ? .4 : .235) * f.K + Math.sin(n * .0018) * .009; f.crown.rotation.set(Math.sin(n * .0011) * .05, n * .0008, .06); f.crown.scale.setScalar(f.K); }
    const key = [f.name, f.king, Math.ceil(f.hp / 5), f.away, f.k].join(); if (key !== f.tagKey) { f.tagKey = key; tag(f); } const m = f.tag.m, e = o.eye(), dist = e.distanceTo(hp); m.position.copy(hp); m.position.y += ((f.look.on.hat ? .5 : .3) + (f.king ? .17 : 0)) * f.K; m.quaternion.setFromEuler(new THREE.Euler(0, Math.atan2(e.x - hp.x, e.z - hp.z), 0)); m.scale.setScalar(clamp(dist * .26, .75, 2.4) * Math.max(1, f.K * .8)); m.visible = !third(e, f);
  }
  const third = () => false;
  function tag(f) { const g = f.tag.g; g.clearRect(0, 0, 512, 194); if (f.king) o.court().sign(g, 216, 0, 80); const y = f.king ? 104 : 96; g.font = `700 60px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#1a0d06'; const s = f.away ? f.name + ' (away)' : f.name; g.strokeText(s, 256, y); g.fillStyle = f.king ? o.court().gold(g, y - 30, y + 30) : '#f7e9c6'; g.fillText(s, 256, y); if (f.hp < 100) { g.fillStyle = 'rgba(20,8,4,.85)'; g.fillRect(126, 146, 260, 26); g.fillStyle = f.hp > 50 ? '#6fae3a' : f.hp > 25 ? '#dba62c' : '#c3261c'; g.fillRect(131, 151, 250 * f.hp / 100, 16); } f.tag.t.needsUpdate = true; }

  /* ---------- hitting: capsules round each part, against blades, bullets, fists and flying furniture ---------- */
  const caps = [], seg = (n, a, b, r) => ({ n, a, b, r });
  function body(P, tp, tq, K) { const up = v0.copy(UP).applyQuaternion(tq), L = [seg('head', P.head.position.clone().addScaledVector(up, -.03 * K), P.head.position.clone().addScaledVector(up, .06 * K), .135 * K), seg('torso', tp.clone().addScaledVector(up, -.17 * K), tp.clone().addScaledVector(up, .17 * K), .15 * K)]; for (const s of ['L', 'R']) { const e = P['fore' + s].position, w = P['hand' + s].position; L.push(seg('upper' + s, P['upper' + s].position.clone(), e.clone(), .055 * K), seg('fore' + s, e.clone(), w.clone(), .05 * K)); } return L; }
  const capsOf = f => f.capT === frameNo ? f.caps : (f.capT = frameNo, f.caps = body(f.mk.P, f.av.torsoPos, f.av.torsoQuat, f.K)), partOf = (P, n) => P[n === 'torso' ? 'torsoL' : n]; let frameNo = 0;
  // the nearest points of two segments: { d, s, t }
  function near(p1, q1, p2, q2) { const d1 = v0.copy(q1).sub(p1), d2 = v1.copy(q2).sub(p2), r = v2.copy(p1).sub(p2), a = d1.lengthSq(), e = d2.lengthSq(), f = d2.dot(r), c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b; let s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0, t = e > 1e-9 ? (b * s + f) / e : 0; if (t < 0) { t = 0; s = a > 1e-9 ? clamp(-c / a, 0, 1) : 0; } else if (t > 1) { t = 1; s = a > 1e-9 ? clamp((b - c) / a, 0, 1) : 0; } const x = p1.x + d1.x * s - p2.x - d2.x * t, y = p1.y + d1.y * s - p2.y - d2.y * t, z = p1.z + d1.z * s - p2.z - d2.z * t; return { d: Math.sqrt(x * x + y * y + z * z), s, t }; }
  const ripe = f => f.seen && !f.dead && !f.safe && !f.kd && !me.dead;
  function strike(f, part, dmg, at, dir, how, v, n) {   // I hit him
    dmg = Math.round(dmg); if (dmg < 1) return; const m = { k: 'hit', to: f.id, a: part, h: dmg, p: arr(at), d: arr(dir), w: how, v: Math.round(v * 10) / 10 }; if (n) m.n = arr(n); net.send(m); me.struck.set(f.id, now()); blood(f.mk.P, m, at, dir, n, true); if (how !== 'push') { hitmark(); o.buzz(how === 'shot' ? .4 : .8, 50); }
  }
  function blood(P, m, at, dir, n, mine) {
    const obj = partOf(P, m.a); if (!obj) return; const k = clamp(m.h / 60, .15, 1), vol = far(at); if (m.w === 'shot') { o.fx.emit({ type: 'shot', obj, at: at.clone(), dir: dir.clone(), exit: m.h > 20 ? at.clone().addScaledVector(dir, m.a === 'torso' ? .24 : .15) : null, head: m.a === 'head' }); o.snd.flesh(.9 * vol); }
    else if (m.w === 'edge') { o.fx.emit({ type: 'wound', obj, at: at.clone(), dirIn: dir.clone(), n: n ? n.clone() : new V3(0, 1, 0), frac: .25 + .5 * k, depth: .02 + .07 * k, gain: .05 + .2 * k, speed: m.v, kind: 'slash', w: {}, own: !!mine }); o.snd.slash((.4 + .6 * k) * vol); }
    else { o.snd.thud((.5 + .8 * k) * vol); if (m.h > 24) o.fx.emit({ type: 'shot', obj, at: at.clone(), dir: dir.clone(), exit: null, head: false }); }
  }
  let quiet = 0;
  function swing() {   // my blade, over the whole of its path since the last frame
    const s = o.sword.S; if (s.state !== 'held') return; if (o.drawing()) { quiet = now() + 120; return; } if (now() < quiet) return;   // (the F key's draw whips the blade off the back: that isn't a cut)
    const d = o.sword.def || ARMS.by.longsword, A = s.prevBlade, Z = s.blade, mvd = Math.max(A[1].distanceTo(Z[1]), A[0].distanceTo(Z[0])); if (mvd > 3 || mvd < .004) return; const steps = Math.min(10, 1 + Math.floor(mvd / .06)), t = now();
    for (const f of foes.values()) { if (!ripe(f) || t < f.cool || f.last.distanceTo(Z[0]) > 2.6 * Math.max(1, POW.size, f.K)) continue; let best = null;
      for (let i = 1; i <= steps; i++) { const u = i / steps, a = A[0].clone().lerp(Z[0], u), b = A[1].clone().lerp(Z[1], u); for (const c of capsOf(f)) { const h = near(a, b, c.a, c.b), r = h.d - c.r - .01; if (r < 0 && (!best || (c.n === 'head' && best.c.n !== 'head') || (c.n[0] !== 'f' && c.n[0] !== 'u' && best.c.n !== 'head' && r < best.r))) best = { r, c, h, a, b }; } if (best) break; }
      if (!best) continue; const v = s.v[0].clone().lerp(s.v[1], best.h.s), w = s.vPrev[0].clone().lerp(s.vPrev[1], best.h.s); if (w.lengthSq() > v.lengthSq()) v.copy(w); v.sub(f.vel); const sp = Math.min(9.5, v.length()); if (sp < 1.7) continue; f.cool = t + 290; if (t - f.clash < 130) continue;   // (he caught it on his blade)
      const c = best.c, mult = c.n === 'head' ? 1.5 : c.n === 'torso' ? 1 : .62, dmg = (d.edge ? (sp - 1.3) * 6 * Math.pow(d.cut, .6) : (sp - 1.3) * 4.9 * Math.pow(d.hit || 1, .55)) * mult * POW.dmg, at = best.a.clone().lerp(best.b, best.h.s), dir = v.clone().normalize(), along = best.b.clone().sub(best.a).normalize(), n = along.cross(dir); if (n.lengthSq() < .01) n.set(0, 1, 0); n.normalize();
      strike(f, c.n, dmg, at, dir, d.edge ? 'edge' : 'blunt', sp, n); }
  }
  // a bullet's flight from p along d for L metres: who does it meet first?
  function inWay(p, d, L) { let best = null; const q = p.clone().addScaledVector(d, L); for (const f of foes.values()) if (ripe(f)) for (const c of capsOf(f)) { const h = near(p, q, c.a, c.b); if (h.d < c.r) { const t = Math.max(0, h.s * L - Math.sqrt(c.r * c.r - h.d * h.d)); if (!best || t < best.t) best = { t, pos: p.clone().addScaledVector(d, t), n: d.clone().negate(), what: 'foe', ref: { f, part: c.n }, key: f }; } } return best; }
  const shotAt = (ref, pos, dir, dmg) => strike(ref.f, ref.part, (ref.part === 'head' ? 72 : ref.part === 'torso' ? 26 : 14) * dmg, pos, dir, 'shot', 9);
  function punch(p, f0, reach) { const q = p.clone().addScaledVector(f0, reach); for (const f of foes.values()) if (ripe(f)) for (const c of capsOf(f)) if (near(p, q, c.a, c.b).d < c.r + .04) { strike(f, c.n, (c.n === 'head' ? 17 : 11) * POW.dmg * Math.max(1, POW.size), c.a.clone().lerp(c.b, .5).addScaledVector(f0, -c.r), f0, 'blunt', 4); return true; } return false; }
  function shove(p, f0) { for (const f of foes.values()) if (ripe(f) && f.last.distanceTo(p) < 1.1 * Math.max(1, POW.size)) { strike(f, 'torso', 2, f.av.torsoPos.clone(), f0, 'push', 8); o.snd.thud(.6); return true; } return false; }
  // VR: bare hands. A fist that lands hurts, and pushes you back off him too
  const hands = [{ p: new V3(), v: new V3(), t: 0 }, { p: new V3(), v: new V3(), t: 0 }];
  function fists(dt, free) { if (dt <= 0) return; const t = now(); [o.avatar.P.handL, o.avatar.P.handR].forEach((h, i) => { const k = hands[i]; v0.copy(h.position).sub(k.p).divideScalar(dt); if (v0.length() < 30) k.v.lerp(v0, .5); else k.v.set(0, 0, 0); k.p.copy(h.position); if (!free || !free[i] || t < k.t || !o.vr()) return; for (const f of foes.values()) { if (!ripe(f)) continue; const v = k.v.clone().sub(f.vel), sp = v.length(); if (sp < 2) continue; for (const c of capsOf(f)) if (near(k.p, k.p, c.a, c.b).d < c.r + .055 * POW.size) { k.t = t + 320; const dir = v.clone().normalize(); strike(f, c.n, Math.min(24, (sp - 1.4) * 5) * (c.n === 'head' ? 1.4 : c.n === 'torso' ? 1 : .6) * POW.dmg * Math.max(1, POW.size), k.p.clone(), dir, 'blunt', sp); o.vault(dir.multiplyScalar(-Math.min(2.2, sp * .3))); return; } } }); }

  /* ---------- being hit ---------- */
  function struck(f, m) {
    const at = vec(m.p), dir = unit(m.d), n = m.n ? unit(m.n) : null; if (!at || !dir || typeof m.h !== 'number' || !['edge', 'blunt', 'shot', 'push'].includes(m.w)) return; const mine = m.to === net.me, t = foes.get(m.to), P = mine ? o.avatar.P : t && t.mk.P; if (!P || !partOf(P, m.a)) return;
    if (!mine) { if (t.seen) blood(P, m, at, dir, n); return; } if (me.dead || now() < me.safe || o.realm().level !== f.level) return;
    // could he have? close enough, not too hard for what he carries, not too often
    const big = Math.max(1, f.K, POW.size), arm = ARMS.by[f.arm] || ARMS.by.longsword, g = ARSENAL.by[f.gun], cap = f.king ? 1e4 : m.w === 'shot' ? 76 * (g ? g.dmg : 1) : m.w === 'edge' ? 115 * Math.pow(arm.cut || 1, .6) : m.w === 'push' ? 2 : 84 * Math.pow(Math.max(1, arm.hit || 1), .55), h = clamp(m.h, 0, cap); if (at.distanceTo(o.avatar.torsoPos) > 1.5 * big || (m.w !== 'shot' && f.last.distanceTo(o.avatar.torsoPos) > 3.4 * big)) return;
    const T = now(); f.budget = Math.min(260, (f.budget === undefined ? 260 : f.budget) + (T - (f.bt || T)) * .13); f.bt = T; if (!f.king && h > f.budget + 1) return; f.budget -= h;
    blood(P, m, at, dir, n); me.hp = Math.max(0, me.hp - h); me.hurt = T; me.flash = Math.min(1, me.flash + .25 + h / 60); o.buzz(Math.min(1, .4 + h / 50), 90); o.snd.hurt(clamp(h / 50, .2, 1)); const k = m.w === 'push' ? 4.6 : m.w === 'shot' ? .8 + h * .015 : 1 + h * .045, v = dir.clone().multiplyScalar(Math.min(f.king ? 14 : 5, k) / Math.sqrt(POW.size)); v.y = Math.max(v.y * .5, 0) + Math.min(2.5, k * .35); o.shove(v);
    if (me.hp <= 0) die(f, m);
  }
  function die(f, m) {
    if (me.dead) return; me.dead = now(); me.d++; me.held = null; for (const i of [0, 1]) letGo(i); const how = m ? m.w : 'fall', d = { k: 'die', by: f ? f.id : null, w: how, a: m ? m.a : 'torso', p: m ? m.p : arr(o.avatar.torsoPos), d: m ? m.d : [0, 0, 1], n: m && m.n, h: m ? Math.round(m.h) : 0, v: m ? m.v : 0 }; if (f) { f.k++; me.by = f; } net.send(d); o.props.release(0); o.props.release(1); o.disarm();
    fall({ P: o.avatar.P, tp: o.avatar.torsoPos, tq: o.avatar.torsoQuat, K: POW.size, look: { fur: S().fur, cloth: S().cloth }, vel: ZERO }, d); feedKill(f, null, how); o.avatar.root.visible = false; if (f) score(f.id); o.menu().redraw();
  }
  function heDied(f, m) {
    if (f.kd || f.dead) return; f.kd = now(); f.d++; const by = m.by === net.me ? null : foes.get(m.by); if (m.by === net.me) { if (now() - (me.struck.get(f.id) || -1e9) < 12000) { me.k++; const kind = m.w === 'blunt' || m.w === 'push' ? 'o' : 'k'; if (B.earn(kind)) { o.realm().pop(kind, B.EACH, f.last); o.snd.coin(kind); } o.buzz(1, 140); score(net.me); } } else if (by) { by.k++; score(by.id); }
    const s = f.now; if (f.seen && s) fall({ P: f.mk.P, tp: f.av.torsoPos, tq: f.av.torsoQuat, K: f.K, look: f.look, vel: f.vel }, m); f.root.visible = false; f.seen = false; for (const n in f.mk.P) { const c = o.fx.ch.get(f.mk.P[n]); if (c) c.clear(); } feedKill(m.by === net.me ? null : by, f, m.w, m.by === net.me); o.menu().redraw();
  }
  // the body goes down where he stood
  function fall(w, m) {
    const dir = unit(m.d) || new V3(0, 0, 1), at = vec(m.p) || w.tp.clone(), n = m.n && unit(m.n); corpseAt = now(); const dm = o.dummy; dm.corpse(w, dir, 1 + Math.min(4, (m.h || 0) * .03)); const pc = q => dm.pieces.find(p => p.name === q), part = pc(m.a === 'torso' ? 'torsoL' : m.a); if (!part) return; toCut = [part, m, dir, at, n];   // (the cut itself waits for the next frame, so that neither is long)
  }
  let toCut = null; function sever(part, m, dir, at, n) {
    const dm = o.dummy; if (!dm.pieces.includes(part)) return; part.obj.updateMatrixWorld(true);
    try { if (m.w === 'edge') { const head = m.a === 'head', c = new V3(); part.obj.userData.box.getCenter(c); if (head) c.y = -.1; else if (m.a === 'torso' && m.h < 34) { dm.wound(part.obj, new THREE.Plane().setFromNormalAndCoplanarPoint(n || UP, at), at, dir, .12, 'slash', 5); return; } dm.cut(part.obj, new THREE.Plane().setFromNormalAndCoplanarPoint(head ? new V3(.1, 1, .05).normalize().transformDirection(part.obj.matrixWorld) : n || UP, head ? c.applyMatrix4(part.obj.matrixWorld) : at.clone().lerp(c.applyMatrix4(part.obj.matrixWorld), .6)), dir, 6); } else if (m.w === 'shot') dm.shoot(part, at, dir, 1); } catch (e) { console.warn('fall', e); }
  }
  const SPOTS = [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i / 8 * Math.PI * 2 + .39; return [Math.sin(a) * 6.4, Math.cos(a) * 6.4]; });
  function respawn(first) {
    const L = SPOTS.map(([x, z]) => { let d = 9; for (const f of foes.values()) if (f.level === 'yard' && !f.dead) d = Math.min(d, Math.hypot(f.last.x - x, f.last.z - z)); return [d + VAULT.fair() * 2.5, x, z]; }).sort((a, b) => b[0] - a[0])[0]; me.dead = 0; me.hp = 100; me.flash = 0; me.safe = now() + 2200; me.hurt = 0; o.avatar.root.visible = true; if (o.realm().level === 'yard') o.put(new V3(L[1], 0, L[2]), Math.atan2(L[1], L[2])); o.fx.ch.clear('player'); o.menu().redraw();
  }

  /* ---------- the score: first to ten ---------- */
  const board = () => [{ id: net.me, n: S().name, k: me.k, d: me.d, me: true, king: OWNER.on, ping: 0 }, ...[...foes.values()].map(f => ({ id: f.id, n: f.name, k: f.k, d: f.d, f, king: f.king, ping: Math.round(f.p.rtt) }))].sort((a, b) => b.k - a.k || a.d - b.d);
  function score() { if (net.leader() !== net.me || won) return; const t = board()[0]; if (t.k >= WIN) { net.send({ k: 'win', id: t.id }); win(t.id); } }
  function win(id) { if (won) return; won = now(); const mine = id === net.me, f = foes.get(id); o.court().say(mine ? 'You win' : (f ? f.name : 'Someone') + ' wins', mine ? 'first to ten' : 'next round in a moment', mine, 5); if (mine) { o.snd.win(4); B.prize(); } else o.snd.win(1); }
  function newRound() { won = 0; me.k = me.d = 0; for (const f of foes.values()) f.k = f.d = 0; o.menu().redraw(); }

  /* ---------- what they say ---------- */
  function heard(p, m) {
    const f = foes.get(p.id); if (!f) return; const t = now(), b = f.busy; if (t - b.t > 1000) { b.t = t; b.n = 0; } if (++b.n > 90) return;   // (nobody has this much to say)
    switch (m.k) {
      case 'me': info(f, m); break; case 'hit': struck(f, m); break; case 'die': heDied(f, m); break;
      case 'who': if (OWNER.on && typeof m.c === 'string' && m.c.length === 26) OWNER.vouch(m.c, net.me, p.id).then(s => { if (s) net.send({ k: 'king', s }, p); }); break;
      case 'king': if (typeof m.s === 'string' && m.s.length < 200) OWNER.vouched(m.s, f.ch, p.id, net.me).then(ok => { if (!ok || f.king || !foes.has(f.id)) return; f.king = true; f.crown = o.court().crown.clone(); f.crown.visible = true; f.crown.traverse(q => q.layers.set(0)); f.root.add(f.crown); if (f.raw) info(f, f.raw); o.court().enter(f.last.clone()); }); break;
      case 'king?': break; case 'clash': { const at = vec(m.p); if (at && f.level === o.realm().level) { if (t - f.clash > 160) clash(at, clamp(+m.v || 0, 0, 9)); f.clash = t; } break; }
      case 'fire': if (f.seen && Array.isArray(m.L)) { for (const s of m.L.slice(0, 12)) if (Array.isArray(s)) { const a = vec(s[0]), d = unit(s[1]); if (a && d && a.distanceTo(f.last) < 2.5 * Math.max(1, f.K)) o.gun.ghost(a, d); } const g = ARSENAL.by[f.gun]; o.snd.shot(g && g.loud, (g && g.auto ? .6 : 1) * far(f.last)); } break;
      case 'win': if (p.id === net.leader() || t - joinedAt < 3000) win(m.id); break; case 'sc': if (p.id === net.leader() && Array.isArray(m.L)) for (const [id, k, d] of m.L.slice(0, 8).filter(Array.isArray)) { const q = foes.get(id); if (q && id !== net.me) { q.k = clamp(k | 0, 0, 99); q.d = clamp(d | 0, 0, 999); } else if (id !== net.me) later.set(id, [k | 0, d | 0]); } break;
      case 'hold': { const x = vec(m.x), v = m.v ? vec(m.v) : null; if (me.dead || t < (me.loose || 0) || f.last.distanceTo(o.avatar.torsoPos) > 3 * Math.max(1, f.K, POW.size)) break; if (v) { me.held = null; o.shove(v.clampLength(0, f.king ? 16 : 8.5)); break; } if (!x) { me.held = null; break; } if (!me.held) me.held = { by: p.id, t0: t }; me.held.x = x; me.held.t = t; if (t - me.held.t0 > 5000) { me.held = null; me.loose = t + 2500; } break; }
      case 'pr': if (Array.isArray(m.L)) for (const a of m.L.slice(0, 40)) if (Array.isArray(a)) { const q = loose[a[0]], x = vec(a.slice(2, 5)); if (q && x && a.length === 9 && newer(q, a[1] & 65535, p.id)) { q.rev = a[1] & 65535; q.owner = p.id; q.net = { p: x, q: new Q(+a[5] || 0, +a[6] || 0, +a[7] || 0, +a[8] || 0).normalize(), v: new V3(), t }; q.quiet = true; } } break;
      case 'fr': if (/^[A-Z0-9]{26}$/.test(m.s) && f.pid) { f.asks = m.s; feed(f, 'wants to be friends'); o.snd.take(); o.menu().redraw(); if (f.asked) befriend(f, true); } break;
      case 'fa': if (f.asked && m.s === f.asked) { addMate(f, f.asked, 1); feed(f, 'is now your friend'); o.snd.coin('o'); } break;
    }
  }
  const later = new Map();
  /* Friends: each pair shares a secret that nobody else has seen, made when one asks and the other says yes. */
  function addMate(f, k, a) { const L = S().friends; if (!f.pid) return; const i = L.findIndex(q => q.i === f.pid); if (i >= 0) L.splice(i, 1); if (L.length >= 40) L.shift(); L.push({ i: f.pid, n: f.name, k, a }); f.asked = f.asks = null; B.save(); net.friends(); o.menu().redraw(); }
  function befriend(f, both) { if (f.asks) { const s = f.asks; if (both && f.asked && f.asked < s) return; net.send({ k: 'fa', s }, f.p); addMate(f, s, 0); feed(f, 'is now your friend'); return; } if (f.asked) return; f.asked = net.secret(); net.send({ k: 'fr', s: f.asked }, f.p); o.menu().redraw(); }

  /* ---------- picking each other up ---------- */
  const grabs = [null, null];
  function grab(i, p) { if (!live || me.dead) return false; let best = null, bd = .13 * Math.max(1, POW.size); for (const f of foes.values()) if (f.seen && !f.dead && !f.safe) for (const c of capsOf(f)) { const d = near(p, p, c.a, c.b).d - c.r; if (d < bd) { bd = d; best = f; } } if (!best) return false; grabs[i] = { f: best, off: best.av.torsoPos.clone().sub(p), t: now(), s: 0, p: p.clone(), v: new V3() }; o.snd.take(); return true; }
  function carry(i, p, dt) { const g = grabs[i]; if (!g) return; if (!foes.has(g.f.id) || !g.f.seen || g.f.av.torsoPos.distanceTo(p) > 1.7 * Math.max(1, POW.size, g.f.K) || now() - g.t > 5200) { letGo(i); return; } if (dt > 0) g.v.lerp(v0.copy(p).sub(g.p).divideScalar(dt), .3); g.p.copy(p); if (now() - g.s > 45) { g.s = now(); net.send({ k: 'hold', x: arr(g.off.clone().add(p)) }, g.f.p); } }
  function letGo(i, boost) { const g = grabs[i]; if (!g) return; grabs[i] = null; if (foes.has(g.f.id)) { const v = boost || g.v.clone().multiplyScalar(1.15); net.send({ k: 'hold', v: arr(v.length() > .3 ? v : ZERO) }, g.f.p); me.struck.set(g.f.id, now()); } }

  /* ---------- the loose things in the yard: whoever last touched one moves it for everybody ---------- */
  const loose = o.props.list.filter(p => !p.adopted).map((p, i) => ({ i, p, owner: null, rev: 0, t: 0, net: null, quiet: true, hit: 0 })), pb = new DataView(new ArrayBuffer(4 + loose.length * 20)); let pt = 0;
  const newer = (q, rev, id) => { const d = (rev - q.rev) & 65535; return q.owner === id ? d < 32768 : d ? d < 32768 : !q.owner || id < q.owner; }, dyn = q => { const b = q.p.body; if (b.type !== C.Body.DYNAMIC) { b.type = C.Body.DYNAMIC; b.mass = q.p.mass; b.updateMassProperties(); } b.wakeUp(); };
  function claim(q) { q.owner = net.me; q.rev = (q.rev + 1) & 65535; q.t = now(); q.net = null; q.quiet = false; dyn(q); }
  function shareProps(p) { const L = loose.filter(q => q.owner === net.me || (!q.owner && net.leader() === net.me)).map(q => { const b = q.p.body, r = v => Math.round(v * 1e4) / 1e4; return [q.i, q.rev, r(b.position.x), r(b.position.y), r(b.position.z), r(b.quaternion.x), r(b.quaternion.y), r(b.quaternion.z), r(b.quaternion.w)]; }); if (L.length) net.send({ k: 'pr', L }, p); }
  function things(dt) {
    const t = now(), mine = [o.avatar.torsoPos, o.avatar.P.handL.position, o.avatar.P.handR.position]; if (o.sword.S.state !== 'mounted') mine.push(o.sword.S.blade[1], o.sword.S.blade[0], o.sword.S.blade[0].clone().lerp(o.sword.S.blade[1], .5)); const yard = o.realm().level === 'yard' && !me.dead;
    for (const q of loose) { const b = q.p.body, own = q.owner === net.me, held = o.props.held.some(h => h && h.item === q.p); if (held && !own) claim(q); if (own) continue;
      if (yard && (!q.net || t - q.net.t > 450)) { const r = q.p.reach + .16 * Math.max(1, POW.size); if (mine.some((m, i) => Math.hypot(m.x - b.position.x, m.y - b.position.y, m.z - b.position.z) < r + (i ? 0 : .12 * POW.size))) { claim(q); continue; } }
      if (q.net) { if (b.type !== C.Body.KINEMATIC) { b.type = C.Body.KINEMATIC; b.mass = 0; b.updateMassProperties(); } const n = q.net, a = Math.min(.2, (t - n.t) / 1000), x = v0.copy(n.p).addScaledVector(n.v, a), k = 1 - Math.exp(-20 * dt), dx = x.x - b.position.x, dy = x.y - b.position.y, dz = x.z - b.position.z, jump = dx * dx + dy * dy + dz * dz > 2; const f = jump ? 1 : k; b.position.x += dx * f; b.position.y += dy * f; b.position.z += dz * f; b.velocity.set(n.v.x, n.v.y, n.v.z); b.angularVelocity.set(0, 0, 0); q0.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).slerp(n.q, f); b.quaternion.set(q0.x, q0.y, q0.z, q0.w); b.aabbNeedsUpdate = true; } }
    // mine, flying into somebody
    for (const q of loose) if (q.owner === net.me && t > q.hit) { const v = q.p.body.velocity, sp = v.norm(); if (sp < 3 || o.props.held.some(h => h && h.item === q.p)) continue; const p = new V3(q.p.body.position.x, q.p.body.position.y, q.p.body.position.z); for (const f of foes.values()) if (ripe(f)) for (const c of capsOf(f)) if (near(p, p, c.a, c.b).d < c.r + q.p.reach * .75) { q.hit = t + 500; strike(f, c.n, Math.min(48, sp * Math.sqrt(q.p.mass) * 2.3) * (c.n === 'head' ? 1.4 : 1) * POW.dmg, p, new V3(v.x, v.y, v.z).normalize(), 'blunt', sp); q.p.body.velocity.scale(.35, q.p.body.velocity); break; } }
    if (t - pt > 60) { pt = t; let n = 0; pb.setUint8(0, 2); for (const q of loose) { if (q.owner !== net.me) continue; const b = q.p.body, asleep = b.sleepState === 2; if (asleep && q.quiet) continue; if (asleep) { q.sl = (q.sl || 0) + 1; if (q.sl > 6) { q.quiet = true; q.sl = 0; } } else { q.quiet = false; q.sl = 0; } const at = 2 + n * 20; pb.setUint8(at, q.i); pb.setUint8(at + 1, asleep ? 1 : 0); pb.setUint16(at + 2, q.rev); for (const [j, x] of [b.position.x, b.position.y, b.position.z].entries()) pb.setInt16(at + 4 + j * 2, i16(x * 1000)); buf4(at + 10, b.quaternion); for (const [j, x] of [b.velocity.x, b.velocity.y, b.velocity.z].entries()) pb.setInt16(at + 14 + j * 2, i16(x * 1000)); n++; } if (n) { pb.setUint8(1, n); net.bin(pb.buffer.slice(0, 2 + n * 20)); } }
  }
  const buf4 = (at, q) => { wq(80, q); pb.setUint32(at, buf.getUint32(80)); };
  function hearProps(f, d) { const n = Math.min(d.getUint8(1), loose.length), t = now(); if (d.byteLength !== 2 + n * 20) return; for (let i = 0; i < n; i++) { const at = 2 + i * 20, q = loose[d.getUint8(at)], rev = d.getUint16(at + 2); if (!q || (q.owner !== f.id && !newer(q, rev, f.id)) || (q.owner === f.id && ((rev - q.rev) & 65535) > 32767)) continue; const held = o.props.held.findIndex(h => h && h.item === q.p); if (held >= 0) { claim(q); q.rev = (rev + 1) & 65535; continue; } q.owner = f.id; q.rev = rev; const asleep = d.getUint8(at + 1) & 1; q.net = { p: rp(d, at + 4, 1000), q: rq(d, at + 10), v: asleep ? new V3() : rp(d, at + 14, 1000), t: asleep ? t - 400 : t }; } }
  function homeProps() { for (const q of loose) { q.owner = null; q.rev = 0; q.net = null; q.quiet = true; dyn(q); } o.props.reset(); }

  /* ---------- on your own screen ---------- */
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 22, 64, 64, 66); q.addColorStop(0, 'rgba(150,0,0,0)'); q.addColorStop(.6, 'rgba(140,0,0,.45)'); q.addColorStop(1, 'rgba(90,0,0,1)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })() })); veil.position.z = -.35; veil.renderOrder = 96; veil.visible = false; veil.frustumCulled = false; o.camera.add(veil);
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0x140303, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); dark.position.z = -.3; dark.renderOrder = 95; dark.visible = false; dark.frustumCulled = false; o.camera.add(dark);
  const news = card(.62, .2, 744, 240, o.camera), lines = []; news.m.material.depthTest = false; news.m.renderOrder = 97; news.m.position.set(-.44, .36, -1.15); news.m.visible = false; const big = card(1, .3, 1000, 300, o.camera); big.m.material.depthTest = false; big.m.renderOrder = 98; big.m.position.set(0, .06, -1.3); big.m.visible = false; let bigKey = '', newsDirty = false;
  function line(parts) { lines.push({ parts, t: now() }); while (lines.length > 4) lines.shift(); newsDirty = true; }
  const nm = f => f ? [f.name, f.king ? '#ffcf4a' : '#ffb98a'] : ['You', '#9fd6ff']; function feed(f, s) { line(f ? [nm(f), [' ' + s, '#efe6d4']] : [[s, '#efe6d4']]); }
  const VERB = { edge: 'cut down', shot: 'shot', blunt: 'knocked out', push: 'knocked out', fall: 'lost' }; function feedKill(by, who, how, mine) { line([by || mine ? nm(mine ? null : by) : nm(null), [' ' + VERB[how] + ' ', '#efe6d4'], who ? nm(who) : ['you', '#9fd6ff']]); }
  let mark = 0; const cross = document.getElementById('hit'), bar = document.getElementById('hp'); function hitmark() { mark = now(); }
  function screen(dt) {
    const t = now(), vr = o.vr(); while (lines.length && t - lines[0].t > 6000) { lines.shift(); newsDirty = true; } if (newsDirty) { newsDirty = false; const g = news.g; g.clearRect(0, 0, news.W, news.H); g.font = `700 38px ${SERIF}`; g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round'; lines.forEach((l, i) => { let x = 12; for (const [s, c] of l.parts) { g.lineWidth = 8; g.strokeStyle = 'rgba(16,8,4,.9)'; g.strokeText(s, x, 34 + i * 56); g.fillStyle = c; g.fillText(s, x, 34 + i * 56); x += g.measureText(s).width; } }); news.t.needsUpdate = true; news.m.visible = lines.length > 0; }
    const a = o.camera.aspect || 1.6; news.m.position.set(vr ? -.12 : -Math.tan(o.camera.fov * Math.PI / 360) * a * 1.15 + .36, vr ? .3 : Math.tan(o.camera.fov * Math.PI / 360) * 1.15 - .22, -1.15);
    me.flash = Math.max(0, me.flash - dt * 1.4); const low = live && !me.dead ? Math.max(0, 1 - me.hp / 45) * (.45 + .12 * Math.sin(t * .006)) : 0; veil.material.opacity = Math.min(1, me.flash * .8 + low); veil.visible = veil.material.opacity > .01; veil.scale.set(vr ? 1 : Math.max(.5, a * Math.tan(o.camera.fov * Math.PI / 360) * .5), vr ? 1 : Math.tan(o.camera.fov * Math.PI / 360) * .62, 1);
    if (me.dead) { const k = (t - me.dead) / 1000; dark.visible = true; dark.material.opacity = Math.min(.78, k * .9) + (k > 3 ? (k - 3) * 2 : 0); const key = Math.ceil(3.2 - k) + (me.by ? me.by.name : ''); if (key !== bigKey) { bigKey = key; const g = big.g; g.clearRect(0, 0, 1000, 300); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; for (const [s, y, px, c] of [[me.by ? me.by.name + ' got you' : 'You fell', 96, 92, '#ffd9b0'], ['back in ' + Math.max(1, Math.ceil(3.2 - k)), 206, 54, '#efe6d4']]) { g.font = `700 ${px}px ${SERIF}`; g.lineWidth = px * .16; g.strokeStyle = 'rgba(16,6,4,.95)'; g.strokeText(s, 500, y); g.fillStyle = c; g.fillText(s, 500, y); } big.t.needsUpdate = true; } big.m.visible = true; } else { dark.visible = big.m.visible = false; bigKey = ''; }
    if (cross) cross.classList.toggle('gone', vr || t - mark > 130); if (bar) { bar.classList.toggle('gone', vr || !live); bar.firstElementChild.style.width = me.hp + '%'; }
  }

  /* ---------- each frame ---------- */
  function update(dt, free) {
    frameNo++; const t = now(); if (!net.room) { if (inRoom) { inRoom = null; ended(); } screen(dt); return; } if (inRoom !== net.room) { inRoom = net.room; me.k = me.d = 0; won = 0; me.hp = 100; homeProps(); }
    { let best = null, bd = 2.4; for (const f of foes.values()) if (f.seen) { const d = f.last.distanceTo(o.eye()); if (d < bd) { bd = d; best = f; } } for (const f of foes.values()) detail(f, f === best || (f.near === true && f.seen && f.last.distanceTo(o.eye()) < 2.8 && !best)); }
    if (toCut) { const c = toCut; toCut = null; sever(...c); }
    for (const f of foes.values()) { show(f, dt); if (later.has(f.id)) { [f.k, f.d] = later.get(f.id); later.delete(f.id); } }
    if (live) {
      if (me.dead) { if (t - me.dead > 3200) respawn(); } else if (t - me.hurt > 5000 && me.hp < 100) me.hp = Math.min(100, me.hp + dt * 14);
      if (!me.dead) { swing(); fists(dt, free); apart(); if (me.held) { if (t - me.held.t > 300 || !foes.has(me.held.by)) me.held = null; else o.hold(v2.copy(me.held.x).sub(o.avatar.torsoPos)); } }
      things(dt); if (won && t - won > 7000) newRound(); if (corpseAt && t - corpseAt > 22000) { corpseAt = 0; o.dummy.vanish(); } if (o.avatar.torsoPos.y < -12 && !me.dead) die(null, null); hz += dt; if (hz > 1 / 31) { hz = Math.min(hz - 1 / 31, 1 / 31); speak(); }
      if (volley.length) { net.send({ k: 'fire', L: volley.splice(0, 12) }); volley.length = 0; } if (t - told > 400) { told = t; tellInfo(); }
    }
    screen(dt);
  }
  let inRoom = null, told = 0; const volley = [];
  function ended() { live = false; me.dead = 0; me.hp = 100; me.held = null; o.avatar.root.visible = true; homeProps(); won = 0; }
  // two bodies can't stand in one place: each gives half the way
  function apart() { const a = o.avatar.torsoPos, r0 = .165 * POW.size; for (const f of foes.values()) { if (!f.seen || f.dead) continue; const b = f.av.torsoPos, r = r0 + .165 * f.K, dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz); if (d >= r || Math.abs(a.y - b.y) > .42 * (POW.size + f.K) / 1.4) continue; const k = (r - d) * .5; if (d < .001) o.nudge(k, 0); else o.nudge(dx / d * k, dz / d * k); } }
  addEventListener('visibilitychange', () => { if (net.room && live) speak(); });
  setInterval(() => { if (document.hidden && live) { speak(); if (me.dead && now() - me.dead > 3200) respawn(); } }, 1000);
  return { net, update, foes, me, board, inWay, shotAt, punch, shove, grab, carry, letGo, grabs, befriend, homeProps, die, loose, fired: (p, d) => { if (live) volley.push([arr(p), arr(d)]); }, get live() { return live; }, get dead() { return !!me.dead; }, get WIN() { return WIN; } };
}
