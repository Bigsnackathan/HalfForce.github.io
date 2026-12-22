/* The player's body: the monkey (monkey.js) driven like a Gorilla Tag avatar. The head is the headset; the torso hangs
   under it and turns with it, lagging a little; each arm reaches to where that hand is (stuck to a wall, holding the
   sword, or the controller). In VR the head is drawn on its own layer, so you don't see the inside of your own head,
   while the mirror, the third-person view and spectators do. The sword (sword.js) mounts on this torso. */
function makeAvatar(scene, renderer) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const HEAD_LAYER = 3, yAxis0 = new V3(0, 1, 0);
  const mk = MONKEY.make(scene, renderer, { stretch: 1.9 });   // arms stretch to reach your hands
  // your own neck goes on the head's layer too: in first person you would be looking straight down onto it
  const necks = [];
  for (const k of ['torsoL', 'torsoR']) {
    const U = mk.P[k].userData, whole = U.src, r = SLICER.sliceSolids(whole.filter(o => o.name === 'skin' && !o.isCap), new THREE.Plane(yAxis0, -.222)); if (!r) continue;
    const g = new THREE.Group(); g.userData.src = r.pos.filter(o => !o.isCap); mk.P[k].add(g); MONKEY.dress(g); necks.push(g);
    U.src = whole.filter(o => o.name !== 'skin').concat(r.neg.filter(o => !o.isCap)); U.key = null; MONKEY.dress(mk.P[k]);
  }
  {   // and what you see down your collar is fur
    const g = new THREE.Group(), d = new THREE.Mesh(new THREE.CircleGeometry(1, 24), mk.M.fur);
    d.rotation.x = -Math.PI / 2; d.scale.set(.074, .066, 1); d.position.y = .205; d.receiveShadow = true; g.add(d); mk.P.torsoR.add(g);
  }
  const yAxis = yAxis0, e = new THREE.Euler(), tv = new V3();
  let bodyYaw = null;
  const torsoPos = new V3(), torsoQuat = new Q(), xAxis = new V3(1, 0, 0), tq = new Q(); let lean = 0;
  /* eyePos/eyeQuat: the headset (the eyes); hands: [left, right] { pos, quat, grip, trig } or null;
     body (optional): { torsoPos, torsoQuat } to place the torso yourself (the desktop gait does) */
  function pose(eyePos, eyeQuat, hands, dt, body) {
    const K = POW.size;
    e.setFromQuaternion(eyeQuat, 'YXZ');
    if (bodyYaw === null) bodyYaw = e.y;
    let dy = e.y - bodyYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    bodyYaw += dy * Math.min(1, (dt || .016) * 7);
    if (Math.abs(dy) > 1) bodyYaw = e.y - Math.sign(dy);           // never more than ~57 degrees behind the head
    // the eyes sit at the front of the head: its centre is a little behind and below them
    const headPos = eyePos.clone().add(tv.set(0, -.01, .1).multiplyScalar(K).applyQuaternion(eyeQuat));
    if (body && body.torsoPos) { torsoPos.copy(body.torsoPos); torsoQuat.copy(body.torsoQuat); }
    else {
      // the torso hangs from the neck; when your head comes down near the ground (crouching, leaning in), it swings
      // back and tips forward, like a gorilla dropping onto its knuckles, instead of sinking into the ground
      const Y = new Q().setFromAxisAngle(yAxis, bodyYaw);
      let a = 0;
      if (body && body.groundY !== undefined) { const drop = headPos.y - (body.groundY + .335 * K); if (drop < .405 * K) a = Math.min(1.1, Math.acos(THREE.MathUtils.clamp(drop / .405 / K, -.2, 1))); }
      lean += (a - lean) * Math.min(1, (dt || .016) * 12);
      torsoQuat.copy(Y).multiply(tq.setFromAxisAngle(xAxis, -lean));
      torsoPos.copy(headPos).add(tv.set(0, -.405 * Math.cos(lean), .02 + .405 * Math.sin(lean)).multiplyScalar(K).applyQuaternion(Y));
    }
    mk.pose({ headPos, headQuat: eyeQuat, torsoPos, torsoQuat, hands, K }, dt);
  }
  const setHeadVisible = v => { mk.setLayer('head', v ? 0 : HEAD_LAYER); for (const g of necks) { g.userData.layerMask = 1 << (v ? 0 : HEAD_LAYER); g.traverse(o => { if (o.isMesh) o.layers.set(v ? 0 : HEAD_LAYER); }); } };
  return { mk, root: mk.root, P: mk.P, pose, HEAD_LAYER, setHeadVisible, torsoPos, torsoQuat, yaw: () => bodyYaw };
}
