/* The HF-9: a made-up service pistol that works like one. Nothing about it is scripted: rounds live in the magazine, the
   magazine rides up and down in the grip, the slide strips a round into the chamber as it goes forward and throws out
   whatever was in there as it comes back, the hammer has to be cocked, and an empty magazine holds the slide open.
   VR: grip on the holster (right hip) to draw. Trigger fires. A / X on that hand drops the magazine, B / Y lets the slide
   go. The other hand can hold the slide and rack it, pull the magazine out or push one in, take a fresh one from the
   pouch (left hip), or wrap round the grip to steady it.
   Gun frame: the origin is the middle of the grip (your palm), -z is down the barrel, +y is up. Metres. */
function makeGun(scene, phys, world, dummy, props, avatar, out) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, C = CANNON, rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp;
  const RAKE = .31, UP = new V3(0, 1, -RAKE).normalize();              // the grip leans back: its own "up"
  const BORE = .062, MUZZLE = -.127, TRAVEL = .04, CAP = 15, MAGLEN = .106, OUT = .108;
  const MC = new V3(0, -.019, .001 + .019 * RAKE);                     // a seated magazine's centre
  const PORT = new V3(.009, .068, -.036);                              // where cases leave
  // the controller's grip frame as it lies in the gun (see main.js: -Z of it runs up the handle, -Y is the knuckles)
  const GRIP = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(1, 0, 0), new V3(0, -UP.z, UP.y), new V3(0, -UP.y, -UP.z)));

  /* ---------- materials ---------- */
  const lin = h => new THREE.Color(h).convertSRGBToLinear();
  const std = (c, m, r, o) => new THREE.MeshStandardMaterial(Object.assign({ color: lin(c), metalness: m, roughness: r, envMapIntensity: .9 }, o));
  const tread = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#8c8c8c'; x.fillRect(0, 0, 64, 64); x.lineWidth = 5; for (const [s, k] of [['#3a3a3a', 0], ['#d8d8d8', 4]]) { x.strokeStyle = s; for (let i = -64; i < 128; i += 21.34) { x.beginPath(); x.moveTo(i + k, 0); x.lineTo(i + k + 64, 64); x.moveTo(i + 64 + k, 0); x.lineTo(i + k, 64); x.stroke(); } } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(95, 95); t.anisotropy = 4; return t; })();
  const M = { slide: std(0x4a5058, .88, .36), steel: std(0xa8adb3, .95, .24), dark: std(0x0b0c0d, .4, .6), poly: std(0x35383a, .05, .62), tread: std(0x4b4f50, .05, .72, { map: tread }), brass: std(0xd9a441, .95, .24), copper: std(0xc8713c, .95, .3), mag: std(0x24272a, .8, .4), orange: std(0xd8621c, 0, .55), glow: new THREE.MeshBasicMaterial({ color: lin(0x58ff9a) }), leather: MONKEY.materials().leather, void: new THREE.MeshBasicMaterial({ color: 0x020202 }) };

  /* ---------- shapes: side profiles, given as [forward, up], with planed edges ---------- */
  function slab(pts, w, bev, holes) {
    const S = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); for (const h of holes || []) S.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
    bev = bev === undefined ? .0012 : bev; const g = new THREE.ExtrudeGeometry(S, { depth: w - bev * 2, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: bev > .003 ? 4 : 1, curveSegments: 10 });
    g.translate(0, 0, -(w / 2 - bev)); g.rotateY(Math.PI / 2); return g;
  }
  const disc = (f, u, r, n) => Array.from({ length: n || 12 }, (_, i) => { const a = i / (n || 12) * Math.PI * 2; return [f + Math.cos(a) * r, u + Math.sin(a) * r]; });
  const mesh = (g, m, par, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); o.castShadow = o.receiveShadow = true; par.add(o); return o; };
  const cyl = (r0, r1, l, n) => { const g = new THREE.CylinderGeometry(r0, r1, l, n || 16); g.rotateX(-Math.PI / 2); return g; };   // along -z, r0 at the front

  /* ---------- the pistol ---------- */
  const gun = new THREE.Group(), slide = new THREE.Group(), trigger = new THREE.Group(), hammer = new THREE.Group(), stop = new THREE.Group(); gun.add(slide, trigger, hammer, stop);
  {
    // receiver and dust cover, with an accessory rail
    mesh(slab([[-.047, .036], [-.043, .0465], [.114, .0465], [.118, .043], [.118, .034], [.112, .0305], [.034, .029], [-.02, .03]], .0262, .0022), M.poly, gun);
    for (const f of [.088, .098, .108]) mesh(slab([[f, .0275], [f + .0055, .0275], [f + .0055, .0325], [f, .0325]], .021, .0006), M.poly, gun);
    // the grip: a swell for the palm, a tang over the web of the hand, a flared foot
    const front = y => .0235 + RAKE * y, back = y => -.0265 + RAKE * y;
    mesh(slab([[front(.034) + .001, .034], [front(.02) - .001, .02], [front(.004), .004], [front(-.02) + .0012, -.02], [front(-.045), -.045], [front(-.06) + .001, -.06], [front(-.068) + .004, -.068], [back(-.068) - .002, -.068], [back(-.05) - .001, -.05], [back(-.022) - .0035, -.022], [back(-.002) - .0015, -.002], [back(.012) + .001, .012], [-.0275, .024], [-.0375, .0305], [-.0525, .0335], [-.054, .0375], [-.045, .0415]], .0305, .0078), M.poly, gun);
    for (const s of [-1, 1]) {   // textured panels, a hair proud of the frame
      const g = slab([[front(.006) - .009, .006], [front(-.056) - .009, -.056], [back(-.056) + .0085, -.056], [back(-.02) + .0065, -.02], [back(.006) + .009, .006]], .0012, .0004); mesh(g, M.tread, gun, s * .0152);
    }
    mesh(slab([[front(.002) + .0004, .002], [front(-.058) + .0012, -.058], [front(-.058) - .001, -.058], [front(.002) - .002, .002]], .014, .0004), M.tread, gun); 
    mesh(slab([[front(-.0665) - .0065, -.0675], [back(-.0665) + .0085, -.0675], [back(-.0665) + .0085, -.0688], [front(-.0665) - .0065, -.0688]], .0215, 0), M.void, gun);       // the magazine well
    // trigger guard: undercut, squared at the front
    mesh(slab([[.0285, .032], [.0295, .012], [.034, .003], [.042, -.0015], [.0665, -.0015], [.0745, .004], [.0775, .014], [.0785, .032]], .0125, .0018, [[[.0345, .0295], [.0725, .0295], [.0715, .0145], [.069, .0075], [.0645, .0035], [.0435, .0035], [.0375, .0075], [.035, .015]]]), M.poly, gun);
    // pins, release, takedown lever
    for (const [f, u, r] of [[.0225, .036, .0021], [-.016, .035, .0018], [.062, .0375, .0021]]) mesh(cyl(r, r, .0272, 12).rotateY(Math.PI / 2), M.steel, gun, 0, u, -f);
    mesh(slab(disc(.0285, .0195, .0042, 16), .0355, .0008), M.slide, gun); mesh(slab([[.046, .0375], [.066, .0375], [.066, .0415], [.05, .0425]], .0285, .0006), M.slide, gun);
    // barrel, chamber hood, guide rod
    mesh(cyl(.0074, .0074, .1, 20), M.steel, gun, 0, BORE, MUZZLE + .05); mesh(cyl(.0049, .0049, .0006, 16), M.void, gun, 0, BORE, MUZZLE - .0002); mesh(new THREE.BoxGeometry(.0175, .0135, .0275), M.steel, gun, 0, BORE + .0065, -.0335); mesh(cyl(.0036, .0036, .02, 12), M.dark, gun, 0, .0508, -.114);
    // slide: rear block, the wall beside the port, front; chamfered along the top
    const sec = (f0, f1, x0, x1, u0, u1) => { const c = .0052, b = .0008, w = x1 - x0, g = new THREE.Shape([[x0 + b, u0], [x1 - b, u0], [x1, u0 + b], [x1, u1 - (x1 > .01 ? c : 0)], [x1 - (x1 > .01 ? c * .72 : 0), u1], [x0 + (x0 < -.01 ? c * .72 : 0), u1], [x0, u1 - (x0 < -.01 ? c : 0)], [x0, u0 + b]].map(p => new THREE.Vector2(p[0], p[1]))); const e = new THREE.ExtrudeGeometry(g, { depth: f1 - f0, bevelEnabled: false }); e.translate(0, 0, -f1); return e; };
    const T = .0785, Bt = .0468, W = .0134;
    mesh(sec(-.046, .0195, -W, W, Bt, T), M.slide, slide); mesh(sec(.048, .1245, -W, W, Bt, T), M.slide, slide); mesh(sec(.0195, .048, -W, W, Bt, .0572), M.slide, slide); mesh(sec(.0195, .048, -W, -.0088, .0572, T), M.slide, slide);
    mesh(slab([[.0186, .0545], [.0197, .0545], [.0197, .0765], [.0186, .0765]], .0215, 0), M.steel, slide);                                       // breech face
    mesh(slab([[.021, .0625], [.0455, .0625], [.047, .0648], [.021, .0648]], .0016, .0003), M.steel, slide, W + .0002);                           // extractor
    for (const s of [-1, 1]) { for (let i = 0; i < 7; i++) { const f = -.041 + i * .0053; mesh(slab([[f, .0495], [f + .0026, .0495], [f + .0066, .0715], [f + .004, .0715]], .0014, .0004), M.dark, slide, s * (W + .0001)); } for (let i = 0; i < 4; i++) { const f = .1005 + i * .0053; mesh(slab([[f, .0495], [f + .0026, .0495], [f + .0066, .0715], [f + .004, .0715]], .0014, .0004), M.dark, slide, s * (W + .0001)); }
      mesh(slab([[.055, .0655], [.092, .0655], [.096, .0705], [.057, .0705]], .001, .0003), M.dark, slide, s * (W + .0001)); }                     // a long relief cut
    mesh(cyl(.0083, .0083, .0007, 20), M.dark, slide, 0, BORE, -.1247);
    // sights: a blade with a bright dot, a notch with two
    mesh(slab([[.108, .078], [.1175, .078], [.115, .0852], [.1115, .0852]], .0036, .0004), M.dark, slide); mesh(new THREE.SphereGeometry(.0011, 10, 8), M.glow, slide, 0, .0833, -.1108);
    for (const s of [-1, 1]) { mesh(slab([[-.04, .078], [-.029, .078], [-.0315, .0855], [-.0385, .0855]], .0062, .0005), M.dark, slide, s * .0052); mesh(new THREE.SphereGeometry(.0010, 10, 8), M.glow, slide, s * .0052, .0835, .0386); }
    { const c = document.createElement('canvas'); c.width = 256; c.height = 40; const x = c.getContext('2d'); x.fillStyle = '#c9ced4'; x.font = '600 27px Arial'; x.textBaseline = 'middle'; x.fillText('HF-9  HALF FORCE', 4, 21); const t = new THREE.CanvasTexture(c), p = new THREE.Mesh(new THREE.PlaneGeometry(.035, .0055), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .4, depthWrite: false })); p.rotation.y = -Math.PI / 2; p.position.set(-W - .0004, .0588, -.072); slide.add(p); p.userData.keep = true; }
    // trigger, hammer, slide stop: each turns about its own pin
    trigger.position.set(0, .0305, -.0535); mesh(slab([[-.0035, .002], [.004, .002], [.0035, -.006], [.0005, -.014], [.0025, -.0225], [.0005, -.0245], [-.0035, -.0225], [-.0055, -.013], [-.0045, -.005]], .0072, .0016), M.dark, trigger); mesh(slab([[-.0052, -.006], [-.0035, -.006], [-.0045, -.019], [-.0063, -.017]], .0026, .0004), M.slide, trigger);
    hammer.position.set(0, .0435, .0425); mesh(slab([[-.0045, -.002], [.004, -.002], [.0042, .012], [.001, .0185], [-.006, .021], [-.0085, .0165], [-.0055, .0115]], .0068, .0008, [disc(-.0012, .0125, .0021, 10)]), M.steel, hammer);
    stop.position.set(-.0142, .0405, .0005); mesh(slab([[0, -.0018], [.0265, -.002], [.029, .001], [.0265, .0026], [.004, .0036], [-.0055, .0062], [-.0085, .0045], [-.006, .0005]], .0028, .0006), M.slide, stop);
  }
  const chambered = new THREE.Group(); slide.add(chambered); chambered.position.set(0, BORE, -.0345);
  for (const g of [slide, trigger, hammer, stop]) { const k = g === slide ? g.children.filter(o => o.userData.keep || o === chambered) : []; MONKEY.bake(g, k); } MONKEY.bake(gun, [slide, trigger, hammer, stop]);
  scene.add(gun);
  /* The owner's guns (arsenal.js) stand in for the pistol: the same hands, recoil and bullets, another model, no magazine. */
  const own = gun.children.map(o => [o, o.visible]), others = {}, PLAIN = ['slide', 'poly', 'steel', 'tread'].map(k => [M[k], M[k].color.clone(), M[k].metalness, M[k].roughness]); let kind = null;
  function setKind(id) {
    const d = id && ARSENAL.by[id] || null; if (d === kind) return false; if (S.where === 'loose') { S.where = 'holster'; park(item, -58); } S.role = null; if (d && !d.pistol && S.mag) S.mag.obj.visible = false; six.fist = [0, 0]; if (six.want) six.latch(false); kind = d; const alt = d && !d.pistol;
    for (const [o, v] of own) o.visible = v && !alt; for (const k in others) others[k].visible = false; if (alt) { if (!others[d.id]) gun.add(others[d.id] = ARSENAL.model(d.id)); others[d.id].visible = true; if (d.wheel) six.use(others[d.id].userData.wheel); }
    barrel(!!(d && d.wheel));
    for (const [m, c, me, r] of PLAIN) { m.color.copy(c); m.metalness = me; m.roughness = r; } if (d && d.pistol) { M.slide.color.copy(lin(0xe9b04a)); M.slide.metalness = 1; M.slide.roughness = .22; M.poly.color.copy(lin(0x141416)); M.tread.color.copy(lin(0xe6d9b8)); M.steel.color.copy(lin(0xf4d58a)); }
    const h = alt && !d.wheel ? SLUNG : HIP; HOLSTER.p.copy(h.p); HOLSTER.q.copy(h.q); flash.position.set(...(alt ? d.muzzle : [0, BORE, MUZZLE])); S.wait = 0; S.x = S.vx = 0; S.lock = false; if (!alt) { S.chamber = 'live'; S.cocked = true; } return true;
  }
  const long = () => kind && !kind.pistol && !kind.wheel, turns = () => !!kind && !!kind.wheel, other = () => !!kind && !kind.pistol, K = () => POW.size, NEAR = () => Math.max(.7, POW.size);

  /* ---------- cartridges and magazines ---------- */
  // a cartridge along -z, its middle at the origin: rim, extractor groove, case, bullet; and the empty case
  const turned = (prof, n) => { const g = KIT.turn(prof, n || 14, { caps: false }); g.rotateX(-Math.PI / 2); return g; };
  const caseG = turned([[.0001, -.0146], [.0047, -.0146], [.0049, -.0142], [.0049, -.0135], [.0043, -.0132], [.0043, -.0125], [.0049, -.0118], [.00475, .0044], [.0041, .0044]]), emptyG = turned([[.0001, -.0095], [.0047, -.0095], [.0049, -.0091], [.0049, -.0084], [.0043, -.0081], [.0043, -.0074], [.0049, -.0067], [.00475, .0095], [.0042, .0095], [.0041, -.006], [.0001, -.0065]]), slugG = turned([[.0044, .004], [.0044, .0075], [.0041, .0105], [.0032, .0132], [.0018, .0147], [.0001, .0151]]);
  mesh(caseG, M.brass, chambered); mesh(slugG, M.copper, chambered);
  const mags = [], m4 = new THREE.Matrix4(), v0 = new V3(), v1 = new V3(), v2 = new V3(), q0 = new Q(), ONE = new V3(1, 1, 1), NIL = new THREE.Matrix4().makeScale(0, 0, 0);
  // magazine frame: like the gun's (up is up the grip, bullets toward -z); its centre at the origin
  const TILT = new Q().setFromUnitVectors(new V3(0, 1, 0), UP);
  function buildMag() {
    const g = new THREE.Group(), r = (y, f) => [f + RAKE * y, y], hy = MAGLEN / 2, side = [r(-hy, -.0165), r(-hy, .0165), r(hy - .004, .0165), r(hy + .002, .008), r(hy + .003, -.0165)], holes = []; for (let i = 0; i < 6; i++) holes.push(disc(-.004 + RAKE * (.03 - i * .0135), .03 - i * .0135, .0027, 10));
    for (const s of [-1, 1]) mesh(slab(side, .0016, .0003, holes), M.mag, g, s * .0098);
    mesh(slab([r(-hy, .0152), r(-hy, .0168), r(hy - .005, .0168), r(hy - .005, .0152)], .0205, .0004), M.mag, g); mesh(slab([r(-hy, -.0168), r(-hy, -.0152), r(hy + .003, -.0152), r(hy + .003, -.0168)], .0205, .0004), M.mag, g);
    mesh(slab([r(-hy - .0075, -.0215), r(-hy - .0075, .0195), r(-hy - .001, .0215), r(-hy + .0015, .0175), r(-hy + .0015, -.0185)], .0262, .0022), M.poly, g);
    MONKEY.bake(g); const rounds = [new THREE.InstancedMesh(caseG, M.brass, CAP), new THREE.InstancedMesh(slugG, M.copper, CAP)], fol = mesh(slab([[-.012, -.004], [.012, -.004], [.011, .0015], [-.012, .003]], .0165, .0012), M.orange, g); for (const o of rounds) { o.frustumCulled = false; g.add(o); }
    scene.add(g); g.visible = false;
    const body = new C.Body({ mass: .28, collisionFilterGroup: phys.G.PIECE, collisionFilterMask: phys.G.STATIC | phys.G.HAND | phys.G.PIECE, linearDamping: .05, angularDamping: .3, sleepSpeedLimit: .1, sleepTimeLimit: .6 });
    body.addShape(new C.Box(new C.Vec3(.012, .054, .018)), new C.Vec3(), new C.Quaternion(TILT.x, TILT.y, TILT.z, TILT.w)); body.position.set(0, -60 - mags.length, 0); body.fx = { kind: 'prop', mat: 'metal', obj: g }; phys.W.addBody(body); tink(body, .5, 900);
    const mag = { obj: g, rounds, fol, n: CAP, t: 0, item: null, where: 'spare' }; mag.item = props.adopt({ name: 'mag', obj: g, body, mass: .28, mat: 'metal', mag, parked: true }); mags.push(mag); show(mag); return mag;
  }
  // rounds stacked two wide under the lips, the follower beneath them
  function show(mag) {
    const top = MAGLEN / 2 - .0035; for (let i = 0; i < CAP; i++) { if (i < mag.n) { const y = top - i * .0062; m4.compose(v0.set((((mag.n - i) % 2) ? 1 : -1) * (i ? .0036 : .0012), y, -RAKE * y + .0005), q0.setFromAxisAngle(v1.set(1, 0, 0), .05), ONE); } for (const o of mag.rounds) o.setMatrixAt(i, i < mag.n ? m4 : NIL); }
    for (const o of mag.rounds) o.instanceMatrix.needsUpdate = true; const y = top - mag.n * .0062 - .002; mag.fol.position.set(0, y, -RAKE * y);
  }
  // cases and live rounds thrown clear: small tumbling bodies, the oldest reused
  const LOOSE = 36, loose = [], caseI = new THREE.InstancedMesh(emptyG, M.brass, LOOSE), liveI = [new THREE.InstancedMesh(caseG, M.brass, LOOSE), new THREE.InstancedMesh(slugG, M.copper, LOOSE)]; let nextLoose = 0;
  for (const o of [caseI, ...liveI]) { o.frustumCulled = false; o.castShadow = true; for (let i = 0; i < LOOSE; i++) o.setMatrixAt(i, NIL); scene.add(o); }
  function eject(live, pos, quat, vel, big) {
    let L = loose[nextLoose]; if (!L) { const body = new C.Body({ mass: .012, collisionFilterGroup: phys.G.PIECE, collisionFilterMask: phys.G.STATIC, linearDamping: .02, angularDamping: .25, sleepSpeedLimit: .12, sleepTimeLimit: .4 }); for (const z of [-.007, .007]) body.addShape(new C.Sphere(.0049), new C.Vec3(0, 0, z)); phys.W.addBody(body); tink(body, .35, 5200); L = loose[nextLoose] = { body }; }
    L.live = live; L.big = !!big; L.still = false; const b = L.body; b.position.set(pos.x, pos.y, pos.z); b.quaternion.set(quat.x, quat.y, quat.z, quat.w); b.velocity.set(vel.x, vel.y, vel.z); b.angularVelocity.set(rnd(-18, 18), rnd(-30, 30), rnd(-12, 12)); b.wakeUp(); nextLoose = (nextLoose + 1) % LOOSE;
  }
  function tink(body, vol, f) { let last = 0; body.addEventListener('collide', e => { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()), now = performance.now(); if (v < .5 || now - last < 70) return; last = now; out({ kind: 'tink', vol: vol * Math.min(1, v / 3), f, pos: new V3(body.position.x, body.position.y, body.position.z) }); }); }

  /* ---------- state ---------- */
  // where: 'holster', 'hand' or 'loose'; main / other: hands on it (0 left, 1 right); role of the other: 'steady', 'slide', 'mag'
  const S = { where: 'holster', main: -1, role: null, pos: new V3(), quat: new Q(), x: 0, vx: 0, lock: false, chamber: 'live', cocked: true, mag: null, trig: 0, ready: true, kick: 0, vk: 0, back: 0, vb: 0, shots: 0, vel: new V3() };
  const body = new C.Body({ mass: .9, collisionFilterGroup: phys.G.PIECE, collisionFilterMask: phys.G.STATIC | phys.G.HAND | phys.G.PIECE, linearDamping: .05, angularDamping: .3, sleepSpeedLimit: .1, sleepTimeLimit: .6 });
  body.addShape(new C.Box(new C.Vec3(.014, .024, .085)), new C.Vec3(0, .055, -.04)); body.addShape(new C.Box(new C.Vec3(.015, .045, .022)), new C.Vec3(0, -.025, .008), new C.Quaternion(TILT.x, TILT.y, TILT.z, TILT.w)); body.position.set(0, -58, 0); body.fx = { kind: 'prop', mat: 'metal', obj: gun }; phys.W.addBody(body); tink(body, .8, 700);
  const item = props.adopt({ name: 'gun', obj: gun, body, mass: .9, mat: 'metal', noGrab: true, parked: true });
  for (let i = 0; i < 6; i++) buildMag(); seat(mags[0]);
  function park(it, y) { it.parked = true; it.body.position.set(0, y || -60, 0); it.body.velocity.set(0, 0, 0); it.body.sleep(); }
  function seat(mag) { S.mag = mag; mag.where = 'gun'; mag.t = 0; mag.free = false; mag.v = 0; mag.obj.visible = true; park(mag.item, -61 - mags.indexOf(mag)); }
  const toWorld = (l, v) => (v || new V3()).copy(l).multiplyScalar(K()).applyQuaternion(S.quat).add(S.pos), toGun = p => p.clone().sub(S.pos).applyQuaternion(q0.copy(S.quat).invert()).divideScalar(K());
  const dirW = l => l.clone().applyQuaternion(S.quat);
  // let a magazine go free in the world where it is
  function freeMag(mag, vel) { if (S.mag === mag) S.mag = null; mag.where = 'loose'; const b = mag.item.body, o = mag.obj; mag.item.parked = false; b.position.set(o.position.x, o.position.y, o.position.z); b.quaternion.set(o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w); b.velocity.set(vel.x, vel.y, vel.z); b.angularVelocity.set(rnd(-2, 2), rnd(-1, 1), rnd(-2, 2)); b.wakeUp(); mag.born = performance.now(); }
  // a full one from the pouch (or, when all are lying about, the one left longest)
  function freshMag() { const held = props.held.map(h => h && h.item.mag); let m = mags.find(m => m.where === 'spare'); if (!m) m = mags.filter(m => m.where === 'loose' && !held.includes(m)).sort((a, b) => a.born - b.born)[0]; if (!m) return null; m.n = CAP; show(m); m.obj.visible = true; m.where = 'loose'; return m; }

  /* ---------- the belt: holster on the right hip, pouch on the left ---------- */
  const HIP = { p: new V3(.19, -.135, -.07), q: new Q().setFromEuler(new THREE.Euler(-1.42, 0, -.1)) }, SLUNG = { p: new V3(-.155, .2, .235), q: new Q().setFromRotationMatrix(new THREE.Matrix4().lookAt(new V3(), new V3(.5, -.84, .02), new V3(.84, .5, 0))) },   // (long guns ride across the back, butt over the left shoulder)
    HOLSTER = { p: HIP.p.clone(), q: HIP.q.clone() }, POUCH = { p: new V3(-.172, -.15, -.095), q: new Q().setFromEuler(new THREE.Euler(.05, .35, .08)) };
  const holster = new THREE.Group(), pouch = new THREE.Group(), loops = new THREE.Group(), packs = []; scene.add(holster, pouch);
  {
    const ring = (z, hw, y0, y1) => { const r = [], c = .006; for (const [x, y] of [[hw, y0 + c], [hw, y1 - c], [hw - c, y1], [-hw + c, y1], [-hw, y1 - c], [-hw, y0 + c], [-hw + c, y0], [hw - c, y0]]) r.push([x, y, z]); return r; };
    mesh(KIT.loft([ring(-.134, .015, .043, .082), ring(-.13, .0185, .038, .086), ring(-.05, .0195, .0, .0865), ring(.0, .0195, .024, .0862), ring(.004, .0205, .023, .0875), ring(.01, .0205, .023, .0875)].reverse(), { tile: .14, caps: true }), M.leather, holster); mesh(new THREE.TorusGeometry(.012, .0022, 6, 4), M.steel, holster, .022, .055, -.03).rotation.set(0, Math.PI / 2, 0);
    for (const s of [-1, 1]) { const g = mesh(KIT.plank(.034, .072, .046, .14, .006), M.leather, pouch, s * .0185, -.03, 0); g.rotation.x = 0; mesh(KIT.plank(.036, .01, .048, .14, .003), M.leather, pouch, s * .0185, .004, 0); }
    MONKEY.bake(holster); MONKEY.bake(pouch);
    for (const s of [-1, 1]) { const g = new THREE.Group(); mesh(slab([[-.0165, .0], [.0165, 0], [.0165, .03], [.008, .034], [-.0165, .034]], .0205, .001), M.mag, g); const c = mesh(caseG, M.brass, g, .001, .0355, 0), b = mesh(slugG, M.copper, g, .001, .0355, 0); g.position.set(s * .0185, 0, 0); MONKEY.bake(g); pouch.add(g); packs.push(g); }
    { const R = REVOLVER.rounds(); for (let i = 0; i < 6; i++) { const x = (i - 2.5) * .0138; for (const [g, m] of [[R.shell, M.brass], [R.slug, M.copper]]) mesh(g, m, loops, x, .034, -.004).rotation.x = -Math.PI / 2; } MONKEY.bake(loops); pouch.add(loops); }
  }
  function mount(o, at, d) { o.quaternion.copy(avatar.torsoQuat).multiply(at.q); o.scale.setScalar(K()); o.position.copy(at.p).multiplyScalar(K()).applyQuaternion(avatar.torsoQuat).add(avatar.torsoPos); }
  const hipPos = at => at.p.clone().multiplyScalar(K()).applyQuaternion(avatar.torsoQuat).add(avatar.torsoPos);

  /* ---------- the revolver (revolver.js) ---------- */
  const BIG = new V3(1.18, 1.18, 1.62), six = REVOLVER.works({ out, S, dir: l => dirW(l), at: l => toWorld(l).clone(), local: p => toGun(p), eject: (live, p, q, v) => eject(live, p, q, v, true), fire: () => bang(), endless: () => POW.endless, rapid: () => POW.rapid });
  // its barrel, for when it's lying about
  const plainShapes = body.shapes.length; function barrel(on) { const has = body.shapes.length > plainShapes; if (on === has) return; if (on) body.addShape(new C.Box(new C.Vec3(.01, .014, .11)), new C.Vec3(0, .066, -.2)); else for (const k of ['shapes', 'shapeOffsets', 'shapeOrientations']) body[k].length = plainShapes; body.updateBoundingRadius(); body.updateMassProperties(); body.aabbNeedsUpdate = true; }
  // the rounds in your fist
  const palmAt = [0, 1].map(() => ({ p: new V3(), q: new Q(), v: new V3() })), FAN = [[0, 0], [-.0135, .001], [.0135, .001], [-.007, .0125], [.007, .0125], [0, .024]], UPR = new Q().setFromAxisAngle(new V3(1, 0, 0), -Math.PI / 2), fistI = [REVOLVER.rounds().shell, REVOLVER.rounds().slug].map((g, i) => { const o = new THREE.InstancedMesh(g, i ? M.copper : M.brass, 12); o.frustumCulled = false; o.visible = false; scene.add(o); return o; });
  function fists(dt, IN) {
    const any = six.fist[0] + six.fist[1] > 0; if (!any && !fistI[0].visible) return; for (const i of [0, 1]) { const c = IN[i], a = palmAt[i]; if (c) { if (dt > 0) a.v.lerp(v0.copy(c.pos).sub(a.p).divideScalar(dt), .4).clampLength(0, 6); a.p.copy(c.pos); a.q.copy(c.quat).multiply(UPR); } else if (six.fist[i]) six.fist[i] = 0;
      for (let k = 0; k < 6; k++) { const on = k < six.fist[i]; if (on) m4.compose(v0.set(FAN[k][0], -.012 - FAN[k][1] * .3, -.042 - FAN[k][1]).multiplyScalar(K()).applyQuaternion(c.quat).add(c.pos), a.q, v1.setScalar(K())); for (const o of fistI) o.setMatrixAt(i * 6 + k, on ? m4 : NIL); } }
    for (const o of fistI) { o.visible = any; o.instanceMatrix.needsUpdate = true; }
  }

  /* ---------- hands ---------- */
  const SLIDE_AT = new V3(0, .066, .022), STEADY_AT = new V3(-.004, -.012, -.022), BASE_AT = MC.clone().addScaledVector(UP, -MAGLEN / 2 - .004);
  // squeeze of hand i at p (world). Returns true if it took hold of something of the gun's
  let worn = true;   // (off: you left it at home)
  function tryGrab(i, p, quat) {
    if (!worn && S.where !== 'hand') return false;
    if (S.where === 'hand') {
      if (i === S.main) return true; if (S.role) return false; const l = toGun(p), opt = []; if (long()) { const f = v0.set(...kind.fore), z = clamp(l.z, f.z - .1, f.z + .12); if (Math.hypot(l.x, l.y - f.y, l.z - z) > .13) return false; S.role = 'steady'; S.other = 1 - S.main; S.from = l.clone(); S.x0 = 0; out({ kind: 'touch', hand: i }); return true; }
      if (turns()) { const c = l.distanceTo(six.middle()), e = l.distanceTo(STEADY_AT), role = c < .085 && c < e + .02 ? 'crane' : e < .1 ? 'steady' : null; if (!role) return six.want ? handful(i, p) : false; S.role = role; S.other = 1 - S.main; S.from = l.clone(); S.x0 = 0; out({ kind: 'touch', hand: i }); return true; }
      const z = clamp(l.z, -.11, .045), ds = Math.hypot(l.x, l.y - .068, l.z - z); if (ds < .062 && l.y > .03) opt.push(['slide', ds - .01]);
      if (S.mag) { const d = l.distanceTo(BASE_AT.clone().addScaledVector(UP, -S.mag.t)); if (d < .06) opt.push(['mag', d]); } { const d = l.distanceTo(STEADY_AT); if (d < .085) opt.push(['steady', d + .015]); }
      opt.sort((a, b) => a[1] - b[1]); if (opt.length) { S.role = opt[0][0]; S.other = 1 - S.main; S.from = l.clone(); S.x0 = S.x; if (S.mag) S.t0 = S.mag.t; out({ kind: 'touch', hand: i }); return true; }
    } else {
      const g = S.where === 'holster' ? hipPos(HOLSTER) : S.pos; if (Math.min(p.distanceTo(g), S.where === 'loose' ? p.distanceTo(toWorld(SLIDE_AT.clone().setZ(-.04))) : 9) < (S.where === 'holster' ? .15 : .1) * NEAR()) { S.where = 'hand'; S.main = i; S.role = null; S.ready = false; park(item, -58); S.blend = 0; S.fromP = S.pos.clone(); S.fromQ = S.quat.clone(); out({ kind: 'draw', hand: i }); return true; }
    }
    if (turns()) return handful(i, p);
    if (!long() && !props.held[i] && p.distanceTo(hipPos(POUCH)) < .13 * NEAR()) { const m = freshMag(); if (!m) return false; holdMag(i, m, p, quat); out({ kind: 'magout', hand: i }); return true; }
    return false;
  }
  // as many rounds from the pouch as there are empty chambers (six, if they're all full)
  function handful(i, p) { if (six.fist[i] || props.held[i] || p.distanceTo(hipPos(POUCH)) > .14 * NEAR()) return false; six.fill(i, six.room() || 6); out({ kind: 'magout', hand: i }); out({ kind: 'rounds', hand: i }); return true; }
  function spill(i) { const n = six.fist[i]; six.fist[i] = 0; for (let k = 0; k < n; k++) { const at = palmAt[i]; eject(true, at.p.clone().add(v0.set(rnd(-.015, .015), rnd(-.01, .01), rnd(-.015, .015))), at.q, at.v.clone().add(v0.set(rnd(-.3, .3), rnd(0, .3), rnd(-.3, .3))), true); } }
  // put a magazine in hand i the way you'd hold it to load: bullets forward, its top out past the thumb
  const MAGHOLD = UP.clone().multiplyScalar(.022);
  function holdMag(i, m, p, quat, keep) { const b = m.item.body; m.item.parked = false; m.where = 'loose'; m.born = performance.now(); if (!keep) { const q = quat.clone().multiply(GRIP.clone().invert()), c = MAGHOLD.clone().applyQuaternion(q).add(p); b.position.set(c.x, c.y, c.z); b.quaternion.set(q.x, q.y, q.z, q.w); } b.velocity.set(0, 0, 0); b.wakeUp(); props.take(i, { pos: p.clone(), quat: quat.clone() }, { item: m.item, prop: true }); m.obj.position.set(b.position.x, b.position.y, b.position.z); m.obj.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); }
  function letGo(i) {
    if (six.fist[i]) { spill(i); return; }
    if (S.where !== 'hand') return;
    if (S.role && i === S.other) { S.role = null; return; }
    if (i !== S.main) return;
    if (S.role === 'steady') { S.main = S.other; S.role = null; S.ready = false; return; }        // it stays in the other hand
    S.role = null; const h = hipPos(HOLSTER); if (S.pos.distanceTo(h) < (long() ? .3 : .2) * NEAR()) { S.where = 'holster'; S.main = -1; out({ kind: 'holster', hand: i }); return; }
    S.where = 'loose'; S.main = -1; item.parked = false; body.position.set(S.pos.x, S.pos.y, S.pos.z); body.quaternion.set(S.quat.x, S.quat.y, S.quat.z, S.quat.w); const v = S.vel.clone(); if (v.length() > 9) v.setLength(9); body.velocity.set(v.x, v.y, v.z); body.angularVelocity.set(0, 0, 0); body.wakeUp();
  }
  const holds = i => six.fist[i] ? 'rounds' : S.where === 'hand' && (i === S.main ? 'main' : S.role && i === S.other ? S.role : null);
  function dropMag() { const m = S.mag; if (!m || other() || S.where !== 'hand' || (S.role === 'mag')) return; if (m.t < .004) out({ kind: 'magdrop' }); m.free = true; m.v = Math.max(m.v || 0, .35); m.t = Math.max(m.t, .004); }
  function slideStop() { if (S.lock) { S.lock = false; out({ kind: 'release' }); } }

  /* ---------- how it works ---------- */
  function strip() { const m = S.mag; if (S.chamber || !m || m.t > .004 || !m.n) return; m.n--; show(m); S.chamber = 'live'; }
  function throwOut() { if (!S.chamber) return; const live = S.chamber === 'live', v = dirW(new V3(rnd(1.5, 2.3), rnd(1.2, 1.9), rnd(.15, .7))).add(S.vel); eject(live, toWorld(PORT.clone().setZ(PORT.z + S.x * .4)), S.quat, live ? v.multiplyScalar(.6) : v); S.chamber = null; }
  function atRear() { throwOut(); S.cocked = true; if (!S.racked) { S.racked = true; out({ kind: 'rear' }); } }
  // one of the owner's: straight from the chamber, as fast as it's made to
  function blast() {
    const d = kind, n = d.pellets || 1, p = toWorld(v1.set(...d.muzzle)).clone(); S.shots++; S.wait = 1 / (d.rate * (POW.rapid ? 2 : 1));
    for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), r = (d.spread || 0) * Math.sqrt(Math.random()); launch(p, dirW(new V3(Math.cos(a) * r, Math.sin(a) * r, -1).normalize()), d.dmg, d.speed); }
    const dir = dirW(new V3(0, 0, -1)), two = S.role === 'steady', k = d.kick * (two ? .62 : 1); S.vk += k * 5; S.vb += k * .9; S.flash = .045 + Math.min(.03, d.kick * .012); S.roll = rnd(0, 6.28); puff(p, dir, d.auto ? 1 : 5); eject(false, toWorld(v1.set(...d.port)), S.quat, dirW(new V3(rnd(1.5, 2.3), rnd(1.2, 1.9), rnd(.15, .7))).add(S.vel)); out({ kind: 'fire', pos: p, dir, two, gun: d });
  }
  // the revolver's: whatever was under the hammer. A long flame, and a little out of the gap at the sides
  function bang() {
    const d = kind, p = toWorld(v1.set(...d.muzzle)).clone(), dir = dirW(new V3(0, 0, -1)), two = S.role === 'steady', k = d.kick * (two ? .62 : 1); S.shots++; launch(p, dir, d.dmg, d.speed); S.vk += k * 5; S.vb += k * .9; S.flash = .075; S.roll = rnd(0, 6.28); puff(p, dir, 5); for (const s of [-1, 1]) puff(toWorld(v1.set(s * .014, REVOLVER.BORE, -.078)), dirW(new V3(s, .3, 0)), 1); out({ kind: 'fire', pos: p, dir, two, gun: d });
  }
  function fire() {
    S.cocked = false; if (S.chamber !== 'live') { out({ kind: 'dry' }); return; }
    S.chamber = 'spent'; S.shots++; const gk = kind ? kind.kick : 1, d = dirW(new V3(0, 0, -1)), p = toWorld(new V3(0, BORE, MUZZLE)); launch(p, d, kind ? kind.dmg : 1); S.vx = 3.4; S.auto = true;
    const two = S.role === 'steady'; S.vk += (two ? 3.1 : 5.4) * gk; S.vb += (two ? .55 : .9) * gk; if ((kind || POW.endless) && S.mag) { S.mag.n = CAP; show(S.mag); } S.flash = .045; S.roll = rnd(0, 6.28); puff(p, d, 3); puff(toWorld(PORT), dirW(new V3(.6, .8, 0)), 1); out({ kind: 'fire', pos: p, dir: d, two });
  }
  /* in: [left, right], each { pos (palm), quat (controller grip), aim (where it points), trig, a, b } or null.
     dt: your time. wdt: the world's. */
  function update(dt, wdt, IN) {
    const h = S.where === 'hand' ? IN[S.main] : null, was = S.pos.clone();
    if (S.where === 'hand' && h) {
      const q = h.aim ? h.aim.clone() : h.quat.clone().multiply(GRIP.clone().invert()), p = h.at || h.pos;
      // recoil: a spring at the wrist
      const w = 23; for (let k = 0; k < 2; k++) { const s = dt / 2; S.vk += (-w * w * S.kick - 1.5 * w * S.vk) * s; S.kick += S.vk * s; S.vb += (-w * w * S.back - 1.6 * w * S.vb) * s; S.back += S.vb * s; }
      q.multiply(q0.setFromAxisAngle(v0.set(1, 0, 0), S.kick)); if (long() && S.role === 'steady' && IN[S.other] && !h.aimed) {   // a long gun points from one hand to the other
        const f = v1.set(...kind.fore).normalize().applyQuaternion(q), to = v2.copy(IN[S.other].pos).sub(p); if (to.length() > .08 * K() && f.angleTo(to.normalize()) < 1.3) q.premultiply(q0.setFromUnitVectors(f, to)); }
      S.quat.copy(q); S.pos.copy(p).add(v0.set(0, S.kick * .02, S.back).multiplyScalar(K()).applyQuaternion(q));
      if (S.blend < 1) { S.blend = Math.min(1, S.blend + dt * 9); S.pos.lerpVectors(S.fromP, S.pos.clone(), S.blend); S.quat.copy(S.fromQ.clone().slerp(S.quat, S.blend)); }
      S.trig = h.trig; const lh = IN[S.other];
      if (h.a && !S.wasA) { if (turns()) six.latch(); else dropMag(); } if (h.b && !S.wasB) { if (turns()) six.spin(); else slideStop(); } S.wasA = h.a; S.wasB = h.b;
      if (!turns()) S.wait = Math.max(0, (S.wait || 0) - dt); if (h.trig < .3) S.ready = true; const auto = kind ? kind.auto : POW.rapid;
      if (turns()) { if (S.role === 'crane' && lh) { const l = toGun(lh.pos); if (six.want ? l.x - S.from.x > .028 : S.from.x - l.x > .03) { six.latch(); S.role = null; } } }
      else if (long()) { if (h.trig > .62 && (S.ready || auto || POW.rapid) && S.blend >= 1 && !S.wait) { S.ready = false; blast(); } }
      else if (h.trig > .62 && (S.ready || (auto && S.x < .0015 && S.cocked && S.chamber === 'live')) && S.blend >= 1) { S.ready = false; if (S.x < .0015 && S.cocked) fire(); }
      if (S.role && lh) {
        const l = toGun(lh.pos);
        if (S.role === 'slide') { S.x = clamp(S.x0 + l.z - S.from.z, 0, TRAVEL + .002); S.vx = 0; S.auto = false; if (S.x > .004 && S.lock) { S.lock = S.lock && S.x < TRAVEL * .985; } if (S.x < TRAVEL * .3) S.racked = false; if (S.x > TRAVEL * .94) atRear(); if (S.x < TRAVEL * .55 && S.lastX > TRAVEL * .55) strip(); }
        else if (S.role === 'mag' && S.mag) {
          const m = S.mag, pull = -l.clone().sub(S.from).dot(UP); let t = S.t0 + pull; if (m.t < .002 && !m.free) t = pull > .016 ? pull : 0;          // a tug to get it past the catch
          t = Math.max(0, t); if (m.t < .002 && t > .002) out({ kind: 'magdrop' }); if (m.t >= .002 && t < .0035) { t = 0; m.free = false; S.t0 = 0; S.from.copy(l); out({ kind: 'magin' }); } m.t = t; m.v = 0;
          if (t > OUT) { S.role = null; placeMag(m); S.mag = null; holdMag(S.other, m, lh.pos, lh.quat, false); out({ kind: 'magout', hand: S.other }); }
        }
      }
      // a magazine in the other hand, brought up to the well: it goes onto the rails and slides
      if (!S.mag && !S.role && !other()) for (const i of [0, 1]) { const k = props.held[i]; if (i === S.main || !k || !k.item.mag || !IN[i]) continue; const m = k.item.mag, r = toGun(m.obj.position).sub(MC), t = -r.dot(UP), off = r.clone().addScaledVector(UP, t).length(), ang = m.obj.quaternion.angleTo(S.quat);
        if (t > .04 && t < OUT - .004 && off < .032 && ang < .75) { props.drop(i); seat(m); m.t = t; m.free = true; S.role = 'mag'; S.other = i; S.from = toGun(IN[i].pos); S.t0 = t; out({ kind: 'rail', hand: i }); } }
    } else if (S.where === 'holster') { mount(gun, HOLSTER); S.pos.copy(gun.position); S.quat.copy(gun.quaternion); S.trig = 0; S.kick = S.vk = S.back = S.vb = 0; }
    else if (S.where === 'loose') { S.pos.set(body.position.x, body.position.y, body.position.z); S.quat.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w); if (S.pos.y < -8) { S.where = 'holster'; park(item, -58); } S.trig = 0; }
    if (dt > 0) S.vel.lerp(v0.copy(S.pos).sub(was).divideScalar(dt), .4);
    // a loose magazine slides out of the grip by its own weight
    const m = S.mag; if (m && m.free && S.role !== 'mag' && !other()) { m.v = (m.v || 0) + 9.8 * UP.clone().applyQuaternion(S.quat).y * wdt; m.t += m.v * wdt; if (m.t < 0) { m.t = 0; m.v = 0; } if (m.t > OUT) { placeMag(m); freeMag(m, S.vel.clone().add(UP.clone().applyQuaternion(S.quat).multiplyScalar(-m.v))); } }
    // the slide on its own: blown back by a shot, driven forward by its spring, or held open
    if (S.role !== 'slide' && !other()) for (let k = 0, s = wdt / 4; k < 4 && s > 0; k++) {
      if (S.lock) { S.x = TRAVEL * .965; S.vx = 0; break; }
      S.vx -= 95 * s; if (S.vx < -2.3) S.vx = -2.3; const x1 = S.x; S.x += S.vx * s;
      if (S.x >= TRAVEL) { S.x = TRAVEL; S.vx = Math.min(S.vx, -.2); atRear(); }
      const empty = S.mag && S.mag.t < .004 && !S.mag.n && !S.chamber; if (S.vx < 0 && S.x > TRAVEL * .85 && empty) { S.lock = true; S.x = TRAVEL * .965; S.vx = 0; out({ kind: 'lock' }); break; }
      if (x1 > TRAVEL * .55 && S.x <= TRAVEL * .55 && S.vx < 0) strip();
      if (S.x <= 0) { if (x1 > .004 || S.racked) out({ kind: 'close', auto: S.auto }); S.x = 0; S.vx = 0; S.racked = false; S.auto = false; }
    }
    S.lastX = S.x; six.update(turns() ? dt : 0, turns() ? wdt : 0, turns() && S.where === 'hand' ? h : null, IN); fists(dt, IN);
    // place everything
    gun.scale.setScalar(K()); gun.position.copy(S.pos); gun.quaternion.copy(S.quat); slide.position.z = S.x; trigger.rotation.x = -.36 * clamp(S.trig, 0, 1); trigger.rotation.x *= -1; hammer.rotation.x = S.cocked || S.x > .01 ? .95 : 0; stop.rotation.x = S.lock ? -.14 : 0;
    if (other()) slide.visible = trigger.visible = hammer.visible = stop.visible = false; chambered.visible = !!S.chamber; chambered.children[chambered.children.length - 1].visible = S.chamber === 'live';
    if (S.mag) placeMag(S.mag); mount(holster, HOLSTER); mount(pouch, POUCH); { const on = worn || S.where === 'hand'; gun.visible = worn || S.where !== 'holster'; holster.visible = pouch.visible = on && !long(); if (turns()) { holster.scale.x *= 1.22; holster.position.add(v0.set(0, .006, 0).multiplyScalar(K()).applyQuaternion(holster.quaternion)); } for (const o of packs) o.visible = !turns(); loops.visible = turns(); if (S.mag) S.mag.obj.visible = gun.visible && !other(); }
    // loose brass
    loose.forEach((L, i) => { const b = L.body; if (L.still && b.sleepState === 2) return; L.still = b.sleepState === 2; m4.compose(v0.set(b.position.x, b.position.y, b.position.z), q0.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), L.big ? BIG : ONE); caseI.setMatrixAt(i, L.live ? NIL : m4); for (const o of liveI) o.setMatrixAt(i, L.live ? m4 : NIL); caseI.instanceMatrix.needsUpdate = true; for (const o of liveI) o.instanceMatrix.needsUpdate = true; });
    fly(wdt); glow(dt);
  }
  function placeMag(m) { m.obj.scale.setScalar(K()); m.obj.position.copy(toWorld(v1.copy(MC).addScaledVector(UP, -m.t), v2)); if (m.offset) m.obj.position.add(m.offset); m.obj.quaternion.copy(S.quat); }

  /* ---------- bullets in flight ---------- */
  const SHOTS = 28, SPEED = 130, shots = [], slugI = new THREE.InstancedMesh(slugG, M.copper, SHOTS), streakI = new THREE.InstancedMesh(new THREE.CylinderGeometry(.0042, .0006, 1, 8, 1, true).rotateX(-Math.PI / 2).translate(0, 0, .5), new THREE.MeshBasicMaterial({ color: lin(0xffc46a), transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false }), SHOTS), ray = new THREE.Raycaster();
  for (const o of [slugI, streakI]) { o.frustumCulled = false; for (let i = 0; i < SHOTS; i++) o.setMatrixAt(i, NIL); scene.add(o); }
  let foes = null;   // (who else a bullet can meet: party.js)
  function ghost(p, d) { if (shots.length >= SHOTS) shots.shift(); shots.push({ p: p.clone(), d: d.clone(), v: SPEED, dmg: 0, far: 0, hits: 9, gone: 0, skip: null, ghost: true }); puff(p, d, 1); }   // somebody else's: it flies, and marks the walls
  function launch(p, d, dmg, v) { out({ kind: 'launch', pos: p, dir: d }); if (shots.length >= SHOTS) shots.shift(); shots.push({ p: p.clone(), d: d.clone(), v: v || SPEED, dmg: (dmg || 1) * POW.dmg, big: other() && !(kind && kind.pellets), far: 0, hits: 0, gone: 0, skip: null }); }
  // the first thing along a stretch of the flight: the yard, a loose thing, or the dummy
  function first(s, L) {
    let best = null; const w = world.sphereCast(s.p, s.d.clone().multiplyScalar(L), .004); if (w) best = { t: Math.max(0, w.t) * L, pos: w.pos, n: w.n, mat: w.mat, what: 'world' }; ray.set(s.p, s.d); ray.near = 0; const near = (o, r) => { v0.copy(o.position).sub(s.p); const a = clamp(v0.dot(s.d), 0, L); return v0.addScaledVector(s.d, -a).length() < r; };
    const hit = (o, r, what, ref) => { if (!near(o, r) || s.skip === ref) return; ray.far = best ? best.t : L; const h = ray.intersectObject(o, true).find(h => h.object.visible); if (h && (!best || h.distance < best.t)) best = { t: h.distance, pos: h.point.clone(), n: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : s.d.clone().negate(), what, ref }; };
    if (s.ghost) return best; if (foes) { const f = foes(s.p, s.d, best ? best.t : L); if (f && s.skip !== f.key) best = f; } for (const p of dummy.pieces) hit(p.obj, .5, 'dummy', p); for (const p of props.list) if (!p.parked && p.obj !== gun) hit(p.obj, .4, 'prop', p); return best;
  }
  function fly(dt) {
    for (const s of shots) { if (s.gone) { s.gone += dt; continue; } let L = s.v * dt;
      for (let k = 0; k < 4 && L > 0 && !s.gone; k++) { const h = first(s, L); if (!h) { s.p.addScaledVector(s.d, L); s.far += L; break; }
        s.far += h.t; L -= h.t; s.p.copy(h.pos).addScaledVector(s.d, .004);
        if (h.what === 'foe') { out({ kind: 'foe', ref: h.ref, pos: h.pos, dir: s.d.clone(), dmg: s.dmg }); s.hits++; if (s.hits < 3) { s.v *= .62; s.dmg *= .6; s.skip = h.key; } else s.gone = 1e-4; }
        else if (h.what === 'dummy') { const r = dummy.shoot(h.ref, h.pos, s.d, s.dmg, { big: s.big, far: s.far }); out({ kind: 'flesh', pos: h.pos, part: h.ref.name }); s.hits++; if (r && r.exit && s.hits < 3) { s.p.copy(r.exit).addScaledVector(s.d, .006); s.v *= .62; s.skip = h.ref; s.d.x += rnd(-.03, .03); s.d.y += rnd(-.03, .03); s.d.normalize(); } else s.gone = 1e-4; }
        else if (h.what === 'prop') { const b = h.ref.body, J = s.d.clone().multiplyScalar(2.4 * s.v / SPEED * Math.min(4, Math.sqrt(s.dmg))); b.wakeUp(); b.applyImpulse(new C.Vec3(J.x, J.y, J.z), new C.Vec3(h.pos.x, h.pos.y, h.pos.z)); out({ kind: 'hit', pos: h.pos, n: h.n, mat: h.ref.mat, loose: true, dir: s.d.clone() }); s.gone = 1e-4; }
        else { out({ kind: 'hit', pos: h.pos, n: h.n, mat: h.mat, dir: s.d.clone() }); const c = s.d.dot(h.n); if ((h.mat === 'stone' || h.mat === 'concrete' || h.mat === 'metal') && c > -.34 && !s.bounced) { s.bounced = true; s.d.addScaledVector(h.n, -2 * c).normalize(); s.p.copy(h.pos).addScaledVector(h.n, .01); s.v *= .5; } else s.gone = 1e-4; }
      }
      if (s.far > 160) s.gone = 1e-4; }
    for (let i = shots.length - 1; i >= 0; i--) if (shots[i].gone > .02) shots.splice(i, 1);
    for (let i = 0; i < SHOTS; i++) { const s = shots[i]; if (!s || s.gone) { slugI.setMatrixAt(i, NIL); streakI.setMatrixAt(i, NIL); continue; } q0.setFromUnitVectors(v1.set(0, 0, -1), s.d); slugI.setMatrixAt(i, m4.compose(s.p, q0, ONE)); streakI.setMatrixAt(i, m4.compose(s.p, q0, v1.set(1, 1, Math.min(1.1, s.far + .02)))); }
    slugI.instanceMatrix.needsUpdate = streakI.instanceMatrix.needsUpdate = true;
  }

  /* ---------- flash and smoke ---------- */
  const paint = f => { const c = document.createElement('canvas'); c.width = c.height = 128; f(c.getContext('2d')); return new THREE.CanvasTexture(c); };
  const flashT = paint(x => { x.translate(64, 64); let g = x.createRadialGradient(0, 0, 0, 0, 0, 62); g.addColorStop(0, 'rgba(255,250,225,1)'); g.addColorStop(.18, 'rgba(255,205,110,.85)'); g.addColorStop(.5, 'rgba(255,120,30,.22)'); g.addColorStop(1, 'rgba(255,80,0,0)'); x.fillStyle = g; x.fillRect(-64, -64, 128, 128); x.fillStyle = 'rgba(255,225,160,.8)'; for (let i = 0; i < 6; i++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(-5, 0); x.lineTo(0, -58 + (i % 2) * 20); x.lineTo(5, 0); x.fill(); } });
  const smokeT = paint(x => { for (let i = 0; i < 14; i++) { const a = Math.random() * 6.3, r = Math.random() * 26, X = 64 + Math.cos(a) * r, Y = 64 + Math.sin(a) * r, g = x.createRadialGradient(X, Y, 0, X, Y, 32); g.addColorStop(0, 'rgba(225,225,225,.17)'); g.addColorStop(1, 'rgba(225,225,225,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } });
  const fm = new THREE.MeshBasicMaterial({ map: flashT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), flash = new THREE.Group(); gun.add(flash); flash.position.set(0, BORE, MUZZLE); flash.visible = false;
  { const a = new THREE.Mesh(new THREE.PlaneGeometry(.17, .17), fm); a.position.z = -.012; const b = new THREE.Mesh(new THREE.PlaneGeometry(.2, .085), fm); b.position.z = -.075; b.rotation.y = Math.PI / 2; const c = b.clone(); c.rotation.set(0, Math.PI / 2, 0); c.rotateX(Math.PI / 2); flash.add(a, b, c); }
  const smoke = Array.from({ length: 12 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeT, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; scene.add(s); return { s, t: 9, v: new V3() }; }); let nextSmoke = 0;
  function puff(p, d, n) { for (let i = 0; i < n; i++) { const k = smoke[nextSmoke++ % smoke.length]; k.t = 0; k.s.position.copy(p).addScaledVector(d, i * .025); k.v.copy(d).multiplyScalar(rnd(.3, .9)).add(v0.set(rnd(-.1, .1), rnd(.05, .2), rnd(-.1, .1))); k.s.material.rotation = rnd(0, 6); k.g = rnd(.09, .2); } }
  function glow(dt) {
    S.flash = Math.max(0, (S.flash || 0) - dt); flash.visible = S.flash > 0; flash.rotation.z = S.roll || 0; flash.scale.setScalar(.75 + S.flash * 9);
    for (const k of smoke) { if (k.t > 1.3) { k.s.visible = false; continue; } k.t += dt; k.v.multiplyScalar(Math.max(0, 1 - 3.4 * dt)); k.v.y += .12 * dt; k.s.position.addScaledVector(k.v, dt); const u = Math.min(1, k.t / 1.3); k.s.visible = true; k.s.scale.setScalar(.025 + k.g * Math.sqrt(u)); k.s.material.opacity = .55 * (1 - u) * (1 - u); }
  }

  /* where each hand is on the gun, or null: { pos (what the fist is closed on), quat (as if a controller were held there), at: role, grip, trig } */
  const OVER = [new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(0, 0, 1), new V3(0, 1, 0), new V3(-1, 0, 0))), new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(0, 0, -1), new V3(0, 1, 0), new V3(1, 0, 0)))];
  const UNDER = [new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(0, 0, -1), new V3(0, -1, 0), new V3(-1, 0, 0))), new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(0, 0, 1), new V3(0, -1, 0), new V3(1, 0, 0)))];   // (palm up, under the barrel)
  // the holds, tuned by eye against the hand model: offset in the gun's frame, turn (in the grip's frame), how closed
  const HOLD = { main: { p: [.007, .004, .007], e: [0, 0, -.32], grip: .92, trig: .4, pull: .22, thumb: [-1.2, -.45, 0] }, steady: { p: [.016, -.006, -.012], e: [0, 0, -.5], grip: .72, trig: .72, thumb: [-.5, .1, 0] }, crane: { p: [-.006, -.004, 0], e: [0, 0, 0], grip: .5, trig: .45, thumb: [-1.05, .25, 0] }, slide: { p: [-.004, -.008, .004], e: [0, 0, 0], grip: .66, trig: .6, thumb: [-1.05, .25, 0] }, mag: { p: [0, -.02, .002], e: [0, 0, -.25], grip: .86, trig: .8, thumb: [-.7, .3, 0] } };
  const turnBy = (h, sd) => new Q().setFromEuler(new THREE.Euler(h.e[0], h.e[1] * sd, h.e[2] * sd));
  function handPoses() {
    const r = [null, null]; if (S.where !== 'hand') return r; const i = S.main, sd = i ? 1 : -1, at = (h, base, s) => toWorld(base.clone().add(v0.set(h.p[0] * s, h.p[1], h.p[2])));
    { const h = HOLD.main; r[i] = { pos: at(h, new V3(), sd), quat: S.quat.clone().multiply(GRIP).multiply(turnBy(h, sd)), role: 'main', thumb: h.thumb && [h.thumb[0], h.thumb[1] * sd, h.thumb[2] * sd], grip: h.grip, trig: h.trig + h.pull * S.trig }; }
    if (S.role) { const o = S.other, h = HOLD[S.role];
      if (long()) r[o] = { pos: toWorld(new V3(...kind.fore).add(new V3(0, -.004, 0))), hand: S.quat.clone().multiply(UNDER[o]), role: 'steady', thumb: [-.75, .35 * -sd, 0], grip: .62, trig: .6 };
      else if (S.role === 'steady') r[o] = { pos: at(h, new V3(), -sd), quat: S.quat.clone().multiply(GRIP).multiply(turnBy(h, -sd)), role: 'steady', thumb: h.thumb && [h.thumb[0], h.thumb[1] * -sd, h.thumb[2] * -sd], grip: h.grip, trig: h.trig };
      else if (S.role === 'crane') r[o] = { pos: at(h, six.middle(), -sd), hand: S.quat.clone().multiply(OVER[o]).multiply(turnBy(h, -sd)), role: 'crane', thumb: h.thumb && [h.thumb[0], h.thumb[1] * -sd, h.thumb[2] * -sd], grip: h.grip, trig: h.trig };
      else if (S.role === 'slide') r[o] = { pos: at(h, SLIDE_AT.clone().setZ(clamp(S.from.z - S.x0, -.1, .03) + S.x), -sd), hand: S.quat.clone().multiply(OVER[o]).multiply(turnBy(h, -sd)), role: 'slide', thumb: h.thumb && [h.thumb[0], h.thumb[1] * -sd, h.thumb[2] * -sd], grip: h.grip, trig: h.trig };
      else if (S.mag) { r[o] = { pos: at(h, MC.clone().addScaledVector(UP, -S.mag.t - MAGHOLD.length() - .024), -sd), quat: S.quat.clone().multiply(GRIP).multiply(turnBy(h, -sd)), role: 'mag', thumb: h.thumb && [h.thumb[0], h.thumb[1] * -sd, h.thumb[2] * -sd], grip: h.grip, trig: h.trig }; if (S.mag.offset) r[o].pos.add(S.mag.offset); } }
    return r;
  }
  function reset() { six.fist = [0, 0]; for (const m of mags) if (m !== S.mag && !props.held.some(h => h && h.item === m.item)) { m.where = 'spare'; m.obj.visible = false; park(m.item, -61 - mags.indexOf(m)); } loose.forEach((L, i) => { L.still = true; L.body.position.set(0, -70, 0); L.body.sleep(); for (const o of [caseI, ...liveI]) { o.setMatrixAt(i, NIL); o.instanceMatrix.needsUpdate = true; } }); if (S.where === 'loose') { S.where = 'holster'; park(item, -58); } }
  mags.slice(1).forEach(m => park(m.item, -61 - mags.indexOf(m)));
  // a copy of the pistol to put in somebody else's hand
  const copies = {}; function likeness(gold) {
    const key = gold ? 1 : 0; if (!copies[key]) { const g = new THREE.Group(), map = new Map(), G = { [M.slide.uuid]: [0xe9b04a, 1, .22], [M.poly.uuid]: [0x141416], [M.tread.uuid]: [0xe6d9b8], [M.steel.uuid]: [0xf4d58a] }; gun.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(gun.matrixWorld).invert();
      const walk = (o, m4) => { for (const c of o.children) { if (c === flash || c === chambered || Object.values(others).includes(c)) continue; c.updateMatrix(); const m = m4.clone().multiply(c.matrix); if (c.isMesh && !c.userData.src) { let k = map.get(c.material); if (!k) { k = c.material.clone(); const p = PLAIN.find(p => p[0] === c.material); if (p) { k.color.copy(p[1]); k.metalness = p[2]; k.roughness = p[3]; } const w = gold && G[c.material.uuid]; if (w) { k.color.copy(lin(w[0])); if (w[1] !== undefined) { k.metalness = w[1]; k.roughness = w[2]; } } map.set(c.material, k); } const q = new THREE.Mesh(c.geometry, k); q.applyMatrix4(m); q.castShadow = true; g.add(q); } walk(c, m); } }; walk(gun, new THREE.Matrix4()); MONKEY.bake(g); copies[key] = g; }
    return copies[key].clone();
  }
  return { ghost, likeness, set foes(f) { foes = f; }, setKind, get kind() { return kind; }, get long() { return long(); }, get wheel() { return turns() ? six : null; }, six, set worn(v) { worn = v; }, get worn() { return worn; }, S, HOLD, obj: gun, slide, mags, shots, loose, item, GRIP, UP, MC, BORE, HOLSTER, POUCH, TRAVEL, OUT, tryGrab, letGo, holds, dropMag, slideStop, freshMag, holdMag, seat, update, handPoses, reset, toWorld, toGun, hipPos, launch, show, CAP };
}
