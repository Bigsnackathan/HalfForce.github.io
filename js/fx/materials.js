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
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, G, U, { uFxSurf: { value: m.userData.fxSurf } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uFxInv; varying vec3 vFxL;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFxL = (uFxInv * modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uFxA[' + FX.STAIN_MAX + ']; uniform vec4 uFxB[' + FX.STAIN_MAX + ']; uniform vec4 uFxC[' + FX.STAIN_MAX + '];\nuniform int uFxN; uniform float uFxTime, uFxOct, uFxSurf; varying vec3 vFxL;\n' + FX.GLSL_NOISE)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + FX.SURFACE_GLSL);
    };
    m.customProgramCacheKey = () => 'fxsurf1';
    this.orig.set(m, orig); this.clones++;
    return m;
  }
};

// per pixel: how much blood / dirt / scuff covers it, then the surface's response
FX.SURFACE_GLSL = `
{
  float mb = 0., md = 0., ms = 0., wet = 0., rim = 0.;
  // fabric wicks (ragged, spreading edge); leather, fur and steel hold a cleaner edge
  float spread = uFxSurf < .5 || uFxSurf > 3.5 ? 1. : .55;
  for (int i = 0; i < ${FX.STAIN_MAX}; i++) {
    if (i >= uFxN) break;
    vec4 A = uFxA[i]; vec3 d = vFxL - A.xyz; float r = A.w, dd = dot(d, d);
    if (dd > r * r * 4.) continue;
    vec4 B = uFxB[i]; vec4 C = uFxC[i];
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
    if (C.x < .5) { float w = exp(-age / (uFxSurf < .5 || uFxSurf > 3.5 ? 45. : 70.)); mb = max(mb, m); wet = max(wet, m * w); rim = max(rim, m * (1. - smoothstep(.55, .95, dist)) * smoothstep(.75, 1.0, dist + (n - .5) * .3)); }
    else if (C.x < 1.5) md = max(md, m * (.55 + .45 * fxN(vFxL * 160.)));
    else ms = max(ms, m * exp(-age / 30.));
  }
  if (mb > 0.) {
    float w = mb > 0. ? clamp(wet / mb, 0., 1.) : 0.;
    vec3 bc = mix(vec3(.06, .008, .006), vec3(.26, .006, .005), w);
    float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
    if (uFxSurf < .5 || uFxSurf > 3.5) {          // cloth, stuffing, felt: soaked in, the weave still shows through
      diffuseColor.rgb = mix(diffuseColor.rgb, bc * (.45 + lum * 1.1), mb * .93);
      diffuseColor.rgb *= 1. - rim * (1. - w) * .35;   // dried blood leaves a darker tide line
      roughnessFactor = mix(roughnessFactor, mix(.97, .5, w), mb);
    } else if (uFxSurf < 2.5) {                    // leather, fur: a film on top
      diffuseColor.rgb = mix(diffuseColor.rgb, bc, mb * .85);
      roughnessFactor = mix(roughnessFactor, mix(.6, .14, w), mb);
    } else {                                       // steel: the film hides the metal
      diffuseColor.rgb = mix(diffuseColor.rgb, bc * .7, mb * .95);
      metalnessFactor = mix(metalnessFactor, .05, mb * .92);
      roughnessFactor = mix(roughnessFactor, mix(.6, .22, w), mb);
    }
  }
  if (md > 0.) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.19, .14, .095), md * .62); roughnessFactor = mix(roughnessFactor, 1., md * .7); if (uFxSurf > 2.5 && uFxSurf < 3.5) metalnessFactor *= 1. - md * .6; }
  if (ms > 0.) diffuseColor.rgb *= 1. - ms * .2;
}`;

/* Which response a material gets. The monkey's own materials are known; anything else goes by its properties. */
FX.ClothingMaterialController = class {
  constructor(renderer) {
    const M = MONKEY.materials(renderer);
    // 0 fabric · 1 leather · 2 fur · 3 metal · 4 stuffing · 5 glossy (eyes, teeth) · 6 felt
    this.map = new Map([[M.quilt, 0], [M.leather, 1], [M.fur, 2], [M.steel, 3], [M.iron, 3], [M.stuffing, 4],
      [M.eye, 5], [M.pupil, 5], [M.tooth, 5], [M.tongue, 5], [M.mouth, 5], [M.felt, 6], [M.feltDark, 6], [M.cord, 6], [M.bandB, 0], [M.bandR, 0], [M.bandO, 0]]);
    // how each surface takes a mark: radius multiplier (cloth wicks), and whether wet blood rubs off it onto others
    this.resp = { 0: { r: 1.25, transfer: .6 }, 1: { r: .85, transfer: 1 }, 2: { r: .95, transfer: .9 }, 3: { r: .8, transfer: 1 }, 4: { r: 1.4, transfer: .5 }, 5: { r: .8, transfer: 1 }, 6: { r: 1.15, transfer: .6 } };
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
    this.U = { uFxInv: { value: new THREE.Matrix4() }, uFxA: { value: v4() }, uFxB: { value: v4() }, uFxC: { value: v4() }, uFxN: { value: 0 } };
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
  toLocal(p, out) { return out.copy(p).applyMatrix4(this.U.uFxInv.value); }
  // the surface type under a world point (the nearest mesh's material), for the right radius
  /* Add a mark. local: point in the group's frame; dir: the strike's direction along the surface (local, its length
     is how far the mark stretches: 0 round, 2 three times as long); r: radius (m); kind 0 blood, 1 dirt, 2 scuff. */
  add(local, dir, r, kind, strength, spatter, surf) {
    const now = this.dms.G.uFxTime.value, cap = this.Q.stains;
    if (surf !== undefined) r *= this.clothing.response(surf).r;
    // land on top of a mark of the same kind close by: grow it instead of adding another
    for (const s of this.stains) {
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
      let o = 0; for (let i = 1; i < this.stains.length; i++) if (this.stains[i].birth < this.stains[o].birth) o = i;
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
    const now = this.dms.G.uFxTime.value; let w = 0;
    for (const s of this.stains) if (s.kind === 0) { const d = s.c.distanceTo(local) / s.r; if (d < 1.1) w = Math.max(w, s.str * Math.exp(-(now - s.birth) / 30) * (1 - d / 1.1)); }
    return w;
  }
  copyFrom(other) { this.stains = other.stains.map(s => Object.assign({}, s, { c: s.c.clone(), dir: s.dir.clone() })); this.upload(); }
  clear() { this.stains.length = 0; this.upload(); }
  setCap() { while (this.stains.length > this.Q.stains) this.stains.shift(); this.upload(); }
  // give the meshes their original materials back and free the clones
  dispose(restore) {
    if (restore) this.group.traverse(o => { if (o.isMesh) o.material = this.dms.origOf(o.material); });
    for (const c of this.clones.values()) c.dispose();
    this.clones.clear();
  }
};
