/* Playing with your thumbs. A stick that appears under the left one, the view under the right, and round buttons in
   reach of it that change with what you're holding. A button does what its key or mouse button does (the same events), so
   there is one set of rules for everybody.
     o: { el, look(dx, dy), jump(on), state() }     state(): { play, gun, wheel, out, sword, held, hot, near, fly, aim, room } */
function makePad(o) {
  const root = document.createElement('div'); root.id = 'pad'; root.className = 'gone'; document.body.appendChild(root);
  const S = { on: false, x: 0, y: 0, aim: false }, key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true, cancelable: true })), tap = code => { key(code, true); key(code, false); }, mouse = (type, button) => o.el.dispatchEvent(new MouseEvent(type, { button, bubbles: true, cancelable: true }));
  const I = {   // the pictures on the buttons, all drawn on 24 x 24
    fist: 'M6 11V8a1.6 1.6 0 0 1 3.2 0V7a1.6 1.6 0 0 1 3.2 0v.6a1.6 1.6 0 0 1 3.2 0V9a1.6 1.6 0 0 1 3.2 0v5c0 4-2.6 6.500-6.400 6.500S5 18 5 14.500V12.500a2 2 0 0 1 2-2h4a1.700 1.700 0 0 1 0 3.400H8.500', sword: 'M20.500 3.500 9 15M20.500 3.500l-1 4.500L10.500 16.500M20.500 3.500l-4.500 1L7.500 13.500M5.500 12.500l6 6M8 16l-4.500 4.500', gun: 'M3 7h17.500v4.500H13l-1 2.500H9.500L8 20H3.500L5.500 11.500H3zM13 11.500v1.500a1.500 1.500 0 0 1-1.500 1.500', jump: 'M12 20V5M5.500 11 12 4.500 18.500 11', grab: 'M7 12.500V6.500a1.500 1.500 0 0 1 3 0V11 4.500a1.500 1.500 0 0 1 3 0V11 5.500a1.500 1.500 0 0 1 3 0V12 8a1.500 1.500 0 0 1 3 0v6.500c0 4-2.500 6.500-6 6.500-3 0-4.500-1.500-6-4l-2.500-4.200a1.500 1.500 0 0 1 2.500-1.600z',
    toss: 'M4 18C6 10 11 7 19 7.500M14.500 3.500 19.500 7.500 15 12', shove: 'M3 8h9M3 12h12M3 16h9M15 6l6 6-6 6', use: 'M12 3v11M7.500 9.500 12 14l4.500-4.500M4 17v3.500h16V17', aim: 'M12 2.500v5M12 16.500v5M2.500 12h5M16.500 12h5M12 5.500a6.500 6.500 0 1 0 .01 0', load: 'M19.500 12a7.500 7.500 0 1 1-2.500-5.600M17.500 2.500v4.300h-4.300', pull: 'M9 12H2.500M5.500 8.500 2 12l3.500 3.500M15 12h6.500M18.500 8.500 22 12l-3.500 3.500M12 4v3M12 10.500v3M12 17v3', spin: 'M12 3.500a8.500 8.500 0 1 0 .01 0M12 6.200v2.600M12 15.200v2.600M6.800 9l2.300 1.300M14.900 13.700l2.300 1.300M17.200 9l-2.300 1.300M9.100 13.700 6.800 15', open: 'M8 3.500a5 5 0 1 0 .01 0M13.500 13l7 7M20.500 14.500V20H15', eye: 'M2 12c3-5 6.500-7 10-7s7 2 10 7c-3 5-6.500 7-10 7s-7-2-10-7zM12 9a3 3 0 1 0 .01 0', bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.500 1.500h-15zM10.500 21h3', bone: 'M7 17 17 7M7 17a2.300 2.300 0 1 1-3-1 2.300 2.300 0 1 1 3 1M17 7a2.300 2.300 0 1 1 1-3 2.300 2.300 0 1 1-1 3', down: 'M12 4v15M5.500 13l6.500 6.500 6.500-6.500', mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21' };
  const all = {};
  // where: 'main', a place on the ring round it (degrees), or 'top'. down/up: what it does; drag: the view turns with it
  function button(id, where, down, up, drag) {
    const b = document.createElement('button'); b.className = 'pb ' + (where === 'main' ? 'main' : where === 'top' ? 'small' : where === 'arm' ? 'arm' : ''); b.type = 'button'; b.innerHTML = '<svg viewBox="0 0 24 24"><path/></svg><span></span>'; const q = all[id] = { b, path: b.querySelector('path'), span: b.querySelector('span'), look: '', shown: true, id: null, x: 0, y: 0, up, drag };
    if (typeof where === 'number') { const a = where * Math.PI / 180; b.style.right = `calc(${(1.1 - Math.cos(a) * 1.56 - .5).toFixed(3)} * var(--b))`; b.style.bottom = `calc(${(1.22 + Math.sin(a) * 1.56 - .5).toFixed(3)} * var(--b))`; }
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (q.id !== null) return; q.id = e.pointerId; q.x = e.clientX; q.y = e.clientY; try { b.setPointerCapture(e.pointerId); } catch (er) {} b.classList.add('down'); if (navigator.vibrate) try { navigator.vibrate(8); } catch (er) {} down(); refresh(); });
    b.addEventListener('pointermove', e => { if (e.pointerId !== q.id || !drag) return; o.look(e.clientX - q.x, e.clientY - q.y); q.x = e.clientX; q.y = e.clientY; });
    const end = e => { if (e.pointerId !== q.id) return; let_(q); }; b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('lostpointercapture', end); b.addEventListener('contextmenu', e => e.preventDefault()); b.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); return q;
  }
  function let_(q) { if (q.id === null) return; q.id = null; q.b.classList.remove('down'); if (q.up) q.up(); }
  const top = document.createElement('div'); top.id = 'padtop'; root.appendChild(top); const arms = document.createElement('div'); arms.id = 'padarms'; root.appendChild(arms); const ring = document.createElement('div'); ring.id = 'padring'; root.appendChild(ring);
  const stickB = document.createElement('div'), knob = document.createElement('i'); stickB.id = 'stick'; stickB.appendChild(knob); root.appendChild(stickB); const dot = document.createElement('div'); dot.id = 'dot'; root.appendChild(dot);
  const aimOff = () => { if (S.aim) { S.aim = false; mouse('mouseup', 2); } };
  ring.append(
    button('main', 'main', () => mouse('mousedown', 0), () => mouse('mouseup', 0), true).b,
    button('jump', 200, () => o.jump(true), () => o.jump(false)).b,
    button('a', 160, () => { const s = o.state(); if (s.gun) { if (!s.wheel) aimOff(); tap('KeyR'); return; } if (s.sword) tap('KeyF'); tap('KeyG'); }).b,
    button('b', 120, () => { const s = o.state(); tap(s.gun && s.wheel && !s.hot ? 'KeyC' : 'KeyE'); }).b,
    button('c', 80, () => { const s = o.state(); all.c.job = s.gun ? 'aim' : s.fly && !s.near ? 'KeyZ' : 'KeyT'; if (all.c.job !== 'aim') key(all.c.job, true); else if (S.aim) aimOff(); else { S.aim = true; mouse('mousedown', 2); } }, () => { if (all.c.job && all.c.job !== 'aim') key(all.c.job, false); all.c.job = null; }).b);
  arms.append(button('sword', 'arm', () => { aimOff(); tap('KeyF'); }).b, button('gun', 'arm', () => { aimOff(); tap('KeyQ'); }).b);
  top.append(button('fresh', 'top', () => { aimOff(); if (o.state().gun) tap('KeyQ'); tap('KeyR'); }).b, button('view', 'top', () => tap('KeyV')).b, button('bones', 'top', () => tap('KeyN')).b, button('mic', 'top', () => key('KeyB', true), () => key('KeyB', false)).b);
  const face = (id, icon, label, on, lit) => { const q = all[id], k = icon + label + on + lit; if (k === q.look) return; q.look = k; q.path.setAttribute('d', I[icon] || ''); q.span.textContent = label; q.b.setAttribute('aria-label', label); q.b.classList.toggle('gone', !on); if (!on) let_(q); q.b.classList.toggle('lit', !!lit); };

  /* ---------- the stick and the view ---------- */
  const st = { id: null, x0: 0, y0: 0, r: 60 }, lk = { id: null, x: 0, y: 0 };
  const seat = () => { stickB.style.left = stickB.style.top = stickB.style.bottom = ''; knob.style.transform = ''; stickB.classList.remove('on', 'run'); };
  function still() { st.id = lk.id = null; S.x = S.y = 0; seat(); for (const k in all) let_(all[k]); aimOff(); }
  o.el.addEventListener('touchstart', e => {
    e.preventDefault(); arm(true); if (!o.state().play) { mouse('mousedown', 0); mouse('mouseup', 0); return; }   // (the menu is open: a tap beside it shuts it)
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * .45 && st.id === null) { st.id = t.identifier; st.r = Math.max(38, stickB.offsetWidth * .5); st.x0 = Math.max(st.r * .8, t.clientX); st.y0 = Math.min(innerHeight - st.r * .8, t.clientY); S.x = S.y = 0; stickB.style.left = st.x0 + 'px'; stickB.style.top = st.y0 + 'px'; stickB.style.bottom = 'auto'; stickB.classList.add('on'); move(t); }
      else if (lk.id === null) { lk.id = t.identifier; lk.x = t.clientX; lk.y = t.clientY; }
    }
  }, { passive: false });
  function move(t) {
    let x = (t.clientX - st.x0) / st.r, y = (t.clientY - st.y0) / st.r; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * st.r * .72}px, ${y * st.r * .72}px)`;
    const m = Math.min(1, l), k = m < .14 ? 0 : (m - .14) / .86 / Math.max(m, .001); S.x = x * k; S.y = y * k; stickB.classList.toggle('run', m > .95);
  }
  o.el.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { if (t.identifier === st.id) move(t); else if (t.identifier === lk.id) { o.look(t.clientX - lk.x, t.clientY - lk.y); lk.x = t.clientX; lk.y = t.clientY; } } }, { passive: false });
  const up = e => { for (const t of e.changedTouches) { if (t.identifier === st.id) { st.id = null; S.x = S.y = 0; seat(); } if (t.identifier === lk.id) lk.id = null; } }; o.el.addEventListener('touchend', up); o.el.addEventListener('touchcancel', up);
  addEventListener('blur', still); document.addEventListener('visibilitychange', () => { if (document.hidden) still(); }); addEventListener('resize', still);
  // a tablet with a keyboard: the buttons step aside when a real key is pressed, and come back at a touch
  addEventListener('keydown', e => { if (e.isTrusted && S.on && !/Volume|Power|Back|Unidentified/.test(e.key || '') && !o.phone) arm(false); });
  function arm(on) { if (S.on === on) return; S.on = on; document.body.classList.toggle('touch', on); refresh(); }

  /* ---------- each frame: what the buttons say ---------- */
  let was = false; function refresh() {
    const s = o.state(), show = S.on && s.play; if (show !== was) { was = show; root.classList.toggle('gone', !show); if (!show) still(); } if (!show) return; if (S.aim && !s.gun) aimOff();
    const o6 = s.gun && s.wheel && s.out; face('main', s.gun ? 'gun' : s.sword ? 'sword' : 'fist', o6 ? 'LOAD' : s.gun ? 'SHOOT' : s.sword ? 'SWING' : 'PUNCH', true, false); face('jump', 'jump', s.fly ? 'UP' : 'JUMP', true, false);
    if (s.gun) face('a', s.wheel ? 'open' : 'load', s.wheel ? (o6 ? 'SHUT' : 'OPEN') : 'RELOAD', true, s.empty); else face('a', s.held ? 'toss' : 'grab', s.held ? 'THROW' : 'GRAB', true, s.held);
    if (s.hot) face('b', 'use', 'USE', true, true); else if (s.gun && s.wheel) face('b', 'spin', 'SPIN', true, false); else face('b', 'shove', 'SHOVE', true, false);
    if (s.gun) face('c', o6 ? 'down' : 'aim', o6 ? 'EMPTY' : 'AIM', true, S.aim); else if (s.fly && !s.near) face('c', 'down', 'DOWN', true, false); else face('c', 'pull', 'PULL', !!s.near, true);
    face('sword', 'sword', s.sword ? 'PUT AWAY' : 'SWORD', true, s.sword); face('gun', 'gun', s.gun ? 'PUT AWAY' : 'GUN', s.belt, s.gun);
    face('fresh', 'bell', 'RESET', !s.room, false); face('view', 'eye', 'CAMERA', true, s.third); face('bones', 'bone', 'BONES', !s.room, false); face('mic', 'mic', s.voice ? 'TALKING' : 'VOICE', s.room, s.voice);
  }
  return { S, arm, refresh, still, tap, all };
}
