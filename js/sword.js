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
  const GRIPS = [.045, -.055];   // where the first and second hand hold (along the sword's +y)

  /* ---------- the model (sword frame: origin at the middle of the grip, +y to the tip, blade flat in the x-y plane) ---------- */
  const obj = new THREE.Group(); scene.add(obj);
  {
    const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); o.castShadow = o.receiveShadow = true; obj.add(o); return o; };
    // blade: a flattened diamond section tapering to a point, with a shallow fuller
    const bl = L.TIP - L.BLADE0, prof = [];
    const sh = new THREE.Shape(); sh.moveTo(-.024, 0); sh.lineTo(-.02, bl * .8); sh.lineTo(0, bl); sh.lineTo(.02, bl * .8); sh.lineTo(.024, 0); sh.lineTo(-.024, 0);
    const bg = new THREE.ExtrudeGeometry(sh, { depth: .004, bevelEnabled: true, bevelThickness: .0028, bevelSize: .006, bevelSegments: 1, curveSegments: 1 });
    bg.translate(0, L.BLADE0, -.002);
    add(bg, M.steel);
    add(new THREE.BoxGeometry(.2, .018, .022), M.steel, 0, L.GUARD, 0);                          // cross-guard
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(.013, 10, 8), M.steel, s * .1, L.GUARD, 0);
    add(new THREE.CylinderGeometry(.0145, .016, L.GRIP1 - L.GRIP0, 12), M.leather, 0, (L.GRIP0 + L.GRIP1) / 2, 0);   // grip
    for (let k = 0; k < 7; k++) { const r = add(new THREE.TorusGeometry(.0158, .0018, 4, 14), M.leather, 0, L.GRIP0 + .015 + k * .026, 0); r.rotation.x = Math.PI / 2; }
    add(new THREE.SphereGeometry(.026, 16, 12), M.steel, 0, L.POMMEL, 0);                         // pommel
  }
  // the scabbard lives on the torso; the sword slides into it
  const scab = new THREE.Group(); scene.add(scab);
  const MOUNT = { a: new V3(-.235, -.44, .17), b: new V3(.15, .205, .17) };   // torso frame: tip end at the left hip, mouth over the right shoulder
  {
    const dir = MOUNT.b.clone().sub(MOUNT.a), len = dir.length(); dir.normalize();
    const g = new THREE.Group(); g.position.copy(MOUNT.a); g.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir); scab.add(g);
    const sc = new THREE.Mesh(new THREE.CylinderGeometry(.026, .021, len, 14), M.leather); sc.position.y = len / 2; sc.scale.z = .5; sc.castShadow = true; g.add(sc);
    const ch = new THREE.Mesh(new THREE.ConeGeometry(.021, .05, 14), M.steel); ch.rotation.x = Math.PI; ch.position.y = -.02; ch.scale.z = .5; g.add(ch);
    const lk = new THREE.Mesh(new THREE.CylinderGeometry(.029, .029, .035, 14), M.iron); lk.position.y = len - .015; lk.scale.z = .6; g.add(lk);
    // the strap that holds it, from the baldric
    for (const t of [.3, .75]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.03, .005, 4, 14), M.leather); r.position.y = len * t; r.rotation.x = Math.PI / 2; r.scale.y = .55; g.add(r); }
  }

  MONKEY.bake(obj); MONKEY.bake(scab);   // draw the sword and scabbard as one mesh per material

  /* ---------- physics body ---------- */
  const body = new C.Body({ mass: 1.4, collisionFilterGroup: phys.G.SWORD, collisionFilterMask: phys.G.STATIC | phys.G.DUMMY | phys.G.PIECE, linearDamping: .05, angularDamping: .2 });
  body.addShape(new C.Box(new C.Vec3(.022, (L.TIP - L.BLADE0) / 2, .006)), new C.Vec3(0, (L.TIP + L.BLADE0) / 2, 0));
  body.addShape(new C.Box(new C.Vec3(.1, .009, .011)), new C.Vec3(0, L.GUARD, 0));
  body.addShape(new C.Box(new C.Vec3(.016, (L.GRIP1 - L.GRIP0) / 2, .016)), new C.Vec3(0, (L.GRIP0 + L.GRIP1) / 2, 0));
  body.addShape(new C.Sphere(.026), new C.Vec3(0, L.POMMEL, 0));
  body.allowSleep = false;
  body.fx = { kind: 'sword', mat: 'metal', obj };
  // contacts between the blade and the dummy, queued during the physics step and judged after it
  const pending = [];
  body.addEventListener('collide', e => {
    const other = e.body; if (!other || !(other.collisionFilterGroup & phys.G.DUMMY)) return;
    const c = e.contact, onBi = c.bi === body;
    const r = onBi ? c.ri : c.rj, rp = new V3(r.x, r.y, r.z);
    const at = rp.clone().add(new V3(body.position.x, body.position.y, body.position.z));
    const w = body.angularVelocity, v = body.velocity;
    const vel = new V3(v.x, v.y, v.z).add(new V3(w.x, w.y, w.z).cross(rp));   // the blade's own speed at the contact, before the solver stops it
    const ov = other.velocity; vel.sub(new V3(ov.x, ov.y, ov.z));
    pending.push({ other, at, vel });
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
  };

  // where the sword sits on the back (world), for a torso pose
  function mountPose(torsoPos, torsoQuat, outP, outQ) {
    const a = MOUNT.a.clone().applyQuaternion(torsoQuat).add(torsoPos), b = MOUNT.b.clone().applyQuaternion(torsoQuat).add(torsoPos);
    const up = b.clone().sub(a).normalize();                       // out of the scabbard mouth
    const y = up.clone().negate();                                 // the blade points down into it
    const zBack = new V3(0, 0, 1).applyQuaternion(torsoQuat);
    const x = new V3().crossVectors(y, zBack).normalize(), z = new V3().crossVectors(x, y);
    outQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    outP.copy(b).addScaledVector(up, -L.GUARD + .02);              // the guard rests on the mouth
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
  function tryGrab(i, palm) {
    if (S.hands.find(h => h.i === i)) return false;
    if (S.state === 'mounted' || S.state === 'returning') {
      if (gripWorld(0).distanceTo(palm) > .2) return false;      // reach the hilt over your shoulder
      S.state = 'held'; S.hands = [{ i, grip: GRIPS[0] }]; body.position.set(S.pos.x, S.pos.y, S.pos.z); body.quaternion.set(S.quat.x, S.quat.y, S.quat.z, S.quat.w); body.velocity.set(0, 0, 0); body.angularVelocity.set(0, 0, 0); addBody();
      return true;
    }
    if (S.state === 'held' && S.hands.length === 1) {
      if (gripDist(palm).d > .14) return false;
      S.hands.push({ i, grip: GRIPS[1] }); return true;
    }
    if (S.state === 'free' && gripDist(palm).d < .16) { S.state = 'held'; S.hands = [{ i, grip: GRIPS[0] }]; return true; }
    return false;
  }
  function release(i, torsoPos, torsoQuat) {
    const k = S.hands.findIndex(h => h.i === i); if (k < 0) return;
    S.hands.splice(k, 1);
    if (S.hands.length) { S.hands[0].grip = GRIPS[0]; return; }
    // let go near the shoulder: back into the scabbard; anywhere else: it drops
    const mp = new V3(), mq = new Q(); mountPose(torsoPos, torsoQuat, mp, mq);
    if (gripWorld(0).distanceTo(mp) < .32) { S.state = 'returning'; S.ret = 0; S.retFrom = { p: S.pos.clone(), q: S.quat.clone() }; removeBody(); }
    else S.state = 'free';
  }

  /* targets: [left, right] hand poses { pos (palm), quat (controller grip frame) } or null. Call before the physics step;
     the velocity drive then runs before every physics slice. */
  const tq = new Q(), tp = new V3();
  let curTargets = [null, null];
  function drive(targets) { curTargets = targets; }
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
    } else {
      S.pos.set(body.position.x, body.position.y, body.position.z); S.quat.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
      if (S.pos.y < -20) { S.state = 'returning'; S.ret = 0; S.retFrom = { p: mp.clone(), q: mq.clone() }; removeBody(); }   // lost: it comes home
    }
    obj.position.copy(S.pos); obj.quaternion.copy(S.quat);
    // the blade's edge this frame and last
    S.prevBlade[0].copy(S.blade[0]); S.prevBlade[1].copy(S.blade[1]);
    S.blade[0].set(0, L.BLADE0, 0).applyQuaternion(S.quat).add(S.pos); S.blade[1].set(0, L.TIP, 0).applyQuaternion(S.quat).add(S.pos);
    if (dt > 0) {
      const v = S.blade[1].clone().sub(S.prevBlade[1]).divideScalar(dt);
      S.speed = v.length();
      if ((S.state === 'held' || S.state === 'free') && dummy) { contactCuts(dummy); if (S.speed > 3.2) findCuts(dt, dummy); }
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
      const r = dummy.cut(part, plane, travel.clone().normalize(), S.speed);
      if (r) for (const p of r) S.lastCut.set(p.uuid, now);   // the two new pieces don't get cut again by the same stroke
    }
  }
  /* The blade struck the dummy: if it struck with the edge (not the flat), on the blade (not the guard or pommel) and
     fast enough, it cuts along the plane of the stroke through the point it struck. */
  function contactCuts(dummy) {
    const now = performance.now(), done = new Set();
    const along = new V3(0, 1, 0).applyQuaternion(S.quat), flat = new V3(0, 0, 1).applyQuaternion(S.quat);
    for (const h of pending) {
      const part = dummy.partOfBody(h.other); if (!part || done.has(part)) continue;
      const sp = h.vel.length(); if (sp < 2.6) continue;
      const local = h.at.clone().sub(S.pos).applyQuaternion(S.quat.clone().invert());
      if (local.y < L.BLADE0 - .01) continue;                                  // the guard, grip or pommel: a blunt hit
      const vd = h.vel.clone().divideScalar(sp);
      if (Math.abs(vd.dot(flat)) > .7) continue;                                // the flat of the blade slaps, it doesn't cut
      if (now - (S.lastCut.get(part.uuid) || 0) < 250) continue;
      const n = new V3().crossVectors(along, vd); if (n.lengthSq() < 1e-6) continue; n.normalize();
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, h.at);
      S.lastCut.set(part.uuid, now); done.add(part);
      const r = dummy.cut(part, plane, vd, sp);
      if (r) for (const o of r) S.lastCut.set(o.uuid, now);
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
    if (S.state === 'mounted' || S.state === 'returning') { S.state = 'held'; S.hands = [{ i: 1, grip: GRIPS[0] }, { i: 0, grip: GRIPS[1] }]; body.position.set(S.pos.x, S.pos.y, S.pos.z); body.quaternion.set(S.quat.x, S.quat.y, S.quat.z, S.quat.w); body.velocity.set(0, 0, 0); body.angularVelocity.set(0, 0, 0); addBody(); }
    else if (S.state === 'held') { S.hands = []; S.state = 'returning'; S.ret = 0; S.retFrom = { p: S.pos.clone(), q: S.quat.clone() }; removeBody(); }
    else if (S.state === 'free') { S.state = 'returning'; S.ret = 0; S.retFrom = { p: S.pos.clone(), q: S.quat.clone() }; removeBody(); }
  }
  return { obj, scab, body, S, L, tryGrab, release, drive, update, handPoses, desktopToggle, mountPose, gripWorld, gripDist, HAND2SWORD, SWORD2HAND };
}
