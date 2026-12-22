/* Procedural walking for the non-VR player. The monkey has no legs (as on the sheet): like a gorilla he walks on his
   knuckles, so his hands are his feet. Nothing here is a canned animation:
   - each hand stays planted where it touched the ground until the body has moved past it by half a stride, then lifts
     and swings in an arc to a new spot ahead, predicted from the body's velocity, so it never slides;
   - the hands alternate; stride length and swing time follow the speed, so walking, running and stopping blend;
   - every landing spot is found by casting down onto the real geometry, so hands land on steps, the bench, the stair;
   - the body bobs as weight passes from hand to hand, sways toward the planted hand, leans into speed, and turns its
     shoulders against the swinging arm. Standing still, the hands settle under the shoulders and the body breathes.
   A hand that is busy (holding the sword) is left out; the other one carries on alone. */
function makeGait(world) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const yAxis = new V3(0, 1, 0);
  const H = [mkHand(-1), mkHand(1)];
  function mkHand(side) { return { side, planted: null, swing: 0, from: new V3(), to: new V3(), pos: new V3(), lift: .08, ready: false }; }
  const S = { phase: 0, bob: 0, sway: new V3(), lean: 0, speed: 0, lastPos: null, vel: new V3(), t: 0, still: 0, lastHand: -1 };
  const HOME = side => new V3(side * .27, 0, -.2).multiplyScalar(POW.size);     // where a hand rests, relative to the body (body frame)

  // the ground under a point (the top of whatever is there), or y = 0
  function groundAt(x, z, fromY) {
    // cast from well above the feet so a steep stair's next tread isn't missed; anything higher than a
    // hand can reach (an overhang) is skipped by trying again from lower down
    for (const up of [1.3, .7]) {
      const a = new V3(x, fromY + up, z);
      if (world.distance(a) < .05) continue;
      const h = world.sphereCast(a, new V3(0, -(up + 1.8), 0), .045);
      if (h && h.pos.y - .045 <= fromY + 1.0) return h.pos.y - .045;
    }
    return 0;
  }
  /* body: feet position (on the ground) and yaw. busy: [left, right] true if that hand is holding something.
     Returns { torsoPos, torsoQuat, hands: [{ pos, quat }|null] } */
  function update(dt, feet, yaw, busy) {
    S.t += dt; const K = POW.size;
    if (!S.lastPos) S.lastPos = feet.clone(); else if (S.lastPos.distanceTo(feet) > 1.2) { S.lastPos.copy(feet); S.vel.set(0, 0, 0); for (const h of H) { h.ready = false; h.swing = 0; } }   // (put down somewhere else)
    const v = feet.clone().sub(S.lastPos).divideScalar(Math.max(dt, 1e-4)); v.y = 0; S.lastPos.copy(feet);
    S.vel.lerp(v, Math.min(1, dt * 10));
    S.speed = S.vel.length();
    const qy = new Q().setFromAxisAngle(yAxis, yaw), fwd = new V3(0, 0, -1).applyQuaternion(qy);
    const run = THREE.MathUtils.clamp(S.speed / 5, 0, 1), moving = S.speed > .15;
    const stride = (.34 + .42 * run + .1 * Math.min(1, S.speed / 2.5)) * K;
    const swingT = moving ? THREE.MathUtils.clamp(stride / (S.speed * 1.6 + .01), .13, .32) : .22;
    S.still = moving ? 0 : S.still + dt;

    // where each hand would like to be right now (on the ground below its home)
    const want = H.map(h => { const p = HOME(h.side).applyQuaternion(qy).add(feet); p.y = groundAt(p.x, p.z, feet.y); return p; });
    H.forEach((h, i) => { if (!h.ready || busy[i]) { h.planted = want[i].clone(); h.pos.copy(h.planted); h.ready = !busy[i]; } });

    // step decisions: one hand at a time, the one furthest behind its home goes
    const swinging = H.some(h => h.swing > 0);
    if (!swinging) {
      // hands take turns: the one that didn't step last goes first if it's at all due; otherwise whoever is due
      let best = -1;
      const need = moving ? stride * .5 : (S.still > .15 ? .05 * K : 1e9);
      const due = H.map((h, i) => { if (busy[i]) return -1; const off = h.planted.clone().sub(want[i]); const dy = Math.abs(off.y); off.y = 0; return off.length() + dy * .8; });
      const other = S.lastHand < 0 ? -1 : 1 - S.lastHand;
      if (other >= 0 && due[other] > need * .55) best = other;
      else { let bd = 0; due.forEach((d, i) => { if (d > need && d > bd) { bd = d; best = i; } }); }
      if (best >= 0) S.lastHand = best;
      if (best >= 0) {
        const h = H[best];
        h.swing = 1e-6; h.from.copy(h.planted);
        // aim ahead of home by how far the body will travel while this hand is in the air, plus half a stride
        const ahead = S.vel.clone().multiplyScalar(swingT).add(moving ? S.vel.clone().normalize().multiplyScalar(stride * .5) : new V3());
        const tgt = want[best].clone().add(ahead); tgt.y = groundAt(tgt.x, tgt.z, feet.y);
        h.to.copy(tgt); h.lift = (.05 + .07 * run) * K + Math.max(0, tgt.y - h.from.y) * .6; h.dur = swingT;
      }
    }
    // swing the lifted hands along their arcs; land them
    H.forEach((h, i) => {
      if (busy[i]) return;
      if (h.swing > 0) {
        h.swing += dt / h.dur;
        const u = Math.min(1, h.swing), e = u * u * (3 - 2 * u);
        h.pos.copy(h.from).lerp(h.to, e); h.pos.y += Math.sin(Math.PI * u) * h.lift;
        if (u >= 1) { h.swing = 0; h.planted = h.to.clone(); h.pos.copy(h.planted); S.phase += .5; }
      } else h.pos.copy(h.planted);
    });

    // the body: bob with each landing, sway toward the supporting hand, lean into speed, breathe when still
    const free = H.filter((h, i) => !busy[i]);
    const sup = free.filter(h => h.swing === 0);
    const supC = sup.length ? sup.reduce((a, h) => a.add(h.pos), new V3()).divideScalar(sup.length) : feet.clone();
    const side = supC.clone().sub(feet).dot(new V3(1, 0, 0).applyQuaternion(qy));
    const swingU = H.reduce((m, h) => Math.max(m, h.swing > 0 ? Math.min(1, h.swing) : 0), 0);
    const bobT = moving ? -Math.sin(Math.PI * swingU) * (.012 + .025 * run) : Math.sin(S.t * 1.6) * .005; 
    S.bob += (bobT - S.bob) * Math.min(1, dt * 14);
    S.sway.lerp(new V3(1, 0, 0).applyQuaternion(qy).multiplyScalar(THREE.MathUtils.clamp(side, -.3, .3) * .12), Math.min(1, dt * 6));
    S.lean += ((.06 + .22 * run) * (moving ? 1 : 0) - S.lean) * Math.min(1, dt * 5);
    const twist = H.reduce((a, h) => a + (h.swing > 0 ? Math.sin(Math.PI * Math.min(1, h.swing)) * h.side * -.09 : 0), 0);
    const torsoQuat = qy.clone().multiply(new Q().setFromEuler(new THREE.Euler(-S.lean * .9, twist, -S.sway.dot(new V3(1, 0, 0).applyQuaternion(qy)) * 1.2, 'YXZ')));
    const torsoPos = feet.clone().add(new V3(0, (.345 + S.bob) * K, 0)).add(S.sway).addScaledVector(fwd, S.lean * .15);
    const hands = H.map((h, i) => busy[i] ? null : { pos: h.pos.clone(), quat: qy.clone().multiply(new Q().setFromEuler(new THREE.Euler(h.swing > 0 ? -.4 : .1, 0, h.side * -.25))) });
    return { torsoPos, torsoQuat, hands };
  }
  const reset = () => { H.forEach(h => { h.ready = false; h.swing = 0; }); S.lastPos = null; };
  return { update, reset, H, S };
}
