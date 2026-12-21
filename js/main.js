/* HALF FORCE — boot: renderer, light, the yard, and a player who can walk it on desktop, phone or in VR. */
(function () {
  const VERSION = '0.3.0';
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
  const EYE = .92, R = .26, H = 1.05, WALK = 2.6, RUN = 5.2, G = 9.8;   // a monkey: eyes under a metre up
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
    const g = settle(p);
    if (p.y > g.y + .02 || P.vy > 0) { P.vy -= G * dt; p.y += P.vy * dt; if (p.y <= g.y) { p.y = g.y; P.vy = 0; P.onGround = true; } else P.onGround = false; }
    else { p.y = g.y; P.vy = 0; P.onGround = true; }   // steps up (or down a little) snap
  }

  /* ---------- the player's body: the monkey (see avatar.js), seen in mirrors, in third person, and your own arms in VR ---------- */
  const avatar = makeAvatar(scene, renderer);
  sun.shadow.camera.layers.enable(avatar.HEAD_LAYER);        // your head still casts its shadow
  const ape = makeGorilla(world);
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
  const head = new V3(), hq = new THREE.Quaternion(), fixQ = [new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), Math.PI / 2), new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), -Math.PI / 2)];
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
    const events = ape.update(dt, rig, out => { rig.updateMatrixWorld(true); return camera.getWorldPosition(out); }, [palm(L), palm(Rr)]);
    rig.updateMatrixWorld(true);
    for (const ev of events) { contactFX(ev, [L, Rr][ev.hand]); }
    // fell off the world? back to the yard
    camera.getWorldPosition(head);
    if (head.y < -25 || Math.hypot(head.x, head.z) > 140) { rig.position.add(SPAWN.clone().sub(head).setY(1.2 - (head.y - rig.position.y))); ape.reset(rig); }
    // pose the body: the head is the headset; the hands are where the physics put them
    camera.getWorldQuaternion(hq);
    const H = [L, Rr].map((c, i) => {
      if (!c) return null;
      const q = new THREE.Quaternion(); c.grip.getWorldQuaternion(q); q.multiply(fixQ[i]);
      return { pos: ape.handPos(i).clone(), quat: q, grip: c.gp.buttons[1] ? c.gp.buttons[1].value : 0, trig: c.gp.buttons[0] ? c.gp.buttons[0].value : 0 };
    });
    avatar.pose(head, hq, H, dt);
  }
  // a hand landing on something: a thud that sounds like the surface, and a buzz in that controller
  let actx = null;
  function audio() { if (!actx) try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} if (actx && actx.state === 'suspended') actx.resume(); return actx; }
  const MATSND = { wood: [650, 6], stone: [1500, 3], dirt: [380, 2], concrete: [1500, 3] };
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
  // desktop / phone: the body hangs below your view, arms swinging as you walk (see it with V)
  let swing = 0;
  function poseDesktop(dt) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ'));
    const yawQ = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), P.yaw);
    const moving = (keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD || Math.hypot(stick.x, stick.y) > .1) ? 1 : 0;
    swing += dt * 7 * moving;
    const H = [-1, 1].map((sd, i) => {
      const p = new V3(sd * .3, -.95, -.12 + Math.sin(swing + i * Math.PI) * .18 * moving).applyQuaternion(yawQ).add(camera.position);
      p.y = Math.max(p.y, P.pos.y + .07);                      // knuckles on the ground, not through it
      const hq2 = yawQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.2, 0, 0))).multiply(fixQ[i]);
      return { pos: p, quat: hq2, grip: .6, trig: .6 };
    });
    avatar.pose(camera.position, q, H, dt || .016);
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

  /* ---------- title, buttons, VR session ---------- */
  let started = false;
  function start() { started = true; $('title').classList.add('gone'); $('hud').classList.remove('gone'); }
  const playBtn = $('play'); playBtn.disabled = true; playBtn.textContent = 'LOADING…';
  (map.ready || Promise.resolve()).then(() => { playBtn.disabled = false; playBtn.textContent = 'PLAY'; window.__hfReady = true; });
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
      await renderer.xr.setSession(s);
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
    if (renderer.xr.isPresenting) moveVR(dt);
    else {
      moveDesktop(started ? dt : 0); poseDesktop(dt);
      if (third) {   // pull the camera back over the shoulder, without going through walls
        const back = new V3(0, .25, 2.2).applyEuler(new THREE.Euler(P.pitch * .5, P.yaw, 0, 'YXZ'));
        const from = camera.position.clone(), h = world.sphereCast(from, back, .15);
        camera.position.add(h ? back.multiplyScalar(Math.max(0, h.t - .05)) : back);
      }
    }
    if (map.update) map.update(dt);
  }
  if (!TEST) renderer.setAnimationLoop(now => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    frame(dt); renderer.render(scene, camera);
  });

  // test hooks
  window.__hf = {
    VERSION, scene, camera, renderer, world, map, P, rig, keys, frame, start, ctrl, moveVR, ape, avatar, setThird: v => { third = v; camera.layers[v ? 'enable' : 'disable'](avatar.HEAD_LAYER); },
    render: () => renderer.render(scene, camera),
    advance: s => { for (let t = 0; t < s; t += 1 / 60) frame(1 / 60); },
    look: (x, y, z, yaw, pitch, fov) => { P.pos.set(x, y, z); P.yaw = yaw; P.pitch = pitch || 0; P.vy = 0; if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); } frame(0); },
  };
})();
