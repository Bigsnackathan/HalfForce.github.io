/* DynamicMaterialSystem · SurfaceEffectController · ClothingMaterialController

   Marks on characters, clothing and the sword are not textures. Each body part (any rigid group of meshes) gets a
   SurfaceEffectController holding a short list of "stains" in the part's own frame: a centre, a radius, a direction
   it was struck from (which stretches the mark), a seed, a kind (blood, dirt, scuff), when it happened and how strong.
   The part's materials are swapped for clones of the originals with a shader patch that, for every pixel, works out in
   3D object space how much of each stain covers it, using value noise seeded per stain for the ragged edge, the
   spatter dots round it and the wicking into cloth. Object space means:
     - no UVs, so no seams and no stretching across UV islands, and it is the same density on every mesh of the part;
     - the mark rides with the part however it moves (walk cycle, ragdoll, being cut in two: both halves keep it).
   How a stain looks depends on the surface it lands on (ClothingMaterialController): quilted linen soaks it up and
   keeps its weave (the texture is multiplied, never replaced), leather and fur hold a glossy film, steel loses its
   metal shine under it. Wet blood is bright and glossy and dries over a minute or so to a dark matte brown with a
   darker rim, all by time in the shader: no per-frame material work. The original materials are never changed. */
FX.GLSL_NOISE = `
float fxH(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fxN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(fxH(i), fxH(i + vec3(1, 0, 0)), f.x), mix(fxH(i + vec3(0, 1, 0)), fxH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fxH(i + vec3(0, 0, 1)), fxH(i + vec3(1, 0, 1)), f.x), mix(fxH(i + vec3(0, 1, 1)), fxH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

FX.DynamicMaterialSystem = class {
  constructor() {
    this.G = { uFxTime: { value: 0 }, uFxOct: { value: 2 } };   // shared by every patched material
    this.orig = new WeakMap();                                   // clone → original
    this.clones = 0;
  }
  update(t) { this.G.uFxTime.value = t; }
  setQuality(Q) { this.G.uFxOct.value = Q.octaves; }
  origOf(m) { return this.orig.get(m) || m; }
  // a clone of `orig` that draws the stains of the controller whose uniforms are U, as surface type `surf`
  surfaceMaterial(orig, U, surf) {
    const m = orig.clone(), G = this.G;
    m.userData = Object.assign({}, orig.userData, { fxSurf: surf });
    const tissue = surf === 7;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, G, U, { uFxSurf: { value: m.userData.fxSurf } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uFxInv; varying vec3 vFxL;' + (tissue ? ' varying vec2 vFxT;' : ''))
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFxL = (uFxInv * modelMatrix * vec4(transformed, 1.0)).xyz;' + (tissue ? ' vFxT = uv;' : ''));
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uFxA[' + FX.STAIN_MAX + ']; uniform vec4 uFxB[' + FX.STAIN_MAX + ']; uniform vec4 uFxC[' + FX.STAIN_MAX + '];\nuniform int uFxN; uniform float uFxTime, uFxOct, uFxSurf; varying vec3 vFxL; uniform highp sampler3D uVol; uniform vec3 uVolMin, uVolInv; uniform float uVolOn; float fxHB = 0.;' + (tissue ? ' varying vec2 vFxT;' : '') + '\n' + FX.GLSL_NOISE)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + (tissue ? FX.TISSUE_GLSL : '') + FX.SURFACE_GLSL);
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (tissue ? FX.TISSUE_BUMP : '') + FX.BLOOD_BUMP);
    };
    m.customProgramCacheKey = () => tissue ? 'fxtissue3' : 'fxsurf5';
    this.orig.set(m, orig); this.clones++;
    return m;
  }
};

// per pixel: how much blood / dirt / scuff covers it, then the surface's response
FX.SURFACE_GLSL = `
{
  float th = 0.; if (uVolOn > .5) {                              // how much blood is on this spot (blood.js), and how fresh
    vec3 vq = (vFxL - uVolMin) * uVolInv; if (vq.x > 0. && vq.y > 0. && vq.z > 0. && vq.x < 1. && vq.y < 1. && vq.z < 1.) th = texture(uVol, vq).r; }
  float mb = 0., md = 0., ms = 0., wet = 0., rim = 0., gash = 0., hole = 0.;
  // fabric wicks (ragged, spreading edge); leather, fur and steel hold a cleaner edge
  bool absorb = uFxSurf < .5 || (uFxSurf > 3.5 && uFxSurf < 6.5);   // cloth, stuffing, felt soak it up; the rest hold a film
  float spread = absorb ? 1. : .55;
  for (int i = 0; i < ${FX.STAIN_MAX}; i++) {
    if (i >= uFxN) break;
    vec4 A = uFxA[i]; vec3 d = vFxL - A.xyz; float r = A.w, dd = dot(d, d);
    vec4 B = uFxB[i]; vec4 C = uFxC[i];
    float reach = r * (1. + length(B.xyz));
    if (dd > reach * reach * 4.) continue;
    float age = max(uFxTime - C.y, 0.);
    r *= mix(.55, 1., smoothstep(0., .5, age));                  // it soaks outward for half a second
    float el = length(B.xyz);
    float al = el > .001 ? dot(d, B.xyz / el) : 0.;
    float dist = sqrt(max(dd - al * al * (1. - 1. / ((1. + el) * (1. + el))), 0.)) / r;   // stretched along the strike
    vec3 q = vFxL / r + B.w * 7.31;
    float n = fxN(q * 2.6);
    if (uFxOct > 1.5) n = n * .62 + fxN(q * 7.1 + 3.1) * .38;
    float m = 1. - smoothstep(.7, 1., dist + (n - .5) * .75 * spread);
    if (C.w > 0.) {                                              // spatter: droplets thrown round the mark
      float s = fxN(q * 11. + 1.7);
      m = max(m, step(.86 - .12 * C.w, s) * (1. - smoothstep(1., 1.9, dist)));
    }
    m *= C.z;
    if (C.x < 1.5) md = max(md, m * (.55 + .45 * fxN(vFxL * 160.)));
    else if (C.x < 2.5) ms = max(ms, m * exp(-age / 30.));
    else {                                                       // a gash (3) or a stab wound (4): an opening into the flesh
      float open = clamp(1. - dist + (fxN(q * 9.) - .5) * .22, 0., 1.) * smoothstep(0., .12, age + .03);
      gash = max(gash, smoothstep(0., .3, open));                                // the raw lips
      hole = max(hole, smoothstep(1. - .55 * C.z, 1. - .2 * C.z, open));       // the opening: wider as it deepens
      mb = max(mb, (1. - smoothstep(.8, 1.6, dist)) * .9); wet = max(wet, (1. - smoothstep(.8, 1.6, dist)) * .9);
    }
  }
  if (th > .012) {
    float fresh = texture(uVol, (vFxL - uVolMin) * uVolInv).g, n = fxN(vFxL * 210.); if (uFxOct > 1.5) n = n * .6 + fxN(vFxL * 560. + 4.) * .4;
    float m = absorb ? smoothstep(.045, .30, th + (n - .5) * .17) : smoothstep(.10, .175, th + (n - .5) * .085);   // cloth drinks it and the edge creeps along the threads; hide and steel hold a bead's clean edge
    rim = m * (1. - smoothstep(.3, .6, th)); mb = max(mb, m); wet = max(wet, m * fresh); fxHB = absorb ? smoothstep(.5, 1., th) * .6 : smoothstep(.07, .62, th);
  }
  if (mb > 0.) {
    float w = mb > 0. ? clamp(wet / mb, 0., 1.) : 0., deep = smoothstep(.25, .95, th);
    vec3 bc = mix(vec3(.085, .011, .007), mix(vec3(.30, .0085, .006), vec3(.095, .0016, .002), deep), w);   // thin blood is bright, deep blood nearly black, old blood brown
    float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
    if (absorb) {                                  // cloth, stuffing, felt: soaked in, the weave still shows through
      diffuseColor.rgb = mix(diffuseColor.rgb, bc * mix(.42 + lum * .6, .85, deep), mb * .95);
      diffuseColor.rgb *= 1. - rim * (1. - w) * .35;   // dried blood leaves a darker tide line
      roughnessFactor = mix(roughnessFactor, mix(.97, mix(.52, .1, smoothstep(.5, .9, th)), w), mb);
    } else if (uFxSurf < 2.5 || uFxSurf > 6.5) {   // leather, fur, a cut face: a film on top
      diffuseColor.rgb = mix(diffuseColor.rgb, bc, mb * mix(.86, .97, deep));
      roughnessFactor = mix(roughnessFactor, mix(.62, .07, w), mb);
    } else {                                       // steel: the film hides the metal
      diffuseColor.rgb = mix(diffuseColor.rgb, bc * .7, mb * .95);
      metalnessFactor = mix(metalnessFactor, .05, mb * .92);
      roughnessFactor = mix(roughnessFactor, mix(.6, .22, w), mb);
    }
  }
  if (gash > 0.) {
    // the lips of the wound (raw, wet), and the dark inside
    vec3 lip = mix(vec3(.16, .006, .006), vec3(.30, .03, .025), fxN(vFxL * 400.));   // torn cloth and raw flesh at the edges
    diffuseColor.rgb = mix(diffuseColor.rgb, lip, gash);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.025, .001, .001), hole);       // into the dark of the wound
    roughnessFactor = mix(roughnessFactor, .12, gash); metalnessFactor *= 1. - gash;
  }
  if (md > 0.) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.19, .14, .095), md * .62); roughnessFactor = mix(roughnessFactor, 1., md * .7); if (uFxSurf > 2.5 && uFxSurf < 3.5) metalnessFactor *= 1. - md * .6; }
  if (ms > 0.) diffuseColor.rgb *= 1. - ms * .2;
}`;

/* Which response a material gets. The monkey's own materials are known; anything else goes by its properties. */
FX.ClothingMaterialController = class {
  constructor(renderer) {
    const M = MONKEY.materials(renderer);
    // 0 fabric · 1 leather · 2 fur · 3 metal · 4 stuffing · 5 glossy (eyes, teeth) · 6 felt · 7 cut flesh
    this.map = new Map([[M.quilt, 0], [M.leather, 1], [M.fur, 2], [M.steel, 3], [M.iron, 3], [M.stuffing, 4], [M.innards, 7], [M.gore, 8], [M.cloth, 0], [M.strap, 1], [M.pelt, 2], [M.steelb, 3], [M.gloss, 5],
      [M.eye, 5], [M.pupil, 5], [M.tooth, 5], [M.tongue, 5], [M.mouth, 5], [M.felt, 6], [M.feltDark, 6], [M.cord, 6], [M.bandB, 0], [M.bandR, 0], [M.bandO, 0]]);
    // how each surface takes a mark: radius multiplier (cloth wicks), and whether wet blood rubs off it onto others
    this.resp = { 0: { r: 1.25, transfer: .6 }, 1: { r: .85, transfer: 1 }, 2: { r: .95, transfer: .9 }, 3: { r: .8, transfer: 1 }, 4: { r: 1.4, transfer: .5 }, 7: { r: 1, transfer: 1 }, 8: { r: 1, transfer: 1 }, 5: { r: .8, transfer: 1 }, 6: { r: 1.15, transfer: .6 } };
  }
  surfOf(m) {
    if (this.map.has(m)) return this.map.get(m);
    if (m.metalness > .5) return 3;
    if (m.roughness < .4) return 1;
    return 0;
  }
  response(surf) { return this.resp[surf] || this.resp[0]; }
};

/* The marks on one rigid group. Stains live in the group's frame; uFxInv maps the world into it each frame. */
FX.SurfaceEffectController = class {
  constructor(group, dms, clothing, Q, info) {
    this.group = group; this.dms = dms; this.clothing = clothing; this.Q = Q; this.info = info || {};
    const S = FX.STAIN_MAX, v4 = () => Array.from({ length: S }, () => new THREE.Vector4());
    this.U = { uFxInv: { value: new THREE.Matrix4() }, uFxA: { value: v4() }, uFxB: { value: v4() }, uFxC: { value: v4() }, uFxN: { value: 0 }, uVol: { value: FX.noBlood() }, uVolMin: { value: new THREE.Vector3() }, uVolInv: { value: new THREE.Vector3(1, 1, 1) }, uVolOn: { value: 0 } }; this.vol = null;
    this.stains = []; this.clones = new Map(); this.meshes = [];
    this.adopt(group);
    this.update();
  }
  // put this controller's materials on every mesh of the group (meshes cut from a parent arrive with the parent's)
  adopt(group) {
    this.meshes.length = 0;
    group.traverse(o => {
      if (!o.isMesh) return;
      this.meshes.push(o);
      const orig = this.dms.origOf(o.material);
      let c = this.clones.get(orig);
      if (!c) { c = this.dms.surfaceMaterial(orig, this.U, this.clothing.surfOf(orig)); this.clones.set(orig, c); }
      o.material = c;
    });
  }
  update() { this.group.updateMatrixWorld(); this.U.uFxInv.value.copy(this.group.matrixWorld).invert(); }
  hold(v) { if (this.vol) this.vol.dispose(); this.vol = v; this.U.uVol.value = v.tex; this.U.uVolMin.value.copy(v.min); this.U.uVolInv.value.set(1 / v.size.x, 1 / v.size.y, 1 / v.size.z); this.U.uVolOn.value = 1; }
  // the blood on this part (made the first time there is any)
  volume() { if (!this.vol) this.hold(new FX.BloodVolume(this.group.userData.box || SLICER.localBox(this.group), this.Q.voxels)); return this.vol; }
  /* a splash of blood: a ragged middle, drawn out the way it was going, and droplets thrown round it */
  splash(at, dir, r, much, spat) {
    const v = this.volume(), p = this.sp || (this.sp = new THREE.Vector3()), l = dir ? Math.min(2.4, dir.length()) : 0, R = (a, b) => a + Math.random() * (b - a), n = 3 + Math.round(r * 90); r = Math.min(r, .09); v.dab(at, r * .62, .5 * much, .9);
    for (let i = 0; i < n; i++) { const k = R(.25, .9); p.set(R(-1, 1), R(-1, 1), R(-1, 1)).multiplyScalar(r * k).add(at); if (l > .05) p.addScaledVector(dir, r * R(-.2, 1) * (.4 + .6 * Math.random())); v.dab(p, r * R(.18, .5) * (1.15 - k * .5), R(.25, .6) * much, .85); }
    for (let i = 0; i < spat * 9; i++) { p.set(R(-1, 1), R(-1, 1), R(-1, 1)).normalize().multiplyScalar(r * R(1, 1.9)).add(at); if (l > .05) p.addScaledVector(dir, r * R(0, 1.4)); v.dab(p, R(.0022, .0058), R(.4, .8), .7); }
  }
  toLocal(p, out) { return out.copy(p).applyMatrix4(this.U.uFxInv.value); }
  // the surface type under a world point (the nearest mesh's material), for the right radius
  /* Add a mark. local: point in the group's frame; dir: the strike's direction along the surface (local, its length
     is how far the mark stretches: 0 round, 2 three times as long); r: radius (m); kind 0 blood, 1 dirt, 2 scuff. */
  add(local, dir, r, kind, strength, spatter, surf) {
    if (kind === 0) { this.splash(local, dir, surf === undefined ? r : r * this.clothing.response(surf).r, strength, spatter || 0); return null; }
    const now = this.dms.G.uFxTime.value, cap = this.Q.stains;
    if (surf !== undefined) r *= this.clothing.response(surf).r;
    // land on top of a mark of the same kind close by: grow it instead of adding another
    if (kind < 3) for (const s of this.stains) {
      if (s.kind !== kind) continue;
      const d = s.c.distanceTo(local);
      if (d < Math.max(s.r, r) * .7 + (r < .015 ? .02 : 0)) {
        const nr = Math.min(.16, Math.sqrt(s.r * s.r + r * r * .5));
        s.c.lerp(local, r * r / (s.r * s.r + r * r) * .5); s.r = nr;
        s.str = Math.min(kind === 1 ? .55 : 1, s.str + strength * .3);   // dirt dulls a surface, it never buries it s.spat = Math.max(s.spat, spatter || 0);
        if (kind === 0) s.birth = Math.max(s.birth, now - 2);   // fresh blood re-wets it
        this.upload(); return s;
      }
    }
    if (this.stains.length >= cap) {
      // full: the oldest, driest mark makes room (merging it into its nearest neighbour first if it is close)
      // full: dirt and scuffs make room first, then the oldest blood; wounds stay longest
      const rank = s => s.kind === 1 || s.kind === 2 ? 0 : s.kind === 0 ? 1 : 2;
      let o = 0; for (let i = 1; i < this.stains.length; i++) { const a = this.stains[i], b = this.stains[o]; if (rank(a) < rank(b) || (rank(a) === rank(b) && a.birth < b.birth)) o = i; }
      this.stains.splice(o, 1);
    }
    const s = { c: local.clone(), r, dir: dir ? dir.clone() : new THREE.Vector3(), seed: Math.random() * 100, kind, birth: now, str: strength, spat: spatter || 0 };
    this.stains.push(s); this.upload(); return s;
  }
  upload() {
    const U = this.U; U.uFxN.value = this.stains.length;
    this.stains.forEach((s, i) => {
      U.uFxA.value[i].set(s.c.x, s.c.y, s.c.z, s.r);
      U.uFxB.value[i].set(s.dir.x, s.dir.y, s.dir.z, s.seed);
      U.uFxC.value[i].set(s.kind, s.birth, s.str, s.spat);
    });
  }
  // how wet with blood the surface is at a local point (0..1), for rubbing it off onto the floor or a hand
  wetAt(local) {
    return this.vol ? this.vol.wet(local) : 0;
  }
  copyFrom(other) { this.stains = other.stains.map(s => Object.assign({}, s, { c: s.c.clone(), dir: s.dir.clone() })); this.upload(); if (other.vol) this.hold(other.vol.clone()); }
  clear() { this.stains.length = 0; this.upload(); if (this.vol) this.vol.clear(); }
  setCap() { while (this.stains.length > this.Q.stains) this.stains.shift(); this.upload(); }
  // give the meshes their original materials back and free the clones
  dispose(restore) {
    if (this.vol) { this.vol.dispose(); this.vol = null; this.U.uVol.value = FX.noBlood(); this.U.uVolOn.value = 0; }
    if (restore) this.group.traverse(o => { if (o.isMesh) o.material = this.dms.origOf(o.material); });
    for (const c of this.clones.values()) c.dispose();
    this.clones.clear();
  }
};

/* Everything under the skin, and every cut face: one material for all of it (one draw call a piece). The sculpt says
   what each surface is made of (whole part of uv.x) and its colour; the grain is worked out here, in the part's frame:
   muscle fibres run along the direction stored in the vertex colour, with pale tendon where uv.y says so. */
FX.TISSUE_GLSL = `
float fxH0 = 0.;
{
  float K = floor(vFxT.x), ao = clamp((fract(vFxT.x) - .05) / .9, 0., 1.), tv = vFxT.y, rough = .3;
  vec3 p = vFxL, C = vColor, col = C; float n = fxN(p * 95.), n2 = fxN(p * 310.), px = length(fwidth(p));   // px: metres a pixel; fine grain fades out before it can shimmer
  if (K < .5) {                                                       // linen, cut: layers of wadding
    col = C * (.42 + .22 * step(.5, fract(n * 2.5 + n2 * .7)) + .12 * n2); rough = .95; fxH0 = n2 * .6;
  } else if (K < 1.5) {                                               // skin and fat: yellow lobules, pink between them
    float c = fxN(p * 260.); col = mix(C * (.8 + .4 * c), vec3(.50, .20, .10), .45 * (1. - smoothstep(.0, .1, abs(c - .5)))); rough = .34; fxH0 = c;
  } else if (K < 2.5) {                                               // muscle, along its fibres
    vec3 d = normalize(C * 2. - 1. + 1e-4), q = p - d * dot(p, d) * .94; px = length(fwidth(q));
    float f = mix(.5, fxN(q * 480.), smoothstep(.0024, .0008, px)), g = mix(.5, fxN(q * 1500. + 7.), smoothstep(.0008, .00025, px));
    vec3 red = mix(vec3(.13, .008, .008), vec3(.40, .05, .04), f * .65 + g * .35) * (.78 + .44 * n);
    float t = smoothstep(.35, .8, tv + (f - .5) * .4);
    col = mix(red, vec3(.66, .54, .45) * (.72 + .4 * f), t) * (.35 + .65 * ao); rough = mix(.46, .5, t); fxH0 = f * .9 + g * .35;
  } else if (K < 3.5) {                                               // muscle, cut across: bundles in pale sheaths
    float c = fxN(p * 130.), e = fxN(p * 330. + 3.);
    float sh = 1. - smoothstep(.0, .035, abs(c - .5)), s2 = 1. - smoothstep(.0, .05, abs(e - .5));
    col = mix(mix(vec3(.13, .006, .008), vec3(.29, .022, .020), n2 * .7 + n * .4), vec3(.42, .22, .17), sh * .5 + s2 * .12); rough = .24; fxH0 = c * .8 + e * .4;
  } else if (K < 4.5) {                                               // bone
    col = C * (.80 + .24 * n) ; col = mix(col, vec3(.35, .06, .04), .30 * smoothstep(.55, .85, fxN(p * 38. + 9.))); rough = .42; fxH0 = n2 * .35;
  } else if (K < 5.5) {                                               // bone, cut: a hard rim is the bone's own cap; spongy inside
    float c = fxN(p * 620.); col = mix(C * .95, vec3(.42, .10, .07), smoothstep(.52, .7, c) * .8); rough = .45; fxH0 = c;
  } else if (K < 6.5) {                                               // organs: mottled, veined, wet
    float v = 1. - smoothstep(0., .035, abs(fxN(p * 48. + 2.) - .5));
    col = C * (.72 + .5 * n) * (1. - .22 * v) ; rough = .17; fxH0 = n * .5 + n2 * .12;
  } else if (K < 7.5) { col = C * (.85 + .25 * n); col = mix(col, vec3(.45, .05, .05), .5 * (1. - smoothstep(0., .03, abs(fxN(p * 60.) - .5)))); rough = .2; fxH0 = n2 * .2; }   // brain
  else if (K < 8.5) { col = C * (.7 + .5 * n); rough = .2; fxH0 = n * .4; }                                                                  // the wall of the chest
  else { col = C; rough = .25; }
  if (K < 3.5 || (K > 4.5 && K < 6.5)) {                              // blood welling up over it, creeping, thickest in the hollows
    float fl = fxN(p * 26. + vec3(0., uFxTime * .035, 0.)) * .7 + n * .3, wl = smoothstep(.47, .66, fl) * (K < .5 ? .85 : K > 2.5 && K < 3.5 ? .7 : .5);
    if (K > 2.5 && K < 3.5) { float mb = 1. - smoothstep(.0, .022, abs(fxN(p * 74. + 11.) - .5)); col = mix(col, vec3(.56, .36, .22), mb * .55); }   // fat marbled through the meat
    if (K < .5) col = mix(col, vec3(.20, .012, .008), .55);           // the edge of the cloth drinks it
    col = mix(col, vec3(.13, .003, .003), wl); rough = mix(rough, .15, wl); fxH0 = mix(fxH0, .5, wl * .8);
  }
  diffuseColor.rgb = col; roughnessFactor = rough; metalnessFactor = 0.;
}
`;
FX.TISSUE_BUMP = `
{ // the grain catches the light
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); float hx = dFdx(fxH0), hy = dFdy(fxH0);
  vec3 gx = cross(sy, normal), gy = cross(normal, sx); float det = dot(sx, gx);
  normal = normalize(abs(det) * normal - sign(det) * (hx * gx + hy * gy) * .0011);
}`;

// blood stands up off the surface: its edge catches the light
FX.BLOOD_BUMP = `
if (fxHB > .001) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); float hx = clamp(dFdx(fxHB), -.5, .5), hy = clamp(dFdy(fxHB), -.5, .5);
  vec3 gx = cross(sy, normal), gy = cross(normal, sx); float det = dot(sx, gx);
  normal = normalize(abs(det) * normal - sign(det) * (hx * gx + hy * gy) * .0021);
}`;
