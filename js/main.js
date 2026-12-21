/* HALF FORCE — boot: renderer, light, the yard, and a player who can walk it on desktop, phone or in VR. */
(function () {
  const VERSION = '0.2.0';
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
  const EYE = 1.68, R = .26, H = 1.8, WALK = 2.6, RUN = 5.2, G = 9.8;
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

  /* ---------- VR: smooth walk on the left stick, snap turn on the right, hands that grip ---------- */
  const hands = [0, 1].map(i => {
    const grip = renderer.xr.getControllerGrip(i); rig.add(grip);
    const hand = makeHand(); grip.add(hand.g);
    const h = { grip, hand, side: null, gp: null };
    grip.addEventListener('connected', e => { h.side = e.data.handedness; h.gp = e.data.gamepad; hand.g.scale.x = h.side === 'left' ? -1 : 1; });
    grip.addEventListener('disconnected', () => { h.gp = null; });
    return h;
  });
  function makeHand() {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x8a6a4c, roughness: .8 });   // leather glove
    const palm = new THREE.Mesh(new THREE.BoxGeometry(.075, .028, .09), m); palm.position.set(0, -.01, .03); g.add(palm);
    const fingers = [];
    for (let k = 0; k < 4; k++) {
      const f = new THREE.Group(); f.position.set(-.028 + k * .019, -.01, -.015); g.add(f);
      const a = new THREE.Mesh(new THREE.BoxGeometry(.017, .02, .045), m); a.position.z = -.022; f.add(a);
      const j = new THREE.Group(); j.position.z = -.045; f.add(j);
      const b = new THREE.Mesh(new THREE.BoxGeometry(.016, .018, .035), m); b.position.z = -.017; j.add(b);
      fingers.push([f, j]);
    }
    const th = new THREE.Group(); th.position.set(.04, -.012, .03); th.rotation.y = -.7; g.add(th);
    const tm = new THREE.Mesh(new THREE.BoxGeometry(.02, .02, .05), m); tm.position.z = -.025; th.add(tm);
    g.rotation.x = -.5;
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return { g, fingers, th, curl: 0 };
  }
  let snapReady = true;
  const head = new V3(), hp = new V3(), fw = new V3();
  function moveVR(dt) {
    let mx = 0, my = 0, turn = 0, run = false, jumpBtn = false;
    for (const h of hands) {
      const gp = h.gp; if (!gp) continue;
      const ax = gp.axes.length >= 4 ? [gp.axes[2], gp.axes[3]] : [gp.axes[0] || 0, gp.axes[1] || 0];
      if (h.side === 'left') { mx = ax[0]; my = ax[1]; run = gp.buttons[3] && gp.buttons[3].pressed; }
      else { turn = ax[0]; jumpBtn = gp.buttons[4] && gp.buttons[4].pressed; }
      const sq = gp.buttons[1] ? gp.buttons[1].value : 0, tr = gp.buttons[0] ? gp.buttons[0].value : 0;
      const c = h.hand.curl += (Math.max(sq, tr * .6) - h.hand.curl) * Math.min(1, dt * 18);
      h.hand.fingers.forEach(([f, j], k) => { f.rotation.x = -c * 1.3 * (k === 0 ? tr * .5 + sq * .5 + .2 : 1); j.rotation.x = -c * 1.4; });
      h.hand.th.rotation.x = -c * .6;
    }
    if (jumpBtn) jump();
    // snap turn about the head
    if (Math.abs(turn) > .7 && snapReady) {
      snapReady = false; camera.getWorldPosition(head);
      const a = -Math.sign(turn) * Math.PI / 6;
      rig.position.sub(head).applyAxisAngle(new V3(0, 1, 0), a).add(head); rig.rotation.y += a;
    } else if (Math.abs(turn) < .3) snapReady = true;
    // walk where the head faces
    camera.getWorldDirection(fw); fw.y = 0; fw.normalize();
    const rt = new V3(-fw.z, 0, fw.x), sp = run ? RUN * .8 : WALK;
    const dz = Math.abs(my) > .15 ? -my : 0, dx = Math.abs(mx) > .15 ? mx : 0;
    rig.position.addScaledVector(fw, dz * sp * dt).addScaledVector(rt, dx * sp * dt);
    // the body follows the head: collide the spot under the head and move the whole rig by the correction
    camera.getWorldPosition(head);
    hp.set(head.x, rig.position.y, head.z);
    const before = hp.clone();
    physics(hp, dt);
    rig.position.x += hp.x - before.x; rig.position.z += hp.z - before.z; rig.position.y = hp.y;
  }

  /* ---------- title, buttons, VR session ---------- */
  let started = false;
  function start() { started = true; $('title').classList.add('gone'); $('hud').classList.remove('gone'); }
  const playBtn = $('play'); playBtn.disabled = true; playBtn.textContent = 'LOADING…';
  (map.ready || Promise.resolve()).then(() => { playBtn.disabled = false; playBtn.textContent = 'PLAY'; window.__hfReady = true; });
  $('play').onclick = () => { start(); if (!('ontouchstart' in window) && el.requestPointerLock) el.requestPointerLock(); };
  const vrBtn = $('vr');
  if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-vr').then(ok => { if (ok) vrBtn.classList.remove('gone'); }).catch(() => {});
  vrBtn.onclick = async () => {
    try {
      const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
      start();
      // stand where the desktop player stood, facing the same way
      rig.position.set(P.pos.x, P.pos.y, P.pos.z); rig.rotation.set(0, P.yaw, 0);
      camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0);
      await renderer.xr.setSession(s);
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
    if (renderer.xr.isPresenting) moveVR(dt); else moveDesktop(started ? dt : 0);
    if (map.update) map.update(dt);
  }
  if (!TEST) renderer.setAnimationLoop(now => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    frame(dt); renderer.render(scene, camera);
  });

  // test hooks
  window.__hf = {
    VERSION, scene, camera, renderer, world, map, P, rig, keys, frame, start, hands, moveVR,
    render: () => renderer.render(scene, camera),
    advance: s => { for (let t = 0; t < s; t += 1 / 60) frame(1 / 60); },
    look: (x, y, z, yaw, pitch, fov) => { P.pos.set(x, y, z); P.yaw = yaw; P.pitch = pitch || 0; P.vy = 0; if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); } moveDesktop(0); },
  };
})();
