/* Voice chat, and what the place does to a voice.
   The microphone goes straight to the other players (WebRTC again: nothing passes through a server, nothing is kept),
   only while you're in a room and only once you've switched it on. A voice comes out of that player's mouth, in 3D. On
   its way to you:
   - distance and turning away make it quieter and duller;
   - walls in the way muffle it. Several lines are tried from ear to mouth, so stepping behind a post or a corner comes on
     bit by bit instead of like a switch;
   - the place answers. Rays go out from your head all the time and come back with how far the walls are, what they're
     made of and how much is open sky; from that comes the echo (its first bounces, how long it rings, how dull it is).
     Under the timber gallery, out in the middle of the yard and close to a stone wall all sound different. */
function makeVoice(o) {   // o: { ctx(), world, eye(), look(), vr(), net(), foes, set(), save(), dead(), level(), changed(), note(s) }
  const V3 = THREE.Vector3, now = () => performance.now(), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
  const quiet = new Set(), nodes = new Map(), S = o.set; let bus = null, held = false;

  /* ---------- your microphone ---------- */
  const mic = { state: 'off', stream: null, track: null, src: null, an: null, level: 0, talk: 0, last: 0, seq: 0 };
  const WHY = { denied: 'The browser is blocking the microphone. Allow it for this page, then try again.', none: 'No microphone found.', vr: 'Take the headset out of the game once, switch voice on there, then come back in.', cant: 'This browser can’t do voice.' };
  const allowed = async () => { try { return (await navigator.permissions.query({ name: 'microphone' })).state; } catch (e) { return 'unknown'; } };
  function drop() { mic.seq++; if (mic.src) try { mic.src.disconnect(); } catch (e) {} if (mic.stream) for (const t of mic.stream.getTracks()) { t.onended = null; t.stop(); } mic.stream = mic.track = mic.src = mic.an = null; mic.level = 0; mic.talk = 0; o.net().mic(null); }
  async function open(asked) {
    if (mic.track || mic.state === 'asking') return; const md = navigator.mediaDevices; if (!md || !md.getUserMedia) { mic.state = 'cant'; o.changed(); return; }
    const can = await allowed(); if (!S().mic) return; if (can === 'denied') { mic.state = 'denied'; o.changed(); return; } if (can !== 'granted' && o.vr()) { mic.state = 'vr'; o.changed(); return; }   // (a permission box can't be answered from inside VR)
    if (can !== 'granted' && !asked) { mic.state = 'off'; o.changed(); return; }
    mic.state = 'asking'; o.changed(); const n = ++mic.seq;
    try {
      const st = await md.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false }); if (n !== mic.seq || !S().mic) { st.getTracks().forEach(t => t.stop()); if (n === mic.seq) mic.state = 'off'; o.changed(); return; }
      mic.state = 'on'; mic.stream = st; mic.track = st.getAudioTracks()[0]; try { mic.track.contentHint = 'speech'; } catch (e) {} mic.track.onended = () => { drop(); mic.state = 'none'; o.changed(); }; gate(); if (o.net().room) o.net().mic(mic.track); else { drop(); mic.state = 'on'; }   // (it was only to be asked: it stays shut till there's someone to talk to)
    } catch (e) { mic.state = /NotAllowed|Security/.test(e.name) ? 'denied' : 'none'; }
    o.changed();
  }
  function on(v) { S().mic = v; o.save(); if (v) { if (mic.state !== 'asking') mic.state = 'off'; open(true); } else { drop(); mic.state = 'off'; } o.changed(); }
  const live = () => !!mic.track && S().mic && (!S().ptt || o.vr() || held);
  function gate() { if (mic.track) { const v = live(); if (mic.track.enabled !== v) mic.track.enabled = v; } }
  function key(down) { if (down === held) return; held = down; if (down && (!S().ptt || !S().mic || WHY[mic.state])) on(!S().mic || !!WHY[mic.state]); gate(); }

  /* ---------- the sound of the place ---------- */
  const SOAK = { stone: .05, concrete: .05, wood: .13, dirt: .34, cloth: .6 }, RAYS = 26, rays = Array.from({ length: RAYS }, (_, i) => { const y = 1 - (i + .5) / RAYS * 1.35, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996; return { d: new V3(Math.cos(a) * r, y, Math.sin(a) * r), far: 0, soak: 1 }; }); let ri = 0, seen = 0;
  const room = { rt: 0, wet: 0, open: 0, size: 0, dull: 0 }, built = { rt: -9, wet: -9, size: -9, yaw: 0, t: -1e9 }; const mv = new V3(), REACH = 28;
  function probe(eye) { const r = rays[ri = (ri + 1) % RAYS], h = o.world.sphereCast(eye, mv.copy(r.d).multiplyScalar(REACH), .02); r.far = h ? Math.max(.1, h.t * REACH) : 0; r.soak = h ? SOAK[h.mat] === undefined ? .1 : SOAK[h.mat] : 1; seen++; }
  function survey() {
    let far = 0, n = 0, soak = 0, open = 0, wood = 0; for (const r of rays) { soak += r.soak; if (r.far) { far += r.far; n++; if (r.soak > .1) wood++; } else open++; } if (!n) { room.rt = .1; room.wet = 0; room.open = 1; return; }
    const path = far / n, a = soak / RAYS; room.size = path; room.open = open / RAYS; room.dull = wood / n; room.rt = clamp(.04 * path / Math.max(.03, a) * 1.1, .14, 2.2); room.wet = clamp((1 - a) * 1.05, .05, .95);   // (Sabine's rule: volume over soaking surface)
  }
  let hiss = null; function impulse(c, yaw) {
    const sr = c.sampleRate, len = Math.max(.2, Math.min(1.9, room.rt * 1.1 + .06)), n = (len * sr) | 0, b = c.createBuffer(2, n, sr), t0 = clamp(room.size / 343 * 1.2, .004, .05); if (!hiss) { hiss = [0, 1].map(() => { const h = new Float32Array(sr * 2); for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1; return h; }); }
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch), H = hiss[ch], i0 = (t0 * sr) | 0; let lp = 0, g = .16 * (1 - room.open * .75), k = lerp(.5, .3, room.dull); const fall = Math.exp(-6.9 / (room.rt * sr)), soft = Math.exp(-1.1 / (room.rt * sr));
      for (let i = i0; i < n; i++) { lp += (H[i - i0] - lp) * k; k = Math.max(.05, k * soft); d[i] = lp * g; g *= fall; }
      // the first bounces: one for each surface a ray found, from its own side, as late as it is far
      for (const r of rays) { if (!r.far) continue; const at = (r.far * 2 / 343 * sr) | 0; if (at >= n - 40) continue; const x = r.d.x * Math.cos(yaw) - r.d.z * Math.sin(yaw), side = .5 + .5 * (ch ? x : -x), amp = (1 - r.soak) * .55 / (1 + r.far * .35) * (.35 + .65 * side), w = 6 + (r.soak * 40 | 0); for (let j = 0; j < w * 2; j++) d[at + j] += amp / w * (1 - Math.abs(j / w - 1)) * 2; }
    }
    // the same loudness whatever the place: how much of it you hear is decided by the mix
    let e = 0; for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) e += d[i] * d[i]; } const s = 1 / Math.sqrt(e / 2 + 1e-9); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] *= s; }
    return b;
  }

  /* ---------- the other players' voices ---------- */
  function rig(c) {
    if (bus && bus.c === c) return bus; const out = c.createGain(), lim = c.createDynamicsCompressor(), dry = c.createGain(), send = c.createGain(), wet = c.createGain(), even = c.createGain(); even.gain.value = .67; lim.threshold.value = -6; lim.ratio.value = 20; lim.knee.value = 4; lim.attack.value = .003; lim.release.value = .2; out.gain.value = 0;   // (nobody can shout your ears off)
    const verbs = [0, 1].map(() => { const v = c.createConvolver(), g = c.createGain(); v.normalize = false; g.gain.value = 0; v.connect(g); g.connect(wet); return { v, g, in: false }; }); dry.connect(lim); wet.connect(lim); lim.connect(even); even.connect(out);   // (the limiter turns everything up by itself; this takes that back)
     out.connect(c.destination); return bus = { c, out, dry, send, wet, verbs, now: 0 };
  }
  const to = (p, v, t) => { p.setTargetAtTime(v, bus.c.currentTime, t || .05); }, wave = new Float32Array(512);
  function loud(an) { an.getFloatTimeDomainData(wave); let s = 0; for (let i = 0; i < wave.length; i++) s += wave[i] * wave[i]; const db = 10 * Math.log10(s / wave.length + 1e-9); return clamp((db + 48) / 34, 0, 1); }
  function join(f) {
    const c = o.ctx(), t = f.p.tx && f.p.tx.receiver && f.p.tx.receiver.track; if (!c || !t) return null; const B = rig(c), st = new MediaStream([t]), el = new Audio(); el.muted = true; el.srcObject = st; const pl = el.play(); if (pl) pl.catch(() => {});   // (Chrome only decodes a call's sound once something plays it)
    const src = c.createMediaStreamSource(st), an = c.createAnalyser(), gain = c.createGain(), lp = c.createBiquadFilter(), lp2 = c.createBiquadFilter(), pan = c.createPanner(), sg = c.createGain(); an.fftSize = 512; an.smoothingTimeConstant = 0; for (const q of [lp, lp2]) { q.type = 'lowpass'; q.Q.value = .4; q.frequency.value = 15000; } pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 1.5; pan.rolloffFactor = .85; pan.maxDistance = 80; gain.gain.value = 0; sg.gain.value = 0;
    src.connect(an); src.connect(gain); gain.connect(lp); lp.connect(lp2); lp2.connect(pan); pan.connect(B.dry); lp.connect(sg); sg.connect(B.send); const k = { f, el, src, an, gain, lp, lp2, pan, sg, level: 0, last: -1e9, block: 0, want: 0, t: 0, n: 0, tr: t }; nodes.set(f.id, k); return k;
  }
  function leave(id) { const k = nodes.get(id); if (!k) return; nodes.delete(id); for (const q of [k.src, k.gain, k.lp, k.lp2, k.pan, k.sg]) try { q.disconnect(); } catch (e) {} k.el.srcObject = null; }
  const mouth = new V3(), dir = new V3(), side = new V3(), tgt = new V3(), UP = new V3(0, 1, 0), fw = new V3(), up = new V3(); const LINES = [[0, 0, .4], [0, .55, .2], [.5, .1, .2], [-.5, .1, .2]];
  // how much of him is behind something (0 in plain sight, 1 behind a wall)
  function hidden(eye, m) { dir.copy(m).sub(eye); if (dir.length() < .5) return 0; side.crossVectors(dir, UP).normalize(); let s = 0; for (const [x, y, w] of LINES) { tgt.copy(m).addScaledVector(side, x); tgt.y += y; if (o.world.sphereCast(eye, tgt.sub(eye), .012)) s += w; } return s; }
  let tick = 0, beat = 0;
  function update(dt) {
    const net = o.net(), R = net.room; if (R && S().mic && !mic.track && mic.state !== 'asking' && (mic.state === 'on' || (mic.state === 'off' && !mic.tried))) { mic.tried = true; mic.state = 'off'; open(false); } if (!R) { mic.tried = false; if (mic.track) { drop(); mic.state = 'on'; } }
    const c = o.ctx(), t = now(); if (!c) return; gate();
    if (mic.track) { if (!mic.an) { mic.src = c.createMediaStreamSource(mic.stream); mic.an = c.createAnalyser(); mic.an.fftSize = 512; mic.src.connect(mic.an); } mic.level = live() ? loud(mic.an) : 0; if (mic.level > .2) mic.last = t; mic.talk = t - mic.last < 260 ? Math.max(.02, mic.level) : 0; } else mic.level = mic.talk = 0;
    for (const id of [...nodes.keys()]) if (!o.foes.has(id)) leave(id); if (!o.foes.size) { if (bus && tick) { tick = 0; to(bus.out.gain, 0, .1); } return; }
    const eye = o.eye(), B = rig(c), L = c.listener, q = o.look(); fw.set(0, 0, -1).applyQuaternion(q); up.set(0, 1, 0).applyQuaternion(q); if (L.positionX) { L.positionX.value = eye.x; L.positionY.value = eye.y; L.positionZ.value = eye.z; L.forwardX.value = fw.x; L.forwardY.value = fw.y; L.forwardZ.value = fw.z; L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z; } else { L.setPosition(eye.x, eye.y, eye.z); L.setOrientation(fw.x, fw.y, fw.z, up.x, up.y, up.z); }
    if (B.old && t - B.oldT > 800) { if (B.old.in && B.old !== B.verbs[B.now]) { B.send.disconnect(B.old.v); B.old.in = false; } B.old = null; }   // (one echo at a time, but for the crossing over)
    let any = false; for (const f of o.foes.values()) if (f.mic) any = true; if (any) probe(eye); tick += dt; beat ^= 1; const yaw = Math.atan2(-fw.x, -fw.z);
    if (tick > .05) { tick = .0001; to(B.out.gain, Math.pow(S().voice / 6, 1.6), .08); }
    if (seen >= RAYS && t - built.t > 900) {
      survey(); const turn = Math.abs(Math.atan2(Math.sin(yaw - built.yaw), Math.cos(yaw - built.yaw))), far = Math.abs(room.rt - built.rt) / Math.max(.15, built.rt) + Math.abs(room.wet - built.wet) + Math.abs(room.size - built.size) / Math.max(1, built.size); if (far > .3 || (turn > .9 && far > .02)) { Object.assign(built, { rt: room.rt, wet: room.wet, size: room.size, yaw, t }); B.now ^= 1; const n = B.verbs[B.now], x = B.verbs[B.now ^ 1]; n.v.buffer = impulse(c, yaw); if (!n.in) { B.send.connect(n.v); n.in = true; } B.old = x; B.oldT = t; to(n.g.gain, 1, .13); to(x.g.gain, 0, .13); }
      else built.t = t - 600; to(B.wet.gain, .9, .2);
    }
    for (const f of o.foes.values()) {
      const k = nodes.get(f.id) || join(f); if (!k) continue; const hush = quiet.has(f.pid || f.id); if (!f.mic) { if (k.shut) continue; k.shut = true; k.level = 0; f.talk = -1; if (f.talking) { f.talking = false; o.changed(true); } to(k.gain.gain, 0, .03); continue; } k.shut = false; if (beat) k.level = loud(k.an); if (k.level > .2) k.last = t; const talk = t - k.last < 260 && !hush; f.talk = talk ? Math.max(.02, k.level) : -1; if (talk !== !!f.talking) { f.talking = talk; o.changed(true); }
      const there = f.level === o.level() && !!f.now; mouth.set(0, -.08, -.17).multiplyScalar(f.K).applyQuaternion(f.mk.P.head.quaternion).add(f.last); const P = k.pan; if (P.positionX) { to(P.positionX, mouth.x, .02); to(P.positionY, mouth.y, .02); to(P.positionZ, mouth.z, .02); } else P.setPosition(mouth.x, mouth.y, mouth.z);
      if (t - k.t < 50) continue; k.t = t; if (++k.n % 2) k.want = there ? hidden(eye, mouth) : 1; k.block += (k.want - k.block) * .35; const d = mouth.distanceTo(eye), face = fw.set(0, 0, -1).applyQuaternion(f.mk.P.head.quaternion).dot(dir.copy(eye).sub(mouth).normalize()) * .5 + .5, near = clamp(1 - d / .8, 0, 1), b = k.block, away = (1 - face) * (1 - near), grave = f.dead || o.dead();
      P.refDistance = 1.5 * Math.max(1, f.K); const cut = 15000 * Math.pow(.045, b) * Math.pow(.32, away) * Math.exp(-d * .03) * (grave ? .09 : 1); to(k.lp2.frequency, clamp(cut, 280, 16000), .06); to(k.lp.frequency, clamp(15000 * Math.pow(.07, b) * (grave ? .15 : 1), 500, 16000), .06);
      to(k.gain.gain, hush || !there ? 0 : (1 - .5 * b) * (1 - .35 * away) * (grave ? .7 : 1), .06); to(k.sg.gain, built.wet * .36 / (1 + d * .035 / Math.max(1, f.K)) * (1 + .5 * away), .08);   // (from far off or behind a corner you hear the place more than the man)
    }
  }
  addEventListener('keydown', e => { if (e.code === 'KeyB' && !e.repeat && o.typing && !o.typing()) key(true); }); addEventListener('keyup', e => { if (e.code === 'KeyB') key(false); }); addEventListener('blur', () => key(false));
  return { mic, on, open, live, update, room, nodes, rays, built, why: () => WHY[mic.state] || '', isQuiet: f => quiet.has(f.pid || f.id), hush(f) { const k = f.pid || f.id; if (!quiet.delete(k)) quiet.add(k); f.talking = false; o.changed(); }, get bus() { return bus; }, hidden, impulse };
}
