/* The player's body: the monkey (monkey.js) driven like a Gorilla Tag avatar. The head is the headset; the torso hangs
   under it and turns with it, lagging a little; each arm reaches to where that hand is (stuck to a wall, holding the
   sword, or the controller). In VR the head is drawn on its own layer, so you don't see the inside of your own head,
   while the mirror, the third-person view and spectators do. The sword (sword.js) mounts on this torso. */
function makeAvatar(scene, renderer) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const HEAD_LAYER = 3;
  const mk = MONKEY.make(scene, renderer);
  const yAxis = new V3(0, 1, 0), e = new THREE.Euler(), tv = new V3();
  let bodyYaw = null;
  const torsoPos = new V3(), torsoQuat = new Q();
  /* eyePos/eyeQuat: the headset (the eyes); hands: [left, right] { pos, quat, grip, trig } or null;
     body (optional): { torsoPos, torsoQuat } to place the torso yourself (the desktop gait does) */
  function pose(eyePos, eyeQuat, hands, dt, body) {
    e.setFromQuaternion(eyeQuat, 'YXZ');
    if (bodyYaw === null) bodyYaw = e.y;
    let dy = e.y - bodyYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    bodyYaw += dy * Math.min(1, (dt || .016) * 7);
    if (Math.abs(dy) > 1) bodyYaw = e.y - Math.sign(dy);           // never more than ~57 degrees behind the head
    // the eyes sit at the front of the head: its centre is a little behind and below them
    const headPos = eyePos.clone().add(tv.set(0, -.01, .1).applyQuaternion(eyeQuat));
    if (body) { torsoPos.copy(body.torsoPos); torsoQuat.copy(body.torsoQuat); }
    else { torsoQuat.setFromAxisAngle(yAxis, bodyYaw); torsoPos.copy(headPos).add(tv.set(0, -.405, .02).applyQuaternion(torsoQuat)); }
    mk.pose({ headPos, headQuat: eyeQuat, torsoPos, torsoQuat, hands }, dt);
  }
  const setHeadVisible = v => mk.setLayer('head', v ? 0 : HEAD_LAYER);
  return { mk, root: mk.root, P: mk.P, pose, HEAD_LAYER, setHeadVisible, torsoPos, torsoQuat, yaw: () => bodyYaw };
}
