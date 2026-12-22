/* The training dummy: the same monkey as the player, standing on its knuckles in the pit.
   Standing: posed procedurally every frame. Its hands stay planted; its body balances over them as a spring-damper
   (an inverted pendulum held up by its arms) with breathing, slow weight shifts from hand to hand, small corrective
   sways, and its head turning to watch you. Its parts are kinematic bodies, so the sword and your hands strike them:
   each hit pushes the balance spring, and a hard enough hit knocks it over.
   Fallen: a ragdoll. Every part is a rigid body joined at the neck, shoulders, elbows and wrists.
   Cut: a fast blade stroke slices the part it passes through (slicer.js); both sides are capped, the side that keeps
   the joint keeps the body, the other side falls away as its own body. Joints are re-attached to whichever side
   holds them, so cutting through a forearm leaves the hand on the far piece. Pieces are capped at a budget; reset
   puts back a fresh, whole dummy where it started. */
function makeDummy(scene, renderer, phys, opts) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, C = CANNON;
  const HOME = (opts && opts.pos) || new V3(0, 0, .8), HOME_YAW = (opts && opts.yaw) || 0;
  const MAX_PIECES = 26, DENSITY = 260;                     // a stuffed toy: light
  const MASS = { head: 2.2, torsoL: 5, torsoR: 5, upperL: 1.3, upperR: 1.3, foreL: 1, foreR: 1, handL: .45, handR: .45 };
  const JOINTS = [   // [parent part, child part, where (in the parent's frame), key]
    ['torsoL', 'head', () => MONKEY.D.NECK.clone(), 'neck'],
    ['torsoL', 'upperL', () => MONKEY.D.SHOULDER.clone().multiply(new V3(-1, 1, 1)), 'shL'],
    ['torsoR', 'upperR', () => MONKEY.D.SHOULDER.clone(), 'shR'],
    ['upperL', 'foreL', () => new V3(0, MONKEY.D.UP, 0), 'elL'], ['upperR', 'foreR', () => new V3(0, MONKEY.D.UP, 0), 'elR'],
    ['foreL', 'handL', () => new V3(0, MONKEY.D.FORE, 0), 'wrL'], ['foreR', 'handR', () => new V3(0, MONKEY.D.FORE, 0), 'wrR'],
  ];
  let mk, pieces, joints, mode, bal, t, lock, view = 0;
  const yawQ = new Q().setFromAxisAngle(new V3(0, 1, 0), HOME_YAW);
  const events = [];

  /* ---------- building and resetting ---------- */
  function build() {
    mk = MONKEY.make(scene, renderer);
    if (view) for (const k in mk.P) { mk.P[k].userData.view = view; MONKEY.dress(mk.P[k]); }
    pieces = []; joints = []; mode = 'stand'; t = Math.random() * 10;
    bal = { x: new V3(), v: new V3(), tilt: new V3(), tv: new V3(), look: 0 };
    for (const k in mk.P) addPiece(mk.P[k], k, MASS[k], true);
    stand(0);
    for (const p of pieces) syncBody(p, 0);
  }
  function addPiece(obj, name, mass, kinematic) {
    const box = SLICER.localBox(obj); obj.userData.box = box;
    const size = new V3(); box.getSize(size); const c = new V3(); box.getCenter(c);
    const body = new C.Body({ mass: kinematic ? 0 : mass, type: kinematic ? C.Body.KINEMATIC : C.Body.DYNAMIC,
      collisionFilterGroup: phys.G.DUMMY, collisionFilterMask: phys.G.STATIC | phys.G.SWORD | phys.G.HAND | phys.G.DUMMY | phys.G.PIECE, linearDamping: .08, angularDamping: .25 });
    body.addShape(new C.Box(new C.Vec3(Math.max(.012, size.x / 2), Math.max(.012, size.y / 2), Math.max(.012, size.z / 2))), new C.Vec3(c.x, c.y, c.z));
    body.position.set(obj.position.x, obj.position.y, obj.position.z); body.quaternion.set(obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w);
    body.fx = { kind: 'dummy', mat: 'cloth', obj };   // for the impact effects
    const p = { obj, name, body, mass, born: performance.now() };
    obj.userData.piece = p;
    body.addEventListener('collide', e => onHit(p, e));
    phys.W.addBody(body);
    pieces.push(p);
    return p;
  }
  function removePiece(p) {
    phys.W.removeBody(p.body);
    scene.remove(p.obj); p.obj.parent && p.obj.parent.remove(p.obj);
    p.obj.traverse(o => { if (o.isMesh && !o.geometry.userData.shared) o.geometry.dispose(); });   // (a whole part's geometry is shared by every monkey)
    const k = pieces.indexOf(p); if (k >= 0) pieces.splice(k, 1);
  }
  function reset() {
    for (const j of joints) phys.W.removeConstraint(j.c);
    for (const p of pieces.slice()) removePiece(p);
    scene.remove(mk.root);
    build();
  }

  /* ---------- standing: the procedural balance ---------- */
  const HANDS = [new V3(-.27, .055, -.24), new V3(.27, .055, -.24)];   // planted, relative to home
  let watch = null;   // a point to look at (the player's head)
  function stand(dt) {
    t += dt;
    // forces on the balance spring: return to centre, gentle wandering, a slow shift of weight from hand to hand
    const k = 40, c = 7.5;
    const wander = new V3(Math.sin(t * .9) * .25 + Math.sin(t * 2.3 + 1) * .12, 0, Math.sin(t * .7 + 2) * .2 + Math.sin(t * 1.9) * .1).multiplyScalar(.35);
    const shift = new V3(Math.sin(t * .35) * .9, 0, 0);
    const acc = bal.x.clone().multiplyScalar(-k).addScaledVector(bal.v, -c).add(wander).add(shift);
    bal.v.addScaledVector(acc, dt); bal.x.addScaledVector(bal.v, dt);
    // tilt follows the sway (leaning into it), with its own spring
    const tacc = bal.tilt.clone().multiplyScalar(-55).addScaledVector(bal.tv, -9).add(new V3(bal.v.z * 3, 0, -bal.v.x * 3));
    bal.tv.addScaledVector(tacc, dt); bal.tilt.addScaledVector(bal.tv, dt);
    if (bal.x.length() > .2 || bal.tilt.length() > .7) { toRagdoll(); return; }   // knocked over (the way it's leaning)
    const breathe = Math.sin(t * 1.6) * .006;
    const sway = bal.x.clone().applyQuaternion(yawQ);
    const torsoPos = HOME.clone().add(new V3(0, .345 + breathe, 0)).add(sway);
    const torsoQuat = yawQ.clone().multiply(new Q().setFromEuler(new THREE.Euler(bal.tilt.x + .08, Math.sin(t * .35) * .06, bal.tilt.z - bal.x.x * .6)));
    // head: above the torso, turning to watch the player (within limits), settling slowly
    let want = 0;
    if (watch) { const d = watch.clone().sub(torsoPos).applyQuaternion(yawQ.clone().invert()); want = THREE.MathUtils.clamp(Math.atan2(-d.x, -d.z), -.9, .9); }
    bal.look += (want - bal.look) * Math.min(1, dt * 2.5);
    const headQuat = torsoQuat.clone().multiply(new Q().setFromEuler(new THREE.Euler(-.08 + Math.sin(t * .5) * .03, bal.look, 0, 'YXZ')));
    const headPos = torsoPos.clone().add(new V3(0, .405, -.02).applyQuaternion(torsoQuat));
    const hands = HANDS.map((h, i) => ({ pos: h.clone().applyQuaternion(yawQ).add(HOME), quat: yawQ.clone().multiply(new Q().setFromEuler(new THREE.Euler(.1, 0, (i ? -1 : 1) * .25))), grip: .7, trig: .7 }));
    const skip = {}; for (const k2 in mk.P) if (!pieces.find(p => p.obj === mk.P[k2])) skip[k2] = true;
    mk.pose({ headPos, headQuat, torsoPos, torsoQuat, hands, skip }, dt);
  }
  // a kinematic body follows its part (with the velocity that takes it there, so hits carry the right impulse)
  function syncBody(p, dt) {
    const o = p.obj, b = p.body;
    if (dt > 0) b.velocity.set((o.position.x - b.position.x) / dt, (o.position.y - b.position.y) / dt, (o.position.z - b.position.z) / dt);
    b.position.set(o.position.x, o.position.y, o.position.z); b.quaternion.set(o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w);
  }
  // something struck a part: push the balance spring by the impulse it delivered
  function onHit(p, e) {
    const other = e.body === p.body ? e.target : e.body;
    let vn = 0; try { vn = Math.abs(e.contact.getImpactVelocityAlongNormal()); } catch (er) {}
    if (vn < .25) return;
    events.push({ part: p.name, speed: vn, pos: new V3(p.body.position.x, p.body.position.y, p.body.position.z) });
    if (mode !== 'stand') return;
    const om = other.mass || 2;   // static (0) means the dummy hit the yard
    if (!other.mass) return;
    const n = e.contact.ni; const sgn = e.contact.bi === p.body ? -1 : 1;
    const J = new V3(n.x, n.y, n.z).multiplyScalar(sgn * vn * om);
    const local = J.clone().applyQuaternion(yawQ.clone().invert()).divideScalar(8);
    bal.v.x += local.x; bal.v.z += local.z;
    bal.tv.x += local.z * 3; bal.tv.z -= local.x * 3;
  }

  /* ---------- falling: the ragdoll ---------- */
  function toRagdoll(push) {
    if (mode === 'rag') return;
    mode = 'rag';
    for (const p of pieces) {
      const v = p.body.velocity.clone();
      p.body.type = C.Body.DYNAMIC; p.body.mass = p.mass; p.body.invMass = 1 / p.mass; p.body.updateMassProperties(); p.body.velocity.copy(v); p.body.wakeUp();
    }
    // joints between the parts that are still whole
    for (const [pa, ch, at, key] of JOINTS) {
      const A = pieces.find(p => p.obj === mk.P[pa]), B = pieces.find(p => p.obj === mk.P[ch]);
      if (A && B) joint(A, B, at().applyMatrix4(A.obj.matrixWorld), key);
    }
    const tl = pieces.find(p => p.obj === mk.P.torsoL), tr = pieces.find(p => p.obj === mk.P.torsoR);
    // it goes over the way it was pushed (or the way it was leaning): a legless body on its hem would otherwise just sit
    const dir = push ? push.clone() : bal.x.clone().applyQuaternion(yawQ).add(bal.v.clone().applyQuaternion(yawQ).multiplyScalar(.3));
    dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(Math.random() - .5, 0, Math.random() - .5); dir.normalize();
    for (const p of [tl, tr, pieces.find(p => p.obj === mk.P.head)]) if (p) {
      const top = new V3(p.body.position.x, p.body.position.y + .25, p.body.position.z);
      p.body.applyImpulse(new C.Vec3(dir.x * p.mass * .9, 0, dir.z * p.mass * .9), new C.Vec3(top.x, top.y, top.z));
    }
    if (tl && tr) { const c = new C.LockConstraint(tl.body, tr.body); c.collideConnected = false; phys.W.addConstraint(c); joints.push({ c, a: tl, b: tr, at: tl.obj.position.clone(), lock: true }); }
  }
  function joint(A, B, worldPt, key) {
    A.obj.updateMatrixWorld(true); B.obj.updateMatrixWorld(true);
    const la = worldPt.clone().applyMatrix4(new THREE.Matrix4().copy(A.obj.matrixWorld).invert());
    const lb = worldPt.clone().applyMatrix4(new THREE.Matrix4().copy(B.obj.matrixWorld).invert());
    const c = new C.PointToPointConstraint(A.body, new C.Vec3(la.x, la.y, la.z), B.body, new C.Vec3(lb.x, lb.y, lb.z), 400);
    c.collideConnected = false;
    phys.W.addConstraint(c);
    const j = { c, a: A, b: B, key };
    joints.push(j);
    return j;
  }
  // a joint's current world position (from its first body's pivot)
  function jointWorld(j) {
    if (j.lock) return new V3(j.a.body.position.x, j.a.body.position.y, j.a.body.position.z);
    const p = j.c.pivotA, q = j.a.body.quaternion, v = new C.Vec3(); q.vmult(p, v);
    return new V3(v.x + j.a.body.position.x, v.y + j.a.body.position.y, v.z + j.a.body.position.z);
  }

  /* ---------- cutting ---------- */
  function partOfBody(b) { const p = pieces.find(q => q.body === b); return p ? p.obj : null; }
  function cutTargets() { return pieces.map(p => p.obj).filter(o => { const s = new V3(); o.userData.box.getSize(s); return s.length() > .07; }); }
  /* part: one of cutTargets(); plane: world plane of the stroke; dir: the blade's direction of travel.
     Returns the two new pieces' objects, or null if the plane missed. */
  function cut(part, plane, dir, speed) {
    // the two halves of the torso are one body to a sword: a stroke that goes through one goes through both
    const p0 = part.userData.piece, L0 = p0 && joints.find(j => j.lock && (j.a === p0 || j.b === p0)) || (mode === 'stand' && p0 && /^torso[LR]$/.test(p0.name) ? { a: p0, b: pieces.find(q => q.name === (p0.name === 'torsoL' ? 'torsoR' : 'torsoL')) } : null);
    const mate = L0 && (L0.a === p0 ? L0.b : L0.a), r = cutOne(part, plane, dir, speed);
    if (!r || !mate || !pieces.includes(mate)) return r;
    const r2 = cutOne(mate.obj, plane, dir, speed);
    if (!r2) { open(mate); return r; }                     // it missed the other half: what was the join can now be seen into
    // rejoin left to right above and below the cut
    for (const j of joints.filter(j => j.lock)) { const n = [j.a, j.b].map(q => q.obj); if ([...r, ...r2].some(o => n.includes(o))) { phys.W.removeConstraint(j.c); joints.splice(joints.indexOf(j), 1); } }
    const at = o => { const c = new V3(); o.userData.box.getCenter(c); return plane.distanceToPoint(c.applyMatrix4(o.matrixWorld)) >= 0; };
    for (const o of r) { const m = r2.find(q => at(q) === at(o)), A = o.userData.piece, B = m && m.userData.piece; if (!A || !B || !pieces.includes(A) || !pieces.includes(B)) continue; const c = new C.LockConstraint(A.body, B.body); c.collideConnected = false; phys.W.addConstraint(c); joints.push({ c, a: A, b: B, lock: true }); }
    return r;
  }
  // a whole piece whose inside has come into view (the other torso half was cut away)
  function open(p) { const U = p.obj.userData; if (U.open || !U.src) return; U.open = true; MONKEY.dress(p.obj); events.push({ redress: p.name, obj: p.obj }); }
  function cutOne(part, plane, dir, speed) {
    const p = part.userData.piece; if (!p || !pieces.includes(p)) return null;   // (a piece the budget already removed)
    if (mode === 'stand') { toRagdoll(dir); }
    const res = SLICER.slicePart(part, plane);
    if (!res) return null;
    // which side keeps the body: the heavier one
    const vol = g => { const b = SLICER.localBox(g), s = new V3(); b.getSize(s); return s.x * s.y * s.z; };
    scene.add(res.pos); scene.add(res.neg);
    const keepPos = vol(res.pos) >= vol(res.neg);
    const keep = keepPos ? res.pos : res.neg, off = keepPos ? res.neg : res.pos;
    const v = p.body.velocity.clone(), w = p.body.angularVelocity.clone();
    // the joints on this piece, before it changes
    const mine = joints.filter(j => j.a === p || j.b === p).map(j => ({ j, at: jointWorld(j) }));
    removePiece(p);
    const kp = addPiece(keep, p.name, Math.max(.15, p.mass * massShare(keep, off)), false);
    const op = addPiece(off, p.name + '~', Math.max(.08, p.mass * (1 - massShare(keep, off))), false);
    for (const np of [kp, op]) {
      np.body.velocity.copy(v); np.body.angularVelocity.copy(w);
      // let the blade follow through the cut it just made (a sixth of a second without touching the sword)
      np.body.collisionFilterMask &= ~phys.G.SWORD; np.ghost = performance.now() + 170;
    }
    // push the halves apart a little along the cut normal, and the far side along the blade's path
    const n = plane.normal, sgnK = keepPos ? 1 : -1, sep = 1.1;
    kp.body.velocity.vadd(new C.Vec3(n.x * sep * sgnK * .4, n.y * sep * sgnK * .4, n.z * sep * sgnK * .4), kp.body.velocity);
    op.body.velocity.vadd(new C.Vec3(-n.x * sep * sgnK + dir.x * speed * .15, -n.y * sep * sgnK + dir.y * speed * .15, -n.z * sep * sgnK + dir.z * speed * .15), op.body.velocity);
    // re-attach each joint to whichever side holds its point
    for (const { j, at } of mine) {
      phys.W.removeConstraint(j.c); joints.splice(joints.indexOf(j), 1);
      const side = plane.distanceToPoint(at) >= 0 ? (keepPos ? kp : op) : (keepPos ? op : kp);
      const other = j.a === p ? j.b : j.a;
      if (!pieces.includes(other)) continue;
      if (j.lock) { const c = new C.LockConstraint(side.body, other.body); c.collideConnected = false; phys.W.addConstraint(c); joints.push({ c, a: side, b: other, lock: true }); }
      else joint(j.a === p ? side : other, j.a === p ? other : side, at, j.key);
    }
    const mid = new V3(); (part.userData.box || SLICER.localBox(part)).getCenter(mid); mid.applyMatrix4(part.matrixWorld);
    events.push({ cut: p.name, pos: plane.projectPoint(mid, new V3()), normal: plane.normal.clone(), from: part, objs: [kp.obj, op.obj], bodies: [kp.body, op.body], dir: dir ? dir.clone() : new V3(), speed: speed || 3 });
    budget();
    return [kp.obj, op.obj];
  }
  /* Wounds. A hit with the edge, or the blade sawn back and forth against a part, opens a cut part of the way in;
     more along the same line (a cut whose plane matches, within a few cm) deepens it, and when it's through the part,
     the part comes apart along it. A light hit or a few saw strokes: a gash. A hard clean hit through a thin part:
     it's off. The deeper the gash, the wider it opens and the more it bleeds (fx.js draws it). */
  const woundRay = new THREE.Raycaster(); woundRay.layers.enableAll(); woundRay.all = true;   // (every surface along the ray: how thick the part is)
  function wound(part, plane, at, dirIn, gain, kind, speed) {
    const p = part.userData.piece; if (!p || !pieces.includes(p)) return null;
    part.updateMatrixWorld();
    const inv = new THREE.Matrix4().copy(part.matrixWorld).invert();
    const ld = dirIn.clone().transformDirection(inv), s = new V3(); part.userData.box.getSize(s);
    // how far in the edge has to go: through the part's real body along the cut (first surface in to last out)
    let thick = Math.abs(ld.x) * s.x + Math.abs(ld.y) * s.y + Math.abs(ld.z) * s.z;
    const meshes = []; part.traverse(o => { if (o.isMesh) meshes.push(o); });
    woundRay.set(at.clone().addScaledVector(dirIn, -.35), dirIn); woundRay.far = .9;
    const hs = woundRay.intersectObjects(meshes, false);
    if (hs.length >= 2) thick = THREE.MathUtils.clamp(hs[hs.length - 1].distance - hs[0].distance, .03, thick);
    const nL = plane.normal.clone().transformDirection(inv), atL = at.clone().applyMatrix4(inv);
    if (!p.wounds) p.wounds = [];
    // the same cut if the plane roughly matches and it's close (sawing wobbles; a second hit lands near the first)
    let w = p.wounds.find(w => Math.abs(w.n.dot(nL)) > .7 && Math.abs(w.n.dot(atL) - w.c) < .06 && w.at.distanceTo(atL) < .2);
    if (!w) { w = { n: nL.clone(), c: nL.dot(atL), depth: 0, at: atL.clone(), dir: ld.clone() }; p.wounds.push(w); if (p.wounds.length > 6) p.wounds.shift(); }
    w.depth += gain; w.at.lerp(atL, .3); w.c = w.n.dot(w.at);
    const frac = Math.min(1, w.depth / Math.max(.02, thick * .85));
    if (frac >= 1) {
      // through: cut along the wound's own line
      const nW = w.n.clone().transformDirection(part.matrixWorld), pW = w.at.clone().applyMatrix4(part.matrixWorld);
      // (the blade meets the collision box, which is a little bigger than the body: if the line only grazes it, move it inward)
      const mid = new V3(); part.userData.box.getCenter(mid).applyMatrix4(part.matrixWorld);
      let res = null; for (const k of [0, .3, .6]) { res = cut(part, new THREE.Plane().setFromNormalAndCoplanarPoint(nW, pW.clone().lerp(mid, k)), dirIn, Math.max(speed || 3, 3)); if (res) break; }
      if (res) return { severed: res };
    }
    events.push({ wound: p.name, kind, obj: part, at: at.clone(), n: plane.normal.clone(), dirIn: dirIn.clone(), depth: w.depth, frac, gain, w, speed: speed || 0 });
    return { depth: w.depth, frac, w };
  }
  // a stab: the tip went in here (the sword holds itself in; see sword.js)
  function stab(part, at, axis, speed) {
    const p = part.userData.piece; if (!p || !pieces.includes(p)) return null;
    if (mode === 'stand' && speed > 4.5) toRagdoll(axis);
    events.push({ stab: p.name, obj: part, at: at.clone(), axis: axis.clone(), speed });
    return p;
  }
  function pieceOf(obj) { const p = obj && obj.userData.piece; return p && pieces.includes(p) ? p : null; }
  // the sword passes through a piece it's lodged in (and doesn't collide with it) while `on`
  function ghostSword(p, on) {
    if (on) { p.lodged = true; p.ghost = 0; p.body.collisionFilterMask &= ~phys.G.SWORD; }
    else { p.lodged = false; p.ghost = performance.now() + 200; }   // a moment to clear the hole, then solid again
  }
  // what the dummy shows: 0 clothed, 1 muscles, 2 skeleton and organs, 3 skeleton. Cuts work the same in each.
  function setView(v) {
    view = ((v % 4) + 4) % 4;
    for (const p of pieces) { p.obj.userData.view = view; MONKEY.dress(p.obj); events.push({ redress: p.name, obj: p.obj }); }
    return view;
  }
  const massShare = (a, b) => { const va = SLICER.localBox(a), vb = SLICER.localBox(b), sa = new V3(), sb = new V3(); va.getSize(sa); vb.getSize(sb); const A = sa.x * sa.y * sa.z, B = sb.x * sb.y * sb.z; return A / (A + B + 1e-9); };
  // keep the number of loose pieces within budget: the oldest small pieces that hold no joint go first
  function budget() {
    while (pieces.length > MAX_PIECES) {
      const free = pieces.filter(p => !joints.find(j => j.a === p || j.b === p)).sort((a, b) => a.born - b.born);
      if (!free.length) break;
      removePiece(free[0]);
    }
  }

  /* ---------- per frame ---------- */
  function preStep(dt, watchPos) {
    watch = watchPos || null;
    if (mode === 'stand') { stand(dt); for (const p of pieces) { p.obj.updateMatrixWorld(true); syncBody(p, dt); } }
  }
  function postStep() {
    if (mode === 'stand') return;
    const now = performance.now();
    for (const p of pieces) {
      if (p.ghost && now > p.ghost && !p.lodged) { p.body.collisionFilterMask |= phys.G.SWORD; p.ghost = 0; }
      p.obj.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
      p.obj.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
      if (p.body.position.y < -20) { removePiece(p); }
    }
  }
  // a shove (desktop E, or a test): an impulse at a point
  function shove(point, impulse) {
    if (mode === 'stand') {
      const local = impulse.clone().applyQuaternion(yawQ.clone().invert()).divideScalar(8);
      bal.v.x += local.x; bal.v.z += local.z; bal.tv.x += local.z * 3; bal.tv.z -= local.x * 3;
      return;
    }
    let best = null, bd = 1e9;
    for (const p of pieces) { const d = point.distanceTo(new V3(p.body.position.x, p.body.position.y, p.body.position.z)); if (d < bd) { bd = d; best = p; } }
    if (best) best.body.applyImpulse(new C.Vec3(impulse.x, impulse.y, impulse.z), new C.Vec3(point.x, point.y, point.z));
  }
  build();
  return { preStep, postStep, cut, wound, stab, pieceOf, ghostSword, setView, get view() { return view; }, cutTargets, partOfBody, reset, shove, toRagdoll, events, get mode() { return mode; }, get pieces() { return pieces; }, get joints() { return joints; }, get mk() { return mk; }, HOME };
}
