/* HALF FORCE — boot: renderer, light, the yard, and a player who can walk it on desktop, phone or in VR. */
(function () {
  const VERSION = '0.14.0';
  const TEST = location.search.includes('test');
  const $ = id => document.getElementById(id);
  const V3 = THREE.Vector3;

  /* ---------- renderer, scene, light ---------- */
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xc4d2df, 70, 520);
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, .05, 1200);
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
  addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'Space' && started) e.preventDefault(); });
  addEventListener('keyup', e => { keys[e.code] = false; });
  const el = renderer.domElement;
  el.addEventListener('click', () => { if (started && !renderer.xr.isPresenting && !touchMode && el.requestPointerLock) el.requestPointerLock(); });
  addEventListener('mousemove', e => {
    if (document.pointerLockElement !== el) return;
    P.yaw -= e.movementX * .0022; P.pitch = THREE.MathUtils.clamp(P.pitch - e.movementY * .0022, -1.45, 1.45);
  });

  // phone: left half is a move stick, right half drags the view, a quick tap on the right jumps
  let touchMode = false; const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 }, look = { id: null, x: 0, y: 0, t: 0 };
  el.addEventListener('touchstart', e => {
    touchMode = true;
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth / 2 && stick.id === null) Object.assign(stick, { id: t.identifier, x0: t.clientX, y0: t.clientY, x: 0, y: 0 });
      else if (look.id === null) Object.assign(look, { id: t.identifier, x: t.clientX, y: t.clientY, t: performance.now(), moved: 0 });
    }
    e.preventDefault();
  }, { passive: false });
  el.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stick.id) { stick.x = THREE.MathUtils.clamp((t.clientX - stick.x0) / 60, -1, 1); stick.y = THREE.MathUtils.clamp((t.clientY - stick.y0) / 60, -1, 1); }
      if (t.identifier === look.id) { const dx = t.clientX - look.x, dy = t.clientY - look.y; look.moved += Math.abs(dx) + Math.abs(dy); P.yaw -= dx * .005; P.pitch = THREE.MathUtils.clamp(P.pitch - dy * .005, -1.45, 1.45); look.x = t.clientX; look.y = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  el.addEventListener('touchend', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stick.id) { stick.id = null; stick.x = stick.y = 0; }
      if (t.identifier === look.id) { if (look.moved < 12 && performance.now() - look.t < 250) jump(); look.id = null; }
    }
  });
  function jump() { if (P.onGround) { P.vy = 4.2; P.onGround = false; } }

  function moveDesktop(dt) {
    let f = 0, s = 0;
    if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
    if (keys.KeyD || keys.ArrowRight) s += 1; if (keys.KeyA || keys.ArrowLeft) s -= 1;
    f -= stick.y; s += stick.x;
    if (keys.Space) jump();
    const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
    const sp = (keys.ShiftLeft || keys.ShiftRight || Math.hypot(stick.x, stick.y) > .95) ? RUN : WALK;
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
    P.pos.x += (fx * f + rx * s) * sp * dt; P.pos.z += (fz * f + rz * s) * sp * dt;
    physics(P.pos, dt);
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    camera.position.set(P.pos.x, P.pos.y + EYE, P.pos.z);
    camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
  }
  // gravity, steps, walls for a feet position (in place)
  function physics(p, dt) {
    world.collide(p, R, H);
    if (dt > 0) { const c = new V3(p.x, p.y + .42, p.z), v = c.clone().sub(lastBody).divideScalar(dt); if (lastBody.y < -40 || v.length() > 9) v.set(0, 0, 0); if (dummy.press('body', c, .17, v, dt, 4)) { p.x = c.x; p.z = c.z; } lastBody.set(p.x, p.y + .42, p.z); setHandBody(bodyBody, lastBody, dt); }
    const g = settle(p);
    if (p.y > g.y + .02 || P.vy > 0) { P.vy -= G * dt; p.y += P.vy * dt; if (p.y <= g.y) { p.y = g.y; P.vy = 0; P.onGround = true; } else P.onGround = false; }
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
  addEventListener('keydown', e => { if (e.code === 'KeyV' && started) { third = !third; camera.layers[third ? 'enable' : 'disable'](avatar.HEAD_LAYER); } });

  /* ---------- VR: Gorilla Tag movement. No sticks: push, pull and swing on the world with your hands ---------- */
  const ctrl = [0, 1].map(i => {
    const grip = renderer.xr.getControllerGrip(i); rig.add(grip);
    const c = { grip, side: null, gp: null };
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
  const handOrigin = (gripPos, handQ) => gripPos.clone().sub(GRIP_IN_HAND.clone().applyQuaternion(handQ));
  let snapReady = true;
  const SPAWN = new V3(0, 0, -2.2);
  function moveVR(dt) {
    const L = bySide('left'), Rr = bySide('right');
    // snap turn on the right stick (about the head, so you don't swing round)
    const turn = Rr && Rr.gp.axes.length >= 4 ? Rr.gp.axes[2] : 0;
    if (Math.abs(turn) > .7 && snapReady) {
      snapReady = false; camera.getWorldPosition(head);
      const a = -Math.sign(turn) * Math.PI / 6;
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
      if (down && !was && !holds) { if (sword.tryGrab(i, palms[i])) buzz(c, .5, 50); else { const q = new THREE.Quaternion(); c.grip.getWorldQuaternion(q); if (props.grab(i, { pos: palms[i], quat: q })) buzz(c, .35, 40); } }
      if (!down && props.held[i]) props.release(i);
      if (!down && was && holds) sword.release(i, avatar.torsoPos, avatar.torsoQuat);
      // reset the dummy with X (left controller)
      if (i === 0 && c.gp.buttons[4] && c.gp.buttons[4].pressed && !xWas) { dummy.reset(); rip.clear(); }
      if (i === 0) xWas = !!(c.gp.buttons[4] && c.gp.buttons[4].pressed);
      // Y (left controller): look under the dummy's clothes
      if (i === 0) { const y = !!(c.gp.buttons[5] && c.gp.buttons[5].pressed); if (y && !yWas) { dummy.setView(dummy.view + 1); buzz(c, .3, 30); } yWas = y; }
    });
    const carrying = [0, 1].map(i => !!props.held[i]), holding = [0, 1].map(i => carrying[i] || sword.S.hands.some(h => h.i === i));
    /* your height: the game maps your real standing eye height (learned as you play) to EYE_VR above the ground, so
       the ground is a slight bend away (as in Gorilla Tag) whether you're tall, short or sitting; crouch and your view
       goes down with you */
    const hy = camera.position.y;
    if (eyeCal.n < 45) { eyeCal.n++; if (hy > .3) eyeCal.E = Math.max(eyeCal.E, hy); }
    else if (hy > eyeCal.E) eyeCal.E += (hy - eyeCal.E) * Math.min(1, dt * 1.5);
    else if (hy > eyeCal.E * .85) eyeCal.E -= (eyeCal.E - hy) * dt / 90;          // drifts down slowly if you've stopped standing as tall (not while crouching)
    eyeCal.E = THREE.MathUtils.clamp(eyeCal.E, .7, 2.2);
    const events = ape.update(dt, rig, out => { rig.updateMatrixWorld(true); return camera.getWorldPosition(out); }, palms.map((p, i) => holding[i] ? null : p), eyeCal.E - EYE_VR);
    rig.updateMatrixWorld(true);
    for (const ev of events) { contactFX(ev, [L, Rr][ev.hand]); fx.emit({ type: 'plant', pos: ev.pos, n: ev.n, mat: ev.mat, speed: ev.speed, hand: avatar.P[ev.hand ? 'handR' : 'handL'] }); }
    // fell off the world? back to the yard
    camera.getWorldPosition(head);
    if (head.y < -25 || Math.hypot(head.x, head.z) > 140) { rig.position.add(SPAWN.clone().sub(head).setY(1.2 - (head.y - rig.position.y))); ape.reset(rig); }
    // what the sword should follow: each holding hand's palm and controller orientation
    // (the sword's grip follows the controller's grip origin: the handle sits in your fist where the real one is)
    swordTargets = C2.map((c, i) => { if (!c || !holding[i] || carrying[i]) return null; const q = new THREE.Quaternion(); c.grip.getWorldQuaternion(q); return { pos: c.grip.getWorldPosition(new V3()), quat: q }; });
    props.drive(C2.map((c, i) => { if (!c || !carrying[i]) return null; const q = new THREE.Quaternion(); c.grip.getWorldQuaternion(q); return { pos: PALM.clone().applyMatrix4(c.grip.matrixWorld), quat: q }; }), dt);
    // your hands in the physics: they knock loose things about, and the standing dummy stops them and is pushed
    const free = C2.map((c, i) => c && !holding[i] ? ape.handPos(i).clone() : null);
    free.forEach((p, i) => {
      if (p) { const b = handBodies[i].position, v = b.y > -40 && dt > 0 ? new V3(p.x - lastHand[i].x, p.y - lastHand[i].y, p.z - lastHand[i].z).divideScalar(dt) : new V3(); lastHand[i].copy(p); if (v.length() > 12) v.setLength(12); const k = dummy.press('hand' + i, p, .05, v, dt); if (k) buzz(C2[i], k.hit ? Math.min(1, .3 + k.speed / 5) : Math.min(.35, k.pen * 3), k.hit ? 45 : 12); }
      setHandBody(handBodies[i], p, dt);
    });
    { const t = avatar.torsoPos, v = lastBody.y > -40 && dt > 0 ? t.clone().sub(lastBody).divideScalar(dt) : new V3(); lastBody.copy(t); if (v.length() > 6) v.setLength(6); dummy.press('body', t.clone(), .15, v, dt, 5); setHandBody(bodyBody, t, dt); }
    // pose the body: the head is the headset; free hands are where the locomotion put them, sword hands on the grip
    camera.getWorldQuaternion(hq);
    const onSword = sword.handPoses();
    vrHands = C2.map((c, i) => {
      if (!c) return null;
      const gv = c.gp.buttons[1] ? c.gp.buttons[1].value : 0, tv = c.gp.buttons[0] ? c.gp.buttons[0].value : 0;
      if (onSword[i]) { const q = onSword[i].quat.clone().multiply(fixQ[i]); return { pos: handOrigin(onSword[i].pos, q), quat: q, grip: 1, trig: 1 }; }
      const gq = new THREE.Quaternion(); c.grip.getWorldQuaternion(gq); const q = gq.clone().multiply(fixQ[i]);
      // the locomotion keeps the palm point out of walls; the grip origin is that point less the palm offset
      const gp = (free[i] || PALM.clone().applyMatrix4(c.grip.matrixWorld).sub(props.held[i] && props.held[i].slip || ZERO3)).clone().sub(PALM.clone().applyQuaternion(gq));
      return { pos: handOrigin(gp, q), quat: q, grip: gv, trig: tv };
    });
    eye.copy(head); eyeQ.copy(hq);
  }
  const ZERO3 = new V3(), lastHand = [new V3(), new V3()], lastBody = new V3(0, -50, 0);
  let gripWas = [false, false], xWas = false, yWas = false, swordTargets = [null, null], vrHands = [null, null];
  const eye = new V3(), eyeQ = new THREE.Quaternion();
  const buzz = (c, v, ms) => { if (c && c.gp && c.gp.hapticActuators && c.gp.hapticActuators[0]) try { c.gp.hapticActuators[0].pulse(v, ms); } catch (e) {} };
  // a hand landing on something: a thud that sounds like the surface, and a buzz in that controller
  let actx = null;
  function audio() { if (!actx) try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} if (actx && actx.state === 'suspended') actx.resume(); return actx; }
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
    src.connect(bp).connect(g).connect(a.destination); src.start();
  }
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
  const phys = makePhys(world);                // built after every solid exists, mirror included
  const sword = makeSword(scene, renderer, phys);
  const DUMMY_AT = new V3(0, 0, .9);
  const dummy = makeDummy(scene, renderer, phys, { pos: DUMMY_AT, yaw: 0 });
  const gait = makeGait(world);
  const props = makeProps(scene, phys, dummy, map.MAT);
  const rip = makeRip(scene, phys, dummy, props, ev => {   // pulling the head off
    fx.emit(Object.assign({ type: 'rip' }, ev, { kind: ev.kind }));
    const k = ev.size || 1;
    if (ev.kind === 'tear') { crunchFX(1.1 * k, Math.round(9 * k)); wetFX(1.1 * k, 480, .55); wetFX(.8 * k, 1300, .3); thudFX(k); ripBuzz(1, 160 * k); jolt(1.3 * k); slow = .45 * k; }
    else if (ev.kind === 'joint') { crunchFX(1.4, 2); thudFX(1); wetFX(.7, 520, .2); ripBuzz(1, 70); jolt(1); }                 // the ball leaves the socket
    else if (ev.kind === 'pop') { crunchFX(.9 * k, /^(body|waist)/.test(ev.join) ? 7 : 5); wetFX(.45 * k, 380, .16); if (/^(body|waist)/.test(ev.join)) thudFX(.4); ripBuzz(.9, 35); jolt(.7); }
    else if (ev.kind === 'snap') { if (ev.what === 'tendon') { crunchFX(.9, 1); thudFX(.35); ripBuzz(.8, 25); } else if (ev.what === 'pipe') { wetFX(.9, 900, .12); thudFX(.5); ripBuzz(.7, 40); } else if (ev.what === 'gut') { wetFX(1.1, 300, .3); wetFX(.6, 1100, .12); ripBuzz(.7, 50); } else wetFX(ev.what === 'vessel' ? .5 : .55, ev.what === 'vessel' ? 1500 : 620, .1); }
    else if (ev.kind === 'out') { crunchFX(1.1 * k, 7); wetFX(1.2 * k, 330, .5); wetFX(.8, 1000, .35); thudFX(1.1 * k); ripBuzz(1, 200 * k); jolt(k); slow = Math.max(slow, .5 * k); }
  });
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
  // procedural effects: impacts, droplets, marks on the yard, the bodies and the sword (js/fx/)
  const fx = makeFX({ scene, renderer, world, phys, dummy, sword, avatar, gait, desktop: () => !(renderer.xr.isPresenting || window.__hfForceVR) });
  renderer.xr.addEventListener('sessionstart', () => fx.setQuality('vr'));
  renderer.xr.addEventListener('sessionend', () => fx.setQuality('desktop'));
  function setHandBody(b, p, dt) {
    if (!p) { b.position.set(0, -50, 0); b.velocity.set(0, 0, 0); return; }
    if (dt > 0 && b.position.y > -40) b.velocity.set((p.x - b.position.x) / dt, (p.y - b.position.y) / dt, (p.z - b.position.z) / dt); else b.velocity.set(0, 0, 0);
    if (b.velocity.norm() > 12) b.velocity.scale(12 / b.velocity.norm(), b.velocity);   // (a snap turn is not a punch)
    b.position.set(p.x, p.y, p.z);
  }
  let bellT = 0;
  function ring() { if (performance.now() - bellT < 1200) return; bellT = performance.now(); dummy.reset(); props.reset(); rip.clear(); fx.cleanBodies(); chime(); bellV += 9; }
  function chime() { const a = actx; if (!a) return; for (const f of [880, 1320, 1760]) { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.12, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + 1.4); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 1.5); } }
  // desktop sword: F draws and sheathes, left click swings (a procedural cut: wind up, strike, recover)
  addEventListener('keydown', e => {
    if (!started) return;
    if (e.code === 'KeyT' && !e.repeat) ripStart();
    if (e.code === 'KeyG') { if (ripT && !ripT.end) return; ripT = null; }
    if (e.code === 'KeyG' && sword.S.state !== 'held') { if (props.held[1]) { const f = new V3(0, .12, -1).normalize().applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')); props.release(1, f.multiplyScalar(Math.min(7.5, 26 / (props.held[1].body.mass + 2)))); } else { const d = new V3(0, 0, -1).applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')); for (const r of [.5, .8, 1.1, 1.4]) if (props.grab(1, Object.assign(carryAt(), { pos: camera.position.clone().addScaledVector(d, r) }), .28, true)) break; } }
    if (e.code === 'KeyF') { ripT = null; props.release(0); props.release(1); const was = sword.S.state; sword.desktopToggle(avatar.torsoPos, avatar.torsoQuat); if (sword.S.state === 'held' && was !== 'held') drawT = { t: 0, p: sword.S.pos.clone(), q: sword.S.quat.clone() }; }
    if (e.code === 'KeyR') ring();
    if (e.code === 'KeyN') dummy.setView(dummy.view + 1);   // clothed, muscles, skeleton and organs, skeleton
    if (e.code === 'KeyE') { const f = new V3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); const p = camera.position.clone().addScaledVector(f, .7); if (p.distanceTo(DUMMY_AT.clone().setY(.5)) < 1.2) dummy.shove(p, f.multiplyScalar(40)); }
  });
  el.addEventListener('mousedown', e => { if (started && e.button === 0 && sword.S.state === 'held') swingT = 0; });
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
  function carryAt() { const e = new THREE.Euler(P.pitch * .7, P.yaw, 0, 'YXZ'); return { pos: new V3(.1, -.16, -.52).applyEuler(e).add(new V3(P.pos.x, P.pos.y + EYE, P.pos.z)), quat: new THREE.Quaternion().setFromEuler(e) }; }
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
    const camP = new V3(P.pos.x, P.pos.y + EYE, P.pos.z);
    const q = camQ.clone().multiply(qc), pos = pc.applyQuaternion(camQ).add(camP);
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
  (map.ready || Promise.resolve()).then(() => { playBtn.disabled = false; playBtn.textContent = 'TRAINING'; window.__hfReady = true; });
  $('play').onclick = () => { start(); audio(); if (!('ontouchstart' in window) && el.requestPointerLock) el.requestPointerLock(); };
  const vrBtn = $('vr');
  if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-vr').then(ok => { if (ok) vrBtn.classList.remove('gone'); }).catch(() => {});
  vrBtn.onclick = async () => {
    try {
      const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
      start();
      // stand where the desktop player stood, facing the same way; gravity settles the body onto the ground
      audio();
      rig.position.set(P.pos.x, P.pos.y - .5, P.pos.z); rig.rotation.set(0, P.yaw, 0);
      camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0);
      await renderer.xr.setSession(s); eyeCal.n = 0; eyeCal.E = 0;
      // Quest: fixed foveated rendering (full detail where you look, less at the rim) — a large GPU saving
      try { const l = s.renderState.baseLayer; if (l && 'fixedFoveation' in l) l.fixedFoveation = 1; } catch (e) {}
      ape.reset(rig); avatar.setHeadVisible(false); camera.layers.disable(avatar.HEAD_LAYER);
      s.addEventListener('end', () => {
        camera.getWorldPosition(head); P.pos.set(head.x, rig.position.y, head.z);
        rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
      });
    } catch (e) { console.warn('VR failed', e); }
  };
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  $('ver').textContent = 'v' + VERSION;

  /* ---------- loop ---------- */
  let last = performance.now();
  function frame(dt) {
    const vr = renderer.xr.isPresenting || !!window.__hfForceVR;   // (the flag lets the test harness drive the VR path)
    if (vr) moveVR(dt);
    else {
      moveDesktop(started ? dt : 0);
      swordTargets = sword.S.state === 'held' ? desktopSwordTarget(dt) : [null, null];
      if (!ripStep(dt)) props.drive([null, props.held[1] ? carryAt() : null], dt);
    }
    // physics: the sword follows its hands, the dummy balances (or falls), then everything steps together
    sword.drive(swordTargets, dt);
    dummy.preStep(dt, vr ? eye : camera.position);
    // (slow motion: the world only, never your own view or hands)
    slow = Math.max(0, slow - dt); const wdt = slow > 0 ? dt * .4 : dt;
    if (dt > 0) phys.step(wdt);
    dummy.postStep(); props.post();
    { const k = rip.update(dt, wdt); if (k > 0 && vr) ripBuzz(k * .4, 14); }
    // the bell swings when it's struck, its clapper behind it
    if (Math.abs(bellA) + Math.abs(bellV) > .002) { bellV += (-52 * bellA - 1.1 * bellV) * dt; bellA += bellV * dt; bellPost.bell.rotation.x = THREE.MathUtils.clamp(bellA, -.9, .9); clapA += (bellA - clapA) * Math.min(1, dt * 9); bellPost.clapper.rotation.x = -bellPost.bell.rotation.x + clapA * .8; }
    // the player's body
    if (vr) { const g = world.sphereCast(eye, new V3(0, -2.5, 0), .05); avatar.pose(eye, eyeQ, vrHands, dt, { groundY: g ? g.pos.y - .05 : eye.y - EYE_VR }); }
    else {
      const holding = [0, 1].map(i => sword.S.hands.some(h => h.i === i));
      const camQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ'));
      const body = gait.update(Math.max(dt, 1e-3), P.pos, P.yaw, holding);
      const onSword = sword.handPoses();
      const hands = body.hands.map((h, i) => { if (props.held[i] && ripT && !ripT.end) { const q = camQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.3, 0, (i ? 1 : -1) * 1.2))); return { pos: props.held[i].hand.pos.clone().sub(props.held[i].slip || ZERO3).add(new V3(i ? .15 : -.13, i ? .02 : .05, .06).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), P.yaw))), quat: q, grip: .5, trig: .5 }; } if (i === 1 && props.held[1]) { const k = carryAt(), q = k.quat.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.5, 0, 0))), b = props.held[1].body; return { pos: new V3(b.position.x, b.position.y - .02, b.position.z).add(new V3(.03, -.05, .1).applyQuaternion(k.quat)), quat: q, grip: .35, trig: .35 }; } if (onSword[i]) { const q = onSword[i].quat.clone().multiply(fixQ[i]); return { pos: handOrigin(onSword[i].pos, q), quat: q, grip: 1, trig: 1 }; } return h ? { pos: h.pos, quat: h.quat, grip: .75, trig: .75 } : null; });
      avatar.pose(camera.position, camQ, hands, dt, body);
      if (third) {   // pull the camera back over the shoulder, without going through walls
        const back = new V3(0, .25, 2.2).applyEuler(new THREE.Euler(P.pitch * .5, P.yaw, 0, 'YXZ'));
        const from = camera.position.clone(), h = world.sphereCast(from, back, .15);
        camera.position.add(h ? back.multiplyScalar(Math.max(0, h.t - .05)) : back);
      }
    }
    sword.update(dt, avatar.torsoPos, avatar.torsoQuat, dummy);
    // the bell: a hand or the blade touching it stands the dummy up again
    const near = p => p && p.distanceTo(BELL) < .13;
    if ((vr && vrHands.some(h => h && near(h.pos))) || sword.S.blade.some(near)) ring();
    // hits on the dummy: a thump, and a buzz in the hands holding the sword
    for (const ev of dummy.events.splice(0)) {
      const buzzAll = (a, ms) => { if (vr) sword.S.hands.forEach(h => buzz(bySide(h.i ? 'right' : 'left'), a, ms)); };
      if (ev.fork) fx.emit({ type: 'fork', fork: ev.fork });
      else if (ev.redress) fx.emit({ type: 'redress', obj: ev.obj });
      else if (ev.cut) { fx.emit(Object.assign({ type: 'cut' }, ev)); cutFX(); buzzAll(1, 80); }
      else if (ev.spill) fx.emit(Object.assign({ type: 'spill' }, ev));
      else if (ev.wound) { fx.emit(Object.assign({ type: 'wound' }, ev)); if (ev.kind === 'slash') { cutFX(.55); buzzAll(.8, 50); } else buzzAll(.25, 20); }
      else if (ev.stab) { fx.emit(Object.assign({ type: 'stab' }, ev)); cutFX(.7); buzzAll(1, 90); }
      else if (ev.unstab) { fx.emit(Object.assign({ type: 'unstab' }, ev)); buzzAll(.6, 60); }
      else if (ev.speed > .8) { contactFX({ mat: 'cloth', speed: ev.speed }, null); if (vr) sword.S.hands.forEach(h => buzz(bySide(h.i ? 'right' : 'left'), Math.min(1, ev.speed / 4), 30)); }
    }
    fx.update(wdt, vr ? eye : camera.position);
    if (map.update) map.update(dt);
  }
  // wet sounds: a burst of noise through a low band, broken up into slaps
  function wetFX(vol, freq, len) {
    const a = actx; if (!a) return; const n = Math.max(64, (a.sampleRate * len) | 0), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0); let g = 1;
    for (let i = 0; i < n; i++) { if (i % 260 === 0) g = Math.pow(Math.random(), 1.6) * 1.4; d[i] = (Math.random() * 2 - 1) * g * Math.pow(1 - i / n, 1.3); }
    const s = a.createBufferSource(), f = a.createBiquadFilter(), v = a.createGain(); s.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq * rndSnd(); f.Q.value = 4; v.gain.value = .5 * vol; s.connect(f).connect(v).connect(a.destination); s.start();
  }
  // bone: a handful of hard little cracks, close together
  function crunchFX(vol, n) {
    const a = actx; if (!a) return; const L = (a.sampleRate * .16) | 0, buf = a.createBuffer(1, L, a.sampleRate), d = buf.getChannelData(0);
    for (let k = 0; k < n; k++) { const at = (Math.pow(k / Math.max(1, n), .8) * .11 + Math.random() * .012) * a.sampleRate | 0, amp = .4 + Math.random() * .6, dk = 1 / (a.sampleRate * (.0012 + Math.random() * .004)); for (let i = 0; at + i < L && i < 900; i++) d[at + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i * dk); }
    const s = a.createBufferSource(), f = a.createBiquadFilter(), v = a.createGain(); s.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1500 * rndSnd(); f.Q.value = .7; v.gain.value = 1.1 * vol; s.connect(f).connect(v).connect(a.destination); s.start();
  }
  // weight behind it: a short low thump
  function thudFX(vol) { const a = actx; if (!a) return; const o = a.createOscillator(), v = a.createGain(), t = a.currentTime; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(38, t + .16); v.gain.setValueAtTime(.55 * vol, t); v.gain.exponentialRampToValueAtTime(.001, t + .24); o.connect(v).connect(a.destination); o.start(t); o.stop(t + .26); }
  const rndSnd = () => .8 + Math.random() * .45;
  function cutFX(vol) {
    const a = actx; if (!a) return; vol = vol || 1;
    const n = a.sampleRate * .25, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(2400, a.currentTime); f.frequency.exponentialRampToValueAtTime(500, a.currentTime + .2); f.Q.value = 1.4;
    const g = a.createGain(); g.gain.value = .7 * vol; src.connect(f).connect(g).connect(a.destination); src.start();
  }
  if (!TEST) renderer.setAnimationLoop(now => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const P0 = window.__prof ? performance.now() : 0;
    frame(dt);
    if (P0) { const P1 = performance.now(); renderer.render(scene, camera); window.__prof.push([P1 - P0, performance.now() - P1, renderer.info.render.calls, renderer.info.render.triangles]); }
    else renderer.render(scene, camera);
  });

  // test hooks
  window.__hf = { props, rip, ripStart, bellPost, handBodies, bodyBody,
    VERSION, fx, scene, camera, renderer, world, map, P, rig, keys, frame, start, ctrl, moveVR, ape, avatar, phys, sword, dummy, gait, ring, swing: () => { swingT = 0; }, get swordTargets() { return swordTargets; }, setThird: v => { third = v; camera.layers[v ? 'enable' : 'disable'](avatar.HEAD_LAYER); },
    render: () => renderer.render(scene, camera),
    advance: s => { for (let t = 0; t < s; t += 1 / 60) frame(1 / 60); },
    look: (x, y, z, yaw, pitch, fov) => { P.pos.set(x, y, z); P.yaw = yaw; P.pitch = pitch || 0; P.vy = 0; if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); } frame(0); },
  };
})();
