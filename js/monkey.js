/* The monkey: one model for the player and the training dummy, built to the reference sheets.
   Sculpted offline (tools/gen_monkey.py) and loaded from models/monkey.bin. Nine parts, each its own group in world space
   so physics can take any of them over:  head, torsoL, torsoR, upperL, upperR, foreL, foreR, handL, handR

   Each part is a stack of closed solids, outside to inside: linen, skin and fat, muscle, bone (skull, ribs, spine,
   pelvis, arm and hand bones), organs (brain, lungs, heart, liver, gut, kidneys, vessels) and the hollow of the chest.
   A whole part draws only its outside. When it is cut, every solid is cut and capped on its own (slicer.js), so the
   section shows whatever really is there, and the open chest shows the organs inside.

   part.userData.src  the solids (plain arrays, never drawn themselves)
   part.userData.open the inside can be seen (it has been cut), so it is drawn too
   part.userData.view 0 clothed · 1 muscles · 2 skeleton and organs · 3 skeleton
   dress(part)        builds what is drawn: one mesh per material
   Frames: the monkey faces -z, +x is his right. */
const MONKEY = (() => {
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const D = {   // dimensions (metres)
    HEAD_R: .155, NECK: new V3(0, .235, 0), SHOULDER: new V3(.205, .145, 0), UP: .31, FORE: .29, WRIST: .05, TZ: .74,
  };
  let M = null;   // materials, shared by every monkey
  function materials(renderer) {
    if (M) return M;
    const TL = new THREE.TextureLoader(), ANI = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const tex = (n, srgb) => { const t = TL.load('textures/' + n + '.jpg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = ANI; return t; };
    // hex colours are sRGB; three r128 takes hex as linear, so convert
    const std = o => { const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: .9, metalness: 0, envMapIntensity: .5 }, o)); if (o.color !== undefined) m.color.convertSRGBToLinear(); return m; };
    // the stuffing on a cut face: cotton wadding with a few seams of felt, stylized (a toy, not a body)
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#e9e1cf'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { const x = Math.random() * 256, y = Math.random() * 256, r = 3 + Math.random() * 9; const gr = g.createRadialGradient(x, y, 0, x, y, r); const v = Math.random() < .5 ? '255,252,242' : '196,186,164'; gr.addColorStop(0, `rgba(${v},.55)`); gr.addColorStop(1, `rgba(${v},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(150,140,120,${.15 + Math.random() * .2})`; g.lineWidth = .7; g.beginPath(); let x = Math.random() * 256, y = Math.random() * 256; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (Math.random() - .5) * 30; y += (Math.random() - .5) * 30; g.lineTo(x, y); } g.stroke(); }
    const stuffT = new THREE.CanvasTexture(c); stuffT.wrapS = stuffT.wrapT = THREE.RepeatWrapping; stuffT.encoding = THREE.sRGBEncoding;
    M = {
      quilt: std({ map: tex('quilt_col', 1), normalMap: tex('quilt_nrm'), roughnessMap: tex('quilt_rgh'), normalScale: new THREE.Vector2(1.2, 1.2), side: THREE.DoubleSide }),
      fur: std({ map: tex('fur_col', 1), normalMap: tex('fur_nrm'), roughnessMap: tex('fur_rgh'), normalScale: new THREE.Vector2(.8, .8) }),
      leather: std({ map: tex('leather_col', 1), normalMap: tex('leather_nrm'), roughnessMap: tex('leather_rgh'), side: THREE.DoubleSide }),
      felt: std({ color: 0x7a7d82, normalMap: tex('felt_nrm'), roughness: .95 }),
      feltDark: std({ color: 0x55585d, normalMap: tex('felt_nrm'), roughness: .95 }),
      eye: std({ color: 0xf4f4f0, roughness: .25 }), pupil: std({ color: 0x0b0b0c, roughness: .15 }),
      mouth: std({ color: 0x2a0709, roughness: .7 }), tongue: std({ color: 0xb4545c, roughness: .5 }), tooth: std({ color: 0xf2eee4, roughness: .3 }),
      cord: std({ color: 0xcdbf9f, roughness: 1 }),
      steel: std({ color: 0xa4a7ac, roughness: .28, metalness: .9, envMapIntensity: 1 }),
      iron: std({ color: 0x3a3836, roughness: .45, metalness: .8 }),
      bandB: std({ color: 0x2f6fb7, roughness: .7 }), bandR: std({ color: 0xc23a2c, roughness: .7 }), bandO: std({ color: 0xe0902a, roughness: .7 }),
      // the body: coloured per vertex by the sculpt
      cloth: std({ map: tex('quilt_col', 1), normalMap: tex('quilt_nrm'), roughnessMap: tex('quilt_rgh'), normalScale: new THREE.Vector2(1.1, 1.1), vertexColors: true, roughness: 1 }),
      pelt: std({ map: tex('pelt_col', 1), normalMap: tex('fur_nrm'), normalScale: new THREE.Vector2(.55, .55), roughness: .9, vertexColors: true }),
      strap: std({ map: tex('leather_col', 1), normalMap: tex('leather_nrm'), roughnessMap: tex('leather_rgh'), roughness: .85, vertexColors: true }),
      steelb: std({ roughness: .34, metalness: .85, envMapIntensity: 1, vertexColors: true }),
      gloss: std({ roughness: .16, vertexColors: true, envMapIntensity: .9 }),
      gore: std({ roughness: .36, vertexColors: true, envMapIntensity: .28 }),   // the walls of a shot wound (headshot.js)
      innards: std({ roughness: .3, vertexColors: true, envMapIntensity: .8 }),   // everything under the skin, and every cut face
      stuffing: std({ map: stuffT, roughness: 1, color: 0xffffff }),
    };
    M.stuffing.color.setRGB(1, 1, 1);
    return M;
  }

  /* ---------- the sculpt ---------- */
  let DATA = null, loading = null;
  const TRIM_UV = [.0357, .25];        // plain trim (cords, laces, the armband) is drawn with the linen, sampled at one spot
  function load(url) {
    return loading || (loading = fetch(url || 'models/monkey.bin').then(r => { if (!r.ok) throw new Error('monkey.bin ' + r.status); return r.arrayBuffer(); }).then(async buf => { if (SUMS.monkey && VAULT.sub) { const h = [...new Uint8Array(await VAULT.sub.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join(''); if (h !== SUMS.monkey) throw new Error('monkey.bin has been changed'); } return buf; }).then(buf => {
      const u32 = new Uint32Array(buf, 0, 2), info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, u32[1]))), base = 8 + u32[1];
      DATA = {};
      for (const m of info.meshes) {
        const n = m.nv, P = new Uint16Array(buf, base + m.off[0], n * 3), N = new Int8Array(buf, base + m.off[1], n * 3), C = new Uint8Array(buf, base + m.off[2], n * 3), T = new Float32Array(buf, base + m.off[3], n * 2);
        const g = { pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), col: new Float32Array(n * 3), uv: new Float32Array(T), idx: new Uint32Array(new Uint16Array(buf, base + m.off[4], m.ni)) };
        for (let i = 0; i < n * 3; i++) { g.pos[i] = m.lo[i % 3] + P[i] / 65535 * m.sz[i % 3]; g.nrm[i] = N[i] / 127; const c = C[i] / 255; g.col[i] = m.dir ? c : c * c; }
        let mat = m.mat; if (mat === 'trim') { mat = 'cloth'; for (let i = 0; i < n; i++) { g.uv[i * 2] = TRIM_UV[0]; g.uv[i * 2 + 1] = TRIM_UV[1]; } }
        (DATA[m.part] || (DATA[m.part] = [])).push({ name: m.name, g, tag: m.tag, mat, solids: m.solids, cap: m.cap ? { kind: m.cap[0], color: m.cap[1] } : null, layer: m.layer, ghost: m.ghost, dir: m.dir });
      }
    }));
  }
  // the mirror image along one axis (for his left arm and hand)
  function flip(o, ax) {
    const g = o.g, f = a => { const b = a.slice(); for (let i = ax; i < b.length; i += 3) b[i] = -b[i]; return b; };
    const col = g.col.slice(); if (o.dir) for (let i = ax; i < col.length; i += 3) col[i] = 1 - col[i];
    const idx = g.idx.slice(); for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
    return Object.assign({}, o, { g: { pos: f(g.pos), nrm: f(g.nrm), col, uv: g.uv, idx } });
  }
  // the solids of each part, made once and shared by every monkey (a cut makes new ones; these are never changed)
  let T = null;
  function templates() {
    if (T) return T;
    const L = (n, ax) => ax === undefined ? DATA[n] : DATA[n].map(o => flip(o, ax));
    const hand = ax => [['palm'], ['idxA'], ['idxB'], ['midA'], ['midB'], ['thumb']].map(([n]) => L(n, ax));
    // the torso is one body; it is cut down the middle by the same slicer as in play, so its halves meet as real sections
    const t = SLICER.sliceSolids(DATA.torso, new THREE.Plane(new V3(1, 0, 0), 0));
    T = { head: L('head'), torsoR: t.pos, torsoL: t.neg, upperR: L('upper'), upperL: L('upper', 2), foreR: L('fore').filter(o => o.tag !== 'band'), foreL: L('fore', 2), handR: hand(), handL: hand(0) };
    return T;
  }
  const drawn = (o, view, open) => {
    if (o.ghost) return false;
    if (view === 0) return o.isCap ? open : (open || o.tag === 'outer' || o.tag === 'eyes' || o.tag === 'band') && o.tag !== 'skin';
    if (view === 1) return o.tag === 'muscle' || o.name === 'teeth' || o.name === 'tongue' || o.tag === 'eyes' || (open && o.tag !== 'outer' && o.tag !== 'band' && o.tag !== 'skin');
    if (view === 2) return o.tag === 'bone' || o.tag === 'organ' || o.tag === 'eyes';
    return o.tag === 'bone';
  };
  const drawnCache = new Map();        // merged geometry of whole parts, shared between monkeys
  function mergeSolids(list) {
    let nv = 0, ni = 0; for (const o of list) { nv += o.g.pos.length / 3; ni += o.g.idx.length; }
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let v = 0, k = 0;
    for (const o of list) {
      const g = o.g; pos.set(g.pos, v * 3); nrm.set(g.nrm, v * 3); col.set(g.col, v * 3); uv.set(g.uv, v * 2);
      // cut faces of the inner layers sit a hair in front of the ones they lie in
      if (o.isCap && o.layer) { const r = o.layer * .00035; for (let i = v * 3; i < v * 3 + g.pos.length; i++) pos[i] += nrm[i] * r; }
      for (let i = 0; i < g.idx.length; i++) idx[k + i] = g.idx[i] + v;
      v += g.pos.length / 3; k += g.idx.length;
    }
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.BufferAttribute(pos, 3)); b.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); b.setAttribute('color', new THREE.BufferAttribute(col, 3)); b.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); b.setIndex(new THREE.BufferAttribute(idx, 1));
    b.computeBoundingSphere(); return b;
  }
  /* Ray hits on the drawn body (every landing drop of blood asks for one). The triangles are taken in runs of 48, each with
     its box, worked out the first time a mesh is hit, so a ray only looks closely at the few runs it passes. */
  const RUN = 48 * 3, rI = new THREE.Matrix4(), rR = new THREE.Ray(), rP = new V3(), vA = new V3(), vB = new V3(), vC = new V3();
  function rayRuns(rc, hits) {
    const g = this.geometry, P = g.attributes.position.array, I = g.index.array, W = this.matrixWorld;
    let B = g.userData.runs;
    if (!B) {
      B = g.userData.runs = new Float32Array(Math.ceil(I.length / RUN) * 6);
      for (let r = 0; r * RUN < I.length; r++) { const b = r * 6; B[b] = B[b + 1] = B[b + 2] = 1e9; B[b + 3] = B[b + 4] = B[b + 5] = -1e9; for (let i = r * RUN; i < Math.min(I.length, (r + 1) * RUN); i++) for (let a = 0; a < 3; a++) { const v = P[I[i] * 3 + a]; if (v < B[b + a]) B[b + a] = v; if (v > B[b + 3 + a]) B[b + 3 + a] = v; } }
    }
    rI.copy(W).invert(); rR.copy(rc.ray).applyMatrix4(rI);
    const o = rR.origin, d = rR.direction, ix = 1 / d.x, iy = 1 / d.y, iz = 1 / d.z, two = this.material.side === THREE.DoubleSide; let best = rc.far, face = -1; const at = new V3();
    for (let r = 0; r * RUN < I.length; r++) {
      const b = r * 6; let x0 = (B[b] - o.x) * ix, x1 = (B[b + 3] - o.x) * ix; if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
      let y0 = (B[b + 1] - o.y) * iy, y1 = (B[b + 4] - o.y) * iy; if (y0 > y1) { const t = y0; y0 = y1; y1 = t; }
      let z0 = (B[b + 2] - o.z) * iz, z1 = (B[b + 5] - o.z) * iz; if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
      const n = Math.max(x0, y0, z0), f = Math.min(x1, y1, z1); if (f < 0 || n > f || n > best) continue;
      for (let i = r * RUN, e = Math.min(I.length, i + RUN); i < e; i += 3) {
        vA.fromArray(P, I[i] * 3); vB.fromArray(P, I[i + 1] * 3); vC.fromArray(P, I[i + 2] * 3); if (!rR.intersectTriangle(vA, vB, vC, !two, rP)) continue;
        const t = rP.distanceTo(o); if (rc.all) { if (t >= rc.near && t <= rc.far) hits.push({ distance: t, point: rP.clone().applyMatrix4(W), object: this }); continue; }
        if (t < best && t >= rc.near) { best = t; face = i; at.copy(rP); }
      }
    }
    if (face < 0) return;
    const n = new V3(); THREE.Triangle.getNormal(vA.fromArray(P, I[face] * 3), vB.fromArray(P, I[face + 1] * 3), vC.fromArray(P, I[face + 2] * 3), n);
    hits.push({ distance: best, point: at.applyMatrix4(W), object: this, face: { a: I[face], b: I[face + 1], c: I[face + 2], normal: n } });
  }
  // build the meshes a part is drawn with (again after a cut, or when the view changes)
  function dress(part) {
    const U = part.userData, segs = U.segs ? U.segs : [{ obj: part, src: U.src }];
    segs.forEach((sg, n) => {
      for (const c of sg.obj.children.filter(c => c.isMesh)) { sg.obj.remove(c); if (!c.geometry.userData.shared) c.geometry.dispose(); }
      const key = U.key ? U.key + n + '|' + (U.view || 0) + (U.open ? 'o' : '') : null; let sets = key && drawnCache.get(key);
      if (!sets) {
        const by = new Map(); for (const o of sg.src) if (drawn(o, U.view || 0, U.open)) { if (!by.has(o.mat)) by.set(o.mat, []); by.get(o.mat).push(o); }
        sets = [...by].map(([mat, list]) => [mat, mergeSolids(list)]);
        if (key) { for (const [, g] of sets) g.userData.shared = true; drawnCache.set(key, sets); }
      }
      for (const [mat, g] of sets) {
        const m = new THREE.Mesh(g, M[mat]); m.castShadow = (mat !== 'innards' && mat !== 'gore') || !!U.view; m.receiveShadow = true; m.userData.render = true; m.userData.mat = mat; m.raycast = rayRuns;
        if (U.layerMask !== undefined) m.layers.mask = U.layerMask;
        sg.obj.add(m);
      }
    });
    return part;
  }
  function build(name) {
    const t = templates()[name], g = new THREE.Group(); g.name = name; g.userData.key = name; g.userData.view = 0; g.userData.open = false;
    if (!/^hand/.test(name)) { g.userData.src = t; return dress(g); }
    // a hand: palm, index (two joints), the other three fingers together (two joints), thumb
    const s = name === 'handL' ? -1 : 1, G = (p, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); p.add(o); return o; };
    const iA = G(g, 0, -.004, -.046), iB = G(iA, 0, 0, -.042), mA = G(g, 0, -.004, -.046), mB = G(mA, 0, 0, -.042), th = G(g, s * -.042, -.006, -.004); th.rotation.y = s * .7;
    g.userData.segs = [g, iA, iB, mA, mB, th].map((obj, i) => ({ obj, src: t[i] }));
    g.userData.fingers = [[iA, iB], [mA, mB]]; g.userData.thumb = th;
    return dress(g);
  }
  // the solids of a part in the part's own frame (a hand's fingers as they are bent now)
  function solidsOf(part) {
    const U = part.userData; if (!U.segs) return U.src;
    part.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(part.matrixWorld).invert(), out = [], v = new V3(), nm = new THREE.Matrix3();
    U.segs.forEach((sg, n) => {
      if (sg.obj === part) { for (const o of sg.src) out.push(Object.assign({}, o, { solids: o.solids.map(x => n + x) })); return; }
      const m = new THREE.Matrix4().copy(inv).multiply(sg.obj.matrixWorld); nm.setFromMatrix4(m);
      for (const o of sg.src) {
        const g = o.g, pos = g.pos.slice(), nrm = g.nrm.slice(), col = o.dir ? g.col.slice() : g.col;
        for (let i = 0; i < pos.length; i += 3) {
          v.fromArray(pos, i).applyMatrix4(m).toArray(pos, i); v.fromArray(nrm, i).applyMatrix3(nm).toArray(nrm, i);
          if (o.dir) { v.set(col[i] * 2 - 1, col[i + 1] * 2 - 1, col[i + 2] * 2 - 1).applyMatrix3(nm); col[i] = v.x * .5 + .5; col[i + 1] = v.y * .5 + .5; col[i + 2] = v.z * .5 + .5; }
        }
        out.push(Object.assign({}, o, { g: { pos, nrm, col, uv: g.uv, idx: g.idx }, solids: o.solids.map(x => n + x) }));
      }
    });
    return out;
  }

  /* ---------- drawing cheaply ----------
     Each part is built from many small closed solids (so the slicer can cap any of them). Drawn one by one that is
     ~100 draw calls a monkey, twice over in VR (one per eye) plus the shadow pass. So each part also gets merged
     "render" meshes, one per material, in the part's frame; the detailed originals stay in place, hidden, for the
     slicer and for precise hits. The stuffing cores inside are never seen, so they are not drawn at all. Groups that
     animate (fingers, thumb) are left alone. Call again after a cut to re-merge the new piece. */
  function bake(part, skip) {
    for (const o of part.children.filter(c => c.userData.render)) { part.remove(o); o.geometry.dispose(); }
    part.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(part.matrixWorld).invert(), groups = new Map(), skipSet = new Set(skip || []);
    const under = o => { for (let a = o; a && a !== part; a = a.parent) if (skipSet.has(a)) return true; return false; };
    const stuffing = M && M.stuffing;
    part.traverse(o => {
      if (!o.isMesh || o.userData.render || under(o)) return;
      if (o.material === stuffing || (o.material.userData && o.material.userData.fxSurf === 4)) { o.visible = false; o.userData.src = true; return; }
      const k = o.material.uuid + '|' + o.layers.mask + '|' + (o.castShadow ? 1 : 0);
      if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o);
    });
    for (const list of groups.values()) {
      if (list.length < 2) { list[0].visible = true; continue; }
      let n = 0; for (const o of list) n += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
      let at = 0; const m = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new V3();
      for (const o of list) {
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
        m.copy(inv).multiply(o.matrixWorld); nm.getNormalMatrix(m);
        const flip = m.determinant() < 0, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, c = pa.count;
        for (let i = 0; i < c; i++) {
          const j = flip ? (i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i) : i;   // a mirrored mesh: keep the faces outward
          v.fromBufferAttribute(pa, j).applyMatrix4(m); P.set([v.x, v.y, v.z], (at + i) * 3);
          if (na) { v.fromBufferAttribute(na, j).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], (at + i) * 3); }
          if (ua) { U[(at + i) * 2] = ua.getX(j); U[(at + i) * 2 + 1] = ua.getY(j); }
        }
        if (g !== o.geometry) g.dispose();
        at += c;
        o.visible = false; o.userData.src = true;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      geo.computeBoundingSphere();
      const r = new THREE.Mesh(geo, list[0].material); r.userData.render = true; r.layers.mask = list[0].layers.mask;
      r.castShadow = list[0].castShadow; r.receiveShadow = list[0].receiveShadow;
      part.add(r);
    }
  }

  /* ---------- the face: eyelids, and a jaw that talks ----------
     The eyes are two balls, so the lids are two shells just outside them that turn about the line through both eyes (one
     mesh, and only drawn while they're down). The jaw moves the points of the lower lip, the tongue and the floor of
     the mouth up and down. How much each point goes is the same for every whole head, so it's worked out once. */
  const EYE = { x: .0465, y: .012, z: -.1434, r: .0335 }, JAW = {}, sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  function jawOf(mat, g) {
    if (JAW[mat]) return JAW[mat]; const P = g.attributes.position.array, n = P.length / 3, Y = new Float32Array(n), W = new Float32Array(n), ids = [];
    for (let i = 0; i < n; i++) { const x = Math.abs(P[i * 3]), y = P[i * 3 + 1], z = P[i * 3 + 2]; Y[i] = y; W[i] = mat === 'gloss' ? (y < -.09 && y > -.115 && x < .03 ? .1 : 0) : sm(-.074, -.102, y) * (1 - sm(-.118, -.15, y)) * (1 - sm(.045, .085, x)) * (1 - sm(-.12, -.092, z)); if (W[i] < .004) W[i] = 0; if (W[i]) ids.push(i); }
    // the triangles that move, then the rest (so a merged copy has the moving ones side by side)
    const I = g.index.array, a = [], b = []; for (let i = 0; i < I.length; i += 3) (W[I[i]] || W[I[i + 1]] || W[I[i + 2]] ? a : b).push(i, i + 1, i + 2); return JAW[mat] = { n, Y, W, ids, order: a.concat(b), moving: a.length };
  }
  const jaw = m => { const k = m.userData.mat, U = m.parent && m.parent.userData; return (k === 'pelt' || k === 'gloss') && U && U.key === 'head' && !U.open && !U.view ? jawOf(k, m.geometry) : null; };
  let lidG = null; function lidGeometry() {
    if (lidG) return lidG; const nt = 9, np = 20, R = EYE.r * 1.17, T = 2, P = [], N = [], C = [], U = [], I = [];
    for (const s of [-1, 1]) { const o = P.length / 3; for (let i = 0; i <= nt; i++) for (let j = 0; j <= np; j++) { const th = T * i / nt, ph = j / np * Math.PI * 2, x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph), e = i === nt ? .25 : i === nt - 1 ? .8 : 1, k = 1 - (i === nt ? .03 : 0); P.push(s * EYE.x + x * R * k, y * R * k, z * R * k); N.push(x, y, z); C.push(.215 * e, .23 * e, .255 * e); U.push(x * .32 + s, z * .32); }
      for (let i = 0; i < nt; i++) for (let j = 0; j < np; j++) { const a = o + i * (np + 1) + j, b = a + np + 1; I.push(a, a + 1, b, b, a + 1, b + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.userData.shared = true; g.computeBoundingSphere(); return lidG = g;
  }
  function makeFace(head) {
    const hinge = new THREE.Group(), lid = new THREE.Mesh(lidGeometry(), M.pelt); hinge.position.set(0, EYE.y, EYE.z); lid.receiveShadow = true; lid.visible = false; lid.userData.dyed = lid.userData.lid = true; lid.raycast = () => {}; hinge.add(lid); head.add(hinge);
    let next = 1 + Math.random() * 4, t = -1, shut = 0, d = 0, was = 0, side = null, twice = false, srcWas = null, eyes = true; const F = { lid, flats: [], get shut() { return shut; }, get jaw() { return d; },
      blink() { if (t < 0) t = 0; }, wince() { t = Math.max(0, Math.min(t < 0 ? 0 : t, .05)); F.hold = .22; }, hold: 0, again() { side = null; },
      /* o.talk: how loud he is speaking (0..1), or below 0 when he isn't; o.out: out cold; o.dead; o.near: false when only the merged copy is drawn */
      update(dt, o) {
        o = o || F; const U = head.userData; if (U.src !== srcWas) { srcWas = U.src; const e = (U.src || []).find(q => q.name === 'eyes'); eyes = !!e && e.g.pos.length === 454 * 3; }
        let want = 0; if (o.dead) want = .55; else if (o.out) want = 1; else {
          next -= dt; if (next < 0) { t = 0; twice = !twice && Math.random() < .2; next = twice ? .28 : 1.8 + Math.random() * 4.4; }
          if (t >= 0) { t += dt; const h = .05 + F.hold; want = t < .065 ? t / .065 : t < .065 + h ? 1 : 1 - (t - .065 - h) / .13; if (want <= 0) { want = 0; t = -1; F.hold = 0; } } }
        shut = o.dead || o.out ? shut + (want - shut) * Math.min(1, dt * 9) : want; const see = shut > .02 && eyes && !U.view; if (lid.visible !== see) lid.visible = see; if (see) lid.rotation.x = .95 - 2.6 * shut;
        const go = o.talk >= 0 && !o.dead && !o.out ? .024 - .042 * Math.min(1, o.talk) : 0; d += (go - d) * Math.min(1, dt * (o.talk >= 0 ? 30 : 12)); if (Math.abs(d) < 2e-4 && !go) d = 0; const near = o.near !== false; if (near === side && Math.abs(d - was) < 5e-4 && (d || !was)) return; if (side === null && !d && !was) { side = near; return; } side = near; was = d; move(near);
      } };
    F.talk = -1; F.out = F.dead = false; const clearRuns = g => { delete g.userData.runs; };
    function move(near) {
      if (near) { for (const m of head.children) { if (!m.isMesh) continue; const J = jaw(m); if (!J || m.geometry.attributes.position.count !== J.n) continue; if (m.geometry.userData.shared) { m.geometry = m.geometry.clone(); m.geometry.userData = {}; } const a = m.geometry.attributes.position, P = a.array; for (const i of J.ids) P[i * 3 + 1] = J.Y[i] + J.W[i] * d; a.needsUpdate = true; clearRuns(m.geometry); } return; }
      for (const f of F.flats) { const P = f.a.array; for (let i = 0; i < f.y.length; i++) P[(f.at + i) * 3 + 1] = f.y[i] + f.w[i] * d; f.a.updateRange.offset = f.at * 3; f.a.updateRange.count = f.y.length * 3; f.a.needsUpdate = true; }
    }
    return F;
  }

  /* ---------- one monkey ---------- */
  function make(scene, renderer, opts) {
    opts = opts || {};
    const M = materials(renderer);
    const root = new THREE.Group(); scene.add(root);
    const P = {}; for (const k of ['head', 'torsoL', 'torsoR', 'upperL', 'upperR', 'foreL', 'foreR', 'handL', 'handR']) { P[k] = build(k); P[k].userData.part = k; root.add(P[k]); }
    const face = makeFace(P.head);
    const tv = new V3(), yAxis = new V3(0, 1, 0);
    const between = (obj, a, b, sideV) => {   // put a +y part from a to b, its x axis toward sideV
      const d = tv.copy(b).sub(a), L = d.length(); d.divideScalar(L || 1);
      const x = sideV.clone().addScaledVector(d, -sideV.dot(d)).normalize(), z = new V3().crossVectors(x, d);
      obj.position.copy(a); obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, d, z));
    };
    const grip = [0, 0], trig = [0, 0];
    /* Pose the monkey kinematically.
       s.headPos/headQuat: the head (its centre); s.torsoPos/torsoQuat: the torso centre;
       s.hands[i] (0 left, 1 right): { pos (palm centre), quat (hand frame: fingers -z, palm -y), grip, trig } or null;
       s.skip: parts not to touch (taken over by physics). */
    function pose(s, dt) {
      const skip = s.skip || {}, K = s.K || 1; if (s.K) for (const k in P) P[k].scale.setScalar(K);
      if (!skip.head) { P.head.position.copy(s.headPos); P.head.quaternion.copy(s.headQuat); }
      for (const k of ['torsoL', 'torsoR']) if (!skip[k]) { P[k].position.copy(s.torsoPos); P[k].quaternion.copy(s.torsoQuat); }
      const right = new V3(1, 0, 0).applyQuaternion(s.torsoQuat), fwd = new V3(0, 0, -1).applyQuaternion(s.torsoQuat), up = new V3(0, 1, 0).applyQuaternion(s.torsoQuat);
      [-1, 1].forEach((side, i) => {
        const H = s.hands[i]; if (!H) return;
        const U = P[side < 0 ? 'upperL' : 'upperR'], F = P[side < 0 ? 'foreL' : 'foreR'], HD = P[side < 0 ? 'handL' : 'handR'];
        if (skip[U.userData.part] && skip[F.userData.part] && skip[HD.userData.part]) return;
        const S = D.SHOULDER.clone().multiplyScalar(K).multiply(new V3(side, 1, 1)).applyQuaternion(s.torsoQuat).add(s.torsoPos);
        const fwdH = new V3(0, 0, -1).applyQuaternion(H.quat);
        const Wr = H.pos.clone().addScaledVector(fwdH, -D.WRIST * K);
        let Dv = Wr.clone().sub(S); let d = Dv.length(); Dv.divideScalar(d || 1);
        // the player's arms stretch to reach the controllers (as in Gorilla Tag: your real reach is longer than the
        // monkey's arms); the dummy's don't
        let k = 1;
        if (opts.stretch && d > (D.UP + D.FORE) * .97 * K) k = Math.min(opts.stretch, d / ((D.UP + D.FORE) * .97 * K));
        const UPk = D.UP * k * K, FOk = D.FORE * k * K;
        U.scale.y = F.scale.y = k * K;
        const reach = UPk + FOk - .002; if (d > reach) d = reach; if (d < .08 * K) d = .08 * K;
        const Wc = S.clone().addScaledVector(Dv, d);
        const pole = up.clone().multiplyScalar(-1).addScaledVector(right, side * .9).addScaledVector(fwd, -.35).normalize();
        const perp = pole.clone().addScaledVector(Dv, -pole.dot(Dv)).normalize();
        const cosA = THREE.MathUtils.clamp((UPk * UPk + d * d - FOk * FOk) / (2 * UPk * d), -1, 1);
        const E = S.clone().addScaledVector(Dv, UPk * cosA).addScaledVector(perp, UPk * Math.sqrt(1 - cosA * cosA));
        const sv = right.clone().multiplyScalar(side);
        if (!skip[U.userData.part]) between(U, S, E, sv);
        if (!skip[F.userData.part]) between(F, E, Wc, sv);
        if (!skip[HD.userData.part]) {
          HD.position.copy(Wc).addScaledVector(fwdH, D.WRIST * K); HD.quaternion.copy(H.quat);
          const k = Math.min(1, (dt || .016) * 18);
          grip[i] += ((H.grip || 0) - grip[i]) * k; trig[i] += ((H.trig || 0) - trig[i]) * k;
          HD.userData.fingers.forEach(([f, j], n) => { const c = n === 0 ? trig[i] : grip[i]; f.rotation.x = -.15 - c * 1.25; j.rotation.x = -.2 - c * 1.3; });
          { const r = HD.userData.thumb.rotation, t = H.thumb || [-grip[i] * .5, side * .7, 0]; r.set(t[0], t[1], t[2]); }
        }
      });
    }
    const setLayer = (part, layer) => { P[part].userData.layerMask = 1 << layer; P[part].traverse(o => { if (o.isMesh) o.layers.set(layer); }); };
    return { root, P, pose, setLayer, D, M, face };
  }
  return { load, make, jaw, D, materials, bake, dress, solidsOf };
})();
