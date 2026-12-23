/* HALF FORCE — boot: renderer, light, the yard, and a player who can walk it on desktop, phone or in VR. */
(function () {
  const VERSION = '0.24.0';
  const TEST = DEV && location.search.includes('test');
  const $ = id => document.getElementById(id);
  const V3 = THREE.Vector3;

  /* ---------- renderer, scene, light ---------- */
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
  let sharp = Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.6 : 2); renderer.setPixelRatio(sharp);
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xc4d2df, 70, 520);
  const wide = () => { const a = innerWidth / innerHeight; return Math.max(70, Math.min(98, 2 * Math.atan(Math.tan(27 * Math.PI / 180) / a) * 180 / Math.PI)); };   // (held upright a phone sees too little to the sides: it gets a taller view)
  const camera = new THREE.PerspectiveCamera(wide(), innerWidth / innerHeight, .05, 1200);
  const rig = new THREE.Group(); rig.add(camera); scene.add(rig);
  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x7d6a52, .28); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dc, 1.6);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 5, far: 100 });
  sun.shadow.bias = -.0005; sun.shadow.normalBias = .02;
  scene.add(sun); scene.add(sun.target);
  const rim = new THREE.DirectionalLight(0xbfd2ff, .2); rim.position.set(-4, 3, -5); scene.add(rim);

  const world = makeWorld();
  const map = buildArena(scene, world, renderer);
  const yardObjs = scene.children.filter(o => o !== rig && !o.isLight && o !== sun.target && o !== map.sky);   // (what's put away while you're at the market)
  ARMS.init(renderer); const market = buildMarket(scene, world, renderer, map, BANK);
  sun.position.copy(map.sunDir).multiplyScalar(45);
  // image-based light: a painted equirect of this sky (blue overhead, pale horizon, the sun, the yard's dusty bounce)
  // gives soft fill and real reflections on every PBR surface
  {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#4e78bd'); gr.addColorStop(.38, '#8fb0d8'); gr.addColorStop(.49, '#c9d6e2');
    gr.addColorStop(.5, '#8a7b64'); gr.addColorStop(.6, '#6f624f'); gr.addColorStop(1, '#4f463a');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    const sd = map.sunDir, su = (Math.atan2(sd.x, -sd.z) / (2 * Math.PI) + .5) * 512, sv = (.5 - Math.asin(sd.y) / Math.PI) * 256;
    const sg = g.createRadialGradient(su, sv, 0, su, sv, 60); sg.addColorStop(0, 'rgba(255,250,235,1)'); sg.addColorStop(.15, 'rgba(255,240,210,.6)'); sg.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = sg; g.fillRect(su - 60, sv - 60, 120, 120);
    const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.encoding = THREE.sRGBEncoding;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(t).texture;
    pm.dispose(); t.dispose();
  }

  /* ---------- the player ---------- */
  const EYE = .78, R = .26, H = 1.0, WALK = 2.6, RUN = 5.2, G = 9.8;   // a monkey: eyes under a metre up
  const P = { pos: new V3(0, 0, -2.5), yaw: Math.PI, pitch: 0, vy: 0, onGround: true };   // facing the gate
  function settle(p) { const g = world.groundAt(p.x, p.z, p.y, R); return g; }

  // desktop: click to look, WASD / arrows, shift to run, space to jump
  const keys = {};
  addEventListener('keydown', e => { if (e.repeat && !keys[e.code]) return; keys[e.code] = true; if (e.code === 'Space' && started) e.preventDefault(); });
  addEventListener('keyup', e => { keys[e.code] = false; });
  const el = renderer.domElement;
  el.addEventListener('click', () => { if (started && !renderer.xr.isPresenting && !touching() && el.requestPointerLock) el.requestPointerLock(); });
  addEventListener('mousemove', e => {
    if (document.pointerLockElement !== el) return;
    P.yaw -= e.movementX * .0022; P.pitch = THREE.MathUtils.clamp(P.pitch - e.movementY * .0022, -1.45, 1.45);
  });

  /* A phone or a tablet: pad.js. PHONE: no mouse here; HEADSET: a browser inside a headset, where Play means VR. */
  const HEADSET = /OculusBrowser|Quest|PicoBrowser|Pico |Wolvic|VIVE/i.test(navigator.userAgent), PHONE = !HEADSET && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  let pad = null; const touching = () => !!pad && pad.S.on;
  function jump() { if (POW.fly) return; if (P.onGround) { P.vy = 4.2 * POW.jump * Math.sqrt(POW.size); P.onGround = false; } }

  const push = new V3(); let held = false;   // what others do to you: a shove that wears off
  function moveDesktop(dt) {
    if (party && party.dead) for (const k in keys) keys[k] = false;
    if (menu.open) for (const k in keys) keys[k] = false;
    let f = 0, s = 0;
    if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
    if (keys.KeyD || keys.ArrowRight) s += 1; if (keys.KeyA || keys.ArrowLeft) s -= 1;
    if (pad) { pad.refresh(); f -= pad.S.y; s += pad.S.x; }
    if (keys.Space) jump();
    const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
    const sp = ((keys.ShiftLeft || keys.ShiftRight || (pad && Math.hypot(pad.S.x, pad.S.y) > .95)) ? RUN : WALK) * POW.speed * Math.sqrt(POW.size);
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
    P.pos.x += (fx * f + rx * s) * sp * dt; P.pos.z += (fz * f + rz * s) * sp * dt;
    if (dt > 0 && push.lengthSq() > 1e-4) { const n = Math.ceil(push.length() * dt / .12); for (let i = 0; i < n; i++) { P.pos.x += push.x * dt / n; P.pos.z += push.z * dt / n; world.collide(P.pos, R * Math.min(2.2, POW.size), H * POW.size); } push.multiplyScalar(Math.exp(-dt * (held ? 0 : P.onGround ? 5 : .6))); } held = false;
    physics(P.pos, dt);
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    camera.position.set(P.pos.x, P.pos.y + EYE * POW.size, P.pos.z);
    camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
  }
  // gravity, steps, walls for a feet position (in place)
  function physics(p, dt) {
    const k = POW.size; world.collide(p, R * Math.min(2.2, k), H * k);
    if (dt > 0) { const c = new V3(p.x, p.y + .42 * k, p.z), v = c.clone().sub(lastBody).divideScalar(dt); if (lastBody.y < -40 || v.length() > 9) v.set(0, 0, 0); if (dummy.press('body', c, .17 * k, v, dt, 4 * Math.max(1, k))) { p.x = c.x; p.z = c.z; } lastBody.set(p.x, p.y + .42 * k, p.z); setHandBody(bodyBody, lastBody, dt); }
    if (POW.fly) { P.vy = 0; P.onGround = false; p.y = Math.min(30, Math.max(settle(p).y, p.y + ((keys.Space ? 1 : 0) - (keys.KeyZ ? 1 : 0)) * 4 * POW.speed * Math.sqrt(k) * dt)); return; }
    const g = settle(p);
    if (p.y > g.y + .02 || P.vy > 0) { P.vy -= G * POW.grav * dt; p.y += P.vy * dt; if (p.y <= g.y) { p.y = g.y; P.vy = 0; P.onGround = true; } else P.onGround = false; }
    else { p.y = g.y; P.vy = 0; P.onGround = true; }   // steps up (or down a little) snap
  }

  /* ---------- the player's body: the monkey (see avatar.js), seen in mirrors, in third person, and your own arms in VR ---------- */
  const avatar = makeAvatar(scene, renderer);
  avatar.setHeadVisible(false);   // first person (desktop and VR): your own head is drawn only in the mirror, in third person and in shadow
  sun.shadow.camera.layers.enable(avatar.HEAD_LAYER);        // your head still casts its shadow
  const ape = makeGorilla(world);
  const EYE_VR = .62;                       // your eyes above the ground when you stand up straight in VR
  const eyeCal = { E: 0, n: 0 };            // your real standing eye height (metres above your real floor)
  let third = false;                                         // desktop: V toggles a third-person view of yourself
  addEventListener('keydown', e => { if (e.code === 'KeyV' && started && !menu.open) setThird(!third); });
  function setThird(v) { third = v; for (const l of [avatar.HEAD_LAYER, 4]) camera.layers[v ? 'enable' : 'disable'](l); }   // (4: the name over your head)

  /* ---------- VR: Gorilla Tag movement. No sticks: push, pull and swing on the world with your hands ---------- */
  const ctrl = [0, 1].map(i => {
    const grip = renderer.xr.getControllerGrip(i); rig.add(grip);
    const c = { grip, aim: renderer.xr.getController(i), side: null, gp: null }; rig.add(c.aim);
    grip.addEventListener('connected', e => { c.side = e.data.handedness; c.gp = e.data.gamepad; });
    grip.addEventListener('disconnected', () => { c.gp = null; c.side = null; });
    return c;
  });
  const bySide = sd => ctrl.find(c => c.side === sd && c.gp);
  const PALM = new V3(0, -.005, .02);                        // grip origin to the middle of the palm
  /* The hand model's frame (knuckles toward -z, palm toward -y, wrist at +z) in the controller's grip frame. WebXR grip
     space: the origin is the centre of the curled fingers, -Z runs along the handle toward the thumb, +Y points back
     up the arm, and the palm faces -X on the right hand and +X on the left. So: knuckles = -Y, palm = -X (right) /
     +X (left), and the thumb side is -Z on both hands (the left model is a mirror image). */
  const head = new V3(), hq = new THREE.Quaternion();
  const fixQ = [
    new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(0, 0, -1), new V3(-1, 0, 0), new V3(0, 1, 0))),   // left
    new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(0, 0, 1), new V3(1, 0, 0), new V3(0, 1, 0))),     // right
  ];
  // where the handle runs through the hand model (the hole in the curled fingers), in the hand's frame
  const GRIP_IN_HAND = new V3(0, -.034, -.028);
  // the hand model's origin for a handle at gripPos, with the hand turned to handQ
  const handOrigin = (gripPos, handQ) => gripPos.clone().sub(GRIP_IN_HAND.clone().multiplyScalar(POW.size).applyQuaternion(handQ));
  let snapReady = true;
  const SPAWN = new V3(0, 0, -2.2);
  function moveVR(dt) {
    const L = bySide('left'), Rr = bySide('right');
    // snap turn on the right stick (about the head, so you don't swing round)
    const turn = Rr && Rr.gp.axes.length >= 4 ? Rr.gp.axes[2] : 0;
    const how = BANK.S.set.turn, smooth = how === 2 && Math.abs(turn) > .2;
    if (smooth || (Math.abs(turn) > .7 && snapReady)) {
      snapReady = false; camera.getWorldPosition(head);
      const a = smooth ? -turn * 2.1 * dt : -Math.sign(turn) * Math.PI / (how === 1 ? 4 : 6);
      rig.position.sub(head).applyAxisAngle(new V3(0, 1, 0), a).add(head); rig.rotation.y += a; rig.updateMatrixWorld(true);
    } else if (Math.abs(turn) < .3) snapReady = true;
    rig.updateMatrixWorld(true);
    const palm = c => c ? PALM.clone().applyMatrix4(c.grip.matrixWorld) : null;
    const C2 = [L, Rr], palms = C2.map(palm);
    // the sword: squeeze grip on its hilt (over your right shoulder) or its grip to take it; let go to put it back or drop it
    C2.forEach((c, i) => {
      const g = c && c.gp && c.gp.buttons[1] ? c.gp.buttons[1].value : 0, down = g > .6, was = gripWas[i];
      gripWas[i] = down;
      if (!c) return;
      const holds = sword.S.hands.some(h => h.i === i);
      if (down && !was && !holds && !gun.holds(i)) { if (sword.S.hands.length === 0 && gun.holds(i)) {} else if (!(gun.holds(1 - i)) && sword.tryGrab(i, palms[i])) buzz(c, .5, 50); else if (gun.tryGrab(i, palms[i], c.grip.getWorldQuaternion(new THREE.Quaternion()))) buzz(c, .45, 40); else { const q = new THREE.Quaternion(); c.grip.getWorldQuaternion(q); if (rip.gutGrab(i, palms[i])) buzz(c, .6, 60); else if (party.grab(i, palms[i])) buzz(c, .7, 60); else if (props.grab(i, { pos: palms[i], quat: q })) buzz(c, .35, 40); } }
      rip.gutDrive(i, down ? palms[i] : null);
      if (party.grabs[i]) { if (down) party.carry(i, palms[i], dt); else party.letGo(i); }
      if (!down && was && gun.holds(i)) gun.letGo(i);
      if (!down && props.held[i]) props.release(i);
      if (!down && was && holds) sword.release(i, avatar.torsoPos, avatar.torsoQuat);
      // reset the dummy with X (left controller)
      if (i === 0 && c.gp.buttons[4] && c.gp.buttons[4].pressed && !xWas && gun.holds(0) !== 'main') { if (party.live) dummy.vanish(); else dummy.reset(); rip.clear(); }
      if (i === 0) xWas = !!(c.gp.buttons[4] && c.gp.buttons[4].pressed);
      // Y (left controller): look under the dummy's clothes
      if (i === 0) { const y = !!(c.gp.buttons[5] && c.gp.buttons[5].pressed); if (y && !yWas && gun.holds(0) !== 'main') { dummy.setView(dummy.view + 1); buzz(c, .3, 30); } yWas = y; }
    });
    { const b = L && L.gp.buttons, on = !!(b && ((b[12] && b[12].pressed) || (b[3] && b[3].pressed))); if (on && !menuWas) menu.toggle(); menuWas = on; }   // the menu button (or the left stick pressed in)
    handVR = C2.map((c, i) => { if (!c) { pressWas[i] = false; return null; } const g = c.gp.buttons[1] ? c.gp.buttons[1].value : 0, t = c.gp.buttons[0] ? c.gp.buttons[0].value : 0, on = g > .6 || t > .6, press = on && !pressWas[i]; pressWas[i] = on; const w = c.grip.getWorldQuaternion(new THREE.Quaternion()); return { pos: palms[i], press, trig: t, dir: new V3(0, 0, -1).applyQuaternion(c.aim && c.aim.visible && !(DEV && window.__hfForceVR) ? c.aim.getWorldQuaternion(new THREE.Quaternion()) : w.multiply(fixQ[i])) }; });
    const carrying = [0, 1].map(i => !!props.held[i]), onGun = [0, 1].map(i => gun.holds(i)), gutting = [0, 1].map(i => !!rip.gutHeld(i)), holding = [0, 1].map(i => !!party.grabs[i] || carrying[i] || gutting[i] || !!onGun[i] || sword.S.hands.some(h => h.i === i));
    /* your height: the game maps your real standing eye height (learned as you play) to EYE_VR above the ground, so
       the ground is a slight bend away (as in Gorilla Tag) whether you're tall, short or sitting; crouch and your view
       goes down with you */
    const hy = camera.position.y;
    if (eyeCal.n < 45) { eyeCal.n++; if (hy > .3) eyeCal.E = Math.max(eyeCal.E, hy); }
    else if (hy > eyeCal.E) eyeCal.E += (hy - eyeCal.E) * Math.min(1, dt * 1.5);
    else if (hy > eyeCal.E * .85) eyeCal.E -= (eyeCal.E - hy) * dt / 90;          // drifts down slowly if you've stopped standing as tall (not while crouching)
    eyeCal.E = THREE.MathUtils.clamp(eyeCal.E, .7, 2.2);
    if (POW.fly) {   // the left stick flies you where you look
      const ax = L && L.gp.axes.length >= 4 ? [L.gp.axes[2], L.gp.axes[3]] : [0, 0], v = new V3(Math.abs(ax[0]) > .15 ? ax[0] : 0, 0, Math.abs(ax[1]) > .15 ? ax[1] : 0).multiplyScalar(4 * POW.speed * Math.sqrt(POW.size)).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion())); ape.S.vel.lerp(v, Math.min(1, dt * 6)); }
    const events = ape.update(dt, rig, out => { rig.updateMatrixWorld(true); return camera.getWorldPosition(out); }, palms.map((p, i) => holding[i] ? null : p), (eyeCal.E - EYE_VR) * POW.size);
    rig.updateMatrixWorld(true);
    for (const ev of events) { contactFX(ev, [L, Rr][ev.hand]); fx.emit({ type: 'plant', pos: ev.pos, n: ev.n, mat: ev.mat, speed: ev.speed, hand: avatar.P[ev.hand ? 'handR' : 'handL'] }); }
    // fell off the world? back to the yard
    camera.getWorldPosition(head);
    if (head.y < -25 || Math.hypot(head.x, head.z) > 140) { rig.position.add(SPAWN.clone().sub(head).setY(1.2 - (head.y - rig.position.y))); ape.reset(rig); }
    // what the sword should follow: each holding hand's palm and controller orientation
    // (the sword's grip follows the controller's grip origin: the handle sits in your fist where the real one is)
    vrFree = holding.map(h => !h); swordTargets = C2.map((c, i) => { if (!c || !holding[i] || party.grabs[i] || carrying[i] || gutting[i] || onGun[i]) return null; const q = new THREE.Quaternion(); c.grip.getWorldQuaternion(q); return { pos: c.grip.getWorldPosition(new V3()), quat: q }; });
    props.drive(C2.map((c, i) => { if (!c || !carrying[i]) return null; const q = new THREE.Quaternion(); c.grip.getWorldQuaternion(q); return { pos: PALM.clone().applyMatrix4(c.grip.matrixWorld), quat: q }; }), dt);
    // your hands in the physics: they knock loose things about, and the standing dummy stops them and is pushed
    const free = C2.map((c, i) => c && !holding[i] ? ape.handPos(i).clone() : null);
    free.forEach((p, i) => {
      if (p) { const b = handBodies[i].position, v = b.y > -40 && dt > 0 ? new V3(p.x - lastHand[i].x, p.y - lastHand[i].y, p.z - lastHand[i].z).divideScalar(dt) : new V3(); lastHand[i].copy(p); if (v.length() > 12) v.setLength(12); const k = dummy.press('hand' + i, p, .05 * POW.size, v, dt, 1.6 * Math.min(12, POW.dmg * Math.max(1, POW.size))); if (k) buzz(C2[i], k.hit ? Math.min(1, .3 + k.speed / 5) : Math.min(.35, k.pen * 3), k.hit ? 45 : 12); }
      setHandBody(handBodies[i], p, dt);
    });
    { const t = avatar.torsoPos, v = lastBody.y > -40 && dt > 0 ? t.clone().sub(lastBody).divideScalar(dt) : new V3(); lastBody.copy(t); if (v.length() > 6) v.setLength(6); dummy.press('body', t.clone(), .15 * POW.size, v, dt, 5 * Math.max(1, POW.size)); setHandBody(bodyBody, t, dt); }
    // pose the body: the head is the headset; free hands are where the locomotion put them, sword hands on the grip
    camera.getWorldQuaternion(hq);
    const onSword = sword.handPoses();
    gunIn = C2.map((c, i) => { if (!c) return null; const b = c.gp.buttons, on = k => !!(b[k] && b[k].pressed), quat = c.grip.getWorldQuaternion(new THREE.Quaternion()); return { pos: PALM.clone().applyMatrix4(c.grip.matrixWorld), at: c.grip.getWorldPosition(new V3()), quat, aim: gunAim(c, quat), trig: b[0] ? b[0].value : 0, a: on(4), b: on(5) }; });
    if (menuOn && gunIn[1]) gunIn[1].trig = 0;   // (pointing at the menu: the trigger is for that)
    vrHands = C2.map((c, i) => {
      if (!c) return null;
      const gv = c.gp.buttons[1] ? c.gp.buttons[1].value : 0, tv = c.gp.buttons[0] ? c.gp.buttons[0].value : 0;
      if (onSword[i]) { const q = onSword[i].quat.clone().multiply(fixQ[i]); return { pos: handOrigin(onSword[i].pos, q), quat: q, grip: 1, trig: 1 }; }
      const gq = new THREE.Quaternion(); c.grip.getWorldQuaternion(gq); const q = gq.clone().multiply(fixQ[i]);
      // the locomotion keeps the palm point out of walls; the grip origin is that point less the palm offset
      const gp = (free[i] || PALM.clone().applyMatrix4(c.grip.matrixWorld).sub(props.held[i] && props.held[i].slip || ZERO3)).clone().sub(PALM.clone().multiplyScalar(POW.size).applyQuaternion(gq));
      return { pos: handOrigin(gp, q), quat: q, grip: gv, trig: tv };
    });
    eye.copy(head); eyeQ.copy(hq);
  }
  /* Which way a pistol in this hand points: along the controller's own pointing ray, so what you point at is what you hit;
     if the headset gives none, square to the handle. */
  function gunAim(c, quat) {
    const flat = quat.clone().multiply(gun.GRIP.clone().invert()); if (!c.aim || !c.aim.visible) return flat; const q = c.aim.getWorldQuaternion(new THREE.Quaternion());
    return q.angleTo(flat) < 1.05 ? q : flat;
  }
  // a hand on the gun, as the avatar wants it
  function gunHand(g, i) { const q = g.hand ? g.hand.clone() : g.quat.clone().multiply(fixQ[i]); return { pos: handOrigin(g.pos, q), quat: q, grip: g.grip, trig: g.trig, thumb: g.thumb }; }
  let gunIn = [null, null];
  const ZERO3 = new V3(), lastHand = [new V3(), new V3()], lastBody = new V3(0, -50, 0);
  let vrFree = [false, false], party = null; let menuWas = false, menuOn = false, handVR = [null, null]; const pressWas = [false, false];
  let gripWas = [false, false], xWas = false, yWas = false, swordTargets = [null, null], vrHands = [null, null];
  const eye = new V3(), eyeQ = new THREE.Quaternion();
  const buzz = (c, v, ms) => { if (BANK.S.set.buzz && c && c.gp && c.gp.hapticActuators && c.gp.hapticActuators[0]) try { c.gp.hapticActuators[0].pulse(v, ms); } catch (e) {} };
  // a hand landing on something: a thud that sounds like the surface, and a buzz in that controller
  let actx = null;
  function audio() { if (!actx) try { { actx = new (window.AudioContext || window.webkitAudioContext)(); actx.out = actx.createGain(); actx.out.gain.value = Math.pow(BANK.S.set.vol / 8, 1.6); actx.out.connect(actx.destination); } } catch (e) {} if (actx && actx.state === 'suspended') actx.resume(); return actx; }
  const MATSND = { wood: [650, 6], stone: [1500, 3], dirt: [380, 2], concrete: [1500, 3], cloth: [260, 1.5] };
  function contactFX(ev, c) {
    const a = actx; const v = Math.min(1, .25 + ev.speed / 4);
    if (c && c.gp && c.gp.hapticActuators && c.gp.hapticActuators[0]) try { c.gp.hapticActuators[0].pulse(v * .6, 40); } catch (e) {}
    if (!a) return;
    const [f, Q] = MATSND[ev.mat] || MATSND.dirt, n = a.sampleRate * .12, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
    const src = a.createBufferSource(); src.buffer = buf;
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (.85 + Math.random() * .3); bp.Q.value = Q;
    const g = a.createGain(); g.gain.value = v * .9;
    src.connect(bp).connect(g).connect(a.out); src.start();
  }
  const nY = scene.children.length;
  /* ---------- a mirror in the yard, so you can see yourself (VR or not) ---------- */
  {
    const mw = 1.5, mh = 2.1, mx = 3.6, mz = -5.9;
    const m = makeMirror(renderer, mw, mh, 1024); m.position.set(mx, .35 + mh / 2, mz); scene.add(m);
    const TLm = new THREE.TextureLoader(), wt = TLm.load('textures/timberV_col.jpg'), wn = TLm.load('textures/timberV_nrm.jpg');
    wt.encoding = THREE.sRGBEncoding; wt.wrapS = wt.wrapT = wn.wrapS = wn.wrapT = THREE.RepeatWrapping;
    const wood = new THREE.MeshStandardMaterial({ map: wt, normalMap: wn, color: new THREE.Color(0x9a7a5e).convertSRGBToLinear(), roughness: .8, envMapIntensity: .5 });
    const fr = (w, h, d, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); };
    fr(mw + .16, .1, .1, mx, .35 + mh + .05, mz - .02); fr(mw + .16, .1, .1, mx, .3, mz - .02);
    for (const sd of [-1, 1]) { fr(.1, mh + .5, .1, mx + sd * (mw / 2 + .05), (mh + .5) / 2, mz - .02); fr(.08, .08, .7, mx + sd * (mw / 2 + .05), .04, mz - .02); }
    fr(mw, mh, .03, mx, .35 + mh / 2, mz - .06);
    world.solid(mx, 0, mz - .03, mw + .2, mh + .5, .12, 'wood');
  }

  /* ---------- training: physics, the sword on your back, the dummy, the gait ---------- */
  // the reset post beside the dummy: strike or press its bell to stand the dummy up again
  const BELL = new V3(1.5, .95, .9); let bellPost, bellA = 0, bellV = 0, clapA = 0;
  {
    const brass = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xc9a24a).convertSRGBToLinear(), roughness: .3, metalness: .9 });
    map.MAT.iron.userData.trim = true;                       // (hoops and hooks: no shadow pass of their own)
    bellPost = KIT.bellPost(scene, map.MAT.woodV, map.MAT.iron, brass, BELL.x, BELL.z);
    MONKEY.bake(bellPost.group, [bellPost.bell]); MONKEY.bake(bellPost.bell, [bellPost.clapper]); MONKEY.bake(bellPost.clapper);
    world.solid(BELL.x, 0, BELL.z, .11, 1.25, .11, 'wood');
    BELL.copy(bellPost.at);
  }
  yardObjs.push(...scene.children.slice(nY));
  const phys = makePhys(world);                // built after every solid exists, mirror included
  const sword = makeSword(scene, renderer, phys);
  const DUMMY_AT = new V3(0, 0, .9);
  const dummy = makeDummy(scene, renderer, phys, { pos: DUMMY_AT, yaw: 0 });
  const gait = makeGait(world);
  const nP = scene.children.length, props = makeProps(scene, phys, dummy, map.MAT); yardObjs.push(...scene.children.slice(nP));
  const rip = makeRip(scene, phys, dummy, props, ev => {   // pulling the head off
    fx.emit(Object.assign({ type: 'rip' }, ev, { kind: ev.kind })); realm.torn(ev);
    const k = ev.size || 1;
    if (ev.kind === 'tear') { crunchFX(1.1 * k, Math.round(9 * k)); wetFX(1.1 * k, 480, .55); wetFX(.8 * k, 1300, .3); thudFX(k); ripBuzz(1, 160 * k); jolt(1.3 * k); slow = .45 * k; }
    else if (ev.kind === 'joint') { crunchFX(1.4, 2); thudFX(1); wetFX(.7, 520, .2); ripBuzz(1, 70); jolt(1); }                 // the ball leaves the socket
    else if (ev.kind === 'pop') { crunchFX(.9 * k, /^(body|waist)/.test(ev.join) ? 7 : 5); wetFX(.45 * k, 380, .16); if (/^(body|waist)/.test(ev.join)) thudFX(.4); ripBuzz(.9, 35); jolt(.7); }
    else if (ev.kind === 'snap') { if (ev.what === 'tendon') { crunchFX(.9, 1); thudFX(.35); ripBuzz(.8, 25); } else if (ev.what === 'pipe') { wetFX(.9, 900, .12); thudFX(.5); ripBuzz(.7, 40); } else if (ev.what === 'gut') { wetFX(1.1, 300, .3); wetFX(.6, 1100, .12); ripBuzz(.7, 50); } else wetFX(ev.what === 'vessel' ? .5 : .55, ev.what === 'vessel' ? 1500 : 620, .1); }
    else if (ev.kind === 'out') { crunchFX(1.1 * k, 7); wetFX(1.2 * k, 330, .5); wetFX(.8, 1000, .35); thudFX(1.1 * k); ripBuzz(1, 200 * k); jolt(k); slow = Math.max(slow, .5 * k); }
  });
  // how a blade going right through feels: a limb is a wet chop, the neck cracks, the body opens with a moment to see it
  let slicedAt = 0; const gutAt = new V3();
  function sliceFX(ev) {
    const big = /^torso/.test(ev.cut), head = /^head/.test(ev.cut), now = performance.now(), k = big ? 1 : head ? .9 : .6; if (now - slicedAt < 60) return; slicedAt = now;
    wetFX(1.1 * k, 520, .3 + .25 * k); wetFX(.7 * k, 1500, .18); crunchFX(.95 * k, big ? 7 : head ? 5 : 3); thudFX(.8 * k); setTimeout(() => wetFX(.8 * k, 340, .5 * k), 130); slow = Math.max(slow, big ? .4 : head ? .3 : .12);
  }
  let slow = 0;                                                 // a moment of slow motion when it gives way
  // the body jerks with every bone that comes loose
  const jolt = k => { for (const p of dummy.pieces) if (p.body.type === CANNON.Body.DYNAMIC && /^(torso|upper|fore)/.test(p.name)) { const v = p.body.angularVelocity, u = p.name[0] === 't' ? 1.2 : 3; v.x += (Math.random() - .5) * u * k; v.z += (Math.random() - .5) * u * k; p.body.velocity.y += .18 * k; p.body.wakeUp(); } };
  const ripBuzz = (v, ms) => { for (const c of ctrl) buzz(c, v, ms); };
  // your hands as physics bodies (VR), so they push the dummy and the pieces
  const handBodies = [0, 1].map(() => {
    const b = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: phys.G.HAND, collisionFilterMask: phys.G.DUMMY | phys.G.PIECE });
    b.addShape(new CANNON.Sphere(.05)); b.position.set(0, -50, 0); phys.W.addBody(b); return b;
  });
  handBodies.forEach((b, i) => { b.fx = { kind: 'hand', mat: 'fur', obj: avatar.P[i ? 'handR' : 'handL'] }; });
  // and your body, so you shoulder things aside instead of walking through them
  const bodyBody = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: phys.G.HAND, collisionFilterMask: phys.G.DUMMY | phys.G.PIECE });
  for (const [y, r] of [[-.12, .16], [.1, .16]]) bodyBody.addShape(new CANNON.Sphere(r), new CANNON.Vec3(0, y, 0)); bodyBody.position.set(0, -50, 0); phys.W.addBody(bodyBody);
  const gun = makeGun(scene, phys, world, dummy, props, avatar, ev => gunEvent(ev));
  // procedural effects: impacts, droplets, marks on the yard, the bodies and the sword (js/fx/)
  const fx = makeFX({ scene, renderer, world, phys, dummy, sword, avatar, gait, desktop: () => !(renderer.xr.isPresenting || (DEV && window.__hfForceVR)) });
  renderer.xr.addEventListener('sessionstart', () => fx.setQuality('vr'));
  renderer.xr.addEventListener('sessionend', () => fx.setQuality(PHONE ? 'vr' : 'desktop')); if (PHONE) fx.setQuality('vr');
  function setHandBody(b, p, dt) {
    if (!p) { b.position.set(0, -50, 0); b.velocity.set(0, 0, 0); return; }
    if (dt > 0 && b.position.y > -40) b.velocity.set((p.x - b.position.x) / dt, (p.y - b.position.y) / dt, (p.z - b.position.z) / dt); else b.velocity.set(0, 0, 0);
    if (b.velocity.norm() > 12) b.velocity.scale(12 / b.velocity.norm(), b.velocity);   // (a snap turn is not a punch)
    b.position.set(p.x, p.y, p.z);
  }
  /* ---------- coins, the market, clothes and the wrist menu ---------- */
  const sound = {
    coin(k) { if (!actx) return; tinkFX(1, k === 'k' ? 1500 : 2300); setTimeout(() => tinkFX(1, k === 'k' ? 2000 : 3000), 85); if (k === 'k') thudFX(.4); },
    no() { note(150, .16, .18, 'square', .06); note(110, .22, .18, 'square', .06, .12); }, tick(u) { metalFX(.35, 1500 + 900 * (u || 0), .03); }, lid() { contactFX({ mat: 'wood', speed: 3 }, null); metalFX(.6, 700, .12); },
    arrive() { const seq = [[0, [262, 330, 392]], [.2, [262, 330, 392]], [.4, [349, 440, 523]], [.8, [392, 494, 587, 784]], [1.25, [523, 659, 784, 1047]]]; for (const [d, c] of seq) for (const f of c) { note(f, d > 1 ? 2 : .5, .07, 'sawtooth', .03, d); note(f * 2, d > 1 ? 1.6 : .35, .05, 'triangle', .02, d); } thudFX(1.4); setTimeout(() => thudFX(1.6), 1250); },
    clash(k, v) { metalFX(1.2 * v * (.5 + k), 1900 + Math.random() * 500, .16); metalFX(.8 * v * (.4 + k), 3600, .1, .008); tinkFX(.5 * v * k, 2700); }, flesh(v) { wetFX(v, 700, .12); thudFX(.5 * v); }, slash(v) { wetFX(v, 900, .16); cutFX(.6 * v); }, thud(v) { thudFX(v); contactFX({ mat: 'cloth', speed: 4 * v }, null); }, hurt(v) { thudFX(.7 + .7 * v); wetFX(.4 * v, 420, .14); }, shot(r, v) { if (actx) shotFX(r, Math.min(1, v)); },
    win(t) { const c = [[392, 494], [392, 494, 587], [440, 554, 659, 880], [440, 554, 659, 880, 1109], [523, 659, 784, 1047, 1319, 1568]][t]; c.forEach((f, i) => note(f, .5 + t * .12, .13, 'triangle', .02, i * .085)); if (t > 2) thudFX(1.1); }, take() { contactFX({ mat: 'cloth', speed: 2.5 }, null); metalFX(.3, 1300, .06); }, door() { contactFX({ mat: 'wood', speed: 4 }, null); thudFX(.7); },
  };
  function note(f, len, vol, type, att, delay) { const a = actx; if (!a) return; const t = a.currentTime + (delay || 0), o = a.createOscillator(), g = a.createGain(); o.type = type || 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + (att || .01)); g.gain.exponentialRampToValueAtTime(.0005, t + len); o.connect(g).connect(a.out); o.start(t); o.stop(t + len + .02); }
  const inVR = () => renderer.xr.isPresenting || !!(DEV && window.__hfForceVR), wardrobe = WEAR.wardrobe(scene, avatar);
  function setting(k, v) { const s = BANK.S.set; if (k) { s[k] = v; BANK.save(); } if (actx) actx.out.gain.value = Math.pow(s.vol / 8, 1.6); fx.ps.amount = s.blood; if (sun.castShadow !== s.shade) { sun.castShadow = s.shade; renderer.shadowMap.needsUpdate = true; } }
  const menu = makeMenu({ touch: () => touching(), canVR: () => canVR && !inVR(), party: () => party, voice: () => voice, scene, avatar, renderer, state: () => ({ vr: inVR(), eye: inVR() ? eye : camera.position, level: realm.level }), act(what, v) {
    const S = BANK.S; if (what === 'tick') { metalFX(.12, 2600, .015); return; } if (what === 'tap') { buzz(bySide('left'), .5, 30); buzz(bySide('right'), .5, 30); return; }
    if (what === 'click') { metalFX(.35, 1700, .03); buzz(bySide('right'), .35, 18); return; } if (what === 'opened' || what === 'closed') { $('burger').textContent = what === 'opened' ? '✕' : '☰'; document.body.classList.toggle('menued', what === 'opened'); } if (what === 'opened') { sound.take(); for (const k in keys) keys[k] = false; gunTrig = 0; if (document.pointerLockElement) document.exitPointerLock(); return; } if (what === 'closed') { if (!inVR() && started && !touching() && el.requestPointerLock) try { const p = el.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} return; }
    if (what === 'vr') { enterVR().then(ok => { if (!ok) sound.no(); }); return; } if (what === 'no') { sound.no(); return; } if (what === 'named') { sound.coin('o'); court.apply(); return; }
    if (what === 'crowned') { court.crownHim(); court.apply(); menu.page('crown', 'pow'); menu.set(false); court.enter(); return; }
    if (what === 'gun') { if (v && !ARSENAL.has(S, v)) return; S.gun = v; if (v) S.sidearm = true; BANK.save(); sidearm(); sound.take(); return; }
    if (OWNER.on) {   // (nothing below answers to anyone else)
      if (what === 'cheat') { if (v) S.cheat[v[0]] = v[1]; else Object.assign(S.cheat, { size: 1, dmg: 1, speed: 1, jump: 1, moon: false, fly: false, endless: false, rapid: false, slow: false }); BANK.save(); court.apply(); sound.take(); return; }
      if (what === 'coins') { if (v) BANK.give(v[0], v[1]); else { BANK.give('o', -S.o); BANK.give('k', -S.k); } sound.coin(v ? v[0] : 'o'); return; }
      if (what === 'all') { for (const d of v === 'arms' ? ARMS.LIST : WEAR.LIST) S[v][d.id] = 1; if (v === 'arms') for (const d of ARSENAL.LIST) S.guns[d.id] = 1; BANK.save(); sound.win(4); return; }
      if (what === 'lock') { OWNER.forget().then(async () => { S.name = 'Gambo'; court.apply(); await BANK.honest(); BANK.save(); realm.arm(); sidearm(); menu.page('set'); court.say('Locked', 'the code is needed again here', false, 4); }); return; }
      if (what === 'enter') { menu.set(false); court.enter(); return; } if (what === 'foe') { foe(v); return; }
    }
    if (what === 'voice') { if (v[0] === 'mic') { audio(); voice.on(v[1]); } else if (v[0] === 'hush') voice.hush(v[1]); else if (v[0] === 'ptt') { S.set.ptt = v[1]; BANK.save(); } else if (v[0] === 'vol') { S.set.voice = Math.max(0, Math.min(10, v[1])); BANK.save(); } menu.redraw(); micSign(); return; }
    if (what === 'net') { const N = party.net; if (v[0] === 'quick') N.quick(); else if (v[0] === 'make') N.create(v[1]); else if (v[0] === 'join') N.join(v[1], v[2]); else if (v[0] === 'leave') N.leave(); else if (v[0] === 'friend') party.befriend(v[1]); else if (v[0] === 'block') N.block(v[1].p); else if (v[0] === 'unfriend') { S.friends = S.friends.filter(f => f.k !== v[1]); BANK.save(); N.friends(); } return; }
    if (what === 'arm' || what === 'carry') { S[what] = v; BANK.save(); gunJob = null; realm.arm(); sound.take(); } else if (what === 'sidearm') { S.sidearm = v; BANK.save(); sidearm(); }
    else if (what === 'wear') { const d = WEAR.by[v]; if (!S.wear[v]) { if (!BANK.pay(d.coin, d.cost)) { sound.no(); return; } S.wear[v] = 1; S.on[d.slot] = v; sound.coin(d.coin); } else { S.on[d.slot] = S.on[d.slot] === v ? null : v; sound.take(); } BANK.save(); realm.dress(); }
    else if (what === 'fur' || what === 'cloth') { S[what] = v; BANK.save(); realm.dress(); } else if (what === 'set') setting(v[0], v[1]); else if (what === 'go') { menu.set(false); realm.travel(v); } else if (what === 'ring') ring(); else if (what === 'clean') fx.cleanBodies(); else if (what === 'height') { eyeCal.n = 0; eyeCal.E = 0; }
    else if (what === 'wipe') { BANK.wipe(); if (OWNER.has) { BANK.S.name = OWNER.NAME; court.crownHim(); } court.apply(); setting(); realm.arm(); sidearm(); realm.dress(); }
  } });
  const sidearm = () => { const S = BANK.S, on = S.sidearm, id = S.gun && ARSENAL.has(S, S.gun) ? S.gun : null; if (gun.S.where === 'hand' && (!on || (gun.kind ? gun.kind.id : null) !== id)) { if (inVR()) { gun.S.role = null; gun.S.pos.copy(gun.hipPos(gun.HOLSTER)); gun.letGo(gun.S.main); } else gunToggle(); } gun.setKind(id); gun.worn = on; };
  /* What the owner can do to whoever is in the yard. */
  function foe(what) {
    if (what === 'fresh') { bellT = 0; ring(); return; } if (realm.level !== 'yard' || dummy.mode === 'gone') return; const T = n => dummy.pieces.find(p => p.name === n), up = new V3(0, 1, 0), f = camera.getWorldDirection(new V3()).setY(0).normalize();
    const chop = (p, y, n) => { if (!p || !dummy.pieces.includes(p)) return; p.obj.updateMatrixWorld(true); const c = new V3(); p.obj.userData.box.getCenter(c); if (y !== undefined) c.y = y; dummy.cut(p.obj, new THREE.Plane().setFromNormalAndCoplanarPoint((n || new V3(.15, 1, .05)).clone().normalize().transformDirection(p.obj.matrixWorld), c.applyMatrix4(p.obj.matrixWorld)), f, 6); };
    if (what === 'down') { dummy.toRagdoll(f); return; } if (what === 'head') chop(T('head'), -.1); else if (what === 'half') chop(T('torsoL') || T('torsoR'), 0); else if (what === 'bits') { ['head', 'upperL', 'upperR', 'foreL', 'foreR'].forEach((n, i) => setTimeout(() => chop(T(n), n === 'head' ? -.1 : undefined), i * 90)); setTimeout(() => chop(T('torsoL') || T('torsoR'), 0), 480); }
    if (dummy.mode === 'stand') dummy.toRagdoll(f); const v = what === 'launch' ? [f.x * 5, 9, f.z * 5] : [f.x * 1.5, 3, f.z * 1.5]; for (const p of dummy.pieces) { p.body.wakeUp(); p.body.velocity.set(v[0] + Math.random(), v[1] + Math.random(), v[2] + Math.random()); }
  }
  const court = makeCourt({ scene, camera, avatar, renderer, snd: sound, vr: inVR, third: () => third && !inVR(), eye: () => inVR() ? eye : camera.position, changed: () => { sword.power = POW.dmg; if (fitted !== POW.size) { fitted = POW.size; realm.arm(); for (const b of handBodies) { b.shapes[0].radius = .05 * fitted; b.shapes[0].updateBoundingSphereRadius(); b.updateBoundingRadius(); } camera.near = Math.min(baseNear, .05 * fitted); camera.updateProjectionMatrix(); } if (!POW.fly && !inVR()) P.onGround = false; } }); let fitted = 1; const baseNear = camera.near;
  const realm = makeRealm({ touch: () => touching(), court: () => court, scene, camera, rig, renderer, market, bank: BANK, dummy, rip, avatar, sword, gun, props, wardrobe, sun, sunDir: map.sunDir, yard: yardObjs, P, ape, snd: sound, buzz: ripBuzz, vr: inVR, started: () => started, menu, reset: () => { if (party.live) return; dummy.reset(); rip.clear(); }, party: () => party, gate: new V3(0, .85, map.bounds.Z - .15), armed: () => fx.emit({ type: 'redress', obj: sword.obj }) });
  sidearm(); setting();
  /* ---------- other people (party.js) ---------- */
  // voices, and what the walls do to them
  const voice = makeVoice({ ctx: () => actx, world, eye: () => inVR() ? eye : camera.position, look: () => { camera.updateMatrixWorld(); return camera.getWorldQuaternion(ears); }, vr: inVR, net: () => party.net, get foes() { return party.foes; }, set: () => BANK.S.set, save: () => BANK.save(), dead: () => party.dead, level: () => realm.level, typing: () => !!menu.typing, changed: q => { menu.redraw(); micSign(); if (!q) party.tell(); } }), ears = new THREE.Quaternion();
  let signed = ''; function micSign() {   // what the microphone is doing, in words
    const m = voice.mic, on = BANK.S.set.mic, bad = on && voice.why() , room = !!party.net.room, k = [on, m.state, voice.live(), m.talk > 0, room, inVR(), BANK.S.set.ptt].join(); if (k === signed) return; signed = k;
    const e = $('mic'); e.classList.toggle('gone', !room || inVR()); e.classList.toggle('live', m.talk > 0); e.classList.toggle('off', !on || !!bad || !m.track); e.lastElementChild.textContent = bad || (!on || !m.track ? 'Voice off (B)' : BANK.S.set.ptt ? voice.live() ? 'Talking' : touching() ? 'Hold VOICE to talk' : 'Hold B to talk' : touching() ? 'Voice on' : 'Voice on (B)');
  }
  setTimeout(micSign, 0);
  party = makeParty({ voice: () => voice, scene, camera, renderer, world, phys, dummy, props, sword, gun, avatar, fx, market, bank: BANK, snd: sound, buzz: ripBuzz, vr: inVR, started: () => started, drawing: () => !!drawT, eye: () => inVR() ? eye : camera.position, realm: () => realm, court: () => court, menu: () => menu, put: (p, y) => { push.set(0, 0, 0); lastBody.y = -50; realm.put(p, y); if (!inVR()) gait.reset(); }, fresh: () => { dummy.reset(); rip.clear(); },
    shove: v => { if (inVR()) { ape.S.vel.add(v); if (ape.S.vel.length() > 16) ape.S.vel.setLength(16); } else { push.x += v.x; push.z += v.z; if (v.y > .3) { P.vy = Math.max(P.vy, 0) + v.y; P.onGround = false; } } }, vault: v => { if (inVR()) ape.S.vel.add(v); },
    hold: d => { const v = d.clone().multiplyScalar(9); if (v.length() > 9) v.setLength(9); if (inVR()) ape.S.vel.copy(v); else { held = true; push.set(v.x, 0, v.z); P.vy = v.y; P.onGround = false; } },
    nudge: (x, z) => { if (!inVR()) { P.pos.x += x; P.pos.z += z; world.collide(P.pos, R * Math.min(2.2, POW.size), H * POW.size); return; } camera.getWorldPosition(head); const m = world.slide(head, new V3(x, 0, z), .15 * POW.size, 1, 3).pos.sub(head); rig.position.x += m.x; rig.position.z += m.z; rig.updateMatrixWorld(true); },
    disarm: () => { if (gun.S.where === 'hand') { gun.S.role = null; gun.S.pos.copy(gun.hipPos(gun.HOLSTER)); gun.letGo(gun.S.main); } swingT = -1; if (sword.S.state === 'held') sword.desktopToggle(avatar.torsoPos, avatar.torsoQuat); else sword.recall(); punch = null; ripT = null; } });
  gun.foes = (p, d, L) => party.live ? party.inWay(p, d, L) : null; if (BANK.S.friends.length) party.net.friends();
  const invited = () => { const m = /^#room=([A-Za-z0-9]{6})$/.exec(location.hash); if (!m) return; history.replaceState(null, '', location.pathname + location.search); if (started) party.net.join(m[1]); else roomWaiting = m[1]; }; let roomWaiting = null; invited(); addEventListener('hashchange', invited);
  // who's playing: the owner's key may already be here; and a gift may have come with the address
  let waiting = null; const opened = async () => { const p = await OWNER.read(location.hash); if (location.hash.startsWith('#gift')) history.replaceState(null, '', location.pathname + location.search); if (!p) return; if (started) court.open(p); else waiting = p; };
  OWNER.ready.then(() => { if (BANK.S.name === OWNER.NAME && !OWNER.has) { BANK.S.name = 'Gambo'; BANK.save(); } if (OWNER.has) court.crownHim(); court.apply(); sidearm(); realm.arm(); }); opened(); addEventListener('hashchange', opened);
  GUARD.on(what => { court.apply(); if (what === 'clock') court.say('Too fast', 'no coins while the clock is being hurried', false, 5); });
  const TOLD = { old: ['An old save', 'the coins in it have been spent already'], broken: ['Save repaired', 'it had been changed: the last good one is back'], unsigned: ['Not his to give', 'items without Ali’s seal were taken out'] };
  const arrive = () => { if (roomWaiting) { party.net.join(roomWaiting); roomWaiting = null; } const n = TOLD[BANK.news]; if (n) setTimeout(() => court.say(n[0], n[1], false, 5), 700); if (OWNER.on) setTimeout(() => court.enter(), 350); if (waiting) { const p = waiting; waiting = null; setTimeout(() => court.open(p), OWNER.on ? 5200 : 900); } };
  // the purses, and a way into the menu without a keyboard
  const purse = $('purse'), pn = {}; for (const k of ['o', 'k']) { const c = BANK.icon(k); purse.appendChild(c); pn[k] = purse.appendChild(document.createElement('b')); } const fill = S => { pn.o.textContent = S.o; pn.k.textContent = S.k; }; fill(BANK.S); BANK.on(fill); $('burger').onclick = e => { e.stopPropagation(); if (pad) pad.still(); menu.toggle(); };
  /* Desktop, empty-handed: left click punches, one fist then the other. */
  let punch = null, fist = 1; const PUNCH = .34;
  function punchStart() { if (punch && punch.t < .2) return; fist = 1 - fist; punch = { t: 0, i: fist, hit: false }; }
  let daze = 0; function strike(p, dir, k) { daze += k * POW.dmg * Math.max(1, POW.size); dummy.shove(p, dir.multiplyScalar(dummy.mode !== 'stand' ? 4 * Math.min(6, POW.dmg) : daze >= 2.9 ? 40 * Math.min(3, Math.sqrt(POW.dmg)) : 7 + daze * 2)); if (daze >= 2.9) daze = 0; }   // blows add up: about three in quick succession put someone on the floor
  function punchStep(dt) { daze = Math.max(0, daze - dt * .3); if (!punch) return; punch.t += dt; if (punch.t > .1 && !punch.hit) { punch.hit = true; const f = new V3(0, 0, -1).applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')); if (party.live && party.punch(camera.position, f, 1.05 * Math.max(1, POW.size))) return; for (const r of [.35, .55, .75, .95].map(r => r * Math.max(1, POW.size))) { const p = camera.position.clone().addScaledVector(f, r), h = dummy.pieces.find(q => { const b = q.obj.userData.box; return b && b.clone().expandByScalar(.05).containsPoint(p.clone().applyMatrix4(new THREE.Matrix4().copy(q.obj.matrixWorld).invert())); }); if (h) { strike(p, f.clone().setY(0).normalize(), h.name === 'head' ? 1.5 : 1); dummy.events.push({ part: h.name, speed: 3.6, pos: p, hand: true }); thudFX(.8); break; } } } if (punch.t > PUNCH) punch = null; }
  function punchHand(i, camQ) { if (!punch || punch.i !== i) return null; const u = punch.t / PUNCH, k = u < .3 ? u / .3 : 1 - (u - .3) / .7, e = k * k * (3 - 2 * k), q = camQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (i ? 1 : -1) * 1.2 * (1 - e)))); return { pos: new V3((i ? 1 : -1) * (.2 - .13 * e), -.2 + .1 * e, -.24 - .44 * e).multiplyScalar(POW.size).applyQuaternion(camQ).add(camera.position), quat: q, grip: 1, trig: 1 }; }
  let bellT = 0;
  function ring() { daze = 0; if (performance.now() - bellT < 1200) return; bellT = performance.now(); if (party.live) { dummy.vanish(); rip.clear(); fx.cleanBodies(); chime(); bellV += 9; return; } dummy.reset(); props.reset(); rip.clear(); gun.reset(); fx.cleanBodies(); chime(); bellV += 9; if (realm.level !== 'yard') realm.show(); }
  function chime() { const a = actx; if (!a) return; for (const f of [880, 1320, 1760]) { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.12, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + 1.4); o.connect(g).connect(a.out); o.start(); o.stop(a.currentTime + 1.5); } }
  // desktop sword: F draws and sheathes, left click swings (a procedural cut: wind up, strike, recover)
  addEventListener('keydown', e => {
    if (!started) return; if (party.dead && !['KeyM', 'Tab', 'Escape'].includes(e.code)) return;
    if ((e.code === 'KeyM' || e.code === 'Tab') && !e.repeat) { e.preventDefault(); menu.toggle(); return; } if (menu.open) { if (e.code === 'Escape') menu.set(false); return; }
    if (e.code === 'KeyE' && realm.hot) { if (!e.repeat) realm.use(); return; }
    if (e.code === 'KeyT' && !e.repeat) { if (gun.S.where === 'hand') gunToggle(); ripStart(); }
    if (e.code === 'KeyG') { if (ripT && !ripT.end) return; ripT = null; }
    if (e.code === 'KeyG' && party.grabs[1]) { party.letGo(1, new V3(0, .22, -1).normalize().applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')).multiplyScalar(7.5)); return; }
    if (e.code === 'KeyG' && party.live && !props.held[1] && sword.S.state !== 'held' && gun.S.where !== 'hand') { const d = new V3(0, 0, -1).applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')); for (const r of [.4, .65, .9, 1.15]) if (party.grab(1, camera.position.clone().addScaledVector(d, r * Math.max(1, POW.size)))) return; }
    if (e.code === 'KeyG' && rip.gutHeld(1)) { rip.gutDrive(1, null); return; }
    if (e.code === 'KeyG' && sword.S.state !== 'held' && gun.S.where !== 'hand') { if (props.held[1]) { const f = new V3(0, .12, -1).normalize().applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')); props.release(1, f.multiplyScalar(Math.min(7.5, 26 / (props.held[1].body.mass + 2)))); } else { const d = new V3(0, 0, -1).applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')); for (const r of [.4, .6, .8, 1, 1.2, 1.4]) { const p = camera.position.clone().addScaledVector(d, r); if (rip.gutGrab(1, p, .1)) { gutAt.copy(p); return; } }
      for (const r of [.5, .8, 1.1, 1.4]) if (props.grab(1, Object.assign(carryAt(), { pos: camera.position.clone().addScaledVector(d, r) }), .28, true)) break; } }
    if (e.code === 'KeyF') { if (gun.S.where === 'hand') gunToggle(); ripT = null; props.release(0); props.release(1); const was = sword.S.state; sword.desktopToggle(avatar.torsoPos, avatar.torsoQuat); if (sword.S.state === 'held' && was !== 'held') drawT = { t: 0, p: sword.S.pos.clone(), q: sword.S.quat.clone() }; }
    if (e.code === 'KeyQ' && !e.repeat) gunToggle();
    if (gun.wheel && gun.S.where === 'hand' && !e.repeat && (e.code === 'KeyC' || e.code === 'KeyR')) { const W = gun.wheel; if (e.code === 'KeyR') { W.latch(); six.more = 0; } else if (W.isOut() && !six.job) six.job = { what: 'spin', t: 0 }; else if (!W.want) W.spin(1); return; }
    if (e.code === 'KeyC' && !e.repeat && gun.S.where === 'hand' && !gunJob) gunJob = { what: 'rack', t: 0 };
    if (e.code === 'KeyR') { if (gun.S.where === 'hand') { if (!gunJob && !e.repeat) gunJob = { what: 'reload', t: 0 }; } else ring(); }
    if (e.code === 'KeyN') dummy.setView(dummy.view + 1);   // clothed, muscles, skeleton and organs, skeleton
    if (e.code === 'KeyE' && !e.repeat) { const f = new V3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); const p = camera.position.clone().addScaledVector(f, .7); if (party.live) { party.shove(p, f); return; } if (Math.hypot(p.x - DUMMY_AT.x, p.z - DUMMY_AT.z) < 1.1 * Math.max(1, POW.size) && realm.level === 'yard') { strike(p, f, 1); thudFX(.5); } }
  });
  /* Desktop pistol: Q draws, click fires, right click looks down the sights, R changes magazine, C racks the slide. The
     left hand does the same things to the same parts as in VR; this only moves it. */
  let clickAte = false, gunJob = null, gunTrig = 0, gunADS = 0, gunAds = false;
  addEventListener('mouseup', e => { if (e.button === 0) gunTrig = 0; if (e.button === 2) gunAds = false; }); el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('mousedown', e => { if (started && menu.open) { menu.set(false); return; } if (party.dead) { clickAte = true; return; } if (started && e.button === 0 && realm.hot && !renderer.xr.isPresenting) { realm.use(); clickAte = true; return; } clickAte = false; if (started && e.button === 0 && gun.S.where !== 'hand' && sword.S.state !== 'held' && !props.held[1] && !ripT && (touching() || document.pointerLockElement === el)) punchStart(); if (!started || gun.S.where !== 'hand') return; if (e.button === 0) { if (gun.wheel && gun.wheel.want) six.more = Math.min(6, six.more + 1); else gunTrig = 1; } if (e.button === 2) gunAds = true; });
  function gunToggle() {
    gunJob = null; const S = gun.S; if (S.where === 'hand') { S.role = null; S.pos.copy(gun.hipPos(gun.HOLSTER)); gun.letGo(S.main); return; }
    if (sword.S.state === 'held') { swingT = -1; sword.desktopToggle(avatar.torsoPos, avatar.torsoQuat); } ripT = null; props.release(0); props.release(1);
    if (S.where === 'loose' && S.pos.distanceTo(camera.position) > 2.2) return; gun.tryGrab(1, S.where === 'loose' ? S.pos : gun.hipPos(gun.HOLSTER), new THREE.Quaternion());
  }
  let baseFov = camera.fov, zoomed = false;   // (aiming narrows the view)
  function gunDesktop(dt) {
    const S = gun.S; { const z = gun.long && gun.kind.zoom && S.where === 'hand' ? gun.kind.zoom : 0, want = baseFov + ((z || baseFov * (S.where === 'hand' ? .86 : 1)) - baseFov) * gunADS; if (gunADS > .01 || zoomed) { zoomed = gunADS > .01; camera.fov = zoomed ? want : baseFov; camera.updateProjectionMatrix(); } } if (S.where !== 'hand') { gunADS = 0; gunJob = null; six.job = null; six.more = six.out = six.up = 0; hint(''); return [null, null]; } if (gun.long || gun.wheel) gunJob = null; if (gun.wheel) return sixDesktop(dt, gun.wheel); six.out = six.up = 0;
    const camQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')), eyeP = new V3(P.pos.x, P.pos.y + EYE * POW.size, P.pos.z), J = gunJob; gunADS += ((gunAds && !J ? 1 : 0) - gunADS) * Math.min(1, dt * 11); if (J) J.t += dt;
    const a = gunADS, e = a * a * (3 - 2 * a), tilt = J ? Math.min(1, J.t * 5) * (J.done ? Math.max(0, 1 - (J.t - J.done) * 5) : 1) : 0;
    const lg = gun.long && gun.kind, at = (lg ? new V3(.12, -.165, -.27) : new V3(.125, -.155, -.36)).lerp(new V3(0, lg ? -lg.sight : -.0845, lg ? (lg.zoom ? -.16 : -.2) : -.3), e).add(new V3(-.03 * tilt, .035 * tilt, .04 * tilt)).multiplyScalar(POW.size), aim = camQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.16 * tilt + .012 * (1 - e), .22 * tilt + .055 * (1 - e), -.32 * tilt)));
    const right = { pos: at.clone().applyQuaternion(camQ).add(eyeP), quat: aim.clone().multiply(gun.GRIP), aim, trig: J ? 0 : gunTrig, a: false, b: false, aimed: true }; let left = null;
    const g2w = l => gun.toWorld(l), lq = S.quat.clone().multiply(gun.GRIP), hand = p => ({ pos: p, quat: lq, trig: 0 });
    if (!J) { if (!S.role) { S.role = 'steady'; S.other = 0; S.from = new V3(); S.x0 = 0; } left = hand(g2w(lg ? new V3(...lg.fore) : new V3(-.01, -.012, -.02))); }
    else {
      const slideAt = z => new V3(0, .066, .022 + z), ease = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, rack = t0 => {   // hand to the slide, back, let go
        const t = J.t - t0; if (t < .2) { S.role = S.role === 'slide' ? null : S.role; J.lh = g2w(slideAt(0)); left = hand(J.lh); return; }
        if (t < .46) { if (S.role !== 'slide') { S.role = 'slide'; S.other = 0; S.from = slideAt(0); S.x0 = S.x; } left = hand(g2w(slideAt((gun.TRAVEL + .003) * ease((t - .2) / .2)))); return; } if (S.role === 'slide') S.role = null; left = hand(g2w(slideAt(.03))); if (t > .6 && !J.done) J.done = J.t; };
      if (J.what === 'rack') { if (S.role === 'steady') S.role = null; rack(0); }
      else {
        const m = S.mag; if (!J.out) { S.role = null; J.out = true; gun.dropMag(); } const pouch = gun.hipPos(gun.POUCH), d = J.t;
        if (d < .55) left = hand(g2w(new V3(-.05, -.06, 0)).lerp(pouch, ease((d - .1) / .35)));
        else if (!J.mag) { if (S.mag) { J.t = .5; } else { const k = gun.freshMag(); if (!k) J.done = J.t; else { gun.seat(k); k.t = gun.OUT - .002; k.free = false; S.role = 'mag'; S.other = 0; J.mag = k; J.t0 = d; } } }
        if (J.mag && !J.in) { const u = (d - J.t0) / .5, off = 1 - ease(u / .62), k = J.mag; k.swing = off; const t = (gun.OUT - .002) * (1 - ease((u - .62) / .38)); S.role = 'mag'; S.from = new V3(); S.t0 = Math.max(t, 0); left = hand(gun.toWorld(new V3())); k.offset = pouch.clone().sub(gun.toWorld(gun.MC.clone().addScaledVector(gun.UP, -t))).multiplyScalar(off); if (u >= 1) { J.in = d; k.offset = null; } }
        if (J.in) { if (S.role === 'mag') S.role = null; if (S.lock || !S.chamber || J.rack) { J.rack = true; rack(J.in + .05); } else { left = hand(g2w(new V3(-.01, -.012, -.02))); if (!J.done) J.done = J.t; } }
      }
      if (J.done && J.t - J.done > .22) { gunJob = null; S.role = null; }
    }
    return [left, right];
  }
  /* The revolver at a desk: R swings the cylinder out and snaps it in; while it's out, each click puts one round in, C
     spins it, and holding the right button tips the muzzle up so the empties drop. */
  const six = { out: 0, up: 0, job: null, more: 0, hint: '' }; const hint = s => { if (s === six.hint) return; six.hint = s; $('hud').textContent = s || (realm.level === 'yard' ? 'THE YARD' : 'THE MARKET'); };
  function sixDesktop(dt, W) {
    const S = gun.S, open = W.want, camQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')), eyeP = new V3(P.pos.x, P.pos.y + EYE * POW.size, P.pos.z), ease = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, k = Math.min(1, dt * 9), near = (a, b) => a + (b - a) * k;
    six.out = near(six.out, open ? 1 : 0); six.up = near(six.up, open && gunAds ? 1 : 0); gunADS += ((gunAds && !open ? 1 : 0) - gunADS) * Math.min(1, dt * 11); const e = ease(gunADS), o = six.out, u = six.up, down = Math.min(0, P.pitch) * -u;   // (looking down doesn't stop it pointing up)
    const at = new V3(.125, -.165, -.33).lerp(new V3(0, -gun.kind.sight, -.3), e).lerp(new V3(.065, -.165, -.34), o * (1 - u)).lerp(new V3(.045, -.17, -.36), u).multiplyScalar(POW.size), aim = camQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.012 * (1 - e) - .3 * o * (1 - u) + (1.3 + down) * u, .055 * (1 - e) - .42 * o * (1 - u), .16 * o * (1 - u), 'YXZ')));
    const right = { pos: at.applyQuaternion(camQ).add(eyeP), quat: aim.clone().multiply(gun.GRIP), aim, trig: open ? 0 : gunTrig, a: false, b: false, aimed: true }, g2w = l => gun.toWorld(l).clone(), lq = S.quat.clone().multiply(gun.GRIP); let left = null;
    if (!open || !W.isOut()) { six.job = null; six.more = 0; W.fist[0] = 0; } else if (!six.job && six.more > 0 && W.room()) { six.more--; six.job = { what: 'load', t: 0, from: six.again ? null : gun.hipPos(gun.POUCH).clone() }; W.fist[0] = Math.min(W.room(), 1 + six.more); } else if (!six.job && !six.more) W.fist[0] = 0;
    const J = six.job, back = W.mouth().add(new V3(-.012, .004, .075)), rest = new V3(-.13, -.075, .01);
    if (J) { J.t += dt; if (J.what === 'load') { const a = J.from || g2w(back.clone().add(new V3(-.035, -.03, .05))), n = .24; left = { pos: a.lerp(g2w(back), ease(J.t / n)), quat: lq, trig: 0 }; if (J.t >= n && !J.in) { J.in = true; W.load(gun.toGun(left.pos)); W.fist[0] = Math.max(0, W.fist[0] - 1); six.again = true; } if (J.t >= n + .07) six.job = null; }
      else { const t = J.t / .26; left = { pos: g2w(W.middle().add(new V3(-.03, .07 - .13 * ease(t), .01))), quat: lq, trig: 0 }; if (t > .4 && !J.in) { J.in = true; W.spin(1); } if (t >= 1) six.job = null; } S.role = null; }
    else if (open) { six.again = false; S.role = null; left = { pos: g2w(rest), quat: lq, trig: 0 }; }
    else { if (W.open === 0) { if (!S.role) { S.role = 'steady'; S.other = 0; S.from = new V3(); S.x0 = 0; } } else S.role = null; left = { pos: g2w(new V3(-.01, -.012, -.02)), quat: lq, trig: 0 }; }
    hint(open ? touching() ? 'Load one at a time, or hold AIM to tip out the empties' : 'CLICK: load one  ·  C: spin  ·  hold RIGHT CLICK: tip out the empties  ·  R: snap it shut' : ''); return [left, right];
  }
  /* What the pistol does to the rest of the game: sound, buzz, sparks, holes. */
  function gunEvent(ev) {
    const S = gun.S, main = bySide(S.main ? 'right' : 'left'), oth = bySide(S.main ? 'left' : 'right'), hand = ev.hand === undefined ? null : bySide(ev.hand ? 'right' : 'left');
    if (ev.kind === 'launch') { party.fired(ev.pos, ev.dir); return; } if (ev.kind === 'foe') { party.shotAt(ev.ref, ev.pos, ev.dir, ev.dmg); return; }
    if (ev.kind === 'fire') { shotFX(ev.gun && ev.gun.loud, ev.gun && ev.gun.auto ? .6 : 1); buzz(main, 1, 70); if (ev.two) buzz(oth, .7, 50); }
    else if (ev.kind === 'wheelout') { metalFX(.55, 2500, .035); metalFX(.4, 1300, .05, .03); buzz(main, .4, 25); }
    else if (ev.kind === 'wheelstop') { metalFX(.6, 1000, .07); buzz(main, .5, 30); }
    else if (ev.kind === 'wheelslap') { metalFX(.3, 700, .05); buzz(oth, .4, 25); }
    else if (ev.kind === 'wheelin') { metalFX(1, 1250, .08); metalFX(.7, 2900, .05, .008); thudFX(.2); buzz(main, 1, 45); }
    else if (ev.kind === 'spin') { metalFX(.25, 3600, .03); buzz(main, .3, 30); }
    else if (ev.kind === 'tick') { metalFX(.16 + .22 * ev.v, 4200, .02); buzz(main, .12 + .18 * ev.v, 10); }
    else if (ev.kind === 'load') { metalFX(.35, 3000, .03); metalFX(.4, 1500, .04, .07); buzz(main, .25, 20); }
    else if (ev.kind === 'press') buzz(hand, .5, 25);
    else if (ev.kind === 'rounds') tinkFX(.2, 4300);
    else if (ev.kind === 'shell') metalFX(.12, 3800, .03);
    else if (ev.kind === 'dry') { metalFX(.5, 2600, .03); buzz(main, .4, 18); }
    else if (ev.kind === 'rear') { metalFX(.7, 1500, .07); metalFX(.4, 3100, .04, .012); buzz(oth, .7, 30); buzz(main, .4, 20); }
    else if (ev.kind === 'close') { metalFX(ev.auto ? .35 : .9, 1150, .08); metalFX(ev.auto ? .2 : .6, 2700, .05, .006); if (!ev.auto) buzz(main, .8, 35); }
    else if (ev.kind === 'lock') { metalFX(.6, 1900, .06); buzz(main, .5, 30); }
    else if (ev.kind === 'release') metalFX(.4, 3300, .03);
    else if (ev.kind === 'magdrop') { metalFX(.45, 2300, .035); buzz(main, .35, 20); buzz(oth, .3, 20); }
    else if (ev.kind === 'magin') { metalFX(.9, 900, .07); metalFX(.6, 2100, .05, .014); thudFX(.25); buzz(main, .8, 40); buzz(oth, .8, 40); }
    else if (ev.kind === 'rail') { metalFX(.25, 1700, .05); buzz(oth, .35, 25); }
    else if (ev.kind === 'draw' || ev.kind === 'holster') { metalFX(.25, 800, .09); buzz(hand, .4, 40); }
    else if (ev.kind === 'magout' || ev.kind === 'touch') buzz(hand, .3, 25);
    else if (ev.kind === 'tink') { const d = ev.pos.distanceTo(renderer.xr.isPresenting ? eye : camera.position); tinkFX(ev.vol / (1 + d * .5), ev.f); }
    else if (ev.kind === 'flesh') { wetFX(.9, 700, .12); thudFX(.5); }
    else if (ev.kind === 'hit') { fx.emit({ type: 'bullet', pos: ev.pos, n: ev.n, mat: ev.mat, dir: ev.dir, loose: ev.loose }); contactFX({ mat: ev.mat, speed: 3.5 }, null); if (ev.mat === 'metal' || ev.mat === 'stone') tinkFX(.35, 2600); if (ev.pos.distanceTo(BELL) < .13) ring(); }
  }
  el.addEventListener('mousedown', e => { if (started && e.button === 0 && sword.S.state === 'held' && !clickAte && !menu.open) swingT = 0; });
  /* Desktop: hold T to pull apart what you're looking at: the head, an arm (at the shoulder), or the body down the middle. */
  let ripT = null;
  function ripStart(want) {
    if (ripT) return; const dir = new V3(0, 0, -1).applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')), T = n => dummy.pieces.find(p => p.name === n), mid = p => { const c = new V3(); p.obj.userData.box.getCenter(c); return c.applyQuaternion(p.obj.quaternion).add(p.obj.position); };
    const L = T('torsoL'), Rr = T('torsoR'), body = L && Rr && dummy.joinBetween(L, Rr) === 'body', opts = [];
    const add = (what, p, other, bias) => { if (!p || !other || (want && want !== what) || !dummy.joinBetween(p, other)) return; const v = mid(p).sub(camera.position), a = v.length(); if (a < 1.9) opts.push({ what, p, other, s: v.normalize().angleTo(dir) + bias }); };
    add('head', T('head'), L, -.02); add('head', T('head'), Rr, -.02); for (const s of ['L', 'R']) for (const n of ['fore', 'upper']) add('arm' + s, T(n + s), T('torso' + s), 0); if (body) {   // chest: down the middle. Belly: in two at the waist
      const aim = (what, p, other, y, bias) => { if (want && want !== what) return; const v = new V3(0, y, 0).applyQuaternion(p.obj.quaternion).add(p.obj.position).sub(camera.position), a = v.length(); if (a < 1.9) opts.push({ what, p, other, s: v.normalize().angleTo(dir) + bias }); };
      aim('body', Rr, L, .1, -.05); aim('waist', Rr, L, -.13, -.05); }
    const o = opts.sort((a, b) => a.s - b.s)[0]; if (!o || (!want && o.s > .5)) return;
    if (sword.S.state === 'held') { swingT = -1; sword.desktopToggle(avatar.torsoPos, avatar.torsoQuat); } props.release(0); props.release(1);
    const q = new THREE.Quaternion(), H = { pos: o.p.obj.position.clone(), quat: q }, B = { pos: o.other.obj.position.clone(), quat: q }, right = new V3(1, 0, 0).applyAxisAngle(new V3(0, 1, 0), P.yaw); let d;
    if (o.what === 'body') { d = new V3(o.p.name === 'torsoR' ? 1 : -1, 0, 0).applyQuaternion(o.p.obj.quaternion).setY(0).normalize(); H.pos.addScaledVector(d, .06); B.pos.addScaledVector(d, -.06); }
    else if (o.what === 'waist') { const y = new V3(0, 1, 0).applyQuaternion(o.p.obj.quaternion); H.pos.addScaledVector(y, .08); B.pos.addScaledVector(y, -.2); d = y.clone(); }
    else if (o.what === 'head') d = H.pos.clone().sub(B.pos).normalize().add(new V3(0, .9, 0)).normalize();
    else { d = mid(o.p).sub(mid(o.other)).setY(0).normalize(); d.addScaledVector(right, d.dot(right) < 0 ? -.4 : .4).setY(.35).normalize(); }
    let turn = null; if (/^arm/.test(o.what)) {   // hold the arm by its middle, and turn it to lie along the pull, so the bone comes straight out of the socket
      const y = new V3(0, 1, 0).applyQuaternion(o.p.obj.quaternion); H.pos.addScaledVector(y, .2); turn = new THREE.Quaternion().setFromUnitVectors(y, d); }
    const flip = o.what !== 'head' && o.what !== 'waist' && H.pos.clone().sub(B.pos).dot(right) < 0, i = flip ? 0 : 1;   // the hand on that side takes it
    props.take(i, H, { item: o.p, prop: false }); props.take(1 - i, B, { item: o.other, prop: false }); ripT = { t: 0, far: 0, end: 0, H, B, d, h0: H.pos.clone(), b0: B.pos.clone(), i, turn, what: o.what };
  }
  function ripStep(dt) {
    const r = ripT; if (!r) return false; const set = (h, b) => { const a = [null, null]; a[r.i] = h; a[1 - r.i] = b; props.drive(a, dt); }; if (!props.held[r.i]) { props.release(1 - r.i); ripT = null; return false; }
    r.t += dt; const S = rip.state, two = r.what === 'body', part = two || r.what === 'waist';
    if (!r.end) {   // hauling
      r.far += dt * (two ? .55 : .5) * Math.min(1, r.t * 2.5); r.H.pos.copy(r.h0).addScaledVector(r.d, two ? r.far / 2 : r.far); if (r.turn) { const u = Math.min(1, r.far / .3); r.H.quat = new THREE.Quaternion().slerp(r.turn, u * u * (3 - 2 * u)); } if (two) r.B.pos.copy(r.b0).addScaledVector(r.d, -r.far / 2);
      if ((r.t > .4 && S && !S.inside && !S.whole) || r.far > (part ? .95 : .85)) r.end = r.t; set(r.H, r.B); return true;
    }
    if (part) { props.release(0); props.release(1); ripT = null; return true; }
    if (r.i === 0) { const it = props.held[0].item; props.release(0); props.release(1); props.take(1, r.H, { item: it, prop: false }); r.i = 1; }
    if (props.held[0]) props.release(0);
    const c = carryAt(), k = Math.min(1, (r.t - r.end) / 1.6), e = k * k * (3 - 2 * k); c.pos.y += .22; props.drive([null, { pos: r.H.pos.clone().lerp(c.pos, e), quat: r.H.quat.clone().slerp(c.quat, e) }], dt); return true;   // then hold it up; G throws it
  }
  // where a carried thing is held on desktop: in front of you, a little below your eyes
  function carryAt() { const e = new THREE.Euler(P.pitch * .7, P.yaw, 0, 'YXZ'); return { pos: new V3(.1, -.16, -.52).multiplyScalar(POW.size).applyEuler(e).add(new V3(P.pos.x, P.pos.y + EYE * POW.size, P.pos.z)), quat: new THREE.Quaternion().setFromEuler(e) }; }
  addEventListener('keyup', e => { if (e.code === 'KeyT' && ripT && !ripT.end) { ripT = null; props.release(0); props.release(1); } });   // you have to keep pulling
  let swingT = -1, drawT = null;
  /* The swing is an arc in one plane: the blade turns about a fixed axis (so its edge leads all the way), from the
     guard (pointing ahead and up) back over the right shoulder, then down through the target to the lower left, and
     back to guard. phi is the blade's angle in that plane; the hands ride a smaller arc round the shoulder. */
  const ARC_U = new V3(1, 1, 0).normalize(), ARC_W = new V3(0, 0, -1), ARC_N = new V3().crossVectors(ARC_U, ARC_W).normalize();
  const D2R = Math.PI / 180, PH = { guard: 62 * D2R, wind: -50 * D2R, end: 150 * D2R };
  function desktopSwordTarget(dt) {
    let a = PH.guard, b = PH.guard, u = 0;
    if (swingT >= 0) {
      swingT += dt;
      if (swingT < .17) { a = PH.guard; b = PH.wind; u = swingT / .17; }
      else if (swingT < .37) { a = PH.wind; b = PH.end; u = (swingT - .17) / .2; }
      else if (swingT < .72) { a = PH.end; b = PH.guard; u = (swingT - .37) / .35; }
      else swingT = -1;
    }
    const e = u * u * (3 - 2 * u), ph = a + (b - a) * e;
    const yc = ARC_U.clone().multiplyScalar(Math.cos(ph)).addScaledVector(ARC_W, Math.sin(ph)).normalize();
    const pc = new V3(.08, -.27, -.22).addScaledVector(yc, .26);
    const z = ARC_N.clone(), x = new V3().crossVectors(yc, z).normalize();
    const qc = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, yc, new V3().crossVectors(x, yc)));
    const camQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ'));
    const camP = new V3(P.pos.x, P.pos.y + EYE * POW.size, P.pos.z);
    const q = camQ.clone().multiply(qc), pos = pc.multiplyScalar(POW.size).applyQuaternion(camQ).add(camP);
    // drawing: the sword travels from the scabbard to the guard over a third of a second instead of snapping there
    if (drawT) {
      drawT.t += dt; const k = Math.min(1, drawT.t / .35), ke = k * k * (3 - 2 * k);
      const lift = Math.sin(Math.PI * k) * .25;
      pos.copy(drawT.p).lerp(pos, ke).add(new V3(0, lift, 0)); q.copy(drawT.q).slerp(q, ke);
      if (k >= 1) drawT = null;
    }
    const hq2 = q.clone().multiply(sword.SWORD2HAND);
    const t = [null, null];
    for (const h of sword.S.hands) t[h.i] = { pos: new V3(0, h.grip, 0).applyQuaternion(q).add(pos), quat: hq2 };
    return t;
  }

  /* ---------- title, buttons, VR session ---------- */
  let started = false;
  function start() { started = true; $('title').classList.add('gone'); $('hud').classList.remove('gone'); }
  const playBtn = $('play'); playBtn.disabled = true; playBtn.textContent = 'LOADING…';
  /* The first big cut used to stop the game for a tenth of a second while the browser got its slicing code and shaders
     ready. So a few cuts are made and drawn once here, behind the loading screen, and then the dummy is put back. */
  function warmUp() {
    try {
      rip.warm(); const pl = (n, y) => { const p = dummy.pieces.find(p => p.name === n); if (!p) return; p.obj.updateMatrixWorld(true); dummy.cut(p.obj, new THREE.Plane().setFromNormalAndCoplanarPoint(new V3(.1, 1, 0).normalize().transformDirection(p.obj.matrixWorld), new V3(0, y, 0).applyMatrix4(p.obj.matrixWorld)), new V3(1, 0, 0), 6); };
      for (const [n, y] of [['torsoL', .02], ['upperR', .14], ['head', .03]]) { pl(n, y); frame(1 / 60); frame(1 / 60); frame(1 / 60); }
      for (const m of ['through', 'split', 'burst']) { dummy.reset(); const p = dummy.pieces.find(p => p.name === 'head'); p.obj.updateMatrixWorld(true); dummy.shoot(p, new V3(0, .03, -.14).applyMatrix4(p.obj.matrixWorld), new V3(0, 0, 1).transformDirection(p.obj.matrixWorld), 1, { big: true, model: m }); for (let i = 0; i < 30; i++) frame(1 / 60); }
      const at = camera.position.clone(), q = camera.quaternion.clone(); camera.position.set(0, 1, -1.4); camera.lookAt(0, .5, .9); renderer.render(scene, camera); camera.position.copy(at); camera.quaternion.copy(q);
    } catch (e) { console.warn('warm-up', e); }
    dummy.reset(); dummy.events.length = 0; rip.clear(); fx.cleanBodies(); fx.ps.clear(); fx.env.clear(); slow = 0;
  }
  if (map.ready && !(DEV && window.__hfNoWarm)) map.ready = map.ready.then(() => new Promise(r => setTimeout(() => { warmUp(); r(); }, 0)));
  (map.ready || Promise.resolve()).then(() => { playBtn.disabled = false; playBtn.textContent = 'PLAY'; if (DEV) window.__hfReady = true; });
  /* One button. In a headset it goes into VR; on a phone it fills the screen, sideways where the phone allows it; on a
     computer it takes the mouse. (VR from a computer: the menu's Controls page.) */
  let canVR = false; if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-vr').then(ok => { canVR = !!ok; menu.redraw(); }).catch(() => {});
  function flat() {
    start(); $('purse').classList.remove('gone'); $('burger').classList.remove('gone'); audio(); arrive();
    if (PHONE) { pad.arm(true); const d = document.documentElement; if (d.requestFullscreen && !document.fullscreenElement) d.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {}); if (innerHeight > innerWidth) { $('turn').classList.remove('gone'); setTimeout(() => $('turn').classList.add('gone'), 4500); } }
    else if (!touching() && el.requestPointerLock) try { const p = el.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  }
  $('play').onclick = async () => { if (started) return; if (HEADSET && navigator.xr) { playBtn.disabled = true; const ok = await enterVR(); playBtn.disabled = false; if (ok) return; } flat(); };
  async function enterVR() {
    let s = null; try {
      s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
      const first = !started; menu.set(false); start(); $('purse').classList.remove('gone'); $('burger').classList.remove('gone');
      // stand where the desktop player stood, facing the same way; gravity settles the body onto the ground
      audio(); if (first) arrive();
      rig.position.set(P.pos.x, P.pos.y - .5, P.pos.z); rig.rotation.set(0, P.yaw, 0);
      camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0);
      await renderer.xr.setSession(s); eyeCal.n = 0; eyeCal.E = 0;
      // Quest: fixed foveated rendering (full detail where you look, less at the rim) — a large GPU saving
      try { const l = s.renderState.baseLayer; if (l && 'fixedFoveation' in l) l.fixedFoveation = 1; } catch (e) {}
      ape.reset(rig); avatar.setHeadVisible(false); setThird(false);
      s.addEventListener('end', () => {
        camera.getWorldPosition(head); P.pos.set(head.x, rig.position.y, head.z);
        rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); camera.aspect = innerWidth / innerHeight; camera.fov = baseFov = wide(); camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
      }); return true;
    } catch (e) { console.warn('VR failed', e); if (s) try { s.end(); } catch (e2) {} return false; }
  }
  addEventListener('resize', () => { if (renderer.xr.isPresenting) return; camera.aspect = innerWidth / innerHeight; camera.fov = baseFov = wide(); camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  $('ver').textContent = 'v' + VERSION;

  // your size in VR: the rig itself grows, about the spot you stand on
  function fitRig(k, vr) {
    const k0 = rig.scale.x; if (k0 === k) return; const off = eyeCal.E - EYE_VR, y = rig.position.y + off * k0; rig.updateMatrixWorld(true); const a = camera.getWorldPosition(new V3()); rig.scale.setScalar(k); rig.updateMatrixWorld(true); const b = camera.getWorldPosition(new V3());
    if (vr) { rig.position.x += a.x - b.x; rig.position.z += a.z - b.z; rig.position.y = y - off * k; rig.updateMatrixWorld(true); ape.reset(rig); }
  }

  // everyone's eyes and mouths but the other players' (party.js does those)
  function faces(dt) {
    avatar.mk.face.update(dt, { talk: voice.mic.talk > 0 ? voice.mic.level : -1 }); if (dummy.mode !== 'gone') dummy.mk.face.update(dt, { dead: party.live || dummy.blood >= 1 || (dummy.mode !== 'stand' && !!realm.life && realm.life.dead), out: dummy.mode !== 'stand' });
  }

  /* ---------- thumbs (pad.js) ---------- */
  const reach = () => { if (realm.level !== 'yard' || party.live || dummy.mode === 'gone') return false; const f = camera.getWorldDirection(padV), e = camera.position; for (const p of dummy.pieces) { const q = p.obj.position, x = q.x - e.x, y = q.y - e.y, z = q.z - e.z, d = Math.hypot(x, y, z); if (d < 1.8 && (x * f.x + y * f.y + z * f.z) / d > .72) return true; } return false; }, padV = new V3(); let near = false, nearT = 0;
  pad = makePad({ el, phone: PHONE, look: (dx, dy) => { const k = (.0026 + .0007 * BANK.S.set.look) * (gunADS > .5 ? .5 * camera.fov / baseFov : 1); P.yaw -= dx * k; P.pitch = THREE.MathUtils.clamp(P.pitch - dy * k, -1.45, 1.45); }, jump: on => { keys.Space = on; if (on) jump(); },
    state: () => { const W = gun.wheel, g = gun.S.where === 'hand', t = performance.now(); if (t - nearT > 120) { nearT = t; near = started && reach(); } return { play: started && !menu.open && !renderer.xr.isPresenting && !party.dead, gun: g, wheel: !!W, out: !!(W && W.want), sword: sword.S.state === 'held', held: !!(props.held[1] || party.grabs[1] || rip.gutHeld(1)), hot: !!realm.hot, near: near || !!(ripT && !ripT.end), fly: POW.fly, belt: g || !!BANK.S.sidearm, third, room: !!party.net.room, voice: voice.live() }; } });
  // a slow phone gets a softer picture rather than a slow one
  let lag = 0, lagN = 0; function ease(dt) { if (!PHONE || !started || document.hidden) return; lag += dt; if (++lagN < 90) return; const m = lag / lagN; lag = lagN = 0; if (m > .0245 && sharp > .8) { sharp = Math.max(.8, sharp * .86); renderer.setPixelRatio(sharp); } }

  /* ---------- loop ---------- */
  let last = performance.now(), scoped = false;
  function frame(dt) {
    const vr = renderer.xr.isPresenting || !!(DEV && window.__hfForceVR);   // (the flag lets the test harness drive the VR path)
    fitRig(vr ? POW.size : 1, vr);
    if (vr) moveVR(dt);
    else {
      moveDesktop(started ? dt : 0);
      swordTargets = sword.S.state === 'held' ? desktopSwordTarget(dt) : [null, null];
      if (rip.gutHeld(1)) { const k = carryAt().pos.sub(gutAt), m = 2.2 * dt; if (k.length() > m) k.setLength(m); rip.gutDrive(1, gutAt.add(k)); }
      if (!ripStep(dt)) props.drive([null, props.held[1] ? carryAt() : null], dt);
      gunIn = gunDesktop(dt);
    }
    // physics: the sword follows its hands, the dummy balances (or falls), then everything steps together
    sword.drive(swordTargets, dt);
    dummy.preStep(dt, vr ? eye : camera.position);
    // (slow motion: the world only, never your own view or hands)
    slow = Math.max(0, slow - dt); const wdt = party.live ? dt : slow > 0 && BANK.S.set.slow ? dt * .4 : POW.slow ? dt * .3 : dt;
    if (dt > 0) phys.step(wdt); if (!vr) punchStep(dt);
    for (const p of dummy.pieces) if (p.soft) p.squeeze = props.held.some(h => h && h.item === p); dummy.postStep(wdt); props.post();
    gun.update(dt, wdt, gunIn);
    // your hands go where the gun is, not where the controllers are
    if (vr) gun.handPoses().forEach((g, i) => { if (g && vrHands[i]) vrHands[i] = gunHand(g, i); });
    { const k = rip.update(dt, wdt); if (k > 0 && vr) ripBuzz(k * .4, 14); }
    // the bell swings when it's struck, its clapper behind it
    if (Math.abs(bellA) + Math.abs(bellV) > .002) { bellV += (-52 * bellA - 1.1 * bellV) * dt; bellA += bellV * dt; bellPost.bell.rotation.x = THREE.MathUtils.clamp(bellA, -.9, .9); clapA += (bellA - clapA) * Math.min(1, dt * 9); bellPost.clapper.rotation.x = -bellPost.bell.rotation.x + clapA * .8; }
    // the player's body
    if (vr) { const g = world.sphereCast(eye, new V3(0, -2.5 * Math.max(1, POW.size), 0), .05); avatar.pose(eye, eyeQ, vrHands, dt, { groundY: g ? g.pos.y - .05 : eye.y - EYE_VR * POW.size }); }
    else {
      const holding = [0, 1].map(i => !!gunIn[i] || sword.S.hands.some(h => h.i === i));
      const camQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ'));
      const body = gait.update(Math.max(dt, 1e-3), P.pos, P.yaw, holding);
      const onSword = sword.handPoses();
      const onGun = gun.handPoses(), hands = body.hands.map((h, i) => { if (onGun[i]) return gunHand(onGun[i], i); const pu = punchHand(i, camQ); if (pu) return pu; if (i === 0 && gunIn[0]) { const q = gunIn[0].quat.clone().multiply(fixQ[0]); return { pos: handOrigin(gunIn[0].pos, q), quat: q, grip: .5, trig: .5 }; } if (props.held[i] && ripT && !ripT.end) { const q = camQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.3, 0, (i ? 1 : -1) * 1.2))); return { pos: props.held[i].hand.pos.clone().sub(props.held[i].slip || ZERO3).add(new V3(i ? .15 : -.13, i ? .02 : .05, .06).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), P.yaw))), quat: q, grip: .5, trig: .5 }; } if (i === 1 && rip.gutHeld(1)) { const k = carryAt(), q = k.quat.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.3, 0, 0))); return { pos: handOrigin(gutAt, q), quat: q, grip: 1, trig: 1 }; } if (i === 1 && props.held[1]) { const k = carryAt(), q = k.quat.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.5, 0, 0))), b = props.held[1].body; return { pos: new V3(b.position.x, b.position.y - .02, b.position.z).add(new V3(.03, -.05, .1).applyQuaternion(k.quat)), quat: q, grip: .35, trig: .35 }; } if (onSword[i]) { const q = onSword[i].quat.clone().multiply(fixQ[i]); return { pos: handOrigin(onSword[i].pos, q), quat: q, grip: 1, trig: 1 }; } return h ? { pos: h.pos, quat: h.quat, grip: .75, trig: .75 } : null; });
      avatar.pose(camera.position, camQ, hands, dt, body);
      if (third) {   // pull the camera back over the shoulder, without going through walls
        const back = new V3(0, .25, 2.2).multiplyScalar(Math.max(.6, POW.size)).applyEuler(new THREE.Euler(P.pitch * .5, P.yaw, 0, 'YXZ'));
        const from = camera.position.clone(), h = world.sphereCast(from, back, .15);
        camera.position.add(h ? back.multiplyScalar(Math.max(0, h.t - .05)) : back);
      }
    }
    { const s = !vr && zoomed && gun.long && gun.kind.zoom && gunADS > .7 && gun.S.where === 'hand'; if (s !== scoped) { scoped = s; $('scope').classList.toggle('gone', !s); avatar.root.visible = !s; } if (s) gun.obj.visible = false; }   // (the eye at the scope sees only through it)
    sword.update(dt, avatar.torsoPos, avatar.torsoQuat, dummy); wardrobe.update(dt); court.update(dt); GUARD.update(); voice.update(dt); micSign(); if (!vr && party.grabs[1]) party.carry(1, carryAt().pos, dt); party.update(dt, vr ? vrFree : null);
    { const v = !party.dead; if (sword.scab.visible !== v || !v) { sword.scab.visible = sword.obj.visible = wardrobe.root.visible = v; if (!v) gun.obj.visible = false; } }   // (dead: nothing of yours is left standing)
    faces(dt); menuOn = menu.update(dt, vr ? handVR[1] : null); realm.update(dt, vr ? eye : camera.position, vr ? handVR.map((h, i) => h && !(i && menuOn) ? h : null) : null, menu.open && !vr);
    // the bell: a hand or the blade touching it stands the dummy up again
    const near = p => p && p.distanceTo(BELL) < .13;
    if ((vr && vrHands.some(h => h && near(h.pos))) || sword.S.blade.some(near)) ring();
    // hits on the dummy: a thump, and a buzz in the hands holding the sword
    for (const ev of dummy.events.splice(0)) {
      realm.note(ev); if (ev.wound || ev.shot || ev.stab || ev.speed > .8) dummy.mk.face.wince();
      const buzzAll = (a, ms) => { if (vr) sword.S.hands.forEach(h => buzz(bySide(h.i ? 'right' : 'left'), a, ms)); };
      if (ev.fork) fx.emit({ type: 'fork', fork: ev.fork });
      else if (ev.redress) fx.emit({ type: 'redress', obj: ev.obj });
      else if (ev.cut) { fx.emit(Object.assign({ type: 'cut' }, ev)); cutFX(); buzzAll(1, 80); sliceFX(ev); }
      else if (ev.spill) fx.emit(Object.assign({ type: 'spill' }, ev));
      else if (ev.wound) { fx.emit(Object.assign({ type: 'wound' }, ev)); if (ev.kind === 'slash') { cutFX(.55); buzzAll(.8, 50); } else buzzAll(.25, 20); }
      else if (ev.headshot) fx.emit(Object.assign({ type: 'headshot' }, ev));
      else if (ev.shot) fx.emit(Object.assign({ type: 'shot' }, ev));
      else if (ev.stab) { fx.emit(Object.assign({ type: 'stab' }, ev)); cutFX(.7); buzzAll(1, 90); }
      else if (ev.unstab) { fx.emit(Object.assign({ type: 'unstab' }, ev)); buzzAll(.6, 60); }
      else if (ev.speed > .8) { contactFX({ mat: 'cloth', speed: ev.speed }, null); if (vr) sword.S.hands.forEach(h => buzz(bySide(h.i ? 'right' : 'left'), Math.min(1, ev.speed / 4), 30)); }
    }
    fx.update(wdt, vr ? eye : camera.position);
    if (map.update) map.update(dt);
  }
  // a pistol shot: the crack, the body of it, a thump in the chest, and the yard's walls answering
  let shotBuf = null;
  function shotFX(rate, vol) {
    const a = actx; if (!a) return; const sr = a.sampleRate; if (!shotBuf) { const n = (sr * 1.1) | 0; shotBuf = a.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) { const d = shotBuf.getChannelData(c); let lp = 0, l2 = 0; for (let i = 0; i < n; i++) { const t = i / sr, w = Math.random() * 2 - 1; lp += (w - lp) * .34; l2 += (w - l2) * .07; let v = w * Math.exp(-t * 210) * 1.1 + lp * Math.exp(-t * 46) * 1.5 + l2 * Math.exp(-t * 9) * .95; for (const [d0, g] of [[.043, .4], [.078, .3], [.127, .22], [.19, .13]]) if (t > d0 + c * .004) v += l2 * g * Math.exp(-(t - d0) * 16) * 2; d[i] = Math.tanh(v * 1.5); } } }
    const s = a.createBufferSource(), v = a.createGain(); s.buffer = shotBuf; s.playbackRate.value = (.95 + Math.random() * .1) * (rate || 1); v.gain.value = .85 * (vol || 1); s.connect(v).connect(a.out); s.start(); thudFX(1.4);
  }
  // steel on steel: a click with a couple of hard, quickly damped tones in it
  function metalFX(vol, f, len, delay) {
    const a = actx; if (!a) return; const t = a.currentTime + (delay || 0), n = (a.sampleRate * len) | 0, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0), k = rndSnd(); for (let i = 0; i < n; i++) { const u = i / a.sampleRate; d[i] = ((Math.random() * 2 - 1) * Math.exp(-u * 420) + .45 * Math.sin(u * f * 6.283 * k) * Math.exp(-u * 95) + .3 * Math.sin(u * f * 2.71 * 6.283 * k) * Math.exp(-u * 150)); }
    const s = a.createBufferSource(), v = a.createGain(); s.buffer = buf; v.gain.value = .55 * vol; s.connect(v).connect(a.out); s.start(t);
  }
  // brass on stone
  function tinkFX(vol, f) { const a = actx; if (!a || vol < .02) return; const t = a.currentTime; for (const [m, g] of [[1, 1], [1.52, .6], [2.31, .35]]) { const o = a.createOscillator(), v = a.createGain(); o.frequency.value = f * m * (.93 + Math.random() * .14); v.gain.setValueAtTime(.16 * vol * g, t); v.gain.exponentialRampToValueAtTime(.0002, t + .09 + .05 * g); o.connect(v).connect(a.out); o.start(t); o.stop(t + .16); } }
  // wet sounds: a burst of noise through a low band, broken up into slaps
  function wetFX(vol, freq, len) {
    const a = actx; if (!a) return; const n = Math.max(64, (a.sampleRate * len) | 0), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0); let g = 1;
    for (let i = 0; i < n; i++) { if (i % 260 === 0) g = Math.pow(Math.random(), 1.6) * 1.4; d[i] = (Math.random() * 2 - 1) * g * Math.pow(1 - i / n, 1.3); }
    const s = a.createBufferSource(), f = a.createBiquadFilter(), v = a.createGain(); s.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq * rndSnd(); f.Q.value = 4; v.gain.value = .5 * vol; s.connect(f).connect(v).connect(a.out); s.start();
  }
  // bone: a handful of hard little cracks, close together
  function crunchFX(vol, n) {
    const a = actx; if (!a) return; const L = (a.sampleRate * .16) | 0, buf = a.createBuffer(1, L, a.sampleRate), d = buf.getChannelData(0);
    for (let k = 0; k < n; k++) { const at = (Math.pow(k / Math.max(1, n), .8) * .11 + Math.random() * .012) * a.sampleRate | 0, amp = .4 + Math.random() * .6, dk = 1 / (a.sampleRate * (.0012 + Math.random() * .004)); for (let i = 0; at + i < L && i < 900; i++) d[at + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i * dk); }
    const s = a.createBufferSource(), f = a.createBiquadFilter(), v = a.createGain(); s.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1500 * rndSnd(); f.Q.value = .7; v.gain.value = 1.1 * vol; s.connect(f).connect(v).connect(a.out); s.start();
  }
  // weight behind it: a short low thump
  function thudFX(vol) { const a = actx; if (!a) return; const o = a.createOscillator(), v = a.createGain(), t = a.currentTime; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(38, t + .16); v.gain.setValueAtTime(.55 * vol, t); v.gain.exponentialRampToValueAtTime(.001, t + .24); o.connect(v).connect(a.out); o.start(t); o.stop(t + .26); }
  const rndSnd = () => .8 + Math.random() * .45;
  function cutFX(vol) {
    const a = actx; if (!a) return; vol = vol || 1;
    const n = a.sampleRate * .25, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(2400, a.currentTime); f.frequency.exponentialRampToValueAtTime(500, a.currentTime + .2); f.Q.value = 1.4;
    const g = a.createGain(); g.gain.value = .7 * vol; src.connect(f).connect(g).connect(a.out); src.start();
  }
  if (!TEST) renderer.setAnimationLoop(now => {
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now;   // (the first frame's clock can run behind the loading)
    ease(dt); const P0 = DEV && window.__prof ? performance.now() : 0;
    frame(dt);
    if (P0) { const P1 = performance.now(); renderer.render(scene, camera); window.__prof.push([P1 - P0, performance.now() - P1, renderer.info.render.calls, renderer.info.render.triangles]); }
    else renderer.render(scene, camera);
  });

  // test hooks
  if (DEV) window.__hf = { get pad() { return pad; }, get keys2() { return keys; }, gun, gunToggle, set gunTrig(v) { gunTrig = v; }, set gunAds(v) { gunAds = v; }, get gunJob() { return gunJob; }, props, rip, ripStart, bellPost, handBodies, bodyBody,
    VERSION, fx, scene, camera, renderer, world, map, P, rig, keys, frame, start, ctrl, moveVR, ape, avatar, phys, sword, dummy, gait, ring, swing: () => { swingT = 0; }, get swordTargets() { return swordTargets; }, voice, get actx() { return actx; }, audio, setThird, party, push, court, market, realm, menu, wardrobe, handVR: () => handVR, setting,
    render: () => renderer.render(scene, camera),
    advance: s => { for (let t = 0; t < s; t += 1 / 60) frame(1 / 60); },
    look: (x, y, z, yaw, pitch, fov) => { P.pos.set(x, y, z); P.yaw = yaw; P.pitch = pitch || 0; P.vy = 0; if (fov) { baseFov = fov; camera.fov = fov; camera.updateProjectionMatrix(); } frame(0); },
  };
})();
