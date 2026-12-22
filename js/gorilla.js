/* Gorilla Tag movement, after Another Axiom's open-source GorillaLocomotion (MIT), rebuilt for WebXR.
   There is no stick walking: your hands are spheres that collide with the world. A hand that touches something
   stays where it touched, and pushing or pulling against it moves your whole body the opposite way. Let go
   while moving and you keep that speed (a little more, up to a cap): that's how you run, jump and climb.

   Each frame, in the same order as the original:
     1. the body falls / flies under gravity, its spheres sliding over whatever they meet;
     2. each hand is swept from where it was last frame to where the controller is now: if it hits, the body
        is moved by (stuck point - controller), averaged when both hands are down;
     3. the head is swept along that same move (and your real head movement) so you can't push it into a wall;
     4. the hands are swept again to find where they rest this frame;
     5. the last few frames of body velocity are averaged: if a hand is down and you're moving faster than a
        threshold, that velocity (x jump multiplier, capped) becomes your launch velocity;
     6. a hand dragged far from where it's stuck lets go.  */
function makeGorilla(world, opts) {
  const V3 = THREE.Vector3;
  const C = Object.assign({
    maxArm: 1.05,          // how far a hand can be from the head (metres)
    unstick: .85,          // a stuck hand lets go when the controller is this far from it
    handR: .055,           // hand collision sphere
    headR: .15,            // head collision sphere
    feetR: .12,            // the support under you: a sphere resting at your real floor (see update's feetY)
    jumpMul: 1.1, maxJump: 6.5, velLimit: .35,
    history: 8,            // frames of velocity averaged for a launch
    slide: .03,            // how much a stuck hand slides along a surface (GT default: almost none)
    gravity: 9.81,
    airDrag: .02, groundFriction: 7,
  }, opts);

  const hand = () => ({ last: new V3(), cur: new V3(), touching: false, was: false, first: new V3(), n: new V3(0, 1, 0), mat: null, ready: false });
  const S = { vel: new V3(), hands: [hand(), hand()], lastHead: null, hist: [], lastRig: new V3(), grounded: false, events: [] };

  // your size (the owner's menu): everything about your body grows with it
  const base = Object.assign({}, C); function fit() { const k = POW.size; for (const n of ['maxArm', 'unstick', 'handR', 'headR', 'feetR']) C[n] = base[n] * k; C.jumpMul = base.jumpMul * Math.min(2, POW.jump); C.maxJump = base.maxJump * POW.jump * Math.sqrt(k); C.gravity = base.gravity * POW.grav; }
  const t1 = new V3(), t2 = new V3(), mv = new V3(), off = new V3();

  // where a hand wants to be: the controller, held within arm's reach of the head
  function target(out, ctrl, head) {
    out.copy(ctrl);
    const d = out.distanceTo(head);
    if (d > C.maxArm) out.sub(head).multiplyScalar(C.maxArm / d).add(head);
    return out;
  }
  /* Move spheres by `move`; returns the allowed move (and stops velocity into what they hit).
     The body is two spheres: the head (your real head, free to crouch and lean) and the feet: a sphere whose bottom is
     your real floor, mapped into the game (it does not follow your head down when you crouch). So standing you rest
     at the game's eye height, and crouching or leaning really lowers your view, down until your head meets the ground. */
  function sphereMove(list, move, killVel) {
    const out = move.clone(); let grounded = false;
    for (const [c, r] of list) {
      const res = world.slide(c, out, r, 1, 4);
      out.copy(res.pos).sub(c);
      for (const n of res.normals) {
        if (killVel) { const vn = S.vel.dot(n); if (vn < 0) S.vel.addScaledVector(n, -vn); }
        if (n.y > .6) grounded = true;
      }
    }
    return { move: out, grounded };
  }
  const feetAt = (head, feetY, out) => out.set(head.x, Math.min(feetY + C.feetR, head.y - .05 * POW.size), head.z);

  /* dt: seconds; rig: the Object3D holding the camera (moved here); head: camera world position (read live);
     ctrls: [left, right] controller world positions or null when not tracked;
     floorOff: where your real floor is relative to the rig (rig.y + floorOff = the bottom of the feet sphere).
     Returns contact events. */
  function update(dt, rig, getHead, ctrls, floorOff) {
    floorOff = floorOff || 0; fit();
    S.events.length = 0;
    if (dt <= 0) return S.events;
    let head = getHead(t1).clone();
    if (!S.lastHead) { S.lastHead = head.clone(); S.lastRig.copy(rig.position); }
    S.hands.forEach((h, i) => { if (!ctrls[i]) { h.ready = false; h.touching = h.was = false; } });   // a hand that's busy (or untracked) re-seats when it comes back
    S.hands.forEach((h, i) => {
      if (!h.ready && ctrls[i]) { target(h.last, ctrls[i], head); world.depenetrate(h.last, C.handR); h.ready = true; }
    });

    // 1. gravity and momentum
    S.vel.y -= C.gravity * dt;
    S.vel.multiplyScalar(1 - C.airDrag * dt);
    const fall = sphereMove([[head.clone(), C.headR], [feetAt(head, rig.position.y + floorOff, new V3()), C.feetR]], mv.copy(S.vel).multiplyScalar(dt), true);
    S.grounded = fall.grounded;
    if (S.grounded) { const k = Math.exp(-C.groundFriction * dt); S.vel.x *= k; S.vel.z *= k; }
    rig.position.add(fall.move); head.add(fall.move);

    // 2. first pass of the hands: how far do the stuck hands want to move the body?
    const rb = new V3(), cur = [null, null], hit = [false, false];
    S.hands.forEach((h, i) => {
      if (!ctrls[i] || !h.ready) return;
      cur[i] = target(new V3(), ctrls[i], head);
      // GT adds a little downward travel so a resting hand keeps touching the floor it rests on
      const travel = cur[i].clone().sub(h.last); travel.y -= 2 * C.gravity * dt * dt;
      const res = world.slide(h.last, travel, C.handR, C.slide, 2);
      if (res.hit) {
        h.first.copy(h.was ? h.last : res.pos).sub(cur[i]);
        h.n.copy(res.hit.n); h.mat = res.hit.mat;
        S.vel.set(0, 0, 0);
        hit[i] = true;
      } else h.first.set(0, 0, 0);
    });
    const l = S.hands[0], r = S.hands[1];
    if ((hit[0] || l.was) && (hit[1] || r.was)) rb.copy(l.first).add(r.first).multiplyScalar(.5);
    else rb.copy(l.first).add(r.first);

    // 3. the body may only go where there's room: the feet move with the rig, the head with the rig and your real head
    //    (so your real head can't enter walls or the ground either: the rig is held back instead)
    const okFeet = sphereMove([[feetAt(head, rig.position.y + floorOff, new V3()), C.feetR]], rb, false);
    rb.copy(okFeet.move);
    const want = head.clone().add(rb).sub(S.lastHead);
    const okHead = sphereMove([[S.lastHead.clone(), C.headR]], want, false);
    const finalHead = S.lastHead.clone().add(okHead.move);
    rb.copy(finalHead).sub(head);
    rig.position.add(rb); head.copy(finalHead);
    S.lastHead.copy(head);

    // 4. second pass: where each hand comes to rest this frame
    const both = (hit[0] || l.was) && (hit[1] || r.was);
    S.hands.forEach((h, i) => {
      if (!ctrls[i] || !h.ready) { h.touching = false; return; }
      cur[i] = target(cur[i] || new V3(), ctrls[i], head);
      const res = world.slide(h.last, t2.copy(cur[i]).sub(h.last), C.handR, both ? C.slide : C.slide, 2);
      // as in GT: a hand that touched in the first pass stays touching even if this short move doesn't hit
      if (res.hit) { h.last.copy(res.pos); h.n.copy(res.hit.n); h.mat = res.hit.mat; } else h.last.copy(cur[i]);
      h.touching = hit[i] || !!res.hit;
      if (h.touching && !h.was) S.events.push({ hand: i, mat: h.mat, speed: travelSpeed(i, dt), pos: h.last.clone(), n: h.n.clone() });
    });

    // 5. launch: the averaged velocity of the last few frames, if a hand is pushing off
    const v = rig.position.clone().sub(S.lastRig).divideScalar(dt);
    S.hist.push(v); if (S.hist.length > C.history) S.hist.shift();
    const avg = new V3(); for (const h of S.hist) avg.add(h); avg.divideScalar(S.hist.length);
    if (l.touching || r.touching) {
      if (avg.length() > C.velLimit) {
        if (avg.length() * C.jumpMul > C.maxJump) S.vel.copy(avg).setLength(C.maxJump);
        else S.vel.copy(avg).multiplyScalar(C.jumpMul);
      }
    }

    // 6. a hand dragged too far from its hold lets go (if nothing is in the way between head and controller)
    S.hands.forEach((h, i) => {
      if (!h.touching || !cur[i]) return;
      if (cur[i].distanceTo(h.last) > C.unstick) {
        const clear = !world.sphereCast(head, t2.copy(cur[i]).sub(head), C.handR * .995);
        if (clear) { h.last.copy(cur[i]); h.touching = false; }
      }
    });
    S.hands.forEach(h => { h.was = h.touching; });
    S.lastRig.copy(rig.position);
    return S.events;
  }
  const prevCtrl = [new V3(), new V3()];
  function travelSpeed(i, dt) { return S.hist.length ? S.hist[S.hist.length - 1].length() : 0; }

  // put the player somewhere new (respawn, entering VR)
  function reset(rig, getHead) {
    S.vel.set(0, 0, 0); S.hist.length = 0; S.lastHead = null;
    S.hands.forEach(h => { h.ready = false; h.touching = h.was = false; });
    S.lastRig.copy(rig.position);
  }
  return { C, S, update, reset, handPos: i => S.hands[i].last, touching: i => S.hands[i].touching };
}
