/* EnvironmentEffectController: marks on the yard (dirt floor, stone and limewashed walls, timber, the training post,
   barrels), drawn as one instanced mesh of quads laid on the surface: one draw call for all of them.
   No textures: each mark's shape is generated in its fragment shader from its own seed with value noise sampled in
   metres (so a mark stretched along a skid is not a stretched texture), and its colour and gloss come from its kind,
   the surface it is on and its age: blood is glossy wet and spreads, then darkens and dries (soaking into dirt within
   seconds, staying glossy on stone for longer); dust scuffs fade; sword scratches on stone are pale, gouges in wood
   dark. Before a mark is placed its corners are checked against the real surface; a mark that would hang off an edge
   or float over a curve is shrunk until it fits (or not placed). Hits landing on a fresh mark grow it instead of
   piling new quads on top. When the budget is full the oldest marks fade out before their slot is reused. */
FX.SURF_ID = { dirt: 0, stone: 1, concrete: 1, wood: 2, iron: 3, metal: 3, cloth: 4 };
FX.EnvironmentEffectController = class {
  constructor(scene, world, dms, pools, Q) {
    this.world = world; this.dms = dms; this.Q = Q;
    const cap = FX.QUALITY.desktop.decals; this.cap = cap;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.a0 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);   // kind, seed, birth, strength
    this.a1 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);   // size x, size y, death, surface
    geo.setAttribute('aD0', this.a0); geo.setAttribute('aD1', this.a1);
    const mat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16, roughness: .5, metalness: 0 });
    const G = dms.G;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, G);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aD0, aD1; varying vec4 vD0, vD1; varying vec2 vQ, vM;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvD0 = aD0; vD1 = aD1; vQ = uv * 2. - 1.; vM = (uv - .5) * aD1.xy; transformed.xy *= aD1.xy;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFxTime, uFxOct; varying vec4 vD0, vD1; varying vec2 vQ, vM;\n' + FX.GLSL_NOISE)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + FX.DECAL_GLSL);
    };
    mat.customProgramCacheKey = () => 'fxdecal2';
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.receiveShadow = true; this.mesh.renderOrder = 1;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    // slot records (the pool hands out slot numbers; the oldest is stolen when full)
    this.pool = pools.create('decals', cap, i => ({ slot: i, pos: new THREE.Vector3(), n: new THREE.Vector3(), kind: 0, sx: 0, sy: 0, str: 0, birth: 0, _i: -1 }));
    this.pool.free.reverse();   // low slots first, so only the used part of the instance buffer is drawn
    this.tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), c: new THREE.Vector3(), s1: new THREE.Vector3(1, 1, 1), basis: new THREE.Matrix4() };
    this.layer = 0;
  }
  setQuality(Q) { this.Q = Q; this.pool.setLimit(Q.decals); this.flushCount(); }
  /* kind: 0 blood splat · 1 blood smear · 2 dust scuff · 3 scratch (stone) · 4 gouge (wood)
     pos, n: the surface point and its normal; tan: along-surface direction (the skid, the drop's travel), or null;
     sx: length along tan, sy: width (m); mat: the surface ('dirt', 'stone', 'wood', ...). */
  add(kind, pos, n, tan, sx, sy, mat, strength, camPos) {
    if (this.Q.farDecal && camPos && Math.max(sx, sy) < this.Q.farDecal && pos.distanceTo(camPos) > 8) return null;   // LOD: too small to see from here
    const now = this.dms.G.uFxTime.value, t = this.tmp;
    // a fresh mark of the same kind right here: grow it
    if (kind <= 2) for (const d of this.pool.live) {
      if (d.kind !== kind || now - d.birth > (kind === 2 ? 4 : 20) || d.n.dot(n) < .9) continue;
      // a fine drop joins a fresh mark within a few cm (the mark's own spatter dots stand for it)
      const lim = Math.max(d.sx, d.sy) * .45 + (Math.max(sx, sy) < .02 ? .05 : 0);
      if (d.pos.distanceToSquared(pos) < lim * lim) {
        const g = 1 + Math.min(.25, (sx * sy) / (d.sx * d.sy + 1e-6) * .3);
        if (this.cornersOn(d.pos, d.ax, d.ay, d.sx * g, d.sy * g)) { d.sx *= g; d.sy *= g; }
        d.str = Math.min(1, d.str + strength * .25); if (kind < 2) d.birth = Math.max(d.birth, now - 3);
        this.write(d); return d;
      }
    }
    // the mark's frame on the surface
    t.z.copy(n).normalize();
    if (tan && tan.lengthSq() > 1e-8) t.x.copy(tan).addScaledVector(t.z, -tan.dot(t.z));
    if (!tan || t.x.lengthSq() < 1e-8) FX.cone(t.z, Math.PI / 2, t.x).addScaledVector(t.z, -t.x.dot(t.z));   // no direction: any rotation
    t.x.normalize(); t.y.crossVectors(t.z, t.x);
    // shrink it until its corners lie on the surface
    let ok = false;
    for (let k = 0; k < 4; k++) { if (this.cornersOn(pos, t.x, t.y, sx, sy)) { ok = true; break; } sx *= .65; sy *= .65; if (Math.max(sx, sy) < .008) break; }
    if (!ok) return null;
    const d = this.pool.acquire(true); if (!d) return null;
    // as the budget fills, the oldest marks start to fade so reuse never pops
    if (this.pool.live.length > this.pool.limit * .9) this.fadeOldest(now);
    d.kind = kind; d.sx = sx; d.sy = sy; d.str = strength; d.birth = now; d.pos.copy(pos); d.n.copy(t.z); d.mat = mat; d.seed = Math.random() * 100;
    (d.ax || (d.ax = new THREE.Vector3())).copy(t.x); (d.ay || (d.ay = new THREE.Vector3())).copy(t.y);
    d.surf = FX.SURF_ID[mat] !== undefined ? FX.SURF_ID[mat] : 1;
    // how long it lasts: dust blows away, blood soaks into dirt slowly, marks on stone and wood stay until recycled
    d.death = kind === 2 ? now + FX.rand(25, 40) : 0;   // blood stays (until the budget is full and it's the oldest)
    this.layer = (this.layer + 1) % 8;
    t.basis.makeBasis(t.x, t.y, t.z); t.q.setFromRotationMatrix(t.basis);
    t.c.copy(pos).addScaledVector(t.z, .004 + this.layer * .0004);   // lifted clear of the surface: no flicker on the headset's depth buffer
    t.m.compose(t.c, t.q, t.s1);
    this.mesh.setMatrixAt(d.slot, t.m);
    this.write(d);
    return d;
  }
  // a fine drop landing near a fresh blood mark becomes part of it (no new quad): true if it joined one
  join(pos, within, gain) {
    const now = this.dms.G.uFxTime.value;
    for (const d of this.pool.live) if (d.kind === 0 && now - d.birth < 30 && d.pos.distanceToSquared(pos) < within * within) {
      // the drop adds to the pool: a little darker, a little wider (if it still lies on the surface)
      d.str = Math.min(1, d.str + gain);
      if (Math.max(d.sx, d.sy) < .4 && this.cornersOn(d.pos, d.ax, d.ay, d.sx * 1.025, d.sy * 1.025)) { d.sx *= 1.025; d.sy *= 1.025; }
      d.birth = Math.max(d.birth, now - 4); this.write(d); return true;
    }
    return false;
  }
  write(d) {
    this.a0.setXYZW(d.slot, d.kind, d.seed, d.birth, d.str);
    this.a1.setXYZW(d.slot, d.sx, d.sy, d.death || 0, d.surf);
    this.a0.needsUpdate = this.a1.needsUpdate = true; this.mesh.instanceMatrix.needsUpdate = true;
    this.flushCount();
  }
  flushCount() {
    let hi = 0; for (const d of this.pool.live) hi = Math.max(hi, d.slot + 1);
    this.mesh.count = hi;
    // slots in the free list beyond nothing: hide them (zero size)
    for (const d of this.pool.free) if (d.slot < hi) { this.a1.setXYZW(d.slot, 0, 0, 0, 0); this.a1.needsUpdate = true; }
  }
  fadeOldest(now) {
    let o = null; for (const d of this.pool.live) if (!o || d.birth < o.birth) o = d;
    if (o && (!o.death || o.death > now + 3)) { o.death = now + 3; this.a1.setZ(o.slot, o.death); this.a1.needsUpdate = true; }
  }
  // all four corners and the edge midpoints within a few mm of a surface (not hanging in the air)
  cornersOn(pos, x, y, sx, sy) {
    const c = this.tmp.c, W = this.world;
    for (const [u, v] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5], [0, .5], [0, -.5], [.5, 0], [-.5, 0]]) {
      c.copy(pos).addScaledVector(x, u * sx).addScaledVector(y, v * sy);
      if (W.distance(c, .1) > .012) return false;
    }
    return true;
  }
  clear() { this.pool.clear(); this.flushCount(); }
};

FX.DECAL_GLSL = `
{
  float kind = vD0.x, seed = vD0.y, birth = vD0.z, str = vD0.w, death = vD1.z, surf = vD1.w;
  float age = max(uFxTime - birth, 0.);
  if (vD1.x <= 0.) discard;
  float sc = 1. / max(min(vD1.x, vD1.y), .01);                   // noise in metres, the same in both directions
  vec3 q3 = vec3(vM * sc, seed);
  float n = fxN(q3 * 3.) ;
  if (uFxOct > 1.5) n = n * .62 + fxN(q3 * 8.3 + 2.) * .38;
  float dist = length(vQ), a = 0.;
  vec3 col = vec3(0.); float rough = .8, pw = 0.;
  if (kind < 1.5) {
    float grow = mix(.6, 1., smoothstep(0., .35, age));            // it spreads as it lands
    float w = exp(-age / (surf < .5 ? 40. : 150.));                // wet → dry: fast on dirt (it soaks in), slow on stone
    if (kind < .5) {
      float core = 1. - smoothstep(.5, .66, dist / grow + (n - .5) * .55);
      float sat = step(.84, fxN(q3 * 11. + 5.)) * (1. - smoothstep(.62, .98, dist));
      float thick = 1. - smoothstep(0., .6, dist / grow + (n - .5) * .3);
      a = max(core, sat * .95);
      col = mix(vec3(.085, .011, .008), vec3(.24, .006, .005), w) * (1. - thick * .3);
      // the rim of a dried pool is darker
      col *= 1. - (1. - w) * .3 * smoothstep(.35, .55, dist / grow) * (1. - smoothstep(.55, .66, dist / grow));
    } else {                                                     // a smear: streaks along the drag
      float streak = .45 + .55 * fxN(vec3(vM.y * sc * 9., seed, 0.));
      a = (1. - smoothstep(.55, 1., abs(vQ.y) + (n - .5) * .5)) * (1. - smoothstep(.35, 1., abs(vQ.x) + (n - .5) * .3)) * streak;
      col = mix(vec3(.085, .011, .008), vec3(.2, .006, .005), w);
    }
    rough = mix(.88, surf < .5 ? .45 : .1, w);
    if (kind < .5) { float pool = smoothstep(.62, .2, dist / grow + (n - .5) * .5) * w * smoothstep(.03, .12, min(vD1.x, vD1.y)); pw = pool; col *= 1. - .35 * pool; }
    if (surf < .5) { col *= .36; rough = mix(mix(.96, .8, w), .36, pw); a = min(1., a * 1.3); }                         // dirt drinks it: darker, flatter
  } else if (kind < 2.5) {                                       // dust scuff
    a = (1. - smoothstep(.15, 1., dist + (n - .5) * .7)) * .55;
    col = surf < .5 ? vec3(.17, .125, .085) : vec3(.36, .31, .25);
    rough = 1.;
  } else {                                                       // scratch (stone, pale) / gouge (wood, dark)
    float line = 1. - smoothstep(.05, .4, abs(vQ.y) + (n - .5) * .35);
    a = line * (1. - smoothstep(.6, 1., abs(vQ.x))) * (.6 + .4 * fxN(vec3(vM.x * sc * 6., seed, 1.)));
    col = kind < 3.5 ? vec3(.30, .28, .25) : vec3(.07, .045, .028);
    rough = .9;
  }
  a *= str * smoothstep(0., .08, age);
  if (death > 0.) a *= 1. - smoothstep(death - 3., death, uFxTime);
  if (a < .01) discard;
  diffuseColor = vec4(col, min(a, 1.));
  roughnessFactor = rough; metalnessFactor = 0.;
}`;
