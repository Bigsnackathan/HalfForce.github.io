/* Loose things in the yard (stones, buckets, a stool, a crate), and picking things up.
   Everything here is a rigid body: knock it about with the sword, your hands or your body, stack it, throw it.
   Grabbing works on these and on any loose piece of the dummy. A held thing is still a body: it's pulled toward your
   hand by a force with a limit, so a wall stops it, a heavy one lags, and a limb still joined to a body drags the body. */
function makeProps(scene, phys, dummy, mats) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, C = CANNON, list = [];
  let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const MASK = phys.G.STATIC | phys.G.SWORD | phys.G.HAND | phys.G.DUMMY | phys.G.PIECE;
  function add(name, build, mass, mat, x, y, z, yaw, shapes) {
    const obj = new THREE.Group(); build(obj); MONKEY.bake(obj); obj.position.set(x, y, z); obj.rotation.y = yaw || 0; scene.add(obj); obj.updateMatrixWorld(true);
    const body = new C.Body({ mass, collisionFilterGroup: phys.G.PIECE, collisionFilterMask: MASK, linearDamping: .06, angularDamping: .25, sleepSpeedLimit: .08, sleepTimeLimit: .8 });
    shapes(body, obj); body.position.set(x, y, z); body.quaternion.set(obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w); body.fx = { kind: 'prop', mat, obj };
    const p = { name, obj, body, mass, mat, home: { p: obj.position.clone(), q: obj.quaternion.clone() }, reach: 0 };
    p.reach = body.boundingRadius || (body.computeBoundingRadius && body.computeBoundingRadius(), body.boundingRadius); phys.W.addBody(body); list.push(p); return p;
  }
  const box = (b, w, h, d, x, y, z) => b.addShape(new C.Box(new C.Vec3(w / 2, h / 2, d / 2)), new C.Vec3(x || 0, y || 0, z || 0));
  const { woodV, woodH, iron, stone } = mats, M = KIT.mesh;
  // stones, fist to head size
  [[-1.5, -.9, .06], [1.75, -1.3, .055], [-2.1, 1.3, .075], [2.3, 1.7, .05], [.9, -2.1, .065], [-.8, 2.5, .1]].forEach(([x, z, r], i) => add('stone', g => M(KIT.stone(r * 1.25, 2, rand), stone, g), 18000 * r * r * r * .55, 'stone', x, r + .02, z, i, (b, o) => phys.shape(b, o, new THREE.Box3().setFromObject(o).translate(o.position.clone().negate()), null)));
  // buckets by the bell and by the barrels
  const bucket = g => { const b = KIT.bucket(); for (const q of b.wood) M(q, woodV, g); for (const q of b.iron) M(q, iron, g); const h = M(new THREE.TorusGeometry(.142, .004, 6, 24, Math.PI), iron, g, 0, .125, 0); h.rotation.x = 1.2; };
  const bucketShape = b => { const c = new C.Cylinder(.146, .122, .28, 10), q = new C.Quaternion(); q.setFromAxisAngle(new C.Vec3(1, 0, 0), -Math.PI / 2); b.addShape(c, new C.Vec3(), q); };
  add('bucket', bucket, 2.2, 'wood', 2.05, .15, .35, .4, bucketShape); add('bucket', bucket, 2.2, 'wood', -2.6, .15, .1, 2, bucketShape);
  // a three-legged stool
  add('stool', g => {
    M(KIT.turn([[.15, -.022], [.16, -.014], [.16, .012], [.15, .02]], 24, { tile: .6 }), woodH, g, 0, .15, 0);
    for (let k = 0; k < 3; k++) { const a = k * 2.094, l = M(KIT.loft([[.015, 0], [.021, .08], [.018, .33]].map(([r, y]) => KIT.ring(y, 10, () => r)), { tile: .6 }), woodV, g); l.position.set(Math.cos(a) * .135, -.17, Math.sin(a) * .135); l.rotation.order = 'YXZ'; l.rotation.y = -a; l.rotation.z = .16; }
  }, 2.4, 'wood', -1.75, .18, -2.3, .5, b => { box(b, .3, .04, .3, 0, .15, 0); for (let k = 0; k < 3; k++) { const a = k * 2.094; for (const [y, r] of [[-.15, .13], [-.03, .11]]) b.addShape(new C.Sphere(.021), new C.Vec3(Math.cos(a) * r, y, Math.sin(a) * r)); } });
  // a nailed crate
  add('crate', g => {
    const s = .36, t = .018, w = (s - .012) / 3;
    for (let k = -1; k <= 1; k++) for (const e of [-1, 1]) { const y = k * (w + .006); M(KIT.plank(s, w, t, .8, .003), woodH, g, 0, y, e * (s / 2 - t / 2)); M(KIT.plank(t, w, s - t * 2, .8, .003), woodH, g, e * (s / 2 - t / 2), y, 0); M(KIT.plank(w, t, s, .8, .003), woodH, g, y, e * (s / 2 + t / 2), 0); }
    for (const a of [-1, 1]) for (const b of [-1, 1]) M(KIT.plank(.05, s, .014, .8, .003), woodV, g, a * (s / 2 - .025), 0, b * (s / 2 + .007));
  }, 4.5, 'wood', 2.7, .2, -.6, .3, b => box(b, .36, .396, .388));

  /* ---------- holding ---------- */
  // (slip: how far a held thing lags behind the hand because something is holding it back; rip.js sets it)
  const ZERO = new V3(), held = [null, null], tq = new Q(), tp = new V3(), t1 = new V3();
  const bq = b => tq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
  // a held part that has just been cut is a new body: keep hold of the piece that has its name
  const alive = h => { if (h.prop || dummy.pieces.includes(h.item)) return true; const n = dummy.pieces.find(p => p.name === h.item.name); if (!n || n.obj.position.distanceTo(h.hand.pos) > 1) return false; h.item = n; h.body = n.body; h.body.collisionFilterMask &= ~phys.G.HAND; h.body.allowSleep = false; h.body.wakeUp(); return true; };
  // how far p is from the surface of a body (its nearest shape)
  function away(b, p) {
    const inv = bq(b).clone().invert(), l = t1.copy(p).sub(new V3(b.position.x, b.position.y, b.position.z)).applyQuaternion(inv); let d = 1e9;
    b.shapes.forEach((s, k) => { const o = b.shapeOffsets[k]; if (s.halfExtents) d = Math.min(d, Math.hypot(Math.max(0, Math.abs(l.x - o.x) - s.halfExtents.x), Math.max(0, Math.abs(l.y - o.y) - s.halfExtents.y), Math.max(0, Math.abs(l.z - o.z) - s.halfExtents.z))); else d = Math.min(d, Math.max(0, Math.hypot(l.x - o.x, l.y - o.y, l.z - o.z) - (s.radius || .125))); });
    return d;
  }
  function nearest(p, reach) {
    let best = null, bd = reach;
    const look = (it, prop) => { const b = it.body; if (it.parked || it.noGrab || it.lodged || held.some(h => h && h.item === it)) return; const d = away(b, p) - (prop ? 0 : .06); if (d < bd) { bd = d; best = { item: it, prop }; } };
    for (const p of list) look(p, true); for (const p of dummy.pieces) look(p, false);   // (standing or fallen)
    return best;
  }
  // hand: { pos, quat }. keep: hold it as it lies in the hand; otherwise it's centred on the hand (desktop)
  function grab(i, hand, reach, centre) {
    if (held[i]) return null; const n = nearest(hand.pos, (reach || .075) * Math.max(1, POW.size)); return n ? take(i, hand, n, centre) : null;
  }
  function take(i, hand, n, centre) {
    if (held[i]) release(i);
    const b = n.item.body, iq = hand.quat.clone().invert(), h = held[i] = { item: n.item, body: b, prop: n.prop, hand: { pos: hand.pos.clone(), quat: hand.quat.clone() }, hist: [], mask: b.collisionFilterMask };
    h.q = iq.clone().multiply(bq(b).clone()); h.p = centre ? new V3() : new V3(b.position.x, b.position.y, b.position.z).sub(hand.pos).applyQuaternion(iq);
    b.collisionFilterMask &= ~phys.G.HAND; b.allowSleep = false; b.wakeUp(); return h;
  }
  function release(i, boost) {
    const h = held[i]; if (!h) return; held[i] = null; const b = h.body; b.allowSleep = true; b.wakeUp();
    setTimeout(() => { if (!held.some(k => k && k.body === b)) b.collisionFilterMask |= phys.G.HAND; }, 250);
    if (h.hist.length > 1) {   // thrown at the speed the hand had over its last few frames
      const n = h.hist.slice(-4), v = new V3(); for (const q of n) v.add(q); v.divideScalar(n.length).multiplyScalar(1.1); if (v.length() > 11) v.setLength(11);
      const k = Math.min(1, 6 / (b.mass + 1)); b.velocity.set(v.x * k, v.y * k, v.z * k);
    }
    if (boost) b.velocity.set(boost.x, boost.y, boost.z);
  }
  function drive(hands, dt) {
    for (const i of [0, 1]) { const h = held[i]; if (!h) continue; if (!alive(h) || !hands[i]) { release(i); continue; }
      if (dt > 0) { h.hist.push(hands[i].pos.clone().sub(h.hand.pos).divideScalar(dt)); if (h.hist.length > 6) h.hist.shift(); }
      h.hand.pos.copy(hands[i].pos); h.hand.quat.copy(hands[i].quat);
      const b = h.body; if (b.type !== C.Body.DYNAMIC) { dummy.tug(tp.copy(h.p).applyQuaternion(h.hand.quat).add(h.hand.pos).sub(t1.set(b.position.x, b.position.y, b.position.z)), dt); continue; }
      if (Math.hypot(b.position.x - tp.copy(h.p).applyQuaternion(h.hand.quat).add(h.hand.pos).sub(h.slip || ZERO).x, b.position.y - tp.y, b.position.z - tp.z) > .7) { h.hist.length = 0; release(i); } }   // caught on something: it slips out of your hand
  }
  phys.before.push(dt => {
    for (const h of held) { if (!h || !alive(h) || h.body.type !== C.Body.DYNAMIC) continue; const b = h.body;
      tp.copy(h.p).applyQuaternion(h.hand.quat).add(h.hand.pos); if (h.slip) tp.sub(h.slip); const want = h.hand.quat.clone().multiply(h.q), k = .5 / dt;
      t1.set((tp.x - b.position.x) * k, (tp.y - b.position.y) * k, (tp.z - b.position.z) * k); if (t1.length() > 14) t1.setLength(14);
      t1.x -= b.velocity.x; t1.y -= b.velocity.y; t1.z -= b.velocity.z; const lim = 420 / b.mass * dt; if (t1.length() > lim) t1.setLength(lim);
      b.velocity.x += t1.x; b.velocity.y += t1.y + 9.81 * dt; b.velocity.z += t1.z;
      const e = want.multiply(bq(b).clone().invert()); if (e.w < 0) { e.x *= -1; e.y *= -1; e.z *= -1; e.w *= -1; }
      const a = 2 * Math.acos(Math.min(1, e.w)), s = Math.sqrt(Math.max(1e-9, 1 - e.w * e.w)), g = h.prop ? .5 : .16, w = b.angularVelocity, r = Math.min(18, a * .4 / dt) / s;
      w.x += (e.x * r - w.x) * g; w.y += (e.y * r - w.y) * g; w.z += (e.z * r - w.z) * g; }
  });
  function post() {
    for (const p of list) { if (p.parked) continue; const b = p.body; if (b.position.y < -10) home(p); p.obj.position.set(b.position.x, b.position.y, b.position.z); p.obj.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); }
  }
  function home(p) { const b = p.body; b.position.set(p.home.p.x, p.home.p.y, p.home.p.z); b.quaternion.set(p.home.q.x, p.home.q.y, p.home.q.z, p.home.q.w); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); b.wakeUp(); }
  // a thing made elsewhere (the pistol, its magazines) that can be held and thrown like the rest. parked: not in play
  function adopt(p) { p.home = { p: new V3(p.body.position.x, p.body.position.y, p.body.position.z), q: new Q() }; p.adopted = true; p.reach = .1; list.push(p); return p; }
  // open the hand without throwing (something else takes it over)
  function drop(i) { const h = held[i]; if (!h) return; held[i] = null; h.body.allowSleep = true; h.body.collisionFilterMask |= phys.G.HAND; }
  const reset = () => { for (const i of [0, 1]) release(i); for (const p of list) if (!p.adopted) home(p); };
  return { list, held, grab, take, adopt, drop, release, drive, post, reset, nearest };
}
