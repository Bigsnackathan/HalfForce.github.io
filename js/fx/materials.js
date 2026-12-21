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
        .replace('#include <common>', '#include <common>\nuniform vec4 uFxA[' + FX.STAIN_MAX + ']; uniform vec4 uFxB[' + FX.STAIN_MAX + ']; uniform vec4 uFxC[' + FX.STAIN_MAX + '];\nuniform int uFxN; uniform float uFxTime, uFxOct, uFxSurf; uniform vec4 uAnA, uAnB, uAnC; varying vec3 vFxL;\n' + FX.GLSL_NOISE)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + FX.ANATOMY_GLSL + FX.SURFACE_GLSL)
        // cut faces: the fibres and lumps of the tissue catch the light (wet, uneven), not a flat disc
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (uFxSurf > 6.5) { vec3 bmp = vec3(fxN(vFxL * 240.), fxN(vFxL * 240. + 5.1), fxN(vFxL * 240. + 9.7)) - .5; normal = normalize(normal + bmp * .7 + (vec3(fxN(vFxL * 60.), fxN(vFxL * 60. + 3.), 0.) - .5) * .5); }');
    };
    m.customProgramCacheKey = () => 'fxsurf3';
    this.orig.set(m, orig); this.clones++;
    return m;
  }
};

// per pixel: how much blood / dirt / scuff covers it, then the surface's response
FX.SURFACE_GLSL = `
{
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
    if (C.x < .5) { float w = exp(-age / (absorb ? 150. : (uFxSurf > 6.5 ? 400. : 220.))); mb = max(mb, m); wet = max(wet, m * w); rim = max(rim, m * (1. - smoothstep(.55, .95, dist)) * smoothstep(.75, 1.0, dist + (n - .5) * .3)); }
    else if (C.x < 1.5) md = max(md, m * (.55 + .45 * fxN(vFxL * 160.)));
    else if (C.x < 2.5) ms = max(ms, m * exp(-age / 30.));
    else {                                                       // a gash (3) or a stab wound (4): an opening into the flesh
      float open = clamp(1. - dist + (fxN(q * 9.) - .5) * .22, 0., 1.) * smoothstep(0., .12, age + .03);
      gash = max(gash, smoothstep(0., .3, open));                                // the raw lips
      hole = max(hole, smoothstep(1. - .55 * C.z, 1. - .2 * C.z, open));       // the opening: wider as it deepens
      mb = max(mb, (1. - smoothstep(.8, 1.6, dist)) * .9); wet = max(wet, (1. - smoothstep(.8, 1.6, dist)) * .9);
    }
  }
  if (mb > 0.) {
    float w = mb > 0. ? clamp(wet / mb, 0., 1.) : 0.;
    vec3 bc = mix(vec3(.10, .012, .008), vec3(.27, .006, .005), w);
    float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
    if (absorb) {                                  // cloth, stuffing, felt: soaked in, the weave still shows through
      diffuseColor.rgb = mix(diffuseColor.rgb, bc * (.38 + lum * .55), mb * .95);
      diffuseColor.rgb *= 1. - rim * (1. - w) * .35;   // dried blood leaves a darker tide line
      roughnessFactor = mix(roughnessFactor, mix(.97, .5, w), mb);
    } else if (uFxSurf < 2.5 || uFxSurf > 6.5) {   // leather, fur, a cut face: a film on top
      diffuseColor.rgb = mix(diffuseColor.rgb, bc, mb * .85);
      roughnessFactor = mix(roughnessFactor, mix(.6, .14, w), mb);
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
    this.map = new Map([[M.quilt, 0], [M.leather, 1], [M.fur, 2], [M.steel, 3], [M.iron, 3], [M.stuffing, 4], [M.flesh, 7],
      [M.eye, 5], [M.pupil, 5], [M.tooth, 5], [M.tongue, 5], [M.mouth, 5], [M.felt, 6], [M.feltDark, 6], [M.cord, 6], [M.bandB, 0], [M.bandR, 0], [M.bandO, 0]]);
    // how each surface takes a mark: radius multiplier (cloth wicks), and whether wet blood rubs off it onto others
    this.resp = { 0: { r: 1.25, transfer: .6 }, 1: { r: .85, transfer: 1 }, 2: { r: .95, transfer: .9 }, 3: { r: .8, transfer: 1 }, 4: { r: 1.4, transfer: .5 }, 7: { r: 1, transfer: 1 }, 5: { r: .8, transfer: 1 }, 6: { r: 1.15, transfer: .6 } };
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
    this.U = { uFxInv: { value: new THREE.Matrix4() }, uFxA: { value: v4() }, uFxB: { value: v4() }, uFxC: { value: v4() }, uFxN: { value: 0 },
      uAnA: { value: new THREE.Vector4() }, uAnB: { value: new THREE.Vector4() }, uAnC: { value: new THREE.Vector4() } };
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
    const now = this.dms.G.uFxTime.value; let w = 0;
    for (const s of this.stains) if (s.kind === 0) { const d = s.c.distanceTo(local) / s.r; if (d < 1.1) w = Math.max(w, s.str * Math.exp(-(now - s.birth) / 30) * (1 - d / 1.1)); }
    return w;
  }
  // what is inside this part (for its cut faces): see FX.anatomyFor
  setAnatomy(an) { if (!an) return; this.U.uAnA.value.copy(an[0]); this.U.uAnB.value.copy(an[1]); this.U.uAnC.value.copy(an[2]); }
  copyFrom(other) { for (const k of ['uAnA', 'uAnB', 'uAnC']) this.U[k].value.copy(other.U[k].value); this.stains = other.stains.map(s => Object.assign({}, s, { c: s.c.clone(), dir: s.dir.clone() })); this.upload(); }
  clear() { this.stains.length = 0; this.upload(); }
  setCap() { while (this.stains.length > this.Q.stains) this.stains.shift(); this.upload(); }
  // give the meshes their original materials back and free the clones
  dispose(restore) {
    if (restore) this.group.traverse(o => { if (o.isMesh) o.material = this.dms.origOf(o.material); });
    for (const c of this.clones.values()) c.dispose();
    this.clones.clear();
  }
};

/* What is inside each part, in the part's own frame (worked out once from the part's bounds; both halves of a cut
   share the frame, so every later cut through them shows the same body). Types: 0 arm, 1 hand, 2 head, 3 torso half.
   Returns [A, B, C] for the shader: arm/hand A = bone end + type, B = other end + outer radius, C.x = bone radius;
   head A = centre + type, B.w = radius; torso A = (midline x, -, centre z, type), B = (spine x, -, spine z, half width),
   C = (depth scale, rib spacing). */
FX.anatomyFor = (name, box) => {
  const V4 = THREE.Vector4, c = new THREE.Vector3(), s = new THREE.Vector3(); box.getCenter(c); box.getSize(s);
  if (/^head/.test(name)) return [new V4(c.x, c.y, c.z, 2), new V4(0, 0, 0, Math.min(s.x, s.y, s.z) / 2), new V4()];
  if (/^torso/.test(name)) {
    const mid = Math.abs(box.min.x) < Math.abs(box.max.x) ? box.min.x : box.max.x, R = s.x, hd = s.z / 2;
    return [new V4(mid, 0, c.z, 3), new V4(mid, 0, c.z + hd * .62, R), new V4(R / hd, .034, 0, 0)];
  }
  // a limb: the bone runs down its long axis
  const ax = s.x >= s.y && s.x >= s.z ? 'x' : s.y >= s.z ? 'y' : 'z', o = ['x', 'y', 'z'].filter(k => k !== ax);
  const a = c.clone(), b = c.clone(); a[ax] -= s[ax] * .42; b[ax] += s[ax] * .42;
  const R = Math.min(s[o[0]], s[o[1]]) / 2, hand = /^hand/.test(name);
  return [new V4(a.x, a.y, a.z, hand ? 1 : 0), new V4(b.x, b.y, b.z, R), new V4(R * (hand ? .2 : .24), 0, 0, 0)];
};

/* A cut face: the cross-section through the body, layer by layer, by distance in the part's frame.
   Overwrites the base colour of cut-face pixels only (uFxSurf 7); stains (wet blood) are laid over it after. */
FX.ANATOMY_GLSL = `
if (uFxSurf > 6.5) {
  vec3 p = vFxL, col = vec3(.4, .03, .03); float rough = .3, T = uAnA.w;
  float n = fxN(p * 95.), n2 = fxN(p * 300.), cell = fxN(p * 150.);
  float fascia = 1. - smoothstep(0., .025, abs(cell - .5));                 // pale sheaths between muscle bundles
  vec3 muscle = mix(mix(vec3(.11, .004, .006), vec3(.24, .016, .016), n2 * n2 + .3 * n), vec3(.36, .2, .17), fascia * .3);
  vec3 fat = vec3(.62, .46, .16) * (.8 + .25 * n2), boneC = vec3(.70, .63, .48) * (.84 + .16 * n2);
  vec3 skin = vec3(.30, .19, .17), pad = vec3(.86, .83, .76) * (.78 + .22 * step(.45, fract(n * 3. + p.y * 120.)));
  if (T < 1.5) {                                                            // arm or hand
    vec3 a = uAnA.xyz, ab = uAnB.xyz - a; float h = clamp(dot(p - a, ab) / dot(ab, ab), 0., 1.);
    float d = length(p - a - ab * h) / uAnB.w + (n - .5) * .03, br = uAnC.x / uAnB.w;
    if (T > .5) {                                                           // hand: small bones in a block of muscle under the fur
      float bn = fxN(p * 130.);
      col = d > .93 ? vec3(.05, .17, .035) * (.8 + .4 * n2) : bn > .8 ? boneC : muscle; rough = d > .93 ? .55 : .3;
    }
    else if (d < br * .55) { col = mix(vec3(.14, .01, .008), vec3(.3, .07, .03), n2); rough = .45; }
    else if (d < br) { col = boneC; rough = .45; }
    else if (d < (T > .5 ? .86 : .7)) { col = muscle; rough = .3; }
    else if (d < (T > .5 ? .9 : .78)) { col = fat; rough = .4; }
    else if (T > .5 || d < .84) { col = T > .5 ? vec3(.05, .17, .035) * (.8 + .4 * n2) : skin; rough = .55; }
    else { col = pad; rough = .95; }
  } else if (T < 2.5) {                                                     // head: hood, skin, skull, brain
    float d = length(p - uAnA.xyz) / uAnB.w + (n - .5) * .03;
    if (d > .93) { col = pad; rough = .95; }
    else if (d > .89) { col = skin; rough = .55; }
    else if (d > .76) { col = boneC * (d > .8 && d < .85 ? .82 : 1.); rough = .45; }   // skull: two tables and the spongy layer between
    else if (d > .73) { col = vec3(.25, .02, .02); rough = .3; }             // the membranes
    else { float g = fxN(p * 70.); float sulc = 1. - smoothstep(0., .06, abs(g - .5)); col = mix(vec3(.22, .10, .10), vec3(.30, .16, .15), n2) * (1. - sulc * .55); if (d < .3) col = mix(col, vec3(.36, .3, .26), .45); rough = .3; }
  } else {                                                                  // torso half
    vec2 q = vec2(p.x - uAnA.x, (p.z - uAnA.z) * uAnC.x); float d = length(q) / uAnB.w + (n - .5) * .03;
    float sp = length(vec2(p.x - uAnB.x, (p.z - uAnB.z) * uAnC.x)) / uAnB.w;
    float rib = step(fract(p.y / uAnC.y + atan(q.y, q.x) * .9 + .3 * n), .38);   // ribs slope: a cut crosses them as arcs
    if (d > .92) { col = pad; rough = .95; }
    else if (d > .88) { col = skin; rough = .55; }
    else if (d > .84) { col = fat; rough = .4; }
    else if (sp < .07) { col = vec3(.86, .76, .72); rough = .4; }            // spinal cord
    else if (sp < .17) { col = boneC; rough = .45; }                         // vertebra
    else if (d > .66) { col = muscle; rough = .25; }
    else if (d > .58) { col = rib > .5 ? boneC : muscle * .8; rough = .4; }  // ribs and the muscle between them
    else { float o = fxN(p * 40.); col = mix(mix(vec3(.16, .01, .025), vec3(.36, .12, .14), o), vec3(.10, .018, .01), smoothstep(.45, .65, fxN(p * 22. + 4.))); rough = .22; }   // organs
  }
  diffuseColor.rgb = col; roughnessFactor = rough; metalnessFactor = 0.;
}
`;
