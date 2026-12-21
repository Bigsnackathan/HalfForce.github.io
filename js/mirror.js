/* A real planar mirror (the classic three.js Reflector technique: a reflected camera with an oblique near plane,
   rendered once per eye in VR). It also sees layer 3, so in VR you can see your own head in it. */
function makeMirror(renderer, w, h, res) {
  const V3 = THREE.Vector3;
  const rt = new THREE.WebGLRenderTarget(res, Math.round(res * h / w), { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
  rt.texture.generateMipmaps = false;
  const mat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: rt.texture }, textureMatrix: { value: new THREE.Matrix4() }, tint: { value: new THREE.Color(.93, .94, .96) } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; void main(){ vUv = textureMatrix * vec4(position, 1.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 tint; varying vec4 vUv;
      void main(){ gl_FragColor = vec4(texture2DProj(tDiffuse, vUv).rgb * tint, 1.);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  const cam = new THREE.PerspectiveCamera(); cam.layers.enable(3);
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const rp = new V3(), cp = new V3(), n = new V3(), view = new V3(), look = new V3(), tgt = new V3(), rot = new THREE.Matrix4();
  mesh.onBeforeRender = (r, scene, camera) => {
    rp.setFromMatrixPosition(mesh.matrixWorld); cp.setFromMatrixPosition(camera.matrixWorld);
    rot.extractRotation(mesh.matrixWorld); n.set(0, 0, 1).applyMatrix4(rot);
    view.subVectors(rp, cp); if (view.dot(n) > 0) return;          // looking at its back
    view.reflect(n).negate().add(rp);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(cp);
    tgt.subVectors(rp, look).reflect(n).negate().add(rp);
    cam.position.copy(view); cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(n); cam.lookAt(tgt);
    cam.far = camera.far; cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix);
    mat.uniforms.textureMatrix.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1)
      .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse).multiply(mesh.matrixWorld);
    // oblique near plane: nothing behind the mirror shows in it
    plane.setFromNormalAndCoplanarPoint(n, rp).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = cam.projectionMatrix.elements;
    q.x = (Math.sign(clip.x) + P[8]) / P[0]; q.y = (Math.sign(clip.y) + P[9]) / P[5]; q.z = -1; q.w = (1 + P[10]) / P[14];
    clip.multiplyScalar(2 / clip.dot(q));
    P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1 - .003; P[14] = clip.w;
    mesh.visible = false;
    const prevRT = r.getRenderTarget(), xr = r.xr.enabled, sh = r.shadowMap.autoUpdate;
    r.xr.enabled = false; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(rt); r.state.buffers.depth.setMask(true);
    if (r.autoClear === false) r.clear();
    r.render(scene, cam);
    r.xr.enabled = xr; r.shadowMap.autoUpdate = sh; r.setRenderTarget(prevRT);
    if (camera.viewport !== undefined) r.state.viewport(camera.viewport);
    mesh.visible = true;
  };
  return mesh;
}
