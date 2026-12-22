/* The monkey: one model for the player and the training dummy, built to the reference sheet.
   A green monkey face in a quilted linen hood; a quilted gambeson (made, like the sheet's exploded view, of a left and a
   right half) with front lacing, collar, belt and buckle and a baldric; puffy quilted sleeves; green furry gloves; no legs.

   It is built as nine parts, each its own group in world space so physics can take any of them over:
     head, torsoL, torsoR, upperL, upperR, foreL, foreR, handL, handR
   Every visible volume is a closed solid (or is marked as a thin shell), so the slicer can cut any part and cap the cut
   cleanly. Cut faces get the `flesh` material, which the effects system draws as an anatomical cross-section
   (padding, skin, fat, muscle, bone, marrow; skull and brain; ribs, spine and organs) — see js/fx/materials.js.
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
      stuffing: std({ map: stuffT, roughness: 1, color: 0xffffff }),
      flesh: std({ color: 0xffffff, roughness: .35 }),   // cut faces: the cross-section is drawn by the effects shader
    };
    M.stuffing.color.setRGB(1, 1, 1);
    return M;
  }

  /* ---------- solids ---------- */
  const scaleUV = (g, su, sv) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; };
  // a closed lathe: the profile runs from the axis back to the axis, so the solid has no holes
  function lathe(prof, segs, su, sv) { return scaleUV(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), segs || 32), su || 1, sv || 1); }
  /* half of a lathed solid (side -1 = his left half, +1 = right), closed by the flat seam face on x = 0.
     tz squashes it front to back. */
  function halfSolid(prof, side, tz, segs, su, sv) {
    const phi0 = side < 0 ? Math.PI : 0;
    const L = scaleUV(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), segs || 24, phi0, Math.PI), su, sv).toNonIndexed();
    // the seam: the profile polygon reflected front and back, in the plane x = 0
    const pts = [];
    for (const [r, y] of prof) pts.push(new THREE.Vector2(r, y));                // back edge (z = +r)
    for (let i = prof.length - 1; i >= 0; i--) pts.push(new THREE.Vector2(-prof[i][0], prof[i][1]));   // front edge (z = -r)
    const clean = pts.filter((p, i) => i === 0 || p.distanceTo(pts[i - 1]) > 1e-6);
    const tris = THREE.ShapeUtils.triangulateShape(clean, []);
    const pos = [], nrm = [], uv = [], nx = side < 0 ? 1 : -1;
    for (const t of tris) {
      let a = clean[t[0]], b = clean[t[1]], c = clean[t[2]];
      // wind so the face looks along +x for the left half, -x for the right
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);   // in (z, y)
      if ((cross > 0) !== (nx < 0)) { const t2 = b; b = c; c = t2; }
      for (const p of [a, b, c]) { pos.push(0, p.y, p.x); nrm.push(nx, 0, 0); uv.push(p.x * 2, p.y * 2); }
    }
    const seam = new THREE.BufferGeometry();
    seam.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); seam.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); seam.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const g = mergeGeos([L, seam]);
    g.scale(1, 1, tz);
    return g;
  }
  function mergeGeos(list) {
    let n = 0; list = list.map(g => g.index ? g.toNonIndexed() : g); for (const g of list) n += g.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0;
    for (const g of list) {
      if (!g.attributes.normal) g.computeVertexNormals();
      P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) U.set(g.attributes.uv.array, o * 2);
      o += g.attributes.position.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    return g;
  }
  const mesh = (g, m, parent, x, y, z, shell) => {
    const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); o.castShadow = o.receiveShadow = true;
    if (shell) o.userData.shell = true;   // a thin surface: cut, but not capped
    parent.add(o); return o;
  };

  /* ---------- the parts ---------- */
  function buildHead(M) {
    const head = new THREE.Group(); head.name = 'head';
    // core of stuffing (what a cut shows) inside everything
    mesh(new THREE.SphereGeometry(.138, 28, 20), M.stuffing, head, 0, -.005, .01);
    // the hood: a quilted sphere, channels running down from the crown as on the sheet, the face opening cut away
    {
      const g = scaleUV(new THREE.SphereGeometry(D.HEAD_R, 48, 32), 9, 3).toNonIndexed(), p = g.attributes.position;
      const keep = [], c = new V3(), dir = new V3(0, -.08, -1).normalize();
      for (let i = 0; i < p.count; i += 3) {
        c.set(0, 0, 0); for (let k = 0; k < 3; k++) c.add(new V3().fromBufferAttribute(p, i + k)); c.normalize();
        const front = c.dot(dir) > Math.cos(.86), neck = c.y < -.9;
        if (!front && !neck) keep.push(i);
      }
      const out = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const a = g.attributes[name], n = a.itemSize, arr = new Float32Array(keep.length * 3 * n);
        keep.forEach((i, j) => { for (let k = 0; k < 3 * n; k++) arr[j * 3 * n + k] = a.array[i * n + k]; });
        out.setAttribute(name, new THREE.BufferAttribute(arr, n));
      }
      const hood = mesh(out, M.quilt, head, 0, 0, 0, true); hood.scale.set(1, 1.05, 1.03);
    }
    const rim = mesh(scaleUV(new THREE.TorusGeometry(.118, .021, 14, 48), 8, .5), M.quilt, head, 0, -.012, -.112); rim.scale.set(1, 1.1, .8);
    // green fur round the face, then the grey felt face with its paler muzzle
    const fur = mesh(new THREE.SphereGeometry(.118, 32, 24), M.fur, head, 0, -.012, -.055); fur.scale.set(1, 1.08, .86);
    const plate = mesh(new THREE.SphereGeometry(.088, 32, 24), M.felt, head, 0, -.008, -.112); plate.scale.set(1, 1.12, .6);
    for (const s of [-1, 1]) {
      const brow = mesh(new THREE.SphereGeometry(.03, 16, 10), M.feltDark, head, s * .038, .05, -.152); brow.scale.set(1.3, .3, .5); brow.rotation.z = -s * .22;
      const e = mesh(new THREE.SphereGeometry(.031, 24, 16), M.eye, head, s * .037, .016, -.16); e.scale.set(1, 1.05, .7);
      const p = mesh(new THREE.SphereGeometry(.018, 18, 12), M.pupil, head, s * .034, .015, -.178); p.scale.set(1, 1.05, .5);
      mesh(new THREE.SphereGeometry(.005, 8, 6), M.eye, head, s * .034 + .006, .022, -.186);
      const ear = mesh(new THREE.SphereGeometry(.04, 20, 14), M.felt, head, s * .16, -.005, -.005); ear.scale.set(.45, 1.12, .95);
      const inner = mesh(new THREE.SphereGeometry(.027, 16, 10), M.feltDark, head, s * .17, -.005, -.008); inner.scale.set(.3, 1.05, .8);
      mesh(new THREE.SphereGeometry(.005, 8, 6), M.pupil, head, s * .009, -.026, -.193);
    }
    const muz = mesh(new THREE.SphereGeometry(.058, 28, 18), M.felt, head, 0, -.045, -.142); muz.scale.set(1.1, .84, .62);
    const mo = mesh(new THREE.SphereGeometry(.027, 24, 14), M.mouth, head, 0, -.062, -.178); mo.scale.set(1.25, .85, .45);
    const tg = mesh(new THREE.SphereGeometry(.014, 16, 10), M.tongue, head, 0, -.076, -.186); tg.scale.set(1.3, .45, .55);
    mesh(new THREE.BoxGeometry(.034, .006, .008), M.tooth, head, 0, -.045, -.186);
    // hood drawstring tied under the chin
    for (const s of [-1, 1]) {
      const c = mesh(new THREE.CylinderGeometry(.003, .003, .07, 5), M.cord, head, s * .012, -.14, -.1); c.rotation.z = s * .25;
      mesh(new THREE.SphereGeometry(.007, 8, 6), M.cord, head, s * .02, -.175, -.1);
    }
    mesh(new THREE.TorusGeometry(.01, .003, 6, 12), M.cord, head, 0, -.105, -.11);
    return head;
  }
  // the gambeson profile (radius, height) from the hem up to the neck, used by both halves
  const PROF = [[0, -.31], [.17, -.31], [.182, -.27], [.172, -.18], [.16, -.1], [.158, -.05], [.17, .04], [.18, .1], [.172, .16], [.14, .205], [.08, .228], [.064, .24], [0, .24]];
  function buildTorsoHalf(M, side) {
    const t = new THREE.Group(); t.name = side < 0 ? 'torsoL' : 'torsoR';
    // the quilted shell (closed half solid), with a core of stuffing just inside it
    mesh(halfSolid(PROF, side, D.TZ, 24, 2.3, 1), M.quilt, t);
    mesh(halfSolid(PROF.map(([r, y]) => [Math.max(0, r - .018), y * .96]), side, D.TZ, 16, 2, 2), M.stuffing, t);
    // green showing at the hem, as on the sheet
    const hem = mesh(new THREE.CylinderGeometry(.168, .168, .01, 24, 1, false, side < 0 ? Math.PI : 0, Math.PI), M.fur, t, 0, -.305, 0); hem.scale.z = D.TZ;
    // collar half
    const col = mesh(scaleUV(new THREE.TorusGeometry(.07, .02, 10, 16, Math.PI), 4, .5), M.quilt, t, 0, .232, 0); col.rotation.x = Math.PI / 2; col.rotation.z = side < 0 ? Math.PI / 2 : -Math.PI / 2; col.scale.y = D.TZ + .1;
    // belt half with (on the right half) the buckle and the hanging end
    const belt = mesh(scaleUV(new THREE.CylinderGeometry(.166, .168, .046, 24, 1, true, side < 0 ? Math.PI : 0, Math.PI), 1, .2), M.leather, t, 0, -.12, 0, true); belt.scale.z = D.TZ;
    if (side > 0) {
      mesh(new THREE.BoxGeometry(.046, .052, .012), M.iron, t, .035, -.12, -.168 * D.TZ - .004);
      const tail = mesh(new THREE.BoxGeometry(.03, .13, .006), M.leather, t, .055, -.18, -.168 * D.TZ - .006); tail.rotation.z = .1;
    }
    // the lacing down the front opening (on the left half, so it travels with one piece)
    if (side < 0) {
      mesh(new THREE.BoxGeometry(.006, .3, .008), M.leather, t, 0, -.03, -.178 * D.TZ - .001);
      for (let i = 0; i < 6; i++) {
        const y = .17 - i * .046;
        for (const s of [-1, 1]) { const c = mesh(new THREE.CylinderGeometry(.0035, .0035, .05, 5), M.cord, t, 0, y - .02, -.178 * D.TZ - .006); c.rotation.z = s * .9; }
      }
      for (const s of [-1, 1]) { const c = mesh(new THREE.CylinderGeometry(.003, .003, .09, 5), M.cord, t, s * .015, .175, -.135); c.rotation.z = s * .15; }
    }
    // the baldric: a strap lying on the body from the right shoulder down to the left hip; each half carries its own stretch
    {
      const N = 48, pos = [], uv = [], idx = [], wdt = .044;
      const R = y => { for (let i = 1; i < PROF.length; i++) if (y <= PROF[i][1] && PROF[i][1] > PROF[i - 1][1]) { const [r0, y0] = PROF[i - 1], [r1, y1] = PROF[i]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); } return .1; };
      const ph0 = side > 0 ? -Math.PI / 2 : Math.PI / 2;   // each half: front to back over its own side
      let acc = 0, prev = null;
      for (let i = 0; i <= N; i++) {
        const ph = ph0 + i / N * Math.PI, x0 = Math.cos(ph), y = -.02 + .175 * x0, r = R(y) + .008;
        const P = new V3(r * x0, y, r * D.TZ * Math.sin(ph)), Nn = new V3(x0, 0, Math.sin(ph) / D.TZ).normalize();
        const ph2 = ph + .01, P2 = new V3(Math.cos(ph2), -.02 + .175 * Math.cos(ph2), D.TZ * Math.sin(ph2));
        const tng = P2.multiplyScalar(r).sub(P).normalize(), w = new V3().crossVectors(Nn, tng).normalize();
        if (prev) acc += P.distanceTo(prev); prev = P;
        for (const s of [-1, 1]) { const q = P.clone().addScaledVector(w, s * wdt / 2); pos.push(q.x, q.y, q.z); uv.push(acc / .5, (s + 1) / 2 * .1); }
        if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      mesh(g, M.leather, t, 0, 0, 0, true);
    }
    return t;
  }
  function sleeve(len, r0, r1) {   // a closed, puffy quilted tube along +y
    const prof = [[0, 0]]; const n = 10;
    for (let i = 0; i <= n; i++) { const t = i / n; prof.push([(r0 + (r1 - r0) * t) * (1 + .07 * Math.sin(t * Math.PI)), t * len]); }
    prof.push([0, len]);
    return lathe(prof, 24, 1.2, len * 2.2);
  }
  function buildUpper(M, side) {
    const g = new THREE.Group(); g.name = side < 0 ? 'upperL' : 'upperR';
    mesh(scaleUV(new THREE.SphereGeometry(.074, 20, 14), 2, 1), M.quilt, g);
    mesh(sleeve(D.UP, .068, .058), M.quilt, g);
    mesh(lathe([[0, .01], [.05, .01], [.044, D.UP - .01], [0, D.UP - .01]], 12), M.stuffing, g);
    return g;
  }
  function buildFore(M, side) {
    const g = new THREE.Group(); g.name = side < 0 ? 'foreL' : 'foreR';
    mesh(new THREE.SphereGeometry(.058, 16, 12), M.quilt, g);
    mesh(sleeve(D.FORE, .058, .052), M.quilt, g);
    mesh(lathe([[0, .01], [.042, .01], [.038, D.FORE - .01], [0, D.FORE - .01]], 12), M.stuffing, g);
    const cuff = mesh(new THREE.TorusGeometry(.052, .012, 8, 22), M.quilt, g, 0, D.FORE - .02, 0); cuff.rotation.x = Math.PI / 2;
    for (const k of [0, 1]) { const c = mesh(new THREE.CylinderGeometry(.003, .003, .06, 5), M.cord, g, side * .052, D.FORE - .06 - k * .02, -.012); c.rotation.z = .5; }
    if (side < 0) [[M.bandB, 0], [M.bandR, 1], [M.bandO, 2]].forEach(([m, k]) => { const b = mesh(new THREE.TorusGeometry(.051, .006, 6, 20), m, g, 0, D.FORE - .046 - k * .013, 0); b.rotation.x = Math.PI / 2; });
    return g;
  }
  // a right hand (the left is its mirror): palm down, fingers along -z, wrist at +z
  function buildHand(M, side) {
    const h = new THREE.Group(); h.name = side < 0 ? 'handL' : 'handR';
    const inner = new THREE.Group(); inner.scale.x = side; h.add(inner);   // mirrored for the left
    const palm = mesh(new THREE.SphereGeometry(.047, 20, 14), M.fur, inner); palm.scale.set(1, .64, 1.15);
    const fingers = [];
    for (let k = 0; k < 4; k++) {
      const f = new THREE.Group(); f.position.set(-.031 + k * .021, -.004, -.046); inner.add(f);
      const a = mesh(lathe([[0, 0], [.0115, .004], [.0118, .04], [0, .046]], 10), M.fur, f); a.rotation.x = -Math.PI / 2;
      const j = new THREE.Group(); j.position.z = -.042; f.add(j);
      const b = mesh(new THREE.SphereGeometry(.0125, 10, 8), M.fur, j, 0, 0, -.008); b.scale.set(1, 1, 1.5);
      fingers.push([f, j]);
    }
    const th = new THREE.Group(); th.position.set(-.042, -.006, -.004); th.rotation.y = .7; inner.add(th);
    const tm = mesh(new THREE.SphereGeometry(.015, 10, 8), M.fur, th, 0, 0, -.024); tm.scale.set(1, 1, 2.1);
    h.userData.fingers = fingers; h.userData.thumb = th;
    return h;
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

  /* ---------- one monkey ---------- */
  function make(scene, renderer, opts) {
    opts = opts || {};
    const M = materials(renderer);
    const root = new THREE.Group(); scene.add(root);
    const P = {
      head: buildHead(M), torsoL: buildTorsoHalf(M, -1), torsoR: buildTorsoHalf(M, 1),
      upperL: buildUpper(M, -1), upperR: buildUpper(M, 1), foreL: buildFore(M, -1), foreR: buildFore(M, 1),
      handL: buildHand(M, -1), handR: buildHand(M, 1),
    };
    for (const k in P) { P[k].userData.part = k; root.add(P[k]); }
    for (const k in P) if (!/^hand/.test(k)) bake(P[k]);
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
      const skip = s.skip || {};
      if (!skip.head) { P.head.position.copy(s.headPos); P.head.quaternion.copy(s.headQuat); }
      for (const k of ['torsoL', 'torsoR']) if (!skip[k]) { P[k].position.copy(s.torsoPos); P[k].quaternion.copy(s.torsoQuat); }
      const right = new V3(1, 0, 0).applyQuaternion(s.torsoQuat), fwd = new V3(0, 0, -1).applyQuaternion(s.torsoQuat), up = new V3(0, 1, 0).applyQuaternion(s.torsoQuat);
      [-1, 1].forEach((side, i) => {
        const H = s.hands[i]; if (!H) return;
        const U = P[side < 0 ? 'upperL' : 'upperR'], F = P[side < 0 ? 'foreL' : 'foreR'], HD = P[side < 0 ? 'handL' : 'handR'];
        if (skip[U.userData.part] && skip[F.userData.part] && skip[HD.userData.part]) return;
        const S = D.SHOULDER.clone().multiply(new V3(side, 1, 1)).applyQuaternion(s.torsoQuat).add(s.torsoPos);
        const fwdH = new V3(0, 0, -1).applyQuaternion(H.quat);
        const Wr = H.pos.clone().addScaledVector(fwdH, -D.WRIST);
        let Dv = Wr.clone().sub(S); let d = Dv.length(); Dv.divideScalar(d || 1);
        // the player's arms stretch to reach the controllers (as in Gorilla Tag: your real reach is longer than the
        // monkey's arms); the dummy's don't
        let k = 1;
        if (opts.stretch && d > (D.UP + D.FORE) * .97) k = Math.min(opts.stretch, d / ((D.UP + D.FORE) * .97));
        const UPk = D.UP * k, FOk = D.FORE * k;
        U.scale.y = F.scale.y = k;
        const reach = UPk + FOk - .002; if (d > reach) d = reach; if (d < .08) d = .08;
        const Wc = S.clone().addScaledVector(Dv, d);
        const pole = up.clone().multiplyScalar(-1).addScaledVector(right, side * .9).addScaledVector(fwd, -.35).normalize();
        const perp = pole.clone().addScaledVector(Dv, -pole.dot(Dv)).normalize();
        const cosA = THREE.MathUtils.clamp((UPk * UPk + d * d - FOk * FOk) / (2 * UPk * d), -1, 1);
        const E = S.clone().addScaledVector(Dv, UPk * cosA).addScaledVector(perp, UPk * Math.sqrt(1 - cosA * cosA));
        const sv = right.clone().multiplyScalar(side);
        if (!skip[U.userData.part]) between(U, S, E, sv);
        if (!skip[F.userData.part]) between(F, E, Wc, sv);
        if (!skip[HD.userData.part]) {
          HD.position.copy(Wc).addScaledVector(fwdH, D.WRIST); HD.quaternion.copy(H.quat);
          const k = Math.min(1, (dt || .016) * 18);
          grip[i] += ((H.grip || 0) - grip[i]) * k; trig[i] += ((H.trig || 0) - trig[i]) * k;
          HD.userData.fingers.forEach(([f, j], n) => { const c = n === 0 ? trig[i] : grip[i]; f.rotation.x = -.15 - c * 1.25; j.rotation.x = -.2 - c * 1.3; });
          HD.userData.thumb.rotation.x = -grip[i] * .5;
        }
      });
    }
    const setLayer = (part, layer) => P[part].traverse(o => { if (o.isMesh) o.layers.set(layer); });
    return { root, P, pose, setLayer, D, M };
  }
  return { make, D, materials, PROF, bake };
})();
