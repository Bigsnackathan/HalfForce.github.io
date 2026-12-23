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
    ['torsoR', 'head', () => MONKEY.D.NECK.clone(), 'neckR'],   // (both halves, so the head lolls freely against neither)
    ['torsoL', 'upperL', () => MONKEY.D.SHOULDER.clone().multiply(new V3(-1, 1, 1)), 'shL'],
    ['torsoR', 'upperR', () => MONKEY.D.SHOULDER.clone(), 'shR'],
    ['upperL', 'foreL', () => new V3(0, MONKEY.D.UP, 0), 'elL'], ['upperR', 'foreR', () => new V3(0, MONKEY.D.UP, 0), 'elR'],
    ['foreL', 'handL', () => new V3(0, MONKEY.D.FORE, 0), 'wrL'], ['foreR', 'handR', () => new V3(0, MONKEY.D.FORE, 0), 'wrR'],
  ];
  let mk, pieces, joints, mode, bal, t, lock, view = 0, blood = 0;   // blood: how much it has lost (it weakens past .5, drops at 1)
  const yawQ = new Q().setFromAxisAngle(new V3(0, 1, 0), HOME_YAW);
  const events = [];

  /* ---------- building and resetting ---------- */
  function build() {
    mk = MONKEY.make(scene, renderer);
    if (view) for (const k in mk.P) { mk.P[k].userData.view = view; MONKEY.dress(mk.P[k]); }
    pieces = []; joints = []; blood = 0; mode = 'stand'; t = Math.random() * 10;
    bal = { x: new V3(), v: new V3(), tilt: new V3(), tv: new V3(), look: 0 };
    for (const k in mk.P) addPiece(mk.P[k], k, MASS[k], true);
    stand(0);
    for (const p of pieces) syncBody(p, 0);
  }
  function addPiece(obj, name, mass, kinematic) {
    const box = SLICER.localBox(obj); obj.userData.box = box;
    const body = new C.Body({ mass: kinematic ? 0 : mass, type: kinematic ? C.Body.KINEMATIC : C.Body.DYNAMIC,
      collisionFilterGroup: phys.G.DUMMY, collisionFilterMask: phys.G.STATIC | phys.G.SWORD | phys.G.HAND | phys.G.DUMMY | phys.G.PIECE, linearDamping: .08, angularDamping: .2, sleepSpeedLimit: .25, sleepTimeLimit: .7 });
    phys.shape(body, obj, box, obj.userData.key && kinematic ? name : null);   // balls that follow the part's real outline
    body.position.set(obj.position.x, obj.position.y, obj.position.z); body.quaternion.set(obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w);
    body.fx = { kind: 'dummy', mat: 'cloth', obj };   // for the impact effects
    const p = { obj, name, body, mass, born: performance.now() };
    obj.userData.piece = p;
    body.addEventListener('collide', e => onHit(p, e));
    if (!kinematic) body.angularDamping = .32;                // (balls would roll for ever)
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
  // off the stage altogether (when real people are here)
  function vanish() { spineOut = false; later.length = 0; for (const j of joints.slice()) unjoint(j); for (const p of pieces.slice()) removePiece(p); scene.remove(mk.root); mode = 'gone'; blood = 0; limp = null; }
  /* Somebody's body, going down where he stood: w: { P (his parts), tp, tq (torso), K, look: { fur, cloth }, vel }. */
  function corpse(w, dir, push) {
    reset(); for (const k in mk.P) { const a = w.P[k], b = mk.P[k]; if (!a) continue; b.position.copy(a.position); b.quaternion.copy(a.quaternion); }
    if (w.K !== 1) for (const k in mk.P) mk.P[k].position.sub(w.tp).divideScalar(w.K).add(w.tp);   // (a giant falls as an ordinary monkey)
    WEAR.tint(mk.P, w.look.fur, w.look.cloth); mk.root.updateMatrixWorld(true); for (const p of pieces) { syncBody(p, 0); p.body.velocity.set(w.vel.x, w.vel.y, w.vel.z); }
    toRagdoll(dir); for (const p of pieces) { p.body.velocity.x += dir.x * push; p.body.velocity.z += dir.z * push; p.body.velocity.y += Math.max(0, dir.y) * push + .3 * push; }
  }
  function reset() { spineOut = false; later.length = 0; headJobs.length = 0;
    for (const j of joints.slice()) unjoint(j);
    for (const p of pieces.slice()) removePiece(p);
    scene.remove(mk.root);
    build();
  }

  /* ---------- standing: the procedural balance ---------- */
  const HANDS = [new V3(-.27, .055, -.24), new V3(.27, .055, -.24)];   // planted, relative to home
  let limp = null;    // { dir, t }: for a few seconds after it goes down, a torso still sitting upright is tipped over
  let watch = null;   // a point to look at (the player's head)
  function stand(dt) {
    t += dt;
    // forces on the balance spring: return to centre, gentle wandering, a slow shift of weight from hand to hand
    const weak = Math.max(0, Math.min(1, (blood - .35) / .65)), k = 40 - 22 * weak, c = 7.5 - 3 * weak;   // losing blood: it sways, sags and at last goes down
    if (blood > 0) { let w = 0; for (const p of pieces) if (p.wounds) for (const q of p.wounds) w += Math.min(1, q.depth / .1); blood += dt * w * .022; if (blood >= 1) { toRagdoll(); return; } }
    const wob = 1 + weak * 5, wander = new V3(Math.sin(t * .9) * .25 + Math.sin(t * 2.3 + 1) * .12, 0, Math.sin(t * .7 + 2) * .2 + Math.sin(t * 1.9) * .1).multiplyScalar(.35 * wob);
    const shift = new V3(Math.sin(t * .35) * .9, 0, 0);
    const acc = bal.x.clone().multiplyScalar(-k).addScaledVector(bal.v, -c).add(wander).add(shift);
    bal.v.addScaledVector(acc, dt); bal.x.addScaledVector(bal.v, dt);
    // tilt follows the sway (leaning into it), with its own spring
    const tacc = bal.tilt.clone().multiplyScalar(-55).addScaledVector(bal.tv, -9).add(new V3(bal.v.z * 3, 0, -bal.v.x * 3));
    bal.tv.addScaledVector(tacc, dt); bal.tilt.addScaledVector(bal.tv, dt);
    if (bal.x.length() > .2 || bal.tilt.length() > .7) { toRagdoll(); return; }   // knocked over (the way it's leaning)
    const breathe = Math.sin(t * 1.6) * .006;
    const sway = bal.x.clone().applyQuaternion(yawQ);
    const torsoPos = HOME.clone().add(new V3(0, .345 + breathe * (1 + weak * 1.5) - weak * .035, 0)).add(sway);
    const torsoQuat = yawQ.clone().multiply(new Q().setFromEuler(new THREE.Euler(bal.tilt.x + .08, Math.sin(t * .35) * .06, bal.tilt.z - bal.x.x * .6)));
    // head: above the torso, turning to watch the player (within limits), settling slowly
    let want = 0;
    if (watch) { const d = watch.clone().sub(torsoPos).applyQuaternion(yawQ.clone().invert()); want = THREE.MathUtils.clamp(Math.atan2(-d.x, -d.z), -.9, .9); }
    bal.look += (want - bal.look) * Math.min(1, dt * 2.5);
    const headQuat = torsoQuat.clone().multiply(new Q().setFromEuler(new THREE.Euler(-.08 + Math.sin(t * .5) * .03 - weak * .45, bal.look, 0, 'YXZ')));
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
    const om = (other.mass || 2) * (other.power || 1);   // static (0) means the dummy hit the yard
    if (!other.mass) return;
    const n = e.contact.ni; const sgn = e.contact.bi === p.body ? -1 : 1;
    const J = new V3(n.x, n.y, n.z).multiplyScalar(sgn * vn * om);
    const local = J.clone().applyQuaternion(yawQ.clone().invert()).divideScalar(8);
    bal.v.x += local.x; bal.v.z += local.z;
    bal.tv.x += local.z * 3; bal.tv.z -= local.x * 3;
  }

  /* ---------- falling: the ragdoll ---------- */
  function toRagdoll(push) {
    if (mode === 'rag' || mode === 'gone') return;
    mode = 'rag';
    for (const p of pieces) {
      const v = p.body.velocity.clone();
      p.body.type = C.Body.DYNAMIC; p.body.mass = p.mass; p.body.invMass = 1 / p.mass; p.body.updateMassProperties(); p.body.velocity.copy(v); p.body.wakeUp();
    }
    // joints between the parts that are still whole
    for (const [pa, ch, at, key] of JOINTS) {
      const A = pieces.find(p => p.obj === mk.P[pa]), B = pieces.find(p => p.obj === mk.P[ch]);
      if (A && B) joint(A, B, at().applyMatrix4(A.obj.matrixWorld), key, limitFor(key, A.obj, B.obj));
    }
    const tl = pieces.find(p => p.obj === mk.P.torsoL), tr = pieces.find(p => p.obj === mk.P.torsoR);
    // it goes over the way it was pushed (or the way it was leaning): a legless body on its hem would otherwise just sit
    const dir = push ? push.clone() : bal.x.clone().applyQuaternion(yawQ).add(bal.v.clone().applyQuaternion(yawQ).multiplyScalar(.3));
    dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(Math.random() - .5, 0, Math.random() - .5); dir.normalize(); limp = { dir: dir.clone(), t: 4 };
    for (const p of [tl, tr, pieces.find(p => p.obj === mk.P.head)]) if (p) {
      const top = new V3(p.body.position.x, p.body.position.y + .25, p.body.position.z);
      p.body.applyImpulse(new C.Vec3(dir.x * p.mass * .9, 0, dir.z * p.mass * .9), new C.Vec3(top.x, top.y, top.z));
    }
    if (tl && tr) { const c = new C.LockConstraint(tl.body, tr.body); c.collideConnected = false; phys.W.addConstraint(c); joints.push({ c, a: tl, b: tr, at: tl.obj.position.clone(), lock: true }); }
  }
  /* How far each joint bends. Shoulders swing wide about where the arm hung; an elbow bends one way only (the way it is
     bent now), from straight to folded; wrists and the neck a little either way. */
  function limitFor(key, a, b) {
    const qa = a.quaternion.clone().invert(), up = new V3(0, 1, 0), rest = up.clone().applyQuaternion(b.quaternion).applyQuaternion(qa).normalize();
    if (/^neck/.test(key)) return { a: rest, b: up, max: .8, rub: 5 };
    if (/^sh/.test(key)) return { a: rest, b: up, max: 1.65, rub: 2.5 };
    if (/^wr/.test(key)) return { a: rest, b: up, max: 1.05, rub: 4 };
    const n = up.clone().cross(rest); if (n.lengthSq() < .003) return { a: up.clone(), b: up, max: 1.5, rub: 3 };
    return { a: up.clone().applyAxisAngle(n.normalize(), 1.17), b: up, max: 1.25, rub: 3 };   // from 5 degrees past straight to folded
  }
  // take a joint apart
  function unjoint(j) { phys.W.removeConstraint(j.c); if (j.limit) phys.limits.delete(j.limit); const k = joints.indexOf(j); if (k >= 0) joints.splice(k, 1); }
  function joint(A, B, worldPt, key, lim) {
    A.obj.updateMatrixWorld(true); B.obj.updateMatrixWorld(true);
    const la = worldPt.clone().applyMatrix4(new THREE.Matrix4().copy(A.obj.matrixWorld).invert());
    const lb = worldPt.clone().applyMatrix4(new THREE.Matrix4().copy(B.obj.matrixWorld).invert());
    const c = new C.PointToPointConstraint(A.body, new C.Vec3(la.x, la.y, la.z), B.body, new C.Vec3(lb.x, lb.y, lb.z), 400);
    c.collideConnected = false;
    phys.W.addConstraint(c);
    const j = { c, a: A, b: B, key, lim }; if (lim) phys.limits.add(j.limit = Object.assign({ A: A.body, B: B.body }, lim));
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
  function cutTargets() { return pieces.filter(p => !p.soft).map(p => p.obj).filter(o => { const s = new V3(); o.userData.box.getSize(s); return s.length() > .07; }); }
  /* part: one of cutTargets(); plane: world plane of the stroke; dir: the blade's direction of travel.
     Returns the two new pieces' objects, or null if the plane missed. */
  function cut(part, plane, dir, speed, quiet) {
    // the two halves of the torso are one body to a sword: a stroke that goes through one goes through both
    const p0 = part.userData.piece, L0 = p0 && joints.find(j => j.lock && (j.a === p0 || j.b === p0)) || (mode === 'stand' && p0 && /^torso[LR]$/.test(p0.name) ? { a: p0, b: pieces.find(q => q.name === (p0.name === 'torsoL' ? 'torsoR' : 'torsoL')) } : null);
    const mate = L0 && (L0.a === p0 ? L0.b : L0.a), r = cutOne(part, plane, dir, speed, quiet);
    if (!r || !mate || !pieces.includes(mate)) return r;
    const r2 = cutOne(mate.obj, plane, dir, speed, quiet);
    if (!r2) { open(mate); return r; }                     // it missed the other half: what was the join can now be seen into
    // cut in two: the top slides off along the stroke and topples, the bottom is knocked the other way
    { const h = dir.clone(); h.y = 0; if (h.lengthSq() < .04) h.set(plane.normal.x, 0, plane.normal.z); if (h.lengthSq() < .01) h.set(1, 0, 0); h.normalize();
      const all = [...r, ...r2].map(o => o.userData.piece).filter(q => q && pieces.includes(q)), top = q => { const c = new V3(); q.obj.userData.box.getCenter(c); return plane.distanceToPoint(c.applyMatrix4(q.obj.matrixWorld)) * Math.sign(plane.normal.y || 1) > 0; };
      if (!quiet && Math.abs(plane.normal.y) > .4) for (const q of all) { const k = top(q) ? 1 : -.35, b = q.body; b.velocity.x += h.x * 1.9 * k; b.velocity.z += h.z * 1.9 * k; b.velocity.y += k > 0 ? .5 : 0; b.angularVelocity.x += h.z * 5 * k; b.angularVelocity.z += -h.x * 5 * k; b.wakeUp(); } }
    // rejoin left to right above and below the cut
    for (const j of joints.filter(j => j.lock)) { const n = [j.a, j.b].map(q => q.obj); if ([...r, ...r2].some(o => n.includes(o))) unjoint(j); }
    const at = o => { const c = new V3(); o.userData.box.getCenter(c); return plane.distanceToPoint(c.applyMatrix4(o.matrixWorld)) >= 0; };
    for (const o of r) { const m = r2.find(q => at(q) === at(o)), A = o.userData.piece, B = m && m.userData.piece; if (!A || !B || !pieces.includes(A) || !pieces.includes(B)) continue; const c = new C.LockConstraint(A.body, B.body); c.collideConnected = false; phys.W.addConstraint(c); joints.push({ c, a: A, b: B, lock: true }); }
    return r;
  }
  // the strip of bone down the middle, and the cord, come out of these torso pieces
  let spineOut = false;
  function stripSpine(list) {
    for (const p of list) {
      const W = p.obj.userData, sd = /^torsoL/.test(p.name) ? -1 : 1; if (!W.src) continue;
      const strip = L => { const bones = L.filter(o => o.name === 'bones' && !o.isCap); if (!bones.length) return L; const r = SLICER.sliceSolids(bones, new THREE.Plane(new V3(sd, 0, 0), -.024)); if (!r) return L; const keep = [...r.pos, ...r.neg].filter(o => { let x = 0; for (let i = 0; i < o.g.pos.length; i += 3) x += o.g.pos[i]; return Math.abs(x / (o.g.pos.length / 3)) > .024 - 1e-3 && x * sd > 0; }); return L.filter(o => o.name !== 'bones' && o.name !== 'cord').concat(keep); };
      W.src = strip(W.src); if (W.whole) W.whole = strip(W.whole); W.key = null; W.open = true; MONKEY.dress(p.obj); events.push({ redress: p.name, obj: p.obj });
    }
  }
  /* The head is being pulled off: tear the neck through at the collar. What's left of the neck stays on the head (and
     becomes part of it), the spine and its cord leave the body (rip.js draws them coming out). Returns where, in the
     body's own frame, and the two pieces, or null if the head isn't on a body. */
  function tearHead() {
    const head = pieces.find(p => p.name === 'head'); if (!head) return null; if (mode === 'stand') toRagdoll(new V3(0, 0, 0)); limp = null;
    const j = joints.find(j => /^neck/.test(j.key || '') && (j.a === head || j.b === head)); if (!j) return null;
    const T0 = j.a === head ? j.b : j.a, Y = .247; if (!/^torso/.test(T0.name) || !T0.obj.userData.src) return null;
    T0.obj.updateMatrixWorld(true); const pl = new THREE.Plane(new V3(0, 1, 0), -Y).applyMatrix4(T0.obj.matrixWorld), from = events.length, was = new Set(pieces);
    if (!cut(T0.obj, pl, pl.normal.clone(), 1, true)) return null;
    for (const k of joints.filter(j => /^neck/.test(j.key || '') && (j.a === head || j.b === head))) unjoint(k);
    const necks = pieces.filter(p => !was.has(p) && /~$/.test(p.name)), gone = new Set(necks.map(p => p.obj)), tint = [0, 0, 0, 0];
    head.obj.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(head.obj.matrixWorld).invert(), U = head.obj.userData, v = new V3(), box = new THREE.Box3(), add = [];
    for (const n of necks) {
      n.obj.updateMatrixWorld(true); const m = inv.clone().multiply(n.obj.matrixWorld);
      for (const o of n.obj.userData.src) {
        const pos = o.g.pos.slice(), nrm = o.g.nrm.slice(); if (o.name === 'muscle' && !o.isCap) for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] < Y + .02) box.expandByPoint(v.set(pos[i], pos[i + 1], pos[i + 2]));
        if (o.name === 'skin' && !o.isCap) for (let i = 0; i < pos.length; i += 3) { tint[0] += o.g.col[i]; tint[1] += o.g.col[i + 1]; tint[2] += o.g.col[i + 2]; tint[3]++; }
        for (let i = 0; i < pos.length; i += 3) { v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(m); pos[i] = v.x; pos[i + 1] = v.y; pos[i + 2] = v.z; v.set(nrm[i], nrm[i + 1], nrm[i + 2]).transformDirection(m); nrm[i] = v.x; nrm[i + 1] = v.y; nrm[i + 2] = v.z; }
        add.push(Object.assign({}, o, { name: 'neck-' + o.name + (n === necks[0] ? '' : '2'), g: Object.assign({}, o.g, { pos, nrm }) }));
      }
      for (const k of joints.filter(k => k.a === n || k.b === n)) unjoint(k); removePiece(n);
    }
    U.src = U.src.concat(add); if (U.whole) U.whole = U.whole.concat(add); U.key = null; U.open = true; MONKEY.dress(head.obj); U.box = SLICER.localBox(head.obj); events.push({ redress: 'head', obj: head.obj });
    // (no blood yet: the skin is still whole over it. Only the stains move over to the new pieces)
    const fork = events.splice(from).filter(e => e.cut).map(e => ({ from: e.from, objs: e.objs.filter(o => !gone.has(o)) })); events.push({ fork }, { redress: 'head', obj: head.obj });
    stripSpine(pieces.filter(p => /^torso/.test(p.name))); spineOut = true;
    const torso = pieces.find(p => p.name === T0.name), s = box.getSize(new V3()), full = necks.length > 1; if (!torso) return null;
    return { mob: head, base: torso, c: new V3(full ? 0 : (box.min.x + box.max.x) / 2, Y, (box.min.z + box.max.z) / 2), rx: full ? s.x / 2 : s.x / 2, rz: s.z / 2, spineZ: .037 };
  }
  /* What would come apart if these two were pulled from each other: 'neck', 'body' (the two halves), or a joint of the
     arms ('shL', 'elR', ...). Null if they aren't joined, or are one piece. */
  function joinBetween(p, q) {
    const E = mode === 'stand' ? JOINTS.map(([a, b, , key]) => ({ a: pieces.find(k => k.name === a), b: pieces.find(k => k.name === b), key })).concat([{ a: pieces.find(k => k.name === 'torsoL'), b: pieces.find(k => k.name === 'torsoR'), key: 'body' }]) : joints.map(j => ({ a: j.a, b: j.b, key: j.lock ? 'body' : j.key }));
    const from = new Map([[p, null]]), todo = [p]; while (todo.length && !from.has(q)) { const x = todo.shift(); for (const e of E) { const y = e.a === x ? e.b : e.b === x ? e.a : null; if (y && !from.has(y)) { from.set(y, { x, key: e.key }); todo.push(y); } } }
    if (!from.has(q)) return null; const way = []; for (let x = q; from.get(x); x = from.get(x).x) way.push(from.get(x).key);
    if (way.some(k => /^neck/.test(k))) return 'neck'; const sh = way.filter(k => /^sh/.test(k)); if (sh.length) return sh[(Math.random() * sh.length) | 0];   // (an arm comes off at the shoulder)
    return way.find(k => /^el/.test(k)) || way.find(k => /^wr/.test(k)) || (way.includes('body') ? 'body' : null);
  }
  /* Tear that join: { base, mob, c, rx, rz, k } in the base's frame, +y toward the mob (+x for the body). The limb is cut
     through just past the joint, so both ends are open flesh. */
  function tear(key, pa, pb) {
    if (mode === 'stand') toRagdoll(new V3(0, 0, 0)); limp = null; if (key === 'neck') return tearHead();
    if (key === 'waist') {   // the top half off the bottom, just above the belt
      const t = [pa, pb].find(p => pieces.includes(p) && p.obj.userData.src) || pieces.find(p => /^torso[LR]$/.test(p.name)); if (!t) return null; const Y = -.055, bx = t.obj.userData.box; if (bx.min.y > Y - .06 || bx.max.y < Y + .06) return null;
      t.obj.updateMatrixWorld(true); const pl = new THREE.Plane(new V3(0, 1, 0), -Y).applyMatrix4(t.obj.matrixWorld), from = events.length, was = new Set(pieces); if (!cut(t.obj, pl, pl.normal.clone(), 1, true)) return null;
      const fork = events.splice(from).filter(e => e.cut).map(e => ({ from: e.from, objs: e.objs })); events.push({ fork });
      const now = pieces.filter(p => !was.has(p) && /^torso/.test(p.name)), cy = p => p.obj.userData.box.getCenter(new V3()).y, low = now.filter(p => cy(p) < Y), high = now.filter(p => cy(p) >= Y), base = low[0], mob = high[0]; if (!base || !mob) return null;
      const faces = {}; for (const p of low) for (const o of p.obj.userData.src) if (o.isCap) { const P = o.g.pos, F = faces[o.name] || (faces[o.name] = []); for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - Y) < .002) F.push(new V3(P[i], Y, P[i + 2])); }
      for (const k in faces) if (!faces[k].length) delete faces[k]; if (!faces.muscle) return null;
      let z = .06; if (faces.cord) z = faces.cord.reduce((n, v) => n + v.z, 0) / faces.cord.length - .012; const bare = spineOut; if (!bare) stripSpine(low);
      return { base, mob, low, high, c: new V3(0, Y, 0), rx: .12, rz: .09, faces, spineZ: z, type: bare ? 'waistBare' : 'waist', plane: Y };
    }
    if (key === 'body') {
      const j = joints.find(j => j.lock && (j.a === pa || j.b === pa) && (j.a === pb || j.b === pb)) || joints.find(j => j.lock && /^torso/.test(j.a.name)); if (!j) return null; const L = /^torsoL/.test(j.a.name) ? j.a : j.b, Rr = L === j.a ? j.b : j.a; if (!L.obj.userData.src) return null;
      unjoint(j);   // (the head goes with one half)
      { const n = joints.filter(k => /^neck/.test(k.key || '')); if (n.length > 1) unjoint(n[(Math.random() * 2) | 0]); }
      open(L); open(Rr); for (const p of [L, Rr]) p.body.wakeUp();
      const faces = {}; for (const o of L.obj.userData.src) if (o.isCap) { const n = o.name, P = o.g.pos, F = faces[n] || (faces[n] = []); for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i]) < .002) F.push(new V3(0, P[i + 1], P[i + 2])); }
      for (const k in faces) if (!faces[k].length) delete faces[k]; if (!faces.muscle) return null; return { base: L, mob: Rr, c: new V3(0, .02, 0), rx: .1, rz: .1, faces };
    }
    const j = joints.find(j => j.key === key); if (!j) return null; const wr = /^wr/.test(key), p = wr ? j.a : j.b, Y = wr ? MONKEY.D.FORE - .03 : .034; if (!p.obj.userData.src) return null;
    p.obj.updateMatrixWorld(true); const pl = new THREE.Plane(new V3(0, 1, 0), -Y).applyMatrix4(p.obj.matrixWorld), from = events.length, r = cut(p.obj, pl, pl.normal.clone(), 1, true); if (!r) return null;
    const cen = o => { const c = new V3(); o.userData.box.getCenter(c); return c.y; }, two = r.slice().sort((a, b) => cen(a) - cen(b)), base = two[0].userData.piece, mob = two[1].userData.piece; if (!pieces.includes(base) || !pieces.includes(mob)) return null;
    const fork = events.splice(from).filter(e => e.cut).map(e => ({ from: e.from, objs: e.objs })); events.push({ fork });
    const box = new THREE.Box3(), v = new V3(); for (const o of base.obj.userData.src) if (o.name === 'muscle' && o.isCap) for (let i = 0; i < o.g.pos.length; i += 3) if (Math.abs(o.g.pos[i + 1] - Y) < .003) box.expandByPoint(v.set(o.g.pos[i], o.g.pos[i + 1], o.g.pos[i + 2])); if (box.isEmpty()) return null;
    const s = box.getSize(new V3()), c = box.getCenter(new V3()); return { base, mob, c: c.setY(Y), rx: s.x / 2, rz: s.z / 2, k: Math.min(1.1, (s.x + s.z) / 4 / .045) };
  }
  // the body has been pulled open: an organ or two falls out of each half
  function spillHalves(a, b, y) {
    if (y !== undefined) { for (const [p, s] of [[a, -1], [b, 1]]) { if (!p || !pieces.includes(p)) continue; const pl = new THREE.Plane(new V3(0, s, 0), -y * s).applyMatrix4(p.obj.matrixWorld), U = p.obj.userData; U.section = U.section || { size: .3, centre: new V3(0, y, 0), normal: new V3(0, -s, 0) }; spill(p.obj, pl, new V3(0, 0, 0)); } return; }
    for (const [p, s] of [[a, -1], [b, 1]]) { if (!p || !pieces.includes(p)) continue; const pl = new THREE.Plane(new V3(s, 0, 0), 0).applyMatrix4(p.obj.matrixWorld), U = p.obj.userData; U.section = U.section || { size: .3, centre: new V3(), normal: new V3(-s, 0, 0) }; spill(p.obj, pl, new V3(0, 0, 0)); } }
  function topple() { const a = Math.random() * 6.283; limp = { dir: new V3(Math.cos(a), 0, Math.sin(a)), t: 5, hard: 2 };
    for (const p of pieces) if (/^torso/.test(p.name)) { const b = p.body; b.wakeUp(); b.applyImpulse(new C.Vec3(limp.dir.x * p.mass * 1.5, 0, limp.dir.z * p.mass * 1.5), new C.Vec3(b.position.x, b.position.y + .28, b.position.z)); } }
  // someone has hold of the standing dummy: it leans after the hand, and comes down if it's hauled far enough
  function tug(e, dt) { if (mode !== 'stand') return; if (e.length() > .3) { toRagdoll(e.clone().normalize()); return; } const l = e.clone().multiplyScalar(560 * dt).applyQuaternion(yawQ.clone().invert()).divideScalar(8); bal.v.x += l.x; bal.v.z += l.z; bal.tv.x += l.z * 2; bal.tv.z -= l.x * 2; }
  // a whole piece whose inside has come into view (the other torso half was cut away)
  function open(p) { const U = p.obj.userData; if (U.open || !U.src) return; U.open = true; MONKEY.dress(p.obj); events.push({ redress: p.name, obj: p.obj }); }
  function cutOne(part, plane, dir, speed, quiet) {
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
    const n = plane.normal, sgnK = keepPos ? 1 : -1, sep = quiet ? 0 : 1.1;
    kp.body.velocity.vadd(new C.Vec3(n.x * sep * sgnK * .4, n.y * sep * sgnK * .4, n.z * sep * sgnK * .4), kp.body.velocity);
    op.body.velocity.vadd(new C.Vec3(-n.x * sep * sgnK + dir.x * speed * .15, -n.y * sep * sgnK + dir.y * speed * .15, -n.z * sep * sgnK + dir.z * speed * .15), op.body.velocity);
    // re-attach each joint to whichever side holds its point
    for (const { j, at } of mine) {
      unjoint(j);
      const side = plane.distanceToPoint(at) >= 0 ? (keepPos ? kp : op) : (keepPos ? op : kp);
      const other = j.a === p ? j.b : j.a;
      if (!pieces.includes(other)) continue;
      if (j.lock) { const c = new C.LockConstraint(side.body, other.body); c.collideConnected = false; phys.W.addConstraint(c); joints.push({ c, a: side, b: other, lock: true }); }
      else joint(j.a === p ? side : other, j.a === p ? other : side, at, j.key, j.lim);
    }
    const mid = new V3(); (part.userData.box || SLICER.localBox(part)).getCenter(mid); mid.applyMatrix4(part.matrixWorld);
    events.push({ cut: p.name, pos: plane.projectPoint(mid, new V3()), normal: plane.normal.clone(), from: part, objs: [kp.obj, op.obj], bodies: [kp.body, op.body], dir: dir ? dir.clone() : new V3(), speed: speed || 3 });
    events[events.length - 1].arteries = [kp.obj, op.obj].map(o => o.userData.arteries || []);
    if (!quiet && /^(torso|head)/.test(p.name)) for (const o of [kp.obj, op.obj]) { o.updateMatrixWorld(true); later.push({ obj: o, pl: plane.clone().applyMatrix4(new THREE.Matrix4().copy(o.matrixWorld).invert()), dir: (dir || new V3()).clone() }); }   // (what falls out follows over the next frames: no hitch)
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
    const hs = woundRay.intersectObjects(meshes, false).sort((a, b) => a.distance - b.distance);
    if (hs.length >= 2) thick = THREE.MathUtils.clamp(hs[hs.length - 1].distance - hs[0].distance, .03, thick);
    const nL = plane.normal.clone().transformDirection(inv), atL = at.clone().applyMatrix4(inv);
    if (!p.wounds) p.wounds = [];
    // the same cut if the plane roughly matches and it's close (sawing wobbles; a second hit lands near the first)
    let w = p.wounds.find(w => Math.abs(w.n.dot(nL)) > .7 && Math.abs(w.n.dot(atL) - w.c) < .06 && w.at.distanceTo(atL) < .2);
    if (!w) { w = { n: nL.clone(), c: nL.dot(atL), depth: 0, at: atL.clone(), dir: ld.clone(), cut: 0, t: -1e9 }; w.entry = (hs.length ? hs[0].point.clone() : at.clone()).applyMatrix4(inv); w.dir.addScaledVector(w.n, -w.dir.dot(w.n)).normalize(); p.wounds.push(w); if (p.wounds.length > 6) p.wounds.shift(); }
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
    // open the body up: a real gash, as deep as the wound is (again each time it has got a centimetre deeper)
    const now = performance.now(), deep = Math.min(w.depth, thick * .85); let carved = null;
    if (w.dir.lengthSq() > .5 && deep > .012 && deep - w.cut > .010 && (kind === 'slash' || now - w.t > 160)) { w.t = now; carved = gash(p, w, deep, frac); if (carved) w.cut = deep; }
    if (kind === 'slash') blood += .05 + .5 * Math.min(.3, gain); else blood += gain * .4;
    // an arm cut most of the way through can't hold it up
    if (mode === 'stand' && frac > .6 && /^(upper|fore|hand)/.test(p.name)) toRagdoll(dirIn);
    events.push({ carved: !!(carved || w.cut), arteries: carved ? carved.arteries : [], wound: p.name, kind, obj: part, at: at.clone(), n: plane.normal.clone(), dirIn: dirIn.clone(), depth: w.depth, frac, gain, w, speed: speed || 0 });
    return { depth: w.depth, frac, w };
  }
  /* Carve wound w into piece p. The body before its wounds is kept (U.whole) and every wound is cut into that afresh, so a
     deepening cut stays one clean opening. On the torso the opening runs on into the other half. */
  function gash(p, w, deep, frac) {
    const slope = d => Math.min(.42, .1 + .004 / Math.max(d, .012) + .16 * Math.min(1, w.depth / .12)), out = { arteries: [] };
    const carveInto = (q, W) => {
      const U = q.obj.userData; if (!U.src) return false;                              // (hands keep the drawn cut)
      if (!U.whole) U.whole = U.src; if (!U.gashes) U.gashes = []; const g0 = U.gashes.find(g => g.w === w);
      if (g0) Object.assign(g0, W); else { U.gashes.push(Object.assign({ w }, W)); if (U.gashes.length > 5) { U.gashes.sort((a, b) => b.deep - a.deep); U.gashes.pop(); } }
      let src = U.whole, any = false;
      for (const g of U.gashes) { const r = SLICER.carve(src, g.apex, g.into, g.n, g.slope); if (!r) continue; src = r.solids; if (g.w === w) { any = true; for (const a of r.arteries) out.arteries.push({ p: a.p.clone().applyMatrix4(q.obj.matrixWorld), r: a.r, obj: q.obj }); } }
      if (!any) return false;
      U.src = src; U.key = null; U.open = true; MONKEY.dress(q.obj); events.push({ redress: q.name, obj: q.obj }); return true;
    };
    const W = { apex: w.entry.clone().addScaledVector(w.dir, deep), into: w.dir.clone(), n: w.n.clone(), deep, slope: slope(deep) };
    if (!carveInto(p, W)) return null;
    if (/^torso/.test(p.name)) {
      const j = joints.find(j => j.lock && (j.a === p || j.b === p)), mate = j ? (j.a === p ? j.b : j.a) : mode === 'stand' ? pieces.find(q => q.name === (p.name === 'torsoL' ? 'torsoR' : 'torsoL')) : null;
      if (mate && pieces.includes(mate)) {
        const m = new THREE.Matrix4().copy(mate.obj.matrixWorld).invert().multiply(p.obj.matrixWorld);
        if (!carveInto(mate, { apex: W.apex.clone().applyMatrix4(m), into: W.into.clone().transformDirection(m), n: W.n.clone().transformDirection(m), deep, slope: W.slope })) open(mate);
      }
    }
    return out;
  }
  /* Organs that a big cut has set loose slide out: whole lumps (never ones the blade went through) near the opening become
     pieces of their own. The brain can drop out of the smaller part of a split head. */
  const later = [];
  function spill(obj, plane, dir) {
    const U = obj.userData, L = U.src; if (!L || !U.section || pieces.length > MAX_PIECES - 3) return;
    const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert(), pl = plane.clone().applyMatrix4(inv), head = /^head/.test(U.name || ''), max = head ? 1 : 2; let n = 0;
    const take = (o, g, caps) => {
      const c = new V3(); for (let i = 0; i < g.pos.length; i += 3) { c.x += g.pos[i]; c.y += g.pos[i + 1]; c.z += g.pos[i + 2]; } c.multiplyScalar(3 / g.pos.length);
      const shift = a => { const q = a.slice(); for (let i = 0; i < q.length; i += 3) { q[i] -= c.x; q[i + 1] -= c.y; q[i + 2] -= c.z; } return q; };
      const G = new THREE.Group(); G.userData.src = [Object.assign({}, o, { g: Object.assign({}, g, { pos: shift(g.pos) }) })].concat(caps.map(k => Object.assign({}, k, { g: Object.assign({}, k.g, { pos: shift(k.g.pos) }) })));
      G.userData.open = true; G.userData.view = view; G.userData.name = 'organ'; MONKEY.dress(G); obj.updateMatrixWorld(true); G.position.copy(c.clone().applyMatrix4(obj.matrixWorld)); G.quaternion.copy(obj.quaternion); scene.add(G);
      const q = addPiece(G, 'organ', .35, false), b = obj.userData.piece.body, out = plane.normal.clone().multiplyScalar(plane.distanceToPoint(G.position) > 0 ? -1 : 1);
      q.body.velocity.set(b.velocity.x + out.x * .9 + dir.x * .5, b.velocity.y + Math.max(.2, out.y * .9), b.velocity.z + out.z * .9 + dir.z * .5); q.body.angularVelocity.set(Math.random() * 4 - 2, Math.random() * 4 - 2, Math.random() * 4 - 2);
      q.body.collisionFilterMask &= ~(phys.G.SWORD | phys.G.DUMMY); q.ghost = performance.now() + 400; q.soft = true; q.body.linearDamping = .35; q.body.angularDamping = .7;
      events.push({ spill: 'organ', obj: G, from: obj, body: q.body }); n++;
    };
    if (head) { const o = L.find(o => o.name === 'brain' && !o.isCap); if (o && Math.random() < .6) { const caps = L.filter(k => k.name === 'brain' && k.isCap); U.src = L.filter(k => k.name !== 'brain'); take(o, o.g, caps); } }
    else {
      const o = L.find(o => o.name === 'organs' && !o.isCap); if (!o) return;
      const all = SLICER.lumps(o.g), capL = L.filter(k => k.name === 'organs' && k.isCap).flatMap(k => SLICER.lumps(k.g).map(g => Object.assign({}, k, { g }))), box = g => new THREE.Box3().setFromArray(g.pos), left = [];
      const near = all.map(g => { const b = box(g), s = b.getSize(new V3()); let d = 1e9; for (let i = 0; i < g.pos.length; i += 9) d = Math.min(d, Math.abs(pl.normal.x * g.pos[i] + pl.normal.y * g.pos[i + 1] + pl.normal.z * g.pos[i + 2] + pl.constant)); return { g, b, d, v: s.x * s.y * s.z }; }).sort((a, b) => a.d - b.d), used = new Set();
      for (const x of near) {
        if (n >= max || x.d > .05 || x.d < .0004 || x.v < 1.2e-5 || x.v > 1.1e-3) { left.push(x.g); continue; }   // (touching the plane: the blade went through it)
        const cs = capL.filter(k => !used.has(k) && x.b.clone().expandByScalar(.002).containsBox(box(k.g))); cs.forEach(k => used.add(k)); take(o, x.g, cs);
      }
      if (n) U.src = L.filter(k => k.name !== 'organs').concat(left.map(g => Object.assign({}, o, { g })), capL.filter(k => !used.has(k)));
    }
    if (n) { MONKEY.dress(obj); events.push({ redress: 'spill', obj }); }
  }
  // a stab: the tip went in here (the sword holds itself in; see sword.js)
  function stab(part, at, axis, speed) {
    const p = part.userData.piece; if (!p || !pieces.includes(p)) return null;
    if (mode === 'stand' && speed > 4.5) toRagdoll(axis);
    blood += .16 + .03 * speed;
    events.push({ stab: p.name, obj: part, at: at.clone(), axis: axis.clone(), speed });
    return p;
  }
  /* A bullet: in at `at`, along dir, and out the other side if it goes through. The standing dummy rocks; the head drops it
     at once, the body after a few; a limb hit three times in much the same place comes off. */
  const headJobs = [];
  /* The head's own wounds (headshot.js): worked out over the next few frames, behind the spray. how: { big, far } the gun
     and how far the bullet came. The pistol mostly goes clean through; the big ones take the lid off, or worse up close. */
  function openHead(p, at, dir, how) {
    const U = p.obj.userData; if (!U.src || (U.gashes && U.gashes.length) || !(U.key === 'head' || U.shots) || headJobs.length > 1 || (U.shots || 0) >= 4) return; how = how || {}; const r = Math.random(), close = how.far !== undefined && how.far < 3.2, model = how.model || (how.big ? (r < (close ? .72 : .42) ? 'burst' : r < .94 ? 'split' : 'through') : r < .68 ? 'through' : r < .95 ? 'split' : 'burst'), inv = new THREE.Matrix4().copy(p.obj.matrixWorld).invert();
    headJobs.push({ p, obj: p.obj, model, at: at.clone().applyMatrix4(inv), dir: dir.clone().transformDirection(inv), big: how.big ? 1 : 0, src: null, gen: null });
  }
  function headWork() {
    const j = headJobs[0]; if (!j) return; const U = j.obj.userData; if (!j.obj.parent || !pieces.some(q => q.obj === j.obj) || (j.src && U.src !== j.src)) { headJobs.shift(); return; } const t0 = performance.now(); if (!j.gen) { j.src = U.src; j.gen = HEADSHOT.work(U.src, j.at, j.dir, j.model, j.big, U.holes); }
    let r = null; try { do r = j.gen.next(); while (!r.done && performance.now() - t0 < 4); } catch (e) { console.warn('head', e); headJobs.shift(); return; } if (!r.done) return; headJobs.shift(); const w = r.value; U.src = w.src; U.holes = w.holes; U.shots = (U.shots || 0) + 1; U.key = null; U.open = true; if (U.whole) U.whole = null; MONKEY.dress(j.obj); events.push({ headshot: true, obj: j.obj, rim: w.rim, model: j.model });
  }
  function shoot(p, at, dir, dmg, how) {
    dmg = dmg || 1; const push = Math.min(5, Math.sqrt(dmg));
    if (!p || !pieces.includes(p)) return null; const part = p.obj, meshes = []; part.updateMatrixWorld(true); part.traverse(o => { if (o.isMesh && o.visible) meshes.push(o); });
    woundRay.set(at.clone().addScaledVector(dir, .6), dir.clone().negate()); woundRay.far = .597; const back = woundRay.intersectObjects(meshes, false).sort((a, b) => a.distance - b.distance)[0], exit = back && back.point.distanceTo(at) > .012 ? back.point.clone() : null;
    const head = p.name === 'head', limb = /^(upper|fore|hand)/.test(p.name); blood += (head ? .5 : limb ? .09 : .2) * dmg;
    events.push({ shot: p.name, obj: part, at: at.clone(), dir: dir.clone(), exit, head }); if (head) openHead(p, at, dir, how);
    if (mode === 'stand') { if (head || blood >= .75) toRagdoll(dir); else { const l = dir.clone().multiplyScalar((limb ? .28 : .5) * push).applyQuaternion(yawQ.clone().invert()); bal.v.x += l.x; bal.v.z += l.z; bal.tv.x += l.z * 2.5; bal.tv.z -= l.x * 2.5; } }
    const q = pieces.find(k => k.obj === part) || pieces.find(k => k.name === p.name); if (mode !== 'stand' && q) { const J = dir.clone().multiplyScalar((head ? 5 : 4.2) * push); q.body.wakeUp(); q.body.applyImpulse(new C.Vec3(J.x, J.y + .4, J.z), new C.Vec3(at.x, at.y, at.z)); }
    if (limb && !/^hand/.test(p.name) && part.userData.src) { const inv = new THREE.Matrix4().copy(part.matrixWorld).invert(), y = at.clone().applyMatrix4(inv).y; p.shotAt = (p.shotAt || []).filter(v => Math.abs(v - y) < .07).concat(y); if (p.shotAt.length * dmg >= 3) { const m = p.shotAt.reduce((a, b) => a + b, 0) / p.shotAt.length, n = new V3(0, 1, 0).transformDirection(part.matrixWorld), pl = new THREE.Plane().setFromNormalAndCoplanarPoint(n, new V3(0, m, 0).applyMatrix4(part.matrixWorld)); p.shotAt = []; cut(q ? q.obj : part, pl, dir, 3); } }
    return { exit };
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

  // an organ is a bag of jelly: a knock or a squeeze flattens it, and it wobbles back
  function wobble(p, dt) {
    const v = p.body.velocity, u = p.was || (p.was = new C.Vec3(v.x, v.y, v.z)), hit = Math.hypot(v.x - u.x, v.y - u.y, v.z - u.z); u.copy(v);
    if (hit > .5) p.sv = (p.sv || 0) - Math.min(7, hit * 2.6);
    const s = p.sq || 0, to = p.squeeze ? -.36 : 0; if (!p.squeeze && !hit && Math.abs(s) < .002 && Math.abs(p.sv || 0) < .02) return;
    p.sv = ((p.sv || 0) + (to - s) * 420 * dt) * Math.exp(-7 * dt); p.sq = Math.max(-.45, Math.min(.4, s + p.sv * dt)); const w = 1 / Math.sqrt(1 + p.sq); p.obj.scale.set(w, 1 + p.sq, w);
  }

  /* ---------- per frame ---------- */
  function preStep(dt, watchPos) {
    watch = watchPos || null;
    if (mode === 'rag' && limp && (limp.t -= dt) > 0) for (const p of pieces) {
      if (!/^torso/.test(p.name) || p.soft) continue; const q = p.body.quaternion, up = new V3(0, 1, 0).applyQuaternion(new Q(q.x, q.y, q.z, q.w)); if (up.y < .5) continue;
      const w = p.body.angularVelocity, k = 9 * dt * (limp.hard || 1); w.x += limp.dir.z * k; w.z -= limp.dir.x * k; p.body.velocity.x += limp.dir.x * dt * 2.5; p.body.velocity.z += limp.dir.z * dt * 2.5; p.body.wakeUp();
    }
    if (mode === 'stand') { stand(dt); for (const p of pieces) { p.obj.updateMatrixWorld(true); syncBody(p, dt); } }
  }
  function postStep(dt) {
    if (headJobs.length) headWork();
    if (later.length) { const s = later.shift(), p = s.obj.userData.piece; if (p && pieces.includes(p)) { s.obj.updateMatrixWorld(true); spill(s.obj, s.pl.applyMatrix4(s.obj.matrixWorld), s.dir); } }
    if (mode === 'stand' || mode === 'gone') return;
    if (dt > 0) for (const p of pieces) if (p.soft) wobble(p, Math.min(dt, .033));
    const now = performance.now();
    // a sleeping part holds what's joined to it like a nail: if one end of a joint is moving, the other wakes too
    for (const j of joints) { const a = j.a.body, b = j.b.body, sa = a.sleepState === 2; if (sa !== (b.sleepState === 2)) { const m = sa ? b : a; if (m.velocity.norm2() + m.angularVelocity.norm2() * .05 > .04) (sa ? a : b).wakeUp(); } }
    for (const p of pieces) {
      if (p.ghost && now > p.ghost && !p.lodged) { p.body.collisionFilterMask |= phys.G.SWORD | phys.G.DUMMY; p.ghost = 0; }
      p.obj.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
      p.obj.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
      if (p.body.position.y < -20) { removePiece(p); }
    }
  }
  /* A ball (your hand, your body) against the standing dummy: it's held up by its balance, not by the physics engine, so
     this is worked out here. Moves pos out to the surface and pushes the dummy: steadily while you lean on it, and with
     a blow's worth of momentum when you hit it. Returns the contact ({ n, pen, part, speed, hit }) or null. */
  const presses = new Map();
  function press(id, pos, r, vel, dt, mass) {
    let best = null, deep = null, far = 0; const q = new Q(), c = new V3();
    if (mode === 'stand') for (let k = 0; k < 3; k++) { best = null; for (const p of pieces) { const b = p.body; q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      b.shapes.forEach((s, k) => { if (!s.radius) return; const o = b.shapeOffsets[k]; c.set(o.x, o.y, o.z).applyQuaternion(q); c.x += b.position.x; c.y += b.position.y; c.z += b.position.z; const d = c.distanceTo(pos), pen = r + s.radius - d; if (pen > 0 && (!best || pen > best.pen)) best = { pen, part: p.name, obj: p.obj, n: pos.clone().sub(c).normalize() }; }); }
      if (!best) break; far += best.pen; pos.addScaledVector(best.n, best.pen); deep = deep || best; }   // (out of one ball may be into the next)
    best = deep; if (!best) { presses.delete(id); return null; } best.pen = far;
    const into = Math.max(0, -vel.dot(best.n)), J = best.n.clone().multiplyScalar(-Math.min(id === 'body' ? 300 : 170, best.pen * 1100) * dt), first = !presses.has(id); best.speed = into; best.hit = first && into > .7;
    if (best.hit) J.addScaledVector(best.n, -Math.min(9, into) * (mass || 1.6));
    presses.set(id, 1);
    const l = J.applyQuaternion(yawQ.clone().invert()).divideScalar(8); bal.v.x += l.x; bal.v.z += l.z; bal.tv.x += l.z * 2.5; bal.tv.z -= l.x * 2.5;
    if (best.hit) events.push({ part: best.part, speed: into, pos: pos.clone(), hand: true });
    return best;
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
  return { preStep, postStep, cut, wound, stab, shoot, pieceOf, ghostSword, setView, get view() { return view; }, get blood() { return blood; }, cutTargets, partOfBody, vanish, corpse, reset, shove, press, tug, tear, joinBetween, spillHalves, topple, toRagdoll, events, get mode() { return mode; }, get pieces() { return pieces; }, get joints() { return joints; }, get mk() { return mk; }, HOME };
}
