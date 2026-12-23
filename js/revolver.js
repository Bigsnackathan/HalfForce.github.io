/* The Long Six: a made-up long-barrelled revolver that works like one. Six chambers, each of them empty, live or spent, and
   nothing decides what fires but which one is under the hammer. The trigger turns the cylinder one place and then drops the
   hammer on whatever is there. The cylinder swings out to the left on an arm: load as many as you like, spin it, snap it
   shut. Muzzle up, and the empties slide out of the back by their own weight.
   Same frame as the pistol (gun.js): the origin is the middle of the grip, -z down the barrel, +y up. */
const REVOLVER = (() => {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, TAU = Math.PI * 2, STEP = TAU / 6, BORE = .07, MUZZLE = .312, F0 = .03, F1 = .074, MID = (F0 + F1) / 2, RING = .0125, RAD = .0212, SWING = 1.76, LONG = .034;
  const HINGE = new V3(-.008, .0435 - .0125, 0), ARM = new V3(.008, BORE - RING - HINGE.y, -MID), rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, mod = (a, n) => ((a % n) + n) % n;
  const PROUD = new THREE.Matrix4().makeTranslation(0, 0, .0005), NIL = new THREE.Matrix4().makeScale(0, 0, 0), ONE = new V3(1, 1, 1), m4 = new THREE.Matrix4(), v0 = new V3(), v1 = new V3(), q0 = new Q();
  let G = null; function rounds() {   // a cartridge along -z with its rim at the origin: the case (open at the front) and the bullet
    if (G) return G; const t = prof => { const g = KIT.turn(prof, 14, { caps: false }); g.rotateX(-Math.PI / 2); return g; };
    return G = { shell: t([[.0001, 0], [.0018, 0], [.0019, .0005], [.0024, .0005], [.0025, 0], [.006, 0], [.0062, .0004], [.0062, .0013], [.0054, .0017], [.0054, .029], [.0048, .029], [.0047, .004], [.0001, .0035]]), slug: t([[.0047, .027], [.0053, .0295], [.0053, .0325], [.0046, .037], [.0032, .04], [.0001, .041]]) };
  }
  const place = k => { const a = Math.PI / 2 + k * STEP; return [Math.cos(a) * RING, Math.sin(a) * RING]; };
  /* the model: { root, crane, wheel, hammer, trigger, show(rounds, off) } */
  function model(T) {
    const { slab, mesh, tube, hoop, M } = T, root = new THREE.Group(), crane = new THREE.Group(), wheel = new THREE.Group(), hammer = new THREE.Group(), trigger = new THREE.Group(); root.add(crane, hammer, trigger); crane.position.copy(HINGE); crane.add(wheel); wheel.position.copy(ARM);
    const B = M.blued, cy = BORE - RING;
    // the frame: a window for the cylinder, the shield behind it, a hump over the hand
    mesh(slab([[-.03, .026], [-.041, .036], [-.043, .046], [-.034, .056], [-.018, .066], [-.004, .079], [.006, .0885], [.088, .0885], [.0915, .085], [.0915, .03], [.086, .0245], [.02, .0245]], .0165, .0022, [[[F0 - .0012, .0355], [F1 + .0016, .0355], [F1 + .0016, .0815], [F0 - .0012, .0815]]]), B, root);
    mesh(slab([[F0 - .0135, cy - .0165], [F0 - .0016, cy - .0195], [F0 - .0016, cy + .0195], [F0 - .0085, cy + .0185], [F0 - .0165, cy + .006]], .0335, .0036), B, root);
    // the grip: walnut, with a brass cap and a medal on each side
    T.grip(root, M.walnut, M.walnut); mesh(slab([[.0055, -.064], [-.0485, -.064], [-.0505, -.0695], [.0035, -.0705]], .0315, .0024), M.brass, root); for (const s of [-1, 1]) { const d = mesh(new THREE.CylinderGeometry(.0052, .0052, .002, 18).rotateZ(Math.PI / 2), M.brass, root, s * .0158, .012, .004); d.scale.set(1, 1, 1); }
    mesh(slab([[.024, .03], [.026, .012], [.034, .002], [.064, .001], [.076, .011], [.0795, .03]], .0095, .0018, [[[.031, .026], [.0735, .026], [.071, .0135], [.062, .0065], [.0375, .0065], [.0315, .014]]]), M.brass, root);
    // the barrel: a tapering tube, a rib along the top, the rod's housing under it
    mesh(tube(.0108, .0092, .088, MUZZLE, 22), B, root, 0, BORE); mesh(slab([[.088, BORE + .0075], [MUZZLE - .004, BORE + .0065], [MUZZLE - .004, .0845], [.088, .0885]], .0078, .0008), B, root); mesh(slab([[.088, .0485], [.094, .046], [.176, .049], [.186, .0555], [.19, .064], [.088, .064]], .0125, .0036), B, root); hoop(.0102, .0017, MUZZLE - .0015, root, B, BORE); mesh(tube(.0058, .0058, MUZZLE - .001, MUZZLE + .0004, 18), M.void, root, 0, BORE); hoop(.0118, .0016, .0935, root, M.brass, BORE); hoop(.0106, .0013, MUZZLE - .02, root, M.brass, BORE);
    for (let i = 0; i < 16; i++) mesh(slab([[.1 + i * .0125, .0883 - i * .00023], [.1015 + i * .0125, .0883 - i * .00023], [.1015 + i * .0125, .0868 - i * .00023], [.1 + i * .0125, .0868 - i * .00023]], .0062, 0), M.dark, root);
    { const c = document.createElement('canvas'); c.width = 512; c.height = 48; const x = c.getContext('2d'); x.fillStyle = '#e8c884'; x.font = '600 34px Georgia'; x.textBaseline = 'middle'; x.fillText('THE LONG SIX  ·  HALF FORCE', 4, 25); const t = new THREE.CanvasTexture(c); for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(.078, .0073), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .8, depthWrite: false })); p.rotation.y = s * Math.PI / 2; p.position.set(s * .0064, .0565, -.139); p.userData.keep = true; root.add(p); } }
    // sights: a notch, and a ramp with an ivory bead
    for (const s of [-1, 1]) mesh(slab([[.004, .088], [.018, .088], [.016, .0965], [.007, .0965]], .0046, .0005), M.dark, root, s * .0041); mesh(slab([[.268, .083], [.302, .0828], [.3, .0955], [.294, .0965]], .0034, .0005), M.dark, root); mesh(new THREE.SphereGeometry(.0019, 10, 8), M.bead, root, 0, .0952, -.2945);
    for (const [f, u, r] of [[.012, .034, .0021], [.083, .034, .0021], [-.014, .046, .0017]]) mesh(new THREE.CylinderGeometry(r, r, .0174, 12).rotateZ(Math.PI / 2), M.steel, root, 0, u, -f); mesh(slab([[.004, .05], [.018, .05], [.0185, .058], [.0055, .0585]], .0036, .0006), M.steel, root, -.0178);
    // the arm it swings on, and the rod
    mesh(tube(.0046, .0046, F1 - .002, .087, 12), M.steel, crane, 0, .001); mesh(slab([[F1 + .003, -.003], [.086, -.003], [.086, ARM.y + .004], [F1 + .003, ARM.y + .004]], .0082, .0012), M.steel, crane, .0035); mesh(tube(.0027, .0027, F1, .158, 10), M.steel, crane, ARM.x, ARM.y); mesh(tube(.0041, .0041, .156, .17, 12), M.steel, crane, ARM.x, ARM.y);
    // the cylinder: bored six times, fluted between
    { const S = new THREE.Shape(), n = 72; for (let i = 0; i <= n; i++) { const a = i / n * TAU, k = Math.cos((a - Math.PI / 2 - STEP / 2) * 6), r = RAD - .0026 * Math.max(0, (k - .35) / .65); S[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const rear = new THREE.Shape(); rear.absarc(0, 0, RAD, 0, TAU);
      for (const s of [S, rear]) for (let k = 0; k < 6; k++) { const [x, y] = place(k), h = new THREE.Path(); h.absarc(x, y, .0056, 0, TAU, true); s.holes.push(h); }
      const len = F1 - F0, cut = .013, a = new THREE.ExtrudeGeometry(S, { depth: len - cut, bevelEnabled: false, curveSegments: 14 }), b = new THREE.ExtrudeGeometry(rear, { depth: cut, bevelEnabled: false, curveSegments: 36 }); a.translate(0, 0, -len / 2); b.translate(0, 0, len / 2 - cut); mesh(a, B, wheel); mesh(b, B, wheel); mesh(tube(.0046, .0046, -len / 2 - .0008, -len / 2 + .003, 12), M.steel, wheel); mesh(tube(.0212, .0212, len / 2 - .0165, len / 2 - .0152, 36, 1), M.brass, wheel).scale.set(1.004, 1.004, 1);
      mesh(tube(.0215, .0215, -len / 2 + .0105, -len / 2 + .0118, 36, 1), M.brass, wheel); for (let k = 0; k < 6; k++) { const q = (k + .5) * STEP + Math.PI / 2, o = mesh(new THREE.BoxGeometry(.0012, .0034, .006), M.dark, wheel, Math.cos(q) * RAD, Math.sin(q) * RAD, len / 2 - .006); o.rotation.z = q; } }
    hammer.position.set(0, .05, .012); mesh(slab([[-.005, -.004], [.005, -.004], [.0062, .012], [.0115, .0185], [.0105, .0235], [.002, .0225], [-.008, .0295], [-.0195, .0305], [-.0205, .0275], [-.0105, .023], [-.0055, .012]], .0074, .0011), M.steel, hammer);
    trigger.position.set(0, .0305, -.0535); mesh(slab([[-.0035, .002], [.004, .002], [.0038, -.006], [.0015, -.014], [.0035, -.0215], [.0015, -.0235], [-.0028, -.0215], [-.0045, -.013], [-.004, -.005]], .0072, .0016), M.steel, trigger);
    const R = rounds(), shells = new THREE.InstancedMesh(R.shell, M.brass, 6), slugs = new THREE.InstancedMesh(R.slug, M.lead, 6), dents = new THREE.InstancedMesh(new THREE.CircleGeometry(.0026, 14), M.void, 6); for (const o of [shells, slugs, dents]) { o.frustumCulled = false; }
    const keep = root.children.filter(o => o.userData.keep); MONKEY.bake(wheel); MONKEY.bake(crane, [wheel]); MONKEY.bake(hammer); MONKEY.bake(trigger); MONKEY.bake(root, [crane, hammer, trigger, ...keep]); wheel.add(shells, slugs, dents);   // (a spent one has a black, burnt cap)
    const show = (L, off) => { for (let k = 0; k < 6; k++) { const [x, y] = place(k); m4.makeTranslation(x, y, (F1 - F0) / 2 + .0014 + (off ? off[k] : 0)); shells.setMatrixAt(k, L[k] ? m4 : NIL); slugs.setMatrixAt(k, L[k] === 2 ? m4 : NIL); dents.setMatrixAt(k, L[k] === 1 ? m4.multiply(PROUD) : NIL); } dents.instanceMatrix.needsUpdate = shells.instanceMatrix.needsUpdate = slugs.instanceMatrix.needsUpdate = true; };
    const W = { root, crane, wheel, hammer, trigger, show }; show([2, 2, 2, 2, 2, 2]); root.userData.wheel = W; return W;
  }

  /* how it works. o: { out, S, dir(v), at(v), local(p), eject(live, pos, quat, vel), fire(), K(), endless() } */
  function works(o) {
    const L = [2, 2, 2, 2, 2, 2], off = [0, 0, 0, 0, 0, 0], v = [0, 0, 0, 0, 0, 0], late = [0, 0, 0, 0, 0, 0]; let W = null, dirty = true;
    const R = { L, off, open: 0, want: false, ang: 0, va: 0, from: null, tr: 0, auto: false, down: true, spins: 0, up: 0, t: 0, fist: [0, 0], lt: [0, 0], near: [false, false], model: null };
    const under = () => mod(-Math.round(R.ang / STEP), 6), isOut = () => R.want && R.open > .92;
    function latch(v) { v = v === undefined ? !R.want : v; if (v === R.want) return; R.want = v; R.t = 0; R.from = null; R.auto = false; R.va *= v ? 1 : .25; o.out({ kind: v ? 'wheelout' : 'wheelslap' }); }
    // whatever it stops on, it stops on: nobody chooses
    function spin(way) { R.from = null; R.auto = false; R.va = (way || -1) * (24 + VAULT.fair() * 22); R.spins++; o.out({ kind: 'spin' }); }
    const mouth = v => (v || new V3()).set(ARM.x, ARM.y, 0).applyAxisAngle(v0.set(0, 0, 1), R.open * SWING).add(HINGE).setZ(-F0 + .012);   // behind the chambers, in the gun's frame
    const middle = v => mouth(v).setZ(-MID);
    const chamberAt = (k, v) => { const [x, y] = place(k); return (v || new V3()).set(x, y, 0).applyAxisAngle(v0.set(0, 0, 1), R.ang).add(ARM).setZ(0).applyAxisAngle(v0, R.open * SWING).add(HINGE).setZ(-F0 + .0014); };
    // one round into the empty chamber nearest p (the gun's frame)
    function load(p) { if (!isOut()) return -1; let b = -1, d = 9; for (let k = 0; k < 6; k++) { if (L[k]) continue; const e = p ? chamberAt(k, v1).distanceTo(p) : k; if (e < d) { d = e; b = k; } } if (b < 0) return -1; L[b] = 2; off[b] = .026; v[b] = -.22; late[b] = 0; dirty = true; o.out({ kind: 'load' }); return b; }
    const room = () => L.filter(k => !k).length;
    function update(dt, wdt, h, IN) {   // h: the hand that holds it, or null
      const S = o.S, inHand = !!h; if (!inHand) { if (S.where === 'holster' && R.want) latch(false); R.from = null; R.auto = false; }
      // out and in
      const was = R.open; R.t += dt; R.open = clamp(R.open + (R.want ? 1 : -1) * dt / .11, 0, 1); if (was < 1 && R.open === 1) o.out({ kind: 'wheelstop' }); if (was > 0 && R.open === 0) { const near = Math.round((R.ang + R.va * .04) / STEP) * STEP; R.ang = near; R.va = 0; for (let k = 0; k < 6; k++) { off[k] = 0; v[k] = 0; } dirty = true; o.out({ kind: 'wheelin' }); }
      // the trigger
      S.wait = Math.max(0, (S.wait || 0) - dt);
      if (inHand && !R.want && R.open === 0) {
        const again = o.rapid(); if (h.aimed) { if (h.trig > .6 && (S.ready || again) && !S.wait && S.blend >= 1 && !R.auto) { R.auto = true; } R.tr = R.auto ? Math.min(1, R.tr + dt / .09) : Math.max(0, R.tr - dt / .1); } else R.tr = h.trig;
        const go = S.blend >= 1 && !S.wait && (h.aimed ? R.auto : S.ready || again);
        if (go && R.tr > .06) {
          if (R.from === null) { R.from = Math.round(R.ang / STEP) * STEP; if (R.va) { R.from = Math.floor(R.ang / STEP) * STEP; } R.va = 0; } const t = clamp(R.tr / .6, 0, 1), to = R.from + STEP * t; R.ang += clamp(to - R.ang, -60 * dt, 60 * dt); 
          if (R.tr > .62) { R.ang = R.from + STEP; R.from = null; R.auto = false; S.ready = false; S.wait = again ? .09 : .1; R.fell = .12; const k = under(); if (L[k] === 2) { if (!o.endless()) L[k] = 1; dirty = true; o.fire(); } else o.out({ kind: 'dry' }); }
        } else R.from = null;
      } else R.tr = h ? h.trig : 0;
      R.fell = Math.max(0, (R.fell || 0) - dt);
      // turning: it runs down, ticks past each chamber, and drops into the nearest
      if (R.from === null) { const a = R.ang; if (R.va) { R.ang += R.va * dt; const s = Math.sign(R.va), f = Math.abs(R.va); R.va = s * Math.max(0, f - (2.2 + f * .95) * dt); if (Math.floor(a / STEP + .5) !== Math.floor(R.ang / STEP + .5)) o.out({ kind: 'tick', v: Math.min(1, f / 26) }); if (Math.abs(R.va) < 1.6) R.va = 0; } else { const n = Math.round(R.ang / STEP) * STEP; R.ang += (n - R.ang) * Math.min(1, dt * 22); } }
      // muzzle up: the empties go. Held straight up a while, the live ones too
      if (isOut()) { const y = o.dir(v1.set(0, 0, -1)).y; R.up = y > .93 ? R.up + wdt : 0; for (let k = 0; k < 6; k++) { if (!L[k]) continue; const falls = L[k] === 1 ? y > .4 : R.up > 1.1; if (falls) { late[k] = late[k] || rnd(.01, .16); if ((late[k] -= wdt) > 0) continue; late[k] = .0001; v[k] += 9.8 * y * .85 * wdt; } else { late[k] = 0; if (off[k] <= 0) continue; v[k] = Math.min(v[k], 0) - 6 * wdt; } off[k] += v[k] * wdt; dirty = true; if (off[k] <= 0) { off[k] = 0; v[k] = 0; } if (off[k] > LONG) { const live = L[k] === 2; L[k] = 0; o.eject(live, o.at(chamberAt(k).setZ(-F0 + off[k] - .012)), S.quat, o.dir(new V3(0, 0, v[k])).add(S.vel).add(v1.set(rnd(-.12, .12), 0, rnd(-.12, .12)))); off[k] = v[k] = late[k] = 0; o.out({ kind: 'shell' }); } } }
      else { R.up = 0; }
      if (inHand && !h.aimed) hands(dt, h, IN); else if (!inHand) { R.near = [false, false]; }
      if (!R.va && R.from === null) R.rest = under();
      if (W) { W.crane.rotation.z = (R.open * R.open * (3 - 2 * R.open)) * SWING; W.wheel.rotation.z = R.ang; W.hammer.rotation.x = R.fell ? 0 : R.from !== null ? .8 * clamp(R.tr / .6, 0, 1) : 0; W.trigger.rotation.x = .42 * clamp(R.tr, 0, 1); if (dirty) { dirty = false; W.show(L, off); } }
    }
    // the other hand (VR): a fistful of rounds goes in one by one, a palm swept over the cylinder spins it, a push shuts it; or a flick of the wrist
    const last = [null, null], lq = new Q(); let had = false;
    function hands(dt, h, IN) {
      const S = o.S; if (had && dt > 0) { const d = lq.clone().invert().multiply(S.quat), w = 2 * d.z * Math.sign(d.w || 1) / dt; R.roll = (R.roll || 0) + (w - (R.roll || 0)) * .5; if (isOut() && R.t > .4 && Math.abs(R.roll) > 10) latch(false); } lq.copy(S.quat); had = true;
      for (const i of [0, 1]) { const c = IN[i]; if (!c || i === S.main) { last[i] = null; R.lt[i] = 0; continue; } const p = o.local(c.pos), a = mouth(new V3()), d = p.distanceTo(a), mid = middle(new V3());
        if (R.fist[i] && isOut()) { R.lt[i] = d > .12 ? 0 : R.lt[i] - dt; if (d < .085 && R.lt[i] <= 0 && load(p) >= 0) { R.fist[i]--; R.lt[i] = .34; o.out({ kind: 'press', hand: i }); } }
        else if (R.fist[i]) R.lt[i] = 0; else if (last[i] && R.want && R.open === 1 && S.role !== 'crane' && dt > 0) { const w = p.clone().sub(last[i]).divideScalar(dt), r = p.clone().sub(mid); if (Math.hypot(r.x, r.y) < .075 && Math.abs(r.z) < .06 && Math.hypot(w.x, w.y) > .75) { r.z = 0; const l = Math.max(.02, r.length()), t = (r.x * w.y - r.y * w.x) / l; if (Math.abs(t) > .6 && Math.abs(R.va) < 12) { spin(Math.sign(t)); o.out({ kind: 'press', hand: i }); } } }
        last[i] = p; }
    }
    function fill(i, n) { R.fist[i] = n; R.lt[i] = 0; }
    return Object.assign(R, { latch, spin, load, room, isOut, under, mouth: () => mouth(new V3()), middle: () => middle(new V3()), chamberAt: k => chamberAt(k), update, fill, dirty: () => { dirty = true; }, use(m) { W = R.model = m; dirty = true; }, word: () => (R.want ? 1 : 0) + L.join('') + (R.rest || 0) + '.' + R.spins % 100 });
  }
  // the same gun in another player's hand: told only when something changes ("open, six chambers, which is up . spins")
  function puppet(root) {
    const W = root.userData.wheel, P = { open: 0, want: 0, ang: 0, va: 0, to: 0, spins: null };
    return { hear(s) { const m = /^([01])([0-2]{6})([0-5])\.(\d{1,2})$/.exec(s); if (!m) return; P.want = +m[1]; W.show([...m[2]].map(Number)); P.to = -m[3] * STEP; if (P.spins !== null && P.spins !== +m[4]) P.va = -34; P.spins = +m[4]; },
      update(dt) { P.open = clamp(P.open + (P.want ? 1 : -1) * dt / .11, 0, 1); if (P.va) { P.ang += P.va * dt; P.va = Math.min(0, P.va + (2.2 - P.va * .95) * dt); if (P.va > -2) P.va = 0; } else { const d = Math.atan2(Math.sin(P.to - P.ang), Math.cos(P.to - P.ang)); P.ang += d * Math.min(1, dt * 24); } W.crane.rotation.z = P.open * SWING; W.wheel.rotation.z = P.ang; }, P };
  }
  return { model, works, puppet, rounds, BORE, MUZZLE, MID, F0 };
})();
