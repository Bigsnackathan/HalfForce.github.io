/* The longsword on your back.
   States: mounted (in the scabbard on your back) → held (one or two hands) → free (dropped, a physics body) →
   returning (gliding back into the scabbard). While held it is a real physics body driven toward your hands, so the
   yard and the dummy stop it instead of it passing through them; your hands are drawn on its grip.
   VR: reach over your right shoulder, squeeze grip on the hilt to draw. Squeeze the other hand on the grip for a
   two-handed hold. Let go with the hilt near your shoulder and it slides home; let go anywhere else and it drops.
   Desktop: F draws / sheathes, left click swings.
   A fast stroke through the dummy cuts it along the plane the blade sweeps (dummy.js does the cutting). */
function makeSword(scene, renderer, phys, opts) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, C = CANNON;
  const M = MONKEY.materials(renderer);
  const L = { POMMEL: -.125, GRIP0: -.1, GRIP1: .085, GUARD: .1, TIP: .9, BLADE0: .11 };
  const GRIPS = [.045, -.055];   // where the first and second hand hold (along the sword's +y; changes with the weapon)

  /* ---------- the model (sword frame: origin at the middle of the grip, +y to the tip, blade flat in the x-y plane) ---------- */
  const obj = new THREE.Group(); scene.add(obj);
  KIT.sword(obj, M, L); let DEF = null;   // (the weapon it is now: arms.js; null for the first longsword)
  // the scabbard lives on the torso; the sword slides into it
  const scab = new THREE.Group(); scene.add(scab);
  const MOUNT = { a: new V3(-.42, -.285, .175), b: new V3(.168, .243, .175) };   // torso frame: tip end at the left hip, mouth over the right shoulder
  const CARRY = { right: [[-.42, -.285, .175], [.168, .243, .175]], left: [[.42, -.285, .175], [-.168, .243, .175]], hip: [[-.3, -.29, .6], [-.225, -.1, -.1]] };
  // what holds it on you: a scabbard as long as the blade, or for hafted and curved things a pair of leather loops
  function holster(carry) {
    const K = DEF && DEF.k || 1, [a, b] = CARRY[carry] || CARRY.right; MOUNT.b.set(...b); const dir = MOUNT.b.clone().sub(new V3(...a)).normalize(), bare = DEF && (L.haft || DEF.id === 'sabre' || DEF.id === 'voidfang'), len = bare ? .3 : (L.TIP - L.GUARD) / K; MOUNT.a.copy(MOUNT.b).addScaledVector(dir, -len);
    for (const c of scab.children.slice()) { scab.remove(c); c.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); } const g = new THREE.Group(); MOUNT.a.multiplyScalar(K); MOUNT.b.multiplyScalar(K); g.position.copy(MOUNT.a); g.scale.setScalar(K); g.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir); const f = new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion); scab.add(g);
    if (!bare) { KIT.scabbard(g, M, len); if (DEF) { g.children.forEach(c => c.scale.x *= Math.max(.85, DEF.w / K / .0275)); } }
    else for (const y of [len - .035, len - .2]) { KIT.mesh(KIT.turn([[.026, y - .012], [.03, y - .012], [.03, y + .012], [.026, y + .012]], 18, { tile: .12 }), M.leather, g); KIT.mesh(KIT.plank(.05, .03, .02, .12, .003), M.leather, g, 0, y, carry === 'hip' ? .02 : -.03); }
    MONKEY.bake(scab); return f;
  }
  holster('right'); MONKEY.bake(obj);   // draw the sword and scabbard as one mesh per material

  /* ---------- physics body ---------- */
  const body = new C.Body({ mass: 1.4, collisionFilterGroup: phys.G.SWORD, collisionFilterMask: phys.G.STATIC | phys.G.DUMMY | phys.G.PIECE, linearDamping: .05, angularDamping: .2 });
  function shapes() {
    const K = DEF && DEF.k || 1; body.shapes.length = body.shapeOffsets.length = body.shapeOrientations.length = 0; const w = DEF ? DEF.w : .0275, h = !!(DEF && L.haft), y0 = L.BLADE0, y1 = L.TIP;
    body.addShape(new C.Box(new C.Vec3(h ? w * .8 : w * .8, (y1 - y0) / 2, h ? (DEF.edge ? .012 * K : Math.min(.04 * K, w * .7)) : .006 * K)), new C.Vec3(DEF && DEF.edge && h && DEF.id !== 'kingsplitter' ? w * .3 : 0, (y1 + y0) / 2, 0));
    if (h) body.addShape(new C.Box(new C.Vec3(.014 * K, (y0 - L.GRIP1) / 2, .014 * K)), new C.Vec3(0, (y0 + L.GRIP1) / 2, 0)); else body.addShape(new C.Box(new C.Vec3(.1 * K, .009 * K, .011 * K)), new C.Vec3(0, L.GUARD, 0));
    body.addShape(new C.Box(new C.Vec3(.016 * K, (L.GRIP1 - L.GRIP0) / 2, .016 * K)), new C.Vec3(0, (L.GRIP0 + L.GRIP1) / 2, 0));
    body.addShape(new C.Sphere(.026 * K), new C.Vec3(0, L.POMMEL, 0));
    body.mass = DEF ? DEF.mass : 1.4; body.updateMassProperties(); body.updateBoundingRadius(); body.aabbNeedsUpdate = true; body.power = Math.min(45, (DEF && DEF.hit ? DEF.hit : 1) * POW.dmg);
  }
  shapes();
  /* Swap it for another weapon (arms.js), carried 'right', 'left' or at the 'hip'. Whatever it was doing, the new one
     starts on your back. Returns true if the model changed. */
  function equip(def, carry) {
    const k = POW.size; if (k !== 1) { const d0 = def; if (DEF && DEF.base === d0 && DEF.k === k) def = DEF; else { const L1 = {}; for (const q in d0.L) L1[q] = typeof d0.L[q] === 'number' ? d0.L[q] * k : d0.L[q]; def = Object.assign({}, d0, { base: d0, k, L: L1, w: d0.w * k, build: (o, T, _, M) => { const g = new THREE.Group(); d0.build(g, T, d0.L, M); g.scale.setScalar(k); o.add(g); } }); } }   // (made to your size)
    const same = DEF === def; if (S.lodge) unlodge(false); if (S.state !== 'mounted' && !same) { S.hands = []; S.state = 'mounted'; removeBody(); }
    if (!same) {
      DEF = def; for (const k in L) delete L[k]; Object.assign(L, def.L); GRIPS[0] = L.G1 === undefined ? .045 * k : L.G1; GRIPS[1] = L.G2 === undefined ? -.055 * k : L.G2;
      for (const c of obj.children.slice()) { obj.remove(c); c.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); } def.build(obj, ARMS.T, L, M); obj.updateMatrixWorld(true); MONKEY.bake(obj); shapes();
    }
    holster(carry); return !same;
  }
  body.allowSleep = false;
  body.fx = { kind: 'sword', mat: 'metal', obj };
  // contacts between the blade and the dummy, queued during the physics step and judged after it
  const pending = [];
  // (every physics step, not only the first touch: a blade resting on a limb while it saws is in contact the whole time)
  phys.after.push(() => {
    if (!inWorld) return;
    for (const c of phys.W.contacts) {
      if (c.bi !== body && c.bj !== body) continue;
      const onBi = c.bi === body, other = onBi ? c.bj : c.bi;
      if (!(other.collisionFilterGroup & phys.G.DUMMY)) continue;
      const r = onBi ? c.ri : c.rj;
      pending.push({ other, at: new V3(r.x + body.position.x, r.y + body.position.y, r.z + body.position.z), vel: new V3() });
    }
    if (pending.length > 64) pending.splice(0, pending.length - 64);
  });
  let inWorld = false;
  const addBody = () => { if (!inWorld) { phys.W.addBody(body); inWorld = true; } };
  const removeBody = () => { if (inWorld) { phys.W.removeBody(body); inWorld = false; } };

  // the sword frame relative to a hand: blade out of the fist along the controller's -z, flat facing the hand's x
  const HAND2SWORD = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(0, -1, 0), new V3(0, 0, -1), new V3(1, 0, 0)));
  const SWORD2HAND = HAND2SWORD.clone().invert();

  const S = {
    state: 'mounted', hands: [],      // hands holding it, in order: [{ i (0 left / 1 right), grip (y on the sword) }]
    pos: new V3(), quat: new Q(), prevBlade: [new V3(), new V3()], blade: [new V3(), new V3()], ret: 0, retFrom: null,
    lastCut: new Map(), speed: 0, err: 0,
    v: [new V3(), new V3()], vPrev: [new V3(), new V3()],
    lodge: null,      // stuck in a piece of the dummy: { piece, entryL (in its body's frame), dummy }
    rel: null,        // left stuck (no hands): the sword's pose in the piece's frame
  };

  // where the sword sits on the back (world), for a torso pose
  function mountPose(torsoPos, torsoQuat, outP, outQ) {
    const a = MOUNT.a.clone().applyQuaternion(torsoQuat).add(torsoPos), b = MOUNT.b.clone().applyQuaternion(torsoQuat).add(torsoPos);
    const up = b.clone().sub(a).normalize();                       // out of the scabbard mouth
    const y = up.clone().negate();                                 // the blade points down into it
    const zBack = new V3(0, 0, 1).applyQuaternion(torsoQuat);
    const x = new V3().crossVectors(y, zBack).normalize(), z = new V3().crossVectors(x, y);
    outQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    outP.copy(b).addScaledVector(up, L.haft ? .09 * POW.size : L.GUARD + .012 * POW.size);              // the guard rests on the mouth
    return { a, b };
  }
  const gripWorld = (y, out) => (out || new V3()).set(0, y, 0).applyQuaternion(S.quat).add(S.pos);

  // distance from a point to the grip (between the pommel side and the guard)
  function gripDist(p) {
    const a = gripWorld(L.GRIP0), b = gripWorld(L.GRIP1), ab = b.clone().sub(a);
    const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
    return { d: a.addScaledVector(ab, t).distanceTo(p), y: L.GRIP0 + t * (L.GRIP1 - L.GRIP0) };
  }

  /* ---------- grabbing (VR, and desktop draws through the same path) ---------- */
  const NEAR = () => Math.max(.7, POW.size);
  function tryGrab(i, palm) {
    if (S.hands.find(h => h.i === i)) return false;
    if (S.state === 'mounted' || S.state === 'returning') {
      if (gripWorld(0).distanceTo(palm) > .2 * NEAR()) return false;      // reach the hilt over your shoulder
      S.state = 'held'; S.hands = [{ i, grip: GRIPS[0] }]; body.position.set(S.pos.x, S.pos.y, S.pos.z); body.quaternion.set(S.quat.x, S.quat.y, S.quat.z, S.quat.w); body.velocity.set(0, 0, 0); body.angularVelocity.set(0, 0, 0); addBody();
      return true;
    }
    if (S.state === 'held' && S.hands.length === 1) {
      if (gripDist(palm).d > .14 * NEAR()) return false;
      S.hands.push({ i, grip: GRIPS[1] }); return true;
    }
    if (S.state === 'free' && gripDist(palm).d < .16 * NEAR()) { S.state = 'held'; S.hands = [{ i, grip: GRIPS[0] }]; return true; }
    if (S.state === 'stuck' && gripDist(palm).d < .16 * NEAR()) {   // the sword left in the dummy: take it back (still in it)
      S.state = 'held'; S.hands = [{ i, grip: GRIPS[0] }]; S.rel = null;
      body.position.set(S.pos.x, S.pos.y, S.pos.z); body.quaternion.set(S.quat.x, S.quat.y, S.quat.z, S.quat.w); body.velocity.set(0, 0, 0); body.angularVelocity.set(0, 0, 0); addBody();
      return true;
    }
    return false;
  }
  /* ---------- stabbing ----------
     The tip went in point-first: the blade is now in the piece. The hole holds it: the blade's line is kept through
     the entry point (the piece is ghosted to the sword so the blade can be inside it), so you can push it deeper (to
     the guard), twist and lever it (a loose piece is dragged along with it), and pull it straight back out. Let go
     and the sword stays in. */
  function lodge(piece, entry, dummy) {
    const b = piece.body, q = new C.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).inverse();
    const e = q.vmult(new C.Vec3(entry.x - b.position.x, entry.y - b.position.y, entry.z - b.position.z));
    S.lodge = { piece, entryL: e, dummy, t: performance.now() }; S.lastDepth = 0;
    dummy.ghostSword(piece, true);
  }
  function unlodge(pulled) {
    const L0 = S.lodge; if (!L0) return;
    S.lodge = null; S.rel = null;
    if (L0.dummy.pieceOf(L0.piece.obj)) {
      L0.dummy.ghostSword(L0.piece, false);
      if (pulled) L0.dummy.events.push({ unstab: L0.piece.name, obj: L0.piece.obj, at: entryWorld(L0), axis: new V3(0, 1, 0).applyQuaternion(S.quat), depth: S.lastDepth || .2 });
    }
    if (S.state === 'stuck') { S.state = 'free'; addBody(); body.position.set(S.pos.x, S.pos.y, S.pos.z); body.quaternion.set(S.quat.x, S.quat.y, S.quat.z, S.quat.w); body.velocity.set(0, 0, 0); body.angularVelocity.set(0, 0, 0); }
  }
  function entryWorld(L0) {
    const b = L0.piece.body, v = b.quaternion.vmult(L0.entryL);
    return new V3(v.x + b.position.x, v.y + b.position.y, v.z + b.position.z);
  }
  function release(i, torsoPos, torsoQuat) {
    const k = S.hands.findIndex(h => h.i === i); if (k < 0) return;
    S.hands.splice(k, 1);
    if (S.hands.length) { S.hands[0].grip = GRIPS[0]; return; }
    if (S.lodge) {   // let go of a sword stuck in the dummy: it stays in
      const b = S.lodge.piece.body, bq = new Q(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), bp = new V3(b.position.x, b.position.y, b.position.z);
      const iq = bq.clone().invert();
      S.rel = { p: S.pos.clone().sub(bp).applyQuaternion(iq), q: iq.multiply(S.quat.clone()) };
      S.state = 'stuck'; removeBody(); return;
    }
    // let go near the shoulder: back into the scabbard; anywhere else: it drops
    const mp = new V3(), mq = new Q(); mountPose(torsoPos, torsoQuat, mp, mq);
    if (gripWorld(0).distanceTo(mp) < .32 * NEAR()) { S.state = 'returning'; S.ret = 0; S.retFrom = { p: S.pos.clone(), q: S.quat.clone() }; removeBody(); }
    else S.state = 'free';
  }

  /* targets: [left, right] hand poses { pos (palm), quat (controller grip frame) } or null. Call before the physics step;
     the velocity drive then runs before every physics slice. */
  const tq = new Q(), tp = new V3();
  let curTargets = [null, null];
  function drive(targets) { curTargets = targets; phys.boost = inWorld && S.speed > 4; }   // (a fast blade is stepped twice as finely, so it can't jump over a rail or a limb)
  phys.before.push(h => applyDrive(curTargets, h));
  function applyDrive(targets, h) {
    if (S.state !== 'held') return;
    const h0 = S.hands[0], t0 = targets[h0.i]; if (!t0) return;
    if (S.hands.length === 2 && targets[S.hands[1].i]) {
      // two hands: the blade runs from the lower hand to the upper one; roll from the first hand
      const t1 = targets[S.hands[1].i];
      const y = t0.pos.clone().sub(t1.pos); if (y.lengthSq() < 1e-6) y.set(0, 1, 0); y.normalize();
      const roll = new V3(1, 0, 0).applyQuaternion(t0.quat.clone().multiply(HAND2SWORD));   // the sword x the first hand would give
      const z = new V3().crossVectors(roll, y).normalize(), x = new V3().crossVectors(y, z);
      tq.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      const mid = t0.pos.clone().add(t1.pos).multiplyScalar(.5);
      tp.copy(mid).sub(new V3(0, (GRIPS[0] + GRIPS[1]) / 2, 0).applyQuaternion(tq));
    } else {
      tq.copy(t0.quat).multiply(HAND2SWORD);
      tp.copy(t0.pos).sub(new V3(0, h0.grip, 0).applyQuaternion(tq));
    }
    // stuck in the dummy: the hole holds the blade's line through it
    if (S.lodge) holdInHole(h);
    // velocity drive toward the target pose: the solver then stops it at walls and on the dummy
    const k = .6 / h;
    const dv = new V3(tp.x - body.position.x, tp.y - body.position.y, tp.z - body.position.z);
    S.err = dv.length();
    dv.multiplyScalar(k); if (dv.length() > 30) dv.setLength(30);
    body.velocity.set(dv.x, dv.y + 9.81 * h, dv.z);
    const cq = new Q(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    const qe = tq.clone().multiply(cq.invert()); if (qe.w < 0) { qe.x = -qe.x; qe.y = -qe.y; qe.z = -qe.z; qe.w = -qe.w; }
    const ang = 2 * Math.acos(Math.min(1, qe.w)), sn = Math.sqrt(Math.max(1e-9, 1 - qe.w * qe.w));
    const w = new V3(qe.x / sn, qe.y / sn, qe.z / sn).multiplyScalar(ang * .6 / h); if (w.length() > 60) w.setLength(60);
    body.angularVelocity.set(w.x, w.y, w.z);
  }

  function holdInHole(h) {
    const L0 = S.lodge;
    if (!L0.dummy.pieceOf(L0.piece.obj)) { unlodge(false); return; }
    const b = L0.piece.body, entry = entryWorld(L0);
    const axis = new V3(0, 1, 0).applyQuaternion(tq);
    // where the hand would put the blade's line, and how far that is from the hole
    const c = tp.clone().addScaledVector(axis, entry.clone().sub(tp).dot(axis));
    const e = entry.clone().sub(c);
    const depth = tp.clone().addScaledVector(axis, L.TIP).sub(entry).dot(axis);   // blade length past the hole
    S.lastDepth = Math.max(S.lastDepth || 0, depth);
    if (depth < .01 && performance.now() - L0.t > 120) { unlodge(true); S.lastDepth = 0; return; }       // pulled out
    if (depth > L.TIP - L.BLADE0 - .015) tp.addScaledVector(axis, -(depth - (L.TIP - L.BLADE0 - .015)));   // the guard stops it
    if (b.type === C.Body.DYNAMIC) {
      // a loose piece is dragged with the blade (a light one more than a heavy one), the rest moves the blade
      const share = 1.4 / (1.4 + b.mass), k = .5 / h;
      tp.addScaledVector(e, share);
      const dv = e.clone().multiplyScalar(-(1 - share) * k); if (dv.length() > 8) dv.setLength(8);
      b.velocity.set(b.velocity.x * .6 + dv.x, b.velocity.y * .6 + dv.y + 9.81 * h * .5, b.velocity.z * .6 + dv.z);
    } else {
      tp.add(e);
      if (e.length() > .3) L0.dummy.toRagdoll(e.clone().negate().normalize());   // wrenched hard: it goes over, still on the blade
    }
  }

  /* After the physics step: copy the body to the model, handle mounting, find cuts.
     torso: the wearer's torso pose; dummy: the cut target (dummy.js). */
  function update(dt, torsoPos, torsoQuat, dummy) {
    // scabbard on the back
    scab.position.copy(torsoPos); scab.quaternion.copy(torsoQuat);
    const mp = new V3(), mq = new Q(); mountPose(torsoPos, torsoQuat, mp, mq);
    if (S.state === 'mounted') { S.pos.copy(mp); S.quat.copy(mq); }
    else if (S.state === 'returning') {
      S.ret = Math.min(1, S.ret + dt / .22); const t = S.ret * S.ret * (3 - 2 * S.ret);
      S.pos.copy(S.retFrom.p).lerp(mp, t); S.quat.copy(S.retFrom.q).slerp(mq, t);
      if (S.ret >= 1) S.state = 'mounted';
    } else if (S.state === 'stuck') {
      // left in the dummy: it rides on the piece
      const L0 = S.lodge;
      if (!L0 || !L0.dummy.pieceOf(L0.piece.obj)) { S.lodge = null; S.state = 'returning'; S.ret = 0; S.retFrom = { p: S.pos.clone(), q: S.quat.clone() }; }
      else { const b = L0.piece.body, bq = new Q(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); S.quat.copy(bq).multiply(S.rel.q); S.pos.copy(S.rel.p).applyQuaternion(bq).add(new V3(b.position.x, b.position.y, b.position.z)); }
    } else {
      S.pos.set(body.position.x, body.position.y, body.position.z); S.quat.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
      if (S.pos.y < -20) { S.state = 'returning'; S.ret = 0; S.retFrom = { p: mp.clone(), q: mq.clone() }; removeBody(); }   // lost: it comes home
    }
    obj.position.copy(S.pos); obj.quaternion.copy(S.quat);
    // the blade's edge this frame and last
    S.prevBlade[0].copy(S.blade[0]); S.prevBlade[1].copy(S.blade[1]);
    S.blade[0].set(0, L.BLADE0, 0).applyQuaternion(S.quat).add(S.pos); S.blade[1].set(0, L.TIP, 0).applyQuaternion(S.quat).add(S.pos);
    if (dt > 0) {
      // the blade's real motion (base and tip), this frame and last: a hit is judged by how fast the blade was
      // really going when it got there, not by what the drive asked of it
      for (const k of [0, 1]) { S.vPrev[k].copy(S.v[k]); S.v[k].copy(S.blade[k]).sub(S.prevBlade[k]).divideScalar(dt); if (S.v[k].length() > 20) S.v[k].setLength(20); }
      const v = S.blade[1].clone().sub(S.prevBlade[1]).divideScalar(dt);
      S.speed = v.length();
      if ((S.state === 'held' || S.state === 'free') && dummy) { contactCuts(dummy, dt); if (S.speed > 3.2 && !S.lodge && !(DEF && !DEF.edge)) findCuts(dt, dummy); }
    }
    pending.length = 0;
  }
  /* A cut: the blade segment passes through a part's box this frame, moving fast. The cut plane holds the blade and
     its direction of travel, so the cut follows the stroke. */
  function findCuts(dt, dummy) {
    const now = performance.now();
    const mid0 = S.prevBlade[0].clone().lerp(S.prevBlade[1], .6), mid1 = S.blade[0].clone().lerp(S.blade[1], .6);
    const travel = mid1.clone().sub(mid0); if (travel.lengthSq() < 1e-8) return;
    const along = S.blade[1].clone().sub(S.blade[0]).normalize();
    const n = new V3().crossVectors(along, travel.clone().normalize()); if (n.lengthSq() < 1e-6) return; n.normalize();
    for (const part of dummy.cutTargets()) {
      const id = part.uuid;
      if (now - (S.lastCut.get(id) || 0) < 250) continue;
      if (!segmentHitsPart(part, S.prevBlade, S.blade)) continue;
      // the plane through the blade's path, nudged to pass through the part where the blade crossed it
      const hit = closestOnBlade(part);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, hit);
      S.lastCut.set(id, now);
      const r = dummy.wound(part, plane, hit, travel.clone().normalize(), slashDepth(S.speed), 'slash', S.speed);
      if (r && r.severed) for (const o of r.severed) S.lastCut.set(o.uuid, now);   // the two new pieces don't get cut again by the same stroke
    }
  }
  /* How deep one hit cuts (m): a tap ~nothing, a firm hit a gash, a real swing goes through. At the edge: 3 m/s ~8 cm
     (a deep gash, a hand or forearm off), 5 m/s ~19 cm (an arm, the head), 7 m/s ~30 cm (through the torso). */
  const slashDepth = sp => Math.max(0, Math.min(.5, (sp - 1.6) * .055 * (DEF && DEF.cut || 1) * POW.dmg));
  /* The blade against the dummy this frame:
     - point first (the tip, moving along the blade, not much sideways): a stab, and the blade stays in;
     - the edge moving into it: a slash, which opens a wound as deep as the hit was hard (once per stroke);
     - the edge resting on it while the blade slides along its length: sawing, which deepens the wound as it goes;
     - the flat: a slap (no cut). */
  function contactCuts(dummy, dt) {
    if (DEF && !DEF.edge) return;                                             // (nothing on it cuts)
    const now = performance.now();
    const along = new V3(0, 1, 0).applyQuaternion(S.quat), flat = new V3(0, 0, 1).applyQuaternion(S.quat), edge = new V3(1, 0, 0).applyQuaternion(S.quat);
    const iq = S.quat.clone().invert(), per = new Map();
    for (const h of pending) {
      const part = dummy.partOfBody(h.other); if (!part) continue;
      if (S.lodge && S.lodge.piece.obj === part) continue;
      const local = h.at.clone().sub(S.pos).applyQuaternion(iq);
      if (local.y < L.BLADE0 - .01) continue;                                  // the guard, grip or pommel: a blunt hit
      // the blade's real velocity at the contact (the faster of this frame and last: it may have just been stopped)
      const u = THREE.MathUtils.clamp((local.y - L.BLADE0) / (L.TIP - L.BLADE0), 0, 1);
      const va = S.v[0].clone().lerp(S.v[1], u), vb = S.vPrev[0].clone().lerp(S.vPrev[1], u);
      h.vel = (va.lengthSq() > vb.lengthSq() ? va : vb).sub(new V3(h.other.velocity.x, h.other.velocity.y, h.other.velocity.z));
      const sp = h.vel.length(), ax = h.vel.dot(along);
      if (S.state === 'held' && !S.lodge && !L.haft && local.y > L.TIP - .14 && ax > 1.3 && Math.sqrt(Math.max(0, sp * sp - ax * ax)) < ax * .9) {
        const piece = dummy.stab(part, h.at, along, ax);
        if (piece) { lodge(piece, h.at, dummy); return; }
      }
      if (sp > 1 && Math.abs(h.vel.dot(flat)) / sp > .9) continue;               // squarely with the flat: a slap, not a cut
      const r = per.get(part) || { at: h.at, press: 0, axial: 0, n: 0, vel: h.vel };
      const press = Math.abs(h.vel.dot(edge));
      if (press > r.press) { r.press = press; r.vel = h.vel; r.at = h.at; }
      r.axial = Math.max(r.axial, Math.abs(ax)); per.set(part, r);
    }
    for (const [part, r] of per) {
      let gain = 0, kind = 'saw';
      // a slash: judged by the blade's whole speed across the part (an angled edge still cuts, a little less)
      const cross = Math.sqrt(r.press * r.press + r.axial * r.axial * .35);
      if (cross > 2 && now - (S.lastCut.get(part.uuid) || 0) > 260) { gain = slashDepth(cross); kind = 'slash'; S.lastCut.set(part.uuid, now); }
      else if (r.axial > .2) gain += Math.min(.03, r.axial * dt * .6);           // sawing: each stroke bites deeper (a 20 cm stroke ~12 cm)
      if (gain < .0015) continue;
      // the cut's plane holds the blade and its edge; it goes in the way the edge faces into the part
      const c = new V3(); part.userData.box.getCenter(c); c.applyMatrix4(part.matrixWorld);
      const dirIn = edge.clone().multiplyScalar(c.clone().sub(r.at).dot(edge) >= 0 ? 1 : -1);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(flat, r.at);
      const res = dummy.wound(part, plane, r.at, dirIn, gain, kind, r.press);
      if (res && res.severed) for (const o of res.severed) S.lastCut.set(o.uuid, now);
    }
  }
  // does the blade, swept from last frame to this, cross the part's box? (tested in the part's frame)
  function segmentHitsPart(part, A, B) {
    const box = part.userData.box; if (!box) return false;
    const inv = new THREE.Matrix4().copy(part.matrixWorld).invert();
    for (let k = 0; k <= 4; k++) {
      const t = k / 4, a = A[0].clone().lerp(B[0], t).applyMatrix4(inv), b = A[1].clone().lerp(B[1], t).applyMatrix4(inv);
      const ray = new THREE.Ray(a, b.clone().sub(a).normalize()), p = new V3();
      if (ray.intersectBox(box, p) && p.distanceTo(a) <= a.distanceTo(b)) return true;
    }
    return false;
  }
  function closestOnBlade(part) {
    const c = new V3(); part.userData.box.getCenter(c); c.applyMatrix4(part.matrixWorld);
    const a = S.blade[0], ab = S.blade[1].clone().sub(a);
    const t = THREE.MathUtils.clamp(c.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
    return a.clone().addScaledVector(ab, t);
  }
  // where each holding hand sits on the grip, and how it's turned (for drawing the arms on the sword)
  function handPoses() {
    const out = [null, null];
    for (const h of S.hands) {
      const p = gripWorld(h.grip);
      const q = S.quat.clone().multiply(SWORD2HAND);
      out[h.i] = { pos: p, quat: q };
    }
    return out;
  }
  // desktop: put the sword in the hands from the back, or back on the back
  function desktopToggle(torsoPos, torsoQuat) {
    if (S.lodge) unlodge(false);
    if (S.state === 'mounted' || S.state === 'returning') { S.state = 'held'; S.hands = [{ i: 1, grip: GRIPS[0] }, { i: 0, grip: GRIPS[1] }]; body.position.set(S.pos.x, S.pos.y, S.pos.z); body.quaternion.set(S.quat.x, S.quat.y, S.quat.z, S.quat.w); body.velocity.set(0, 0, 0); body.angularVelocity.set(0, 0, 0); addBody(); }
    else if (S.state === 'held') { S.hands = []; S.state = 'returning'; S.ret = 0; S.retFrom = { p: S.pos.clone(), q: S.quat.clone() }; removeBody(); }
    else if (S.state === 'free') { S.state = 'returning'; S.ret = 0; S.retFrom = { p: S.pos.clone(), q: S.quat.clone() }; removeBody(); }
  }
  return { equip, get def() { return DEF && DEF.base || DEF; }, set power(v) { body.power = Math.min(45, (DEF && DEF.hit ? DEF.hit : 1) * v); }, recall() { if (S.lodge) unlodge(false); if (S.state === 'free' || S.state === 'stuck') { S.hands = []; S.state = 'mounted'; removeBody(); } }, obj, scab, body, S, L, tryGrab, release, unlodge, drive, update, handPoses, desktopToggle, mountPose, gripWorld, gripDist, HAND2SWORD, SWORD2HAND };
}
