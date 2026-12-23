/* The effects framework, put together. Everything talks through impact events (ImpactDetectionSystem): physics
   contacts, cuts, hands planting on the ground. This file decides, for each kind of meeting, what it looks like:

     sword → dummy      a spray from the struck side, thrown the way the blade was moving; a scuff where it landed;
                        blood on the blade at the point of contact
     cut                bursts both ways off the cut plane and along the stroke, bits of tissue, padding fibres, a smear along the
                        blade; both halves keep their marks and their cut faces bleed (RagdollEffectIntegration)
     dummy → yard       dust (dirt), grit (stone), a scuff on the floor, dirt on the cloth that hit it, and if that
                        cloth was wet, a smear of blood left behind on the floor
     sword → yard       sparks and a pale scratch on stone, splinters and a gouge in wood, dust on dirt
     hand → yard        a puff of dust and a little dirt on the knuckles; a bloody hand leaves a print
     hand ↔ dummy       wet blood rubs off from one onto the other
     particle → surface blood marks where each drop actually lands (yard decals, or a stain on the cloth, leather,
                        fur or steel it hit), with a crown of smaller drops off hard landings
   Strength, size, count and direction all come from the event (speed along the normal, relative velocity, energy,
   materials), and everything is randomised within those, so no two hits look the same. */
function makeFX(o) {
  const V3 = THREE.Vector3, C = (r, g, b) => new THREE.Color(r, g, b);
  let Q = FX.QUALITY.desktop;
  const pools = new FX.EffectPoolingManager();
  const impacts = new FX.ImpactDetectionSystem(o.phys);
  const dms = new FX.DynamicMaterialSystem();
  const clothing = new FX.ClothingMaterialController(o.renderer);
  const ch = new FX.CharacterEffectController(dms, clothing, Q);
  const ps = new FX.ProceduralParticleSystem(o.scene, o.world, pools, Q);
  const env = new FX.EnvironmentEffectController(o.scene, o.world, dms, pools, Q);
  // colours are linear (the renderer outputs sRGB)
  const pal = {
    blood: [C(.30, .008, .006), C(.14, .003, .003)],
    fluff: [C(.80, .76, .66), C(.95, .93, .88)],
    artery: [C(.42, .010, .008), C(.24, .005, .004)],
    gib: [C(.20, .008, .008), C(.32, .035, .028)],
    spark: [C(1, .5, .12), C(1, .78, .35)],
    splinter: [C(.40, .28, .16), C(.58, .43, .27)],
    dust: { dirt: [C(.40, .33, .25), C(.55, .47, .37)], stone: [C(.45, .43, .40), C(.60, .58, .55)], wood: [C(.32, .24, .15), C(.45, .35, .24)] },
    grit: [C(.28, .27, .25), C(.52, .50, .47)],
  };
  pal.dust.concrete = pal.dust.stone; pal.dust.iron = pal.dust.stone; pal.dust.cloth = pal.dust.dirt;
  const sheets = new FX.BloodSheets(o.scene, o.world, dms, ps, o.renderer, pal), runners = new FX.BloodRunners(ch, ps, sheets, o.world, pools, pal); ch.runners = runners; ps.extra = put => runners.draw(put);
  const ragdoll = new FX.RagdollEffectIntegration(ch, ps, pools, Q, pal);

  // the bodies we put marks on
  ch.attachMonkey(o.avatar.mk, 'player');
  ch.attach(o.sword.obj, { tag: 'sword', name: 'sword' });
  let dummyMk = null;

  const t = { a: new V3(), b: new V3(), c: new V3(), up: new V3(0, 1, 0) };
  const tangent = (v, n, out) => out.copy(v).addScaledVector(n, -v.dot(n));
  const isHard = m => m === 'stone' || m === 'concrete' || m === 'iron' || m === 'metal';
  const bodyVel = b => b ? new V3(b.velocity.x, b.velocity.y, b.velocity.z) : new V3();

  /* ---------- impacts ---------- */
  function swordOnDummy(ev) {
    const vn = ev.normalSpeed, I = ev.intensity; if (vn < 1.6) return;
    const out = ev.normal.clone().negate();                   // from the dummy toward the blade
    const tg = tangent(ev.relVel, ev.normal, new V3()), ts = tg.length();
    const dir = out.clone().add(ts > .1 ? tg.multiplyScalar(.8 / ts) : t.a.set(0, 0, 0)).normalize();
    if (vn > 2.3) {
      ps.spawn('blood', ev.pos, { count: 4 + 30 * I, dir, spread: .75, speed: [.5, 1.2 + 3.2 * I], size: [.0005, .0028 + .002 * I], inherit: bodyVel(ev.b.body).multiplyScalar(.8), colors: pal.blood });
      markBlade(ev.pos, 1.2, .01 + .01 * I, .9, .4);
    }
    if (vn > 3.2) ps.spawn('fluff', ev.pos, { count: 2 + 8 * I, dir: out, spread: 1.2, speed: [.2, 1 + I], size: [.002, .006], colors: pal.fluff, jitter: .02 });
    if (ev.b.obj) ch.mark(ev.b.obj, ev.pos, tg.clone().normalize().multiplyScalar(1.2), .035 + .05 * I, 2, .8, 0);
  }
  function swordOnWorld(ev, loose) {
    const vn = ev.normalSpeed, I = ev.intensity, mat = ev.b.mat; if (vn < 1.2) return;
    const n = ev.normal.clone().negate(), tg = tangent(ev.relVel, n, new V3()), ts = tg.length();
    const along = ts > .05 ? tg.clone().divideScalar(ts) : null;
    const dir = along ? n.clone().add(along.clone().multiplyScalar(1.2)).normalize() : n;
    if (isHard(mat)) {
      if (ev.speed > 2.2) ps.spawn('spark', ev.pos, { count: 4 + 22 * I, dir, spread: .9, speed: [1, 2.5 + 4 * I], size: [.0004, .001], colors: pal.spark, min: 2 });
      ps.spawn('grit', ev.pos, { count: 1 + 5 * I, dir: n, spread: 1, speed: [.4, 1.5], size: [.0008, .0025], colors: pal.grit });
      if (!loose) env.add(3, ev.pos, n, along, .03 + .16 * I + ts * .02, .005 + .004 * I, mat, .8, ps.camPos);
    } else if (mat === 'wood') {
      ps.spawn('splinter', ev.pos, { count: 2 + 10 * I, dir: n, spread: 1, speed: [.5, 1.6 + 2 * I], size: [.0008, .0022], colors: pal.splinter });
      if (!loose) env.add(4, ev.pos, n, along, .025 + .1 * I, .006 + .004 * I, mat, .85, ps.camPos);
    } else {
      ps.spawn('dust', ev.pos, { count: 4 + 16 * I, dir: n, spread: 1.2, speed: [.2, .8 + I], size: [.0015, .0045], colors: pal.dust[mat] || pal.dust.dirt });
      if (ev.a.obj) ch.mark(ev.a.obj, ev.pos, null, .03, 1, .7, 0);
    }
    if (!loose) transfer(ev.a.obj, ev.pos, n, tg, mat, .6);
  }
  function dummyOnWorld(ev) {
    const vn = ev.normalSpeed, I = ev.intensity, mat = ev.b.mat; if (vn < .9) return;
    const n = ev.normal.clone().negate(), tg = tangent(ev.relVel, n, new V3());
    ps.spawn('dust', ev.pos, { count: 3 + 22 * I, dir: n, spread: 1.3, speed: [.2, .6 + 1.6 * I], size: [.002, .006], colors: pal.dust[mat] || pal.dust.dirt, jitter: .03 });
    if (isHard(mat) && vn > 2) ps.spawn('grit', ev.pos, { count: 2 + 5 * I, dir: n, spread: 1, speed: [.3, 1.2], size: [.0008, .002], colors: pal.grit });
    { const got = sheets.press(ev.pos, .05 + .05 * I, n); if (got > .03 && ev.a.obj) { ch.mark(ev.a.obj, ev.pos, tg, .04, 0, Math.min(1, .35 + got), .4); if (vn > 1.4) ps.spawn('blood', ev.pos, { count: 8 + 26 * I, dir: n, spread: 1.2, speed: [.4, 1 + 2 * I], size: [.0009, .0034], colors: pal.blood }); } }
    env.add(2, ev.pos, n, tg, .07 + .16 * I + tg.length() * .05, .06 + .1 * I, mat, .7 + .3 * I, ps.camPos);
    if (ev.a.obj) ch.mark(ev.a.obj, ev.pos, tg.clone().normalize(), .03 + .05 * I, mat === 'dirt' ? 1 : 2, .55 + .4 * I, 0);
    transfer(ev.a.obj, ev.pos, n, tg, mat, 1);
  }
  function handOnDummy(ev) {
    const hand = ev.b.obj, part = ev.a.obj; if (!hand || !part) return;
    const wd = ch.wetAt(part, ev.pos), wh = ch.wetAt(hand, ev.pos);
    if (wd > .15) ch.mark(hand, ev.pos, null, .03, 0, Math.min(1, wd * 1.2), 0);
    if (wh > .15) ch.mark(part, ev.pos, null, .035, 0, Math.min(1, wh * 1.2), 0);
    if (ev.normalSpeed > 2.5) ps.spawn('fluff', ev.pos, { count: 1 + 4 * ev.intensity, dir: ev.normal.clone().negate(), spread: 1.3, speed: [.2, .8], size: [.002, .005], colors: pal.fluff });
  }
  // wet blood on a body rubbing off where it touched the yard: a smear along the skid (or a print)
  function transfer(obj, pos, n, tg, mat, k) {
    if (!obj) return;
    const w = ch.wetAt(obj, pos); if (w < .15) return;
    const ts = tg.length();
    const f = .16 + .5 * Math.min(1, w * 1.2) * k; if (ts > .4) { for (let i = 0; i < 4; i++) if (!sheets.pour(pos.clone().addScaledVector(tg, (i / 3 - .5) * Math.min(.22, .04 + ts * .05) / ts), 0, .016 + .01 * Math.random(), n, tg, mat, f)) break; } else sheets.pour(pos, 0, .022 + .014 * Math.random(), n, null, mat, f);
  }
  function cut(ev) {
    const I = THREE.MathUtils.clamp((ev.speed || 3) / 6, .3, 1), n = ev.normal, swing = ev.dir.lengthSq() > 1e-6 ? ev.dir.clone().normalize() : t.up.clone();
    const inherit = ev.bodies && ev.bodies[0] ? bodyVel(ev.bodies[0]).multiplyScalar(.7) : null;
    for (const s of [1, -1]) {
      const d = n.clone().multiplyScalar(s * .75).add(swing.clone().multiplyScalar(.6)).normalize();
      ps.spawn('blood', ev.pos, { count: 22 + 40 * I, dir: d, spread: .85, speed: [.4, 1.8 + 3 * I], size: [.0007, .0055], inherit, colors: pal.blood, jitter: .02, min: 8 });
    }
    ps.spawn('blood', ev.pos, { count: 8 + 10 * I, dir: swing, spread: .35, speed: [1.5, 2.5 + 2.5 * I], size: [.0015, .004], inherit, colors: pal.blood });
    ps.spawn('gib', ev.pos, { count: 6 + 14 * I, dir: swing, spread: 1.1, speed: [.6, 2 + 2 * I], size: [.0025, .0068], inherit, colors: pal.gib, jitter: .03, min: 3 });
    { // sheets of blood off the blade, along the swing and off to each side
      const side = n.clone().cross(swing).normalize(), big = /^(torso|head)/.test(ev.cut), m = big ? 6 : 4;
      for (let k = 0; k < m; k++) { const a = swing.clone().multiplyScalar(FX.rand(.5, 1)).addScaledVector(n, FX.rand(-.8, .8)).addScaledVector(side, FX.rand(-.6, .6)).addScaledVector(t.up, FX.rand(.1, .7)).normalize(), b = a.clone().addScaledVector(side, FX.rand(-.5, .5)).addScaledVector(t.up, FX.rand(-.2, .4)).normalize(), s = (1.1 + 2.2 * I) * FX.rand(.6, 1.1);
        a.multiplyScalar(s * .35); b.multiplyScalar(s); if (inherit) { a.add(inherit); b.add(inherit); } ps.strand(ev.pos.clone().addScaledVector(side, FX.rand(-.05, .05)), a, b, big ? 15 : 11, FX.rand(.0022, .0046), pal.blood); }
    }
    ps.spawn('fluff', ev.pos, { count: 1 + 2 * I, dir: t.up, spread: 1.5, speed: [.3, 1.2 + I], size: [.002, .005], colors: pal.fluff, jitter: .04 });
    // the blade wears the cut: a smear along its edge where it went through
    markBlade(ev.pos, 2.2, .016 + .01 * I, 1, .5);
    wetBlade(1); ragdoll.onCut(ev);
  }
  /* a mark on the blade near world point p. The contact was found during the physics step and the blade has moved
     on since (fast: 15 cm in a frame of a hard swing), so the point is taken onto the blade in the sword's own frame */
  function markBlade(p, alongBlade, r, strength, spat) {
    const sw = o.sword.obj, c = ch.get(sw); if (!c) return;
    const l = c.toLocal(p, t.b);
    l.set(THREE.MathUtils.clamp(l.x, -.018, .018), THREE.MathUtils.clamp(l.y, .13, .86), 0);
    c.add(l.clone(), new V3(0, alongBlade, 0), r, 0, strength, spat, 3);
  }
  function plant(ev) {
    const sp = ev.speed || 0, mat = ev.mat || 'dirt', n = ev.n || t.up;
    if (sp > .5 && (mat === 'dirt' || Math.random() < .3)) ps.spawn('dust', ev.pos, { count: 1 + 7 * Math.min(1, sp / 3), dir: n, spread: 1.3, speed: [.1, .3 + sp * .25], size: [.0012, .0035], colors: pal.dust[mat] || pal.dust.dirt });
    if (ev.hand) {
      if (mat === 'dirt' && Math.random() < .3) ch.mark(ev.hand, ev.pos, null, .02 + .01 * Math.random(), 1, .18, 0);
      const w = ch.wetAt(ev.hand, ev.pos);
      const got = sheets.press(ev.pos, .045, n); if (got > .04) { ch.mark(ev.hand, ev.pos, null, .034, 0, Math.min(1, .3 + got), .2); if (sp > .8) ps.spawn('blood', ev.pos, { count: 3 + 10 * Math.min(1, got) * Math.min(1, sp / 3), dir: n, spread: 1.25, speed: [.3, .7 + sp * .35], size: [.0008, .0028], colors: pal.blood }); }   // a hand down in a pool: it splashes, parts, and comes away red
      else if (w > .15) for (const [a, b, r] of [[0, 0, .022], [.018, .022, .01], [-.004, .03, .01], [-.024, .02, .01]]) sheets.pour(ev.pos.clone().add(t.a.set(a, 0, -b)), 0, r, n, null, mat, .16 + .4 * Math.min(1, w));
    }
    if (sp > 2.5 && mat === 'dirt' && Math.random() < .35) env.add(2, ev.pos, n, ev.fwd || null, .06, .05, mat, .45, ps.camPos);
  }
  /* A bloody blade: drops run off the point, and a fast swing throws them off in an arc along its path. */
  const blade = { wet: 0, drip: 0, acc: 0, was: new V3(), v: new V3(), ok: false };
  const wetBlade = k => { blade.wet = Math.min(1, blade.wet + k * .5); };
  function bladeBlood(dt) {
    const S = o.sword.S, tip = S.blade && S.blade[1]; if (!tip) return;
    if (blade.ok && dt > 0) blade.v.copy(tip).sub(blade.was).divideScalar(dt); blade.was.copy(tip); blade.ok = true;
    if (blade.wet < .03 || S.state === 'mounted') return;
    const sp = blade.v.length(); blade.wet -= dt * (.045 + (sp > 4 ? .5 : 0));
    blade.drip -= dt * (.4 + blade.wet);
    if (blade.drip <= 0 && sp < 3) { blade.drip = FX.rand(.12, .4); const low = S.blade[0].y < tip.y ? S.blade[0] : tip; ps.spawn('blood', low, { count: 1, min: 1, noLod: true, dir: t.a.set(0, -1, 0), spread: .1, speed: [0, .1], size: [.0022, .0038], sizeK: 1, colors: pal.blood }); }
    if (sp > 4 && sp < 40) {
      blade.acc += Math.min(sp, 14) * blade.wet * dt * 16 * Q.spawn; const n = Math.floor(blade.acc); blade.acc -= n;
      for (let i = 0; i < n; i++) ps.spawn('blood', S.blade[0].clone().lerp(tip, .45 + .55 * Math.random()), { count: 1, min: 1, noLod: true, dir: blade.v, spread: .22, speed: [sp * .35, sp * .7], size: [.001, .0034], colors: pal.blood });
    }
  }

  /* ---------- wounds ---------- */
  const pieceBody = obj => { const p = o.dummy.pieceOf && o.dummy.pieceOf(obj); return p ? p.body : null; };
  // a gash: the opening grows along the cut line as it deepens; it bleeds more the deeper it goes
  // the real surface of a part where a blow went in (the contact point can sit on its collision box, off the cloth)
  const ray = new THREE.Raycaster(); ray.layers.enableAll();
  function surfaceHit(obj, at, dirIn) {
    const c = ch.get(obj); if (!c) return null;
    ray.set(at.clone().addScaledVector(dirIn, -.15), dirIn); ray.near = 0; ray.far = .4;
    const h = ray.intersectObjects(c.meshes, false).find(h => !h.object.userData.cap) || null;
    if (!h) return null;
    return { p: h.point, n: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : dirIn.clone().negate() };
  }
  function wound(ev) {
    const obj = ev.obj, c = ch.get(obj), sh = surfaceHit(obj, ev.at, ev.dirIn);
    if (sh) ev.at = sh.p;
    const out = sh ? sh.n.clone() : ev.dirIn.clone().negate();
    // the gash runs where the cut's plane meets the surface
    const line = new V3().crossVectors(ev.n, out); if (line.lengthSq() < 1e-6) line.crossVectors(ev.n, ev.dirIn); if (line.lengthSq() < 1e-6) line.set(0, 1, 0); line.normalize();
    const r = .008 + ev.frac * .016 + ev.depth * .05, half = Math.min(.15, .025 + ev.depth * .9), el = Math.max(0, half / r - 1);
    if (c) {
      const lp = c.toLocal(ev.at.clone().addScaledVector(out, -.004), new V3()), ld = line.clone().transformDirection(c.U.uFxInv.value).multiplyScalar(el);
      if (ev.carved) {
        if (ev.w && ev.w.stain && c.stains.includes(ev.w.stain)) { c.stains.splice(c.stains.indexOf(ev.w.stain), 1); ev.w.stain = null; c.upload(); }
        if (ev.kind === 'slash' || Math.random() < .12) c.add(lp, ld.clone().normalize().multiplyScalar(Math.min(2.5, el * .6)), .013 + ev.depth * .1, 0, .95, .7);
      }
      const st = ev.w && ev.w.stain;
      if (st && c.stains.includes(st)) { st.c.lerp(lp, .3); st.r = r; st.dir.copy(ld); st.str = .5 + .5 * ev.frac; c.upload(); }
      else if (ev.w && !ev.carved) ev.w.stain = c.add(lp, ld, r, 3, .5 + .5 * ev.frac, 0);
    }
    const body = pieceBody(obj), inherit = body ? bodyVel(body) : null;
    if (ev.kind === 'slash') {
      for (const sgn of [1, -1]) ps.spawn('blood', ev.at, { count: 5 + 220 * ev.gain, dir: out.clone().addScaledVector(ev.n, sgn * .6).normalize(), spread: .6, speed: [.6, 1.4 + ev.speed * .45], size: [.0006, .004], inherit, colors: pal.blood, min: 3 });
      if (ev.gain > .05) ps.spawn('gib', ev.at, { count: 1 + 30 * (ev.gain - .05), dir: out, spread: .9, speed: [.5, 1.8], size: [.002, .006], inherit, colors: pal.gib });
    } else ps.spawn('blood', ev.at, { count: 1 + 2 * Math.random(), dir: out, spread: .9, speed: [.2, .9], size: [.0006, .0025], inherit, colors: pal.blood });
    ragdoll.bleed(obj, ev.at, out, half, 60 + 220 * ev.frac, FX.rand(7, 13) * (.5 + ev.frac), body);
    for (const a of ev.arteries || []) { const g = ch.get(a.obj); if (g) ragdoll.spurt(a.obj, g.toLocal(a.p, new V3()), out.clone().transformDirection(g.U.uFxInv.value), a.r, pieceBody(a.obj)); }
    if (ev.own === false) return;   // (somebody else's blade)
    wetBlade(ev.kind === 'slash' ? 1 : .25);
    // the blade is bloodied where it bit
    markBlade(ev.at, 1.5, .012 + ev.depth * .1, .9, .3);
  }
  function stab(ev) {
    const obj = ev.obj, sh = surfaceHit(obj, ev.at, ev.axis); if (sh) ev.at = sh.p;
    const out = ev.axis.clone().negate();
    ch.mark(obj, ev.at.clone().addScaledVector(ev.axis, .004), null, .014 + Math.min(.01, ev.speed * .002), 4, .95, 0);
    const body = pieceBody(obj), inherit = body ? bodyVel(body) : null;
    ps.spawn('blood', ev.at, { count: 14 + ev.speed * 6, dir: out, spread: 1.1, speed: [.5, 1.2 + ev.speed * .4], size: [.0006, .0035], inherit, colors: pal.blood, min: 6 });
    ragdoll.bleed(obj, ev.at, out, .03, 160, FX.rand(9, 14), body);
  }
  // pulled out: a gush from the hole, and the blade comes out red as far as it went in
  function unstab(ev) {
    wetBlade(1);
    const obj = ev.obj, out = ev.axis.clone().negate();
    const body = pieceBody(obj), inherit = body ? bodyVel(body) : null;
    ps.spawn('blood', ev.at, { count: 40, dir: out, spread: .55, speed: [.6, 2.6], size: [.0008, .0045], inherit, colors: pal.blood, min: 12 });
    ragdoll.bleed(obj, ev.at, out, .035, 220, FX.rand(8, 13), body);
    const sw = o.sword.obj, c = ch.get(sw); if (!c) return;
    const S = o.sword.S, L = o.sword.L;
    const depth = Math.max(.05, Math.min(L.TIP - L.BLADE0, ev.depth || .2));
    c.add(new V3(0, L.TIP - depth / 2, 0), new V3(0, Math.max(0, depth / 2 / .022 - 1), 0), .022, 0, 1, .3, 3);
  }
  const counts = { contact: 0, cut: 0, plant: 0 };
  impacts.on(ev => {
    counts[ev.type] = (counts[ev.type] || 0) + 1;
    if (ev.type === 'redress') { const c = ch.get(ev.obj); if (c) c.adopt(ev.obj); return; }   // its meshes were rebuilt
    if (ev.type === 'spill') {        // an organ slid out: it is wet, it drips, and it leaves a trail
      ch.attach(ev.obj, { tag: 'dummy', name: 'organ' }); const p = ev.obj.position.clone();
      ps.spawn('blood', p, { count: 26, dir: t.up, spread: 1.6, speed: [.2, 1.3], size: [.001, .004], inherit: bodyVel(ev.body).multiplyScalar(.6), colors: pal.blood, jitter: .03, min: 6 });
      ragdoll.bleed(ev.obj, p, new V3(0, -1, 0), .03, 70, FX.rand(5, 8), ev.body); return;
    }
    if (ev.type === 'fork') { for (const f of ev.fork) for (const o2 of f.objs) if (o2) ch.fork(f.from, o2); return; }
    if (ev.type === 'rip') {          // the head coming off (rip.js)
      const p = ev.pos, B = (n, o) => ps.spawn('blood', p, Object.assign({ count: n, dir: t.up, spread: 1.6, speed: [.1, .9], size: [.0011, .0042], colors: pal.blood, jitter: .025, min: 1 }, o));
      if (ev.kind === 'drip') B(1, { noLod: true, dir: t.a.set(0, -1, 0), spread: .3, speed: [0, .15], size: [.0018, .0042], jitter: .004 });
      else if (ev.kind === 'split') B(8 + 5 * ev.n, { speed: [.2, .8 + .2 * ev.n], jitter: .03 });
      else if (ev.kind === 'snap' && ev.what === 'vessel') { B(16, { speed: [.6, 2.2], jitter: .006 }); if (ev.base && ev.a) ragdoll.spurt(ev.base.obj, ev.a.clone(), ev.n.clone().add(new V3((ev.a.x) * 3, .1, -.12)).normalize(), .005, ev.base.body); }
      else if (ev.kind === 'snap') B(7, { speed: [.3, 1.5], jitter: .01 });
      else if (ev.kind === 'pop') { B(15, { speed: [.3, 1.4] }); }
      else if (ev.kind === 'joint') B(26, { speed: [.4, 1.8], min: 6 });
      else {   // tear, spray, out: the big ones. Both open ends bleed
        const k = ev.size || 1, W = (o, s) => ev.n.clone().multiplyScalar(s).applyQuaternion(o.obj.quaternion), big = ev.kind !== 'out', q = ev.kind === 'spray' ? .4 : 1; if (!ev.n) return;
        B(Math.round((big ? 70 : 46) * k * q), { speed: [.5, 2.3], min: 12 }); ps.spawn('gib', p, { count: Math.round((big ? 8 : 12) * k * q), dir: t.up, spread: 1.6, speed: [.4, 1.9], size: [.002, .007], colors: pal.gib, jitter: .035, min: 3 });
        if (ev.base && ev.root) ragdoll.bleed(ev.base.obj, ev.root, W(ev.base, 1), .05, 130 * k * q, 7, ev.base.body); if (ev.mob) ragdoll.bleed(ev.mob.obj, ev.pos, W(ev.mob, -1), .05, 110 * k * q, 7, ev.mob.body);
      }
      return;
    }
    if (ev.type === 'shot') {         // a bullet through the dummy: a small hole going in, a big wet one coming out
      const obj = ev.obj, body = pieceBody(obj), inherit = body ? bodyVel(body) : null, back = ev.dir.clone().negate(), k = ev.head ? 1.7 : 1;
      ch.mark(obj, ev.at.clone().addScaledVector(ev.dir, .003), null, .0095, 4, 1, 0); ps.spawn('blood', ev.at, { count: 10, dir: back, spread: .8, speed: [.5, 2], size: [.0006, .0024], inherit, colors: pal.blood, min: 4 }); ps.spawn('fluff', ev.at, { count: 4, dir: back, spread: 1, speed: [.3, 1.2], size: [.0015, .004], colors: pal.fluff }); ragdoll.bleed(obj, ev.at, back, .02, 90, FX.rand(6, 10), body);
      if (ev.exit) { ch.mark(obj, ev.exit.clone().addScaledVector(ev.dir, -.003), null, .02 * k, 4, 1, 0); ps.spawn('blood', ev.exit, { count: Math.round(80 * k), noLod: true, dir: ev.dir, spread: .42, speed: [.6, 5.5], size: [.0012, .0052], inherit, colors: pal.blood, min: 40 }); ps.spawn('blood', ev.exit, { count: Math.round(26 * k), noLod: true, dir: ev.dir, spread: .7, speed: [.3, 2.4], size: [.003, .0078], inherit, colors: pal.blood, min: 14 }); ps.spawn('gib', ev.exit, { count: Math.round(6 * k), dir: ev.dir, spread: .7, speed: [1, 4.5], size: [.002, .006], colors: pal.gib, min: 2 }); ragdoll.bleed(obj, ev.exit, ev.dir, .035, 180 * k, FX.rand(8, 13), body); }
      return;
    }
    if (ev.type === 'headshot') {     // the wound itself is ready (headshot.js): it soaks round the edge and runs from all of it
      const obj = ev.obj, c = ch.get(obj); if (!c) return; c.adopt(obj); for (const s of c.stains.slice()) if (s.kind === 4) c.stains.splice(c.stains.indexOf(s), 1); c.upload(); const v = c.volume(), body = pieceBody(obj), inherit = body ? bodyVel(body).multiplyScalar(.7) : null, k = ev.model === 'burst' ? 1.6 : ev.model === 'split' ? 1.25 : .8, m = obj.matrixWorld; obj.updateMatrixWorld();
      for (const r of ev.rim) { v.dab(r.p, FX.rand(.006, .013) * (r.big ? 1.3 : .9), FX.rand(.5, .95), 1); if (r.big) for (let i = 0; i < 3; i++) v.dab(t.a.set(FX.rand(-1, 1), FX.rand(-1, 1), FX.rand(-1, 1)).multiplyScalar(.045).add(r.p), FX.rand(.0025, .009), FX.rand(.4, .8), .85); }
      for (const big of [true, false]) { const L = ev.rim.filter(r => r.big === big); if (!L.length) continue; const p = t.b.set(0, 0, 0), n = t.c.set(0, 0, 0); for (const r of L) { p.add(r.p); n.add(r.n); } p.divideScalar(L.length); n.normalize(); const w = p.clone().applyMatrix4(m), d = n.clone().transformDirection(m), E = ragdoll.bleed(obj, w, d, big ? .05 : .02, (big ? 210 : 70) * k, big ? 17 : 11, body); if (E) { E.rim = L; E.run = 0; }
        if (big) { ps.spawn('blood', w, { count: 60 * k, noLod: true, dir: d, spread: .8, speed: [.5, 3.6], size: [.0014, .0062], inherit, colors: pal.blood, jitter: .03, min: 24 }); ps.spawn('gib', w, { count: 9 * k, dir: d, spread: .85, speed: [.8, 3.8], size: [.003, .0095], inherit, colors: pal.gib, jitter: .025, min: 4 }); for (let i = 0; i < 5 * k; i++) { const a = d.clone().add(t.a.set(FX.rand(-.6, .6), FX.rand(-.1, .8), FX.rand(-.6, .6))).normalize(); ps.strand(w, a.clone().multiplyScalar(FX.rand(.3, .8)), a.multiplyScalar(FX.rand(1.4, 3.2)), 13, FX.rand(.0024, .0046), pal.blood); } } }
      return;
    }
    if (ev.type === 'bullet') {       // a bullet into the yard
      const n = ev.n, m = ev.mat, dir = n.clone().add(ev.dir.clone().addScaledVector(n, -2 * ev.dir.dot(n)).multiplyScalar(.5)).normalize();
      if (isHard(m) || m === 'metal') { ps.spawn('spark', ev.pos, { count: 18, dir, spread: .8, speed: [1.5, 6], size: [.0004, .001], colors: pal.spark, min: 4 }); ps.spawn('grit', ev.pos, { count: 14, dir: n, spread: .9, speed: [.6, 2.8], size: [.0008, .003], colors: pal.grit, min: 4 }); }
      else if (m === 'wood') ps.spawn('splinter', ev.pos, { count: 18, dir: n, spread: .9, speed: [.6, 3.2], size: [.0008, .0026], colors: pal.splinter, min: 5 });
      if (m !== 'wood') ps.spawn('dust', ev.pos, { count: 26, dir: n, spread: .7, speed: [.4, 2.6], size: [.0015, .005], colors: pal.dust[m] || pal.dust.dirt, min: 6 });
      if (!ev.loose) env.add(m === 'wood' ? 4 : 3, ev.pos, n, null, .017, .017, m, 1, ps.camPos); return;
    }
    if (ev.type === 'cut') return cut(ev);
    if (ev.type === 'wound') return wound(ev);
    if (ev.type === 'stab') return stab(ev);
    if (ev.type === 'unstab') return unstab(ev);
    if (ev.type === 'plant') return plant(ev);
    const A = ev.a.kind, B = ev.b.kind;
    if (A === 'sword' && B === 'dummy') swordOnDummy(ev);
    else if (A === 'sword' && B === 'static') swordOnWorld(ev);
    else if (A === 'sword' && B === 'prop') swordOnWorld(ev, true);
    else if (A === 'dummy' && B === 'static') dummyOnWorld(ev);
    else if ((A === 'prop' && B === 'static') || (A === 'static' && B === 'prop')) { if (ev.normalSpeed > .9) ps.spawn('dust', ev.pos, { count: 2 + 9 * ev.intensity, dir: t.up, spread: 1.3, speed: [.15, .4 + ev.intensity], size: [.0015, .0045], colors: pal.dust.dirt, jitter: .02 }); }
    else if (A === 'dummy' && B === 'hand') handOnDummy(ev);
  });

  /* ---------- particles meeting surfaces ---------- */
  ps.onLand = (P, h, vn) => {
    if (P.type === 'gib') { if (sheets.pour(h.pos.clone().addScaledVector(h.n, -P.r), 90 + P.r * 9000, P.r * 2.2, h.n, null, h.mat)) return; env.add(0, h.pos.clone().addScaledVector(h.n, -P.r), h.n, null, P.r * FX.rand(4, 7), P.r * FX.rand(4, 7), h.mat, .9, ps.camPos); return; }
    if (P.type !== 'blood') return;
    const vt = tangent(P.v, h.n, t.a), ts = vt.length();
    let s = Math.max(.006, P.r * (6 + Math.max(0, vn) * 2)) * FX.rand(.85, 1.2);
    const e = 1 + Math.min(2.2, ts / (Math.max(0, vn) + .5) * .9);
    { // it lands, flattens and spreads as far as the fall drives it; a real amount of blood, so enough drops make a pool
      const mm3 = 4.19 * Math.pow(P.r * 1000, 3) * 4.5, d = sheets.depth(h.pos, h.n); if (sheets.pour(h.pos.clone().addScaledVector(h.n, -P.r), mm3, d > .25 ? P.r * 2 : P.r * (1.9 + Math.min(3.2, Math.max(0, vn) * .55)), h.n, ts > .3 ? vt.clone().multiplyScalar(.75 / (Math.max(0, vn) + .5)) : null, h.mat)) {
        if (!P.sec && P.r > .0015 && vn > 1.8 && Math.random() < .8) { const q = h.n.clone(); if (ts > .05) q.addScaledVector(vt, .8 / ts); q.normalize(); ps.spawn('blood', h.pos.clone().addScaledVector(h.n, .003), { count: FX.rand(2, d > .25 ? 7 : 5), noLod: true, dir: q, spread: .95, speed: [vn * .1, vn * .34], size: [P.r * .16, P.r * .42], colors: pal.blood, sec: true }); }
        return; } }
    if (s < .016) { if (env.join(h.pos, .12, .04)) return; s *= 1.7; }   // a fine drop: part of a fresh mark nearby, or a small one of its own
    env.add(0, h.pos.clone().addScaledVector(h.n, -P.r), h.n, ts > .05 ? vt.clone() : null, s * e, s, h.mat, FX.rand(.8, 1), ps.camPos);
    // a hard landing throws a crown of finer drops
    if (!P.sec && P.r > .0015 && vn > 2.2 && Math.random() < .75) {
      const d = h.n.clone(); if (ts > .05) d.addScaledVector(vt, .8 / ts); d.normalize();
      ps.spawn('blood', h.pos.clone().addScaledVector(h.n, .003), { count: FX.rand(2, 5.5), noLod: true, dir: d, spread: .9, speed: [vn * .1, vn * .32], size: [P.r * .15, P.r * .4], colors: pal.blood, sec: true });
    }
  };
  ps.onMover = (P, m, point, n, mesh) => {
    const vn = Math.max(0, -P.v.dot(n)), vt = tangent(P.v, n, t.a), ts = vt.length(), sp = P.v.length() || 1;
    if (P.type === 'blood') {
      if (m.obj === o.sword.obj) markBlade(point, ts > .05 ? 1 : 0, Math.max(.006, P.r * (2.2 + vn * .6)), .95, 0);
      else ch.mark(m.obj, point.clone().addScaledVector(n, -.003), ts > .05 ? vt.clone().multiplyScalar(Math.min(2, ts / sp * 1.6) / ts) : null, Math.max(.012, P.r * (3.5 + vn)), 0, .95, P.r > .0018 ? .6 : 0, mesh);
    }
    else if (P.type === 'dust' && Math.random() < .15) ch.mark(m.obj, point, null, .012, 1, .2, 0, mesh);
  };

  /* ---------- per frame ---------- */
  let time = 0, ms = 0, frames = 0;
  const moverCache = new Map(), gaitWas = [0, 0];
  function update(dt, camPos) {
    const t0 = performance.now();
    time += dt; dms.update(time);
    if (o.dummy.mk !== dummyMk) {
      dummyMk = o.dummy.mk; ch.attachMonkey(dummyMk, 'dummy'); ragdoll.clear();
    }
    // desktop knuckle-walk: each hand landing is a plant on the yard
    if (o.gait && o.desktop && o.desktop()) o.gait.H.forEach((h, i) => {
      if (gaitWas[i] > 0 && h.swing === 0) {
        const hit = o.world.sphereCast(t.b.copy(h.pos).setY(h.pos.y + .2), t.c.set(0, -.4, 0), .02);
        impacts.emit({ type: 'plant', pos: h.pos.clone(), n: hit ? hit.n : t.up.clone(), mat: hit ? hit.mat : 'dirt', speed: o.gait.S.speed, hand: o.avatar.P[i ? 'handR' : 'handL'] });
      }
      gaitWas[i] = h.swing;
    });
    impacts.flush();
    runners.amount = ps.amount === undefined ? 1 : ps.amount; bladeBlood(dt); ragdoll.update(dt);
    ch.update(o.renderer, dt); runners.update(dt, time); sheets.update(dt);
    ps.movers = ch.movers(ps.movers, moverCache);
    if (camPos) ps.camPos.copy(camPos);
    ps.update(dt);
    ms += performance.now() - t0; frames++;
  }
  function setQuality(name) {
    Q = FX.QUALITY[name] || FX.QUALITY.desktop;
    dms.setQuality(Q); ps.setQuality(Q); env.setQuality(Q); ch.setQuality(Q); ragdoll.setQuality(Q); runners.setQuality(Q); sheets.setQuality(Q);
  }
  // a fresh round: the dummy is rebuilt (its marks go with it); your body and the sword are cleaned
  function cleanBodies() { blade.wet = 0; ch.clear('player'); ch.clear('sword'); ragdoll.clear(); runners.clear(); }
  function stats() {
    const s = pools.stats(); let stains = 0; for (const c of ch.ctrls.values()) stains += c.stains.length;
    const r = { quality: Q.name, pools: s, stains, surfaces: ch.ctrls.size, events: Object.assign({}, counts), msPerFrame: frames ? +(ms / frames).toFixed(3) : 0, materialClones: dms.clones };
    ms = 0; frames = 0; return r;
  }
  setQuality('desktop');
  { const c = env.clear.bind(env); env.clear = () => { c(); sheets.clear(); }; }
  return { sheets, runners, update, emit: ev => impacts.emit(ev), setQuality, cleanBodies, stats, impacts, ps, env, ch, ragdoll, dms, pools, pal, get Q() { return Q; } };
}
