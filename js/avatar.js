/* The player: a green monkey in a quilted gambeson with a hood, a belt, a baldric and a sword on his back,
   made to the reference sheet: head, torso (two halves), two arms with green furry hands, no legs.
   It's driven like a Gorilla Tag avatar: the head is the headset, the torso hangs under it and turns with it,
   and each arm reaches from its shoulder to where that hand is (stuck to a wall, or the controller) by
   two-bone IK, with the elbows bending down and out. The head is on its own layer so you don't see the inside
   of your own head in VR, but mirrors and the third-person view do. */
function makeAvatar(scene, renderer) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const HEAD_LAYER = 3;
  const TL = new THREE.TextureLoader(), ANI = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = (n, srgb, rep) => { const t = TL.load('textures/' + n + '.jpg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = ANI; if (rep) t.repeat.set(rep[0], rep[1]); return t; };
  // colours are written as sRGB hex (as picked from the reference); three r128 takes hex as linear, so convert
  const std = o => { const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: .9, metalness: 0, envMapIntensity: .5 }, o)); if (o.color !== undefined) m.color.convertSRGBToLinear(); return m; };
  const M = {
    quilt: std({ map: tex('quilt_col', 1), normalMap: tex('quilt_nrm'), roughnessMap: tex('quilt_rgh'), normalScale: new THREE.Vector2(1.2, 1.2) }),
    fur: std({ map: tex('fur_col', 1), normalMap: tex('fur_nrm'), roughnessMap: tex('fur_rgh'), normalScale: new THREE.Vector2(.8, .8) }),
    furIn: null,
    leather: std({ map: tex('leather_col', 1), normalMap: tex('leather_nrm'), roughnessMap: tex('leather_rgh') }),
    felt: std({ color: 0x66696e, normalMap: tex('felt_nrm'), roughness: .95 }),
    feltDark: std({ color: 0x4c4f54, normalMap: tex('felt_nrm'), roughness: .95 }),
    eye: std({ color: 0xf4f4f0, roughness: .25 }),
    pupil: std({ color: 0x0b0b0c, roughness: .15 }),
    mouth: std({ color: 0x2a0709, roughness: .7 }),
    tongue: std({ color: 0xb4545c, roughness: .5 }),
    tooth: std({ color: 0xf2eee4, roughness: .3 }),
    cord: std({ color: 0xcdbf9f, roughness: 1 }),
    steel: std({ color: 0x9a9da2, roughness: .3, metalness: .9, envMapIntensity: 1 }),
    iron: std({ color: 0x3a3836, roughness: .45, metalness: .8 }),
    bandB: std({ color: 0x2f6fb7, roughness: .7 }), bandR: std({ color: 0xc23a2c, roughness: .7 }), bandO: std({ color: 0xe0902a, roughness: .7 }),
  };
  M.furIn = M.fur.clone(); M.furIn.side = THREE.BackSide;
  const mesh = (g, m, parent, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); o.castShadow = true; o.receiveShadow = true; if (parent) parent.add(o); return o; };
  const scaleUV = (g, su, sv) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; };

  const root = new THREE.Group(); scene.add(root);

  /* ---------------- head (origin = centre of the head; the eyes, and the VR camera, sit at its front) ---------------- */
  const head = new THREE.Group(); root.add(head);
  {
    // the hood: a quilted dome, its channels running down from the crown, open at the face
    // (a sphere with a round cap cut away, turned so the opening faces forward: channels radiate from the face)
    const hood = mesh(scaleUV(new THREE.SphereGeometry(.157, 44, 30, 0, Math.PI * 2, .78, Math.PI - .78), 3.2, 1.3), M.quilt, head);
    hood.rotation.x = -Math.PI / 2 + .12; hood.scale.set(1, 1.02, 1.05);
    // the rim of the hood round the face
    const rim = mesh(scaleUV(new THREE.TorusGeometry(.112, .022, 14, 44), 7, .5), M.quilt, head, 0, -.004, -.108);
    rim.scale.set(1, 1.06, .8);
    // green fur round the face, then the grey felt face plate
    const fur = mesh(new THREE.SphereGeometry(.112, 32, 24), M.fur, head, 0, -.006, -.06); fur.scale.set(1, 1.06, .85);
    const plate = mesh(new THREE.SphereGeometry(.078, 32, 24), M.felt, head, 0, -.004, -.118); plate.scale.set(1, 1.08, .6);
    // brow ridge and muzzle
    for (const s of [-1, 1]) { const brow = mesh(new THREE.SphereGeometry(.026, 16, 10), M.feltDark, head, s * .036, .046, -.148); brow.scale.set(1.3, .28, .5); brow.rotation.z = -s * .25; }
    const muz = mesh(new THREE.SphereGeometry(.058, 28, 18), M.felt, head, 0, -.042, -.142); muz.scale.set(1.08, .82, .62);
    // big round eyes with a highlight
    for (const s of [-1, 1]) {
      const e = mesh(new THREE.SphereGeometry(.03, 24, 16), M.eye, head, s * .036, .014, -.158); e.scale.set(1, 1.05, .7);
      const p = mesh(new THREE.SphereGeometry(.0175, 18, 12), M.pupil, head, s * .033, .013, -.176); p.scale.set(1, 1.05, .5);
      mesh(new THREE.SphereGeometry(.005, 8, 6), M.eye, head, s * .033 + .006, .02, -.184);
      // ears poking out of the hood
      const ear = mesh(new THREE.SphereGeometry(.038, 20, 14), M.felt, head, s * .158, .0, -.01); ear.scale.set(.45, 1.1, .95);
      const inner = mesh(new THREE.SphereGeometry(.026, 16, 10), M.feltDark, head, s * .168, .0, -.012); inner.scale.set(.3, 1.05, .8);
      // nostrils
      mesh(new THREE.SphereGeometry(.005, 8, 6), M.pupil, head, s * .009, -.026, -.193);
    }
    // the open mouth: dark inside, tongue, a row of teeth along the top
    const mo = mesh(new THREE.SphereGeometry(.026, 24, 14), M.mouth, head, 0, -.06, -.178); mo.scale.set(1.25, .85, .45);
    const tg = mesh(new THREE.SphereGeometry(.014, 16, 10), M.tongue, head, 0, -.074, -.186); tg.scale.set(1.3, .45, .55);
    const teeth = mesh(new THREE.BoxGeometry(.034, .006, .008), M.tooth, head, 0, -.043, -.186);
    // hood drawstring tied under the chin
    for (const s of [-1, 1]) {
      const c = mesh(new THREE.CylinderGeometry(.003, .003, .07, 5), M.cord, head, s * .012, -.135, -.1); c.rotation.z = s * .25;
      mesh(new THREE.SphereGeometry(.007, 8, 6), M.cord, head, s * .02, -.17, -.1);
    }
    const knot = mesh(new THREE.TorusGeometry(.01, .003, 6, 12), M.cord, head, 0, -.1, -.11);
  }
  head.traverse(o => { if (o.isMesh) o.layers.set(HEAD_LAYER); });

  /* ---------------- torso (two quilted halves joined at the lacing) ---------------- */
  const torso = new THREE.Group(); root.add(torso);
  const TZ = .72;                       // front-to-back squash of the round body
  {
    const prof = [[0, -.27], [.175, -.27], [.178, -.2], [.162, -.11], [.158, -.06], [.17, .04], [.178, .1], [.17, .16], [.135, .205], [.075, .225], [.062, .235]];
    const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
    for (const s of [0, 1]) {   // left and right halves, each a half-turn of the lathe
      const g = scaleUV(new THREE.LatheGeometry(pts.slice(1), 40, Math.PI / 2 + s * Math.PI, Math.PI), 2.2, .9);
      const half = mesh(g, M.quilt, torso); half.scale.z = TZ;
      const inner = mesh(new THREE.LatheGeometry(pts.slice(1).map(p => new THREE.Vector2(p.x - .012, p.y)), 40, Math.PI / 2 + s * Math.PI, Math.PI), M.furIn, torso); inner.scale.z = TZ;
    }
    // the front opening with its criss-cross lacing
    mesh(new THREE.BoxGeometry(.006, .3, .01), M.mouth, torso, 0, -.03, -.178 * TZ - .002).material = M.leather;
    for (let i = 0; i < 6; i++) {
      const y = .16 - i * .045;
      for (const s of [-1, 1]) {
        const c = mesh(new THREE.CylinderGeometry(.0035, .0035, .05, 5), M.cord, torso, 0, y - .02, -.178 * TZ - .006);
        c.rotation.z = s * .9;
      }
    }
    for (const s of [-1, 1]) { const c = mesh(new THREE.CylinderGeometry(.003, .003, .09, 5), M.cord, torso, s * .015, .17, -.135); c.rotation.z = s * .15; }
    // collar
    const col = mesh(scaleUV(new THREE.TorusGeometry(.068, .02, 10, 30), 6, .5), M.quilt, torso, 0, .228, 0); col.rotation.x = Math.PI / 2; col.scale.y = TZ + .1;
    // belt with an iron buckle and a hanging end
    const belt = mesh(scaleUV(new THREE.CylinderGeometry(.164, .166, .045, 40, 1, true), 1, .2), M.leather, torso, 0, -.115, 0); belt.scale.z = TZ;
    mesh(new THREE.BoxGeometry(.045, .05, .012), M.iron, torso, .03, -.115, -.166 * TZ - .004);
    const tail = mesh(new THREE.BoxGeometry(.03, .12, .006), M.leather, torso, .05, -.17, -.166 * TZ - .006); tail.rotation.z = .1;
    // baldric: a strap lying on the body from the right shoulder across the chest to the left hip, and round the back
    {
      const N = 96, pos = [], uv = [], idx = [], c = -.02, slope = 1.0, wdt = .042;
      const R = y => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) { const [r0, y0] = prof[i - 1], [r1, y1] = prof[i]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); } return .1; };
      const P = [], Nn = [];
      for (let i = 0; i <= N; i++) {
        const ph = i / N * Math.PI * 2, x0 = Math.cos(ph), y = c + slope * .17 * x0, r = R(y) + .007;
        P.push(new V3(r * x0, y, r * TZ * Math.sin(ph))); Nn.push(new V3(x0, 0, Math.sin(ph) / TZ).normalize());
      }
      let acc = 0;
      for (let i = 0; i <= N; i++) {
        const t = P[(i + 1) % N].clone().sub(P[(i + N - 1) % N]).normalize(), w = new V3().crossVectors(Nn[i], t).normalize();
        if (i > 0) acc += P[i].distanceTo(P[i - 1]);
        for (const s of [-1, 1]) { const q = P[i].clone().addScaledVector(w, s * wdt / 2); pos.push(q.x, q.y, q.z); uv.push(acc / .5, (s + 1) / 2 * .1); }
        if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const strap = mesh(g, M.leather, torso); strap.material = M.leather.clone(); strap.material.side = THREE.DoubleSide;
    }
  }
  // the sword on his back: scabbard from the left hip to over the right shoulder, the hilt standing clear
  const sword = new THREE.Group(); torso.add(sword);
  {
    const a = new V3(-.19, -.36, .15), b = new V3(.15, .2, .16), dir = b.clone().sub(a), L = dir.length(); dir.normalize();
    sword.position.copy(a); sword.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir);
    const sc = mesh(scaleUV(new THREE.CylinderGeometry(.024, .02, L, 14), 1, 1.5), M.leather, sword, 0, L / 2, 0); sc.scale.z = .55;
    mesh(new THREE.ConeGeometry(.02, .05, 14), M.steel, sword, 0, -.02, 0).rotation.x = Math.PI;   // chape
    mesh(new THREE.CylinderGeometry(.027, .027, .03, 14), M.iron, sword, 0, L - .01, 0).scale.z = .6;   // locket
    mesh(new THREE.BoxGeometry(.16, .018, .02), M.steel, sword, 0, L + .02, 0);                       // cross-guard
    mesh(scaleUV(new THREE.CylinderGeometry(.013, .013, .12, 10), 1, 1), M.leather, sword, 0, L + .09, 0);   // grip
    mesh(new THREE.SphereGeometry(.024, 16, 12), M.steel, sword, 0, L + .165, 0);                     // pommel
  }

  /* ---------------- arms: shoulder, upper sleeve, forearm sleeve, cuff, furry hand ---------------- */
  const UP = .33, FORE = .31;           // long, gorilla-ish arms
  function sleeve(len, r0, r1) {   // a puffy quilted tube along +y, length len
    const pts = []; const n = 10;
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new THREE.Vector2((r0 + (r1 - r0) * t) * (1 + .06 * Math.sin(t * Math.PI)), t * len)); }
    return scaleUV(new THREE.LatheGeometry(pts, 24), 1.1, len * 2);
  }
  function makeHand(side) {
    const h = new THREE.Group();
    const palm = mesh(new THREE.SphereGeometry(.045, 20, 14), M.fur, h, 0, 0, .0); palm.scale.set(1, .62, 1.15);
    const fingers = [];
    for (let k = 0; k < 4; k++) {
      const f = new THREE.Group(); f.position.set(-.03 + k * .02, -.004, -.045); h.add(f);
      const a = mesh(new THREE.CylinderGeometry(.0105, .0115, .045, 10), M.fur, f, 0, 0, -.02); a.rotation.x = Math.PI / 2;
      const j = new THREE.Group(); j.position.z = -.04; f.add(j);
      const b = mesh(new THREE.SphereGeometry(.0115, 10, 8), M.fur, j, 0, 0, -.006); b.scale.set(1, 1, 1.5);
      fingers.push([f, j]);
    }
    const th = new THREE.Group(); th.position.set(-.04, -.006, -.005); th.rotation.y = .7; h.add(th);   // a right hand; the left is its mirror
    const tm = mesh(new THREE.SphereGeometry(.014, 10, 8), M.fur, th, 0, 0, -.022); tm.scale.set(1, 1, 2.1);
    return { g: h, fingers, th };
  }
  function makeArm(side) {   // side +1 right, -1 left (the character's own right/left)
    const A = { side, curl: 0, grip: 0, trig: 0 };
    A.shoulder = mesh(scaleUV(new THREE.SphereGeometry(.072, 20, 14), 2, 1), M.quilt, root);
    A.upper = new THREE.Group(); root.add(A.upper);
    mesh(sleeve(UP, .066, .056), M.quilt, A.upper);
    A.elbow = mesh(new THREE.SphereGeometry(.057, 16, 12), M.quilt, root);
    A.fore = new THREE.Group(); root.add(A.fore);
    mesh(sleeve(FORE, .056, .05), M.quilt, A.fore);
    // cuff with lacing, and on the left wrist the coloured wristbands from the sheet
    const cuff = mesh(new THREE.TorusGeometry(.05, .012, 8, 22), M.quilt, A.fore, 0, FORE - .02, 0); cuff.rotation.x = Math.PI / 2;
    for (const k of [0, 1]) { const c = mesh(new THREE.CylinderGeometry(.003, .003, .06, 5), M.cord, A.fore, side * .05, FORE - .06 - k * .02, -.012); c.rotation.z = .5; }
    if (side < 0) [[M.bandB, 0], [M.bandR, 1], [M.bandO, 2]].forEach(([m, k]) => { const b = mesh(new THREE.TorusGeometry(.049, .006, 6, 20), m, A.fore, 0, FORE - .045 - k * .013, 0); b.rotation.x = Math.PI / 2; });
    A.hand = makeHand(side); root.add(A.hand.g);
    return A;
  }
  const arms = [makeArm(-1), makeArm(1)];   // [left, right], to match the controllers

  /* ---------------- pose it every frame ---------------- */
  const tq = new Q(), tv = new V3(), yAxis = new V3(0, 1, 0);
  let bodyYaw = null;
  const e = new THREE.Euler();
  // put a +y-aligned part between two points, twisted so its x axis follows `side`
  function between(obj, a, b, sideV) {
    const d = tv.copy(b).sub(a), L = d.length(); d.divideScalar(L);
    const x = sideV.clone().addScaledVector(d, -sideV.dot(d)).normalize(), z = new V3().crossVectors(x, d);
    obj.position.copy(a); obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, d, z));
    return L;
  }
  /* headPos/headQuat: the headset (world). hands: [{ pos, quat, grip, trig }] world-space hand poses.
     Returns nothing; positions every part. */
  function pose(headPos, headQuat, hands, dt) {
    // head: the eyes are at the camera, so the centre of the head sits a little behind and below it
    head.quaternion.copy(headQuat);
    head.position.copy(headPos).add(tv.set(0, -.01, .1).applyQuaternion(headQuat));
    // torso hangs below the head and turns with it, a little behind (like Gorilla Tag's body)
    e.setFromQuaternion(headQuat, 'YXZ');
    if (bodyYaw === null) bodyYaw = e.y;
    let dy = e.y - bodyYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    bodyYaw += dy * Math.min(1, dt * 7);
    if (Math.abs(dy) > 1) bodyYaw = e.y - Math.sign(dy);          // never more than ~57 degrees behind the head
    torso.position.copy(head.position).add(tv.set(0, -.39, .02).applyAxisAngle(yAxis, bodyYaw));
    torso.quaternion.setFromAxisAngle(yAxis, bodyYaw);
    const right = new V3(1, 0, 0).applyAxisAngle(yAxis, bodyYaw), fwd = new V3(0, 0, -1).applyAxisAngle(yAxis, bodyYaw);
    arms.forEach((A, i) => {
      const H = hands[i]; if (!H) return;
      const S = torso.position.clone().addScaledVector(right, A.side * .2).add(tv.set(0, .135, 0));
      A.shoulder.position.copy(S);
      // the wrist sits a hand's length back from the palm, along the hand's own forward
      const fwdH = new V3(0, 0, -1).applyQuaternion(H.quat);
      const W = H.pos.clone().addScaledVector(fwdH, -.045);
      let D = W.clone().sub(S); let d = D.length(); D.divideScalar(d || 1);
      const reach = UP + FORE - .002; if (d > reach) d = reach;
      const Wc = S.clone().addScaledVector(D, d);
      // elbows point down, out to the side and a little back
      const pole = new V3(0, -1, 0).addScaledVector(right, A.side * .9).addScaledVector(fwd, -.35).normalize();
      const perp = pole.clone().addScaledVector(D, -pole.dot(D)).normalize();
      const cosA = THREE.MathUtils.clamp((UP * UP + d * d - FORE * FORE) / (2 * UP * d), -1, 1);
      const E = S.clone().addScaledVector(D, UP * cosA).addScaledVector(perp, UP * Math.sqrt(1 - cosA * cosA));
      between(A.upper, S, E, right.clone().multiplyScalar(A.side)); A.elbow.position.copy(E);
      between(A.fore, E, Wc, right.clone().multiplyScalar(A.side));
      // the hand itself: at the IK wrist, turned like the controller (mirrored for the left)
      A.hand.g.position.copy(Wc).addScaledVector(fwdH, .045);
      A.hand.g.quaternion.copy(H.quat);
      A.hand.g.scale.x = A.side;    // left hand is the mirror of the right
      // fingers close with grip, the index with the trigger
      const g = A.grip += ((H.grip || 0) - A.grip) * Math.min(1, dt * 18), tr = A.trig += ((H.trig || 0) - A.trig) * Math.min(1, dt * 18);
      A.hand.fingers.forEach(([f, j], k) => { const c = k === (A.side > 0 ? 0 : 3) ? tr : g; f.rotation.x = -.15 - c * 1.25; j.rotation.x = -.2 - c * 1.3; });
      A.hand.th.rotation.x = -g * .5;
    });
  }
  return { root, head, torso, arms, pose, HEAD_LAYER, setHeadVisible: v => head.traverse(o => { if (o.isMesh) o.layers.set(v ? 0 : HEAD_LAYER); }) };
}
