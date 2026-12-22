/* Playing together, underneath: finding rooms and wiring the players in one straight to each other.
   There is no game server. Players find each other through public message relays (MQTT over secure web sockets; four
   are used at once, so one being down doesn't matter), then talk directly, browser to browser (WebRTC), everyone to
   everyone. So nobody is "the host": anyone can leave and the room carries on.
   - What goes through the relays to set up a connection is encrypted with a key made from the room's code.
   - A public room says so on a shared notice board every few seconds; private rooms never do; rooms for friends are told
     only to friends, each over a secret the two of you share.
   Two channels to each player: `r` arrives in order and always (hits, scores), `u` is quick and may drop (movement). */
function makeNet(o) {   // o: { join(peer), leave(peer, why), msg(peer, obj), bin(peer, DataView), changed(), info() }
  const PROTO = 1, MAX = 6, ROOT = 'halfforce/v1/', RELAYS = (DEV && window.__relays) || ['wss://broker.emqx.io:8084/mqtt', 'wss://mqtt.eclipseprojects.io/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
  const ICE = { iceServers: DEV && window.__relays ? [] : [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' };
  const now = VAULT.now, enc = new TextEncoder(), dec = new TextDecoder(), hex = u => [...u].map(b => b.toString(16).padStart(2, '0')).join(''), sim = { lag: 0, jitter: 0, loss: 0 };
  const LET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', word = n => [...VAULT.bytes(n)].map(b => LET[b % 32]).join('');

  /* ---------- the relays: just enough MQTT 3.1.1 ---------- */
  const subs = new Map(), heard = new Set(), order = []; let links = [], wanted = false;
  const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; }, pack = (h, parts) => { let n = 0; for (const p of parts) n += p.length; const len = []; let x = n; do { len.push((x % 128) | (x > 127 ? 128 : 0)); x = x >> 7; } while (x); const u = new Uint8Array(1 + len.length + n); u[0] = h; u.set(len, 1); let at = 1 + len.length; for (const p of parts) { u.set(p, at); at += p.length; } return u; };
  function link(url) {
    const L = { url, ws: null, up: false, buf: new Uint8Array(0), wait: 1000, pid: 1, ping: 0, last: 0, timer: 0 };
    L.send = u => { if (L.ws && L.ws.readyState === 1) try { L.ws.send(u); } catch (e) {} };
    L.sub = t => { L.pid = L.pid % 65000 + 1; L.send(pack(0x82, [[L.pid >> 8, L.pid & 255], str(t), [0]])); }; L.unsub = t => { L.pid = L.pid % 65000 + 1; L.send(pack(0xa2, [[L.pid >> 8, L.pid & 255], str(t)])); };
    L.open = () => {
      clearTimeout(L.timer); if (!wanted || L.ws) return; let ws; try { ws = new WebSocket(url, 'mqtt'); } catch (e) { return L.again(); } L.ws = ws; ws.binaryType = 'arraybuffer'; L.buf = new Uint8Array(0); L.last = now();
      ws.onopen = () => L.send(pack(0x10, [str('MQTT'), [4, 2, 0, 45], str('hf' + hex(VAULT.bytes(9)))]));
      ws.onmessage = e => { L.last = now(); const a = new Uint8Array(e.data), b = new Uint8Array(L.buf.length + a.length); b.set(L.buf); b.set(a, L.buf.length); L.buf = b; try { L.read(); } catch (er) { L.drop(); } };
      ws.onclose = ws.onerror = () => { if (L.ws === ws) L.drop(); };
    };
    L.drop = () => { const w = L.ws; L.ws = null; const was = L.up; L.up = false; if (w) { w.onclose = w.onerror = w.onmessage = null; try { w.close(); } catch (e) {} } if (was) o.changed(); L.again(); };
    L.again = () => { clearTimeout(L.timer); if (wanted) { L.timer = setTimeout(L.open, L.wait * (.7 + VAULT.fair() * .6)); L.wait = Math.min(30000, L.wait * 1.8); } };
    L.read = () => {
      for (;;) { const b = L.buf; if (b.length < 2) return; let n = 0, m = 1, i = 1; for (;;) { if (i >= b.length) return; const c = b[i++]; n += (c & 127) * m; if (!(c & 128)) break; m *= 128; if (i > 4) throw 0; } if (n > 65536) throw 0; if (b.length < i + n) return; const p = b.subarray(i, i + n), t = b[0] >> 4, qos = (b[0] >> 1) & 3; L.buf = b.slice(i + n);
        if (t === 2) { if (p[1]) throw 0; L.up = true; L.wait = 1000; for (const s of subs.keys()) L.sub(s); o.changed(); for (const f of ups) f(); }
        else if (t === 3) { const l = p[0] << 8 | p[1], topic = dec.decode(p.subarray(2, 2 + l)); got(topic, p.slice(2 + l + (qos ? 2 : 0))); } }
    };
    L.tick = () => { const t = now(); if (!L.ws) return; if (t - L.last > 75000 || (!L.up && t - L.last > 9000)) { L.drop(); return; } if (L.up && t - L.ping > 25000) { L.ping = t; L.send(new Uint8Array([0xc0, 0])); } };
    return L;
  }
  const ups = []; function wake() { if (wanted) return; wanted = true; if (!links.length) links = RELAYS.map(link); for (const l of links) { l.wait = 1000; l.open(); } }
  function rest() { if (!wanted || room || board || o.info().friends.length) return; wanted = false; for (const l of links) { clearTimeout(l.timer); const w = l.ws; l.ws = null; l.up = false; if (w) { w.onclose = w.onerror = null; try { w.close(); } catch (e) {} } } }
  const online = () => links.some(l => l.up), sub = (t, f) => { subs.set(ROOT + t, f); for (const l of links) if (l.up) l.sub(ROOT + t); }, unsub = t => { subs.delete(ROOT + t); for (const l of links) if (l.up) l.unsub(ROOT + t); };
  function pub(t, bytes) { const u = new Uint8Array(8 + bytes.length); u.set(VAULT.bytes(8)); u.set(bytes, 8); const m = pack(0x30, [str(ROOT + t), u]); for (const l of links) if (l.up) l.send(m); }
  function got(topic, u) {   // (the same message comes from every relay: only the first counts)
    if (u.length < 9 || u.length > 20000) return; const id = hex(u.subarray(0, 8)); if (heard.has(id)) return; heard.add(id); order.push(id); if (order.length > 600) heard.delete(order.shift());
    let f = subs.get(topic); if (!f) for (const [k, g] of subs) if (k.endsWith('/+') && topic.startsWith(k.slice(0, -1)) && !topic.slice(k.length - 1).includes('/')) f = g; if (f) f(u.slice(8), topic.slice(topic.lastIndexOf('/') + 1));
  }

  /* ---------- sealing ---------- */
  async function keyOf(secret, salt, turns) { const b = await VAULT.sub.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey', 'deriveBits']), P = { name: 'PBKDF2', hash: 'SHA-256', iterations: turns }; const k = await VAULT.sub.deriveKey(Object.assign({ salt: enc.encode('hf-key-' + salt) }, P), b, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), t = await VAULT.sub.deriveBits(Object.assign({ salt: enc.encode('hf-topic-' + salt) }, P), b, 128); return { k, t: hex(new Uint8Array(t)) }; }
  async function seal(k, m) { const iv = VAULT.bytes(12), c = new Uint8Array(await VAULT.sub.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(JSON.stringify(m)))), u = new Uint8Array(12 + c.length); u.set(iv); u.set(c, 12); return u; }
  async function unseal(k, u) { try { return JSON.parse(dec.decode(await VAULT.sub.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, k, u.slice(12)))); } catch (e) { return null; } }

  /* ---------- a room ---------- */
  let room = null, status = '', board = false, me = hex(VAULT.bytes(8)); const peers = new Map(), blocked = new Set();
  const say = s => { status = s; o.changed(); }, full = () => [...peers.values()].filter(p => p.up);
  const count = () => 1 + full().length, age = () => room ? now() - room.t0 : 0;
    /* Somebody has to keep the score and answer the door: whoever has been here longest. Everyone carries a number (when he
     came in; always more than those already there), so all agree without asking. */
  const leader = () => { let id = me, a = room ? room.rank : 0; for (const p of full()) if (p.rank < a || (p.rank === a && p.id < id)) { id = p.id; a = p.rank; } return id; };
  async function enter(code, kind, name, made) {
    leave(true); wake(); me = hex(VAULT.bytes(8)); const r = room = { code, kind, name, made, rank: VAULT.date(), t0: now(), met: made, tried: 0, key: null, hello: 0, joining: now() }; say(made ? '' : 'Looking for the room…'); const K = await keyOf(code, 'room', 60000); if (room !== r) return; r.key = K.k; r.topic = 'r/' + K.t;
    sub(r.topic + '/all', u => hear(r, u)); sub(r.topic + '/' + me, u => hear(r, u)); hello(); o.changed();
  }
  const NAMES = [['Red', 'Rusty', 'Golden', 'Broken', 'Howling', 'Iron', 'Muddy', 'Royal', 'Crooked', 'Thunder', 'Hollow', 'Lucky'], ['Gauntlet', 'Tavern', 'Banana', 'Bell', 'Barrel', 'Goblet', 'Helmet', 'Anvil', 'Hammer', 'Crown', 'Bucket', 'Dungeon']], pickOf = a => a[Math.floor(VAULT.fair() * a.length)];
  const create = kind => enter(word(6), kind, 'The ' + pickOf(NAMES[0]) + ' ' + pickOf(NAMES[1]), true);
  const join = (code, ad) => { code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 6) { say('A code is six letters and numbers.'); return; } if (room && room.code === code) return; return enter(code, ad ? 'public' : 'private', ad ? ad.n : 'Private room', false); };
  function leave(quiet) { if (!room) return; const r = room; send({ k: 'bye' }); if (r.key) { post(r, null, { k: 'bye' }); unsub(r.topic + '/all'); unsub(r.topic + '/' + me); if (r.kind === 'public' && count() === 1) pub('ads/' + r.topic.slice(2), enc.encode(JSON.stringify({ gone: 1 }))); } room = null; for (const p of [...peers.values()]) drop(p, 'left', true); if (!quiet) say(''); rest(); presence(); o.changed(); }
  const post = async (r, to, m) => { m.f = me; const u = await seal(r.key, m); if (room === r || m.k === 'bye') pub(r.topic + '/' + (to || 'all'), u); };
  function hello() { const r = room; if (!r || !r.key) return; r.hello = now(); if (online()) { r.tried++; post(r, null, { k: 'hello', v: PROTO }); } }
  async function hear(r, u) {
    const m = await unseal(r.key, u); if (!m || room !== r || typeof m.f !== 'string' || !/^[0-9a-f]{16}$/.test(m.f) || m.f === me || blocked.has(m.f)) return; const id = m.f; let p = peers.get(id);
    if (m.k === 'hello' || m.k === 'hi') {
      if (m.v !== PROTO) { if (m.k === 'hello') post(r, id, { k: 'old' }); else if (!r.met) { leave(true); say('That room is on another version. Refresh the page.'); } return; } if (p) return;
      if (count() >= MAX) { if (m.k === 'hello' && leader() === me) post(r, id, { k: 'full' }); return; } if (m.k === 'hello') r.met = r.met || false; if (me < id) call(id); else if (m.k === 'hello') post(r, id, { k: 'hi', v: PROTO }); return;
    }
    if ((m.k === 'full' || m.k === 'old') && !r.met && !full().length) { leave(true); say(m.k === 'full' ? 'That room is full.' : 'That room is on another version. Refresh the page.'); return; }
    if (m.k === 'bye') { if (p) drop(p, 'left'); return; }
    if (m.k === 'offer') { if (me < id || (p && p.up)) return; if (p) drop(p, 'again', true); if (count() >= MAX && r.met) { post(r, id, { k: 'full' }); return; } p = wire(id, m.s); try { await p.pc.setRemoteDescription({ type: 'offer', sdp: m.d }); { const x = p.pc.getTransceivers().find(q => q.receiver.track && q.receiver.track.kind === 'audio'); if (x) { x.direction = 'sendrecv'; p.tx = x; say1(p); } } await p.pc.setLocalDescription(await p.pc.createAnswer()); post(r, id, { k: 'answer', s: p.s, d: p.pc.localDescription.sdp }); p.ok = true; flush(p); } catch (e) { drop(p, 'failed'); } return; }
    if (!p || m.s !== p.s) return;
    if (m.k === 'answer') { try { if (p.pc.signalingState === 'have-local-offer') { await p.pc.setRemoteDescription({ type: 'answer', sdp: m.d }); p.ok = true; flush(p); } } catch (e) { drop(p, 'failed'); } }
    else if (m.k === 'ice' && Array.isArray(m.d)) { p.ice.push(...m.d.slice(0, 40)); if (p.ok) flush(p); }
  }
  const flush = p => { for (const c of p.ice.splice(0)) p.pc.addIceCandidate(c).catch(() => {}); };
  const tries = new Map();
  function wire(id, s) {
    const pc = new RTCPeerConnection(ICE), r = room, p = { id, s, pc, ice: [], out: [], ok: false, up: false, r: null, u: null, born: now(), last: now(), t0: now(), rtt: 0, lost: 0, data: {} }; peers.set(id, p);
    let t = 0; pc.onicecandidate = e => { if (!e.candidate) return; p.out.push(e.candidate.toJSON()); clearTimeout(t); t = setTimeout(() => { if (peers.get(id) === p && room === r) post(r, id, { k: 'ice', s: p.s, d: p.out.splice(0) }); }, 60); };
    pc.onconnectionstatechange = () => { if (peers.get(id) !== p) return; const c = pc.connectionState; if (c === 'failed' || c === 'closed') drop(p, 'lost'); else if (c === 'disconnected') p.lost = p.lost || now(); else p.lost = 0; };
    const chan = (l, id2, opt) => { const c = pc.createDataChannel(l, Object.assign({ negotiated: true, id: id2 }, opt)); c.binaryType = 'arraybuffer'; c.onopen = () => { if (p.r.readyState === 'open' && p.u.readyState === 'open') ready(p); }; c.onclose = () => { if (peers.get(id) === p) drop(p, 'lost'); }; return c; };
    p.r = chan('r', 0, {}); p.u = chan('u', 1, { ordered: false, maxRetransmits: 0 });
    p.r.onmessage = e => { p.last = now(); if (typeof e.data !== 'string' || e.data.length > 30000) return; let m; try { m = JSON.parse(e.data); } catch (er) { return; } late(() => sys(p, m)); };
    p.u.onmessage = e => { p.last = now(); if (typeof e.data === 'string' || !p.up || e.data.byteLength > 2000) return; if (DEV && Math.random() < sim.loss) return; late(() => { if (p.up) try { o.bin(p, new DataView(e.data)); } catch (er) {} }, true); };
    return p;
  }
  const late = (f, j) => { if (!DEV || !sim.lag) f(); else setTimeout(f, sim.lag + (j ? Math.random() * sim.jitter : 0)); };
  /* Every connection has a line for a voice from the start, empty till the microphone is on: so switching it on or off
     needs no new set-up. */
  let micT = null; const say1 = p => { if (!p.tx) return; p.tx.sender.replaceTrack(micT).catch(() => {}); }, thin = p => { try { const s = p.tx.sender, q = s.getParameters(); if (q.encodings && q.encodings[0]) { q.encodings[0].maxBitrate = 32000; s.setParameters(q).catch(() => {}); } } catch (e) {} };
  function mic(t) { micT = t; for (const p of peers.values()) say1(p); }
  async function call(id) { const n = tries.get(id) || 0; if (n > 5) return; tries.set(id, n + 1); const r = room, p = wire(id, hex(VAULT.bytes(6))); try { try { p.tx = p.pc.addTransceiver('audio', { direction: 'sendrecv' }); say1(p); } catch (e) {} await p.pc.setLocalDescription(await p.pc.createOffer()); if (room === r && peers.get(id) === p) post(r, id, { k: 'offer', s: p.s, d: p.pc.localDescription.sdp }); } catch (e) { drop(p, 'failed'); } }
  function ready(p) { if (p.up || p.greeted) return; p.greeted = true; raw(p, { k: 'yo', v: PROTO, rank: room.rank, met: !!room.met, kind: room.kind, name: room.name }); }
  function sys(p, m) {
    if (!m || typeof m !== 'object' || peers.get(p.id) !== p) return;
    if (m.k === 'yo') { if (p.up) return; if (m.v !== PROTO) { drop(p, 'old'); return; } p.rank = Number.isFinite(m.rank) ? m.rank : 9e15; const older = !!m.met && !room.met; if (count() >= MAX) { if (!room.met) return; raw(p, { k: 'nope' }); setTimeout(() => drop(p, 'full', true), 200); return; } ready(p); p.up = true; thin(p); tries.delete(p.id); if (!room.made && p.rank >= room.rank && (older || (!room.met && p.id < me))) { room.rank = p.rank + 1; for (const q of full()) raw(q, { k: 'rk', r: room.rank }); } if (older && ['public', 'private', 'friends'].includes(m.kind)) { room.kind = m.kind; room.name = String(m.name || '').replace(/[^\w ']/g, '').slice(0, 28) || room.name; } room.met = true; say(''); o.join(p); presence(); return; }
    if (m.k === 'rk') { if (Number.isFinite(m.r)) { p.rank = m.r; o.changed(); } return; }
    if (m.k === 'nope') { drop(p, 'full', true); if (!full().length) { leave(true); say('That room is full.'); } return; }
    if (m.k === 'pi') { raw(p, { k: 'po', t: m.t }); return; } if (m.k === 'po') { const r = now() - m.t; if (r >= 0 && r < 1e4) p.rtt = p.rtt ? p.rtt * .8 + r * .2 : r; return; } if (m.k === 'bye') { drop(p, 'left'); return; } if (p.up) try { o.msg(p, m); } catch (e) { if (DEV) console.warn('odd message', m.k, e.message); }
  }
  const raw = (p, m) => { try { if (p.r && p.r.readyState === 'open') p.r.send(JSON.stringify(m)); } catch (e) {} };
  function send(m, p) { if (p) { if (p.up) raw(p, m); return; } const s = JSON.stringify(m); for (const q of peers.values()) if (q.up) try { if (q.r.readyState === 'open') q.r.send(s); } catch (e) {} }
  function bin(buf, p) { for (const q of p ? [p] : peers.values()) if (q.up && q.u.readyState === 'open' && q.u.bufferedAmount < 24000) try { q.u.send(buf); } catch (e) {} }
  function drop(p, why, quiet) { if (peers.get(p.id) !== p) return; peers.delete(p.id); const was = p.up; p.up = false; p.pc.onconnectionstatechange = p.pc.onicecandidate = null; for (const c of [p.r, p.u]) if (c) c.onclose = c.onopen = c.onmessage = null; try { p.pc.close(); } catch (e) {} if (was) { o.leave(p, why); presence(); } if (!quiet) o.changed(); }

  /* ---------- the notice board ---------- */
  const rooms = new Map(); let asked = 0, adT = 0;
  const ad = () => { const r = room; if (!r || !r.key || r.kind !== 'public' || leader() !== me || !online()) return; adT = now(); pub('ads/' + r.topic.slice(2), enc.encode(JSON.stringify({ v: PROTO, c: r.code, n: r.name, p: count(), m: MAX }))); };
  function browse(on) { if (on === board) return; board = on; if (on) { wake(); sub('ads/+', (u, id) => { let m; try { m = JSON.parse(dec.decode(u)); } catch (e) { return; } if (!m || m.gone) { if (rooms.delete(id)) o.changed(); return; } if (m.v !== PROTO || !/^[A-Z0-9]{6}$/.test(m.c) || !(m.p > 0 && m.p <= MAX) || (rooms.size > 80 && !rooms.has(id))) return; const old = rooms.get(id), n = { id, c: m.c, n: String(m.n).replace(/[^\w ']/g, '').slice(0, 28), p: m.p | 0, m: MAX, t: now() }; rooms.set(id, n); if (!old || old.p !== n.p) o.changed(); }); ask(); } else { unsub('ads/+'); rooms.clear(); rest(); } }
  const ask = () => { asked = now(); pub('ask', enc.encode('{"q":1}')); };
  ups.push(() => { if (board) ask(); if (room && !peers.size) hello(); presence(); });
  const list = () => [...rooms.values()].sort((a, b) => (a.p >= a.m) - (b.p >= b.m) || b.p - a.p || (a.n < b.n ? -1 : 1));
  const empty = new Map();
  async function quick() { browse(true); say('Finding a fight…'); const t = now(); while (now() - t < 6000 && !online()) await new Promise(r => setTimeout(r, 100)); if (!online()) { say('Can’t reach the relays. Check your connection.'); return; } ask(); const t1 = now(); await new Promise(r => setTimeout(r, 1300 + VAULT.fair() * 1100)); if (room) return; const L = list().filter(r => r.p < r.m && r.t > t1 - 1000 && !(now() - empty.get(r.c) < 30000));   // (only rooms that have just answered; the odd wait keeps two people who press at once from both opening one)
    if (L.length) { const c = L[0]; await join(c.c, c); room && (room.quick = true); } else create('public'); }

  /* ---------- friends ---------- */
  const mates = new Map();   // secret -> { k, t, st: { n, c, p, m }, seen }
  async function friends() { const L = o.info().friends; for (const [s, f] of mates) if (!L.some(q => q.k === s)) { if (f.t) unsub('f/' + f.t + '/' + f.side); mates.delete(s); } for (const q of L) if (!mates.has(q.k)) { const f = { st: null, seen: 0, side: q.a ? 'b' : 'a', mine: q.a ? 'a' : 'b' }; mates.set(q.k, f); const K = await keyOf(q.k, 'friend', 1000); f.k = K.k; f.t = K.t; sub('f/' + f.t + '/' + f.side, async u => { const m = await unseal(f.k, u); if (!m || Math.abs(VAULT.date() - m.t) > 6e5) return; const was = f.seen && now() - f.seen < 25000, d = JSON.stringify(f.st); f.seen = m.off ? 0 : now(); f.st = { n: String(m.n || '').slice(0, 14), c: /^[A-Z0-9]{6}$/.test(m.c) ? m.c : null, p: m.p | 0 }; if (!was && !m.off) tell(f); if (!was || JSON.stringify(f.st) !== d || m.off) o.changed(); }); } if (L.length) { wake(); presence(); } }
  const tell = async (f, off) => { if (!f.k || !online()) return; const i = o.info(), c = room && room.met && count() < MAX && room.kind !== 'private' ? room.code : null; pub('f/' + f.t + '/' + f.mine, await seal(f.k, { t: VAULT.date(), n: i.name, c, p: room ? count() : 0, off: off ? 1 : 0 })); };
  let presT = 0; function presence() { presT = now(); for (const f of mates.values()) tell(f); }
  const mate = s => { const f = mates.get(s); return f && f.seen && now() - f.seen < 25000 ? f.st : null; };

  /* ---------- keeping time ---------- */
  let beat = 0; setInterval(() => {
    if (!wanted && !room) return; const t = now(); beat++; for (const l of links) l.tick(); if (room) {
      const r = room, n = full().length, gap = !r.met || t - r.t0 < 15000 || peers.size > n ? 1600 : 9000; if (t - r.hello > gap) hello();
      for (const p of [...peers.values()]) { if (!p.up) { if (t - p.born > 11000) drop(p, 'slow'); } else { if (t - p.last > 9000 || (p.lost && t - p.lost > 6000)) { drop(p, 'lost'); continue; } raw(p, { k: 'pi', t }); } }
      if (!r.met && !n && t - r.joining > (r.quick && !peers.size && !tries.size ? 4500 : 13000)) { const q = r.quick, reach = peers.size > 0 || tries.size > 0, on = online(); tries.clear(); leave(true); if (q) { empty.set(r.code, t); quick(); } else say(!on ? 'Can’t reach the relays. Check your connection.' : reach ? 'Found them, but your networks won’t connect. Try another Wi-Fi or a hotspot.' : 'Nobody is in that room.'); return; }
      if (t - adT > 4000) ad();
    }
    if (beat % 8 === 0) presence(); if (board) { let ch = false; for (const [k, a] of rooms) if (t - a.t > 13000) { rooms.delete(k); ch = true; } if (ch) o.changed(); }
  }, 1000);
  sub('ask', () => { if (room && room.kind === 'public' && now() - adT > 900) setTimeout(ad, VAULT.fair() * 350); });
  addEventListener('pagehide', () => { for (const f of mates.values()) tell(f, true); leave(true); });
  return { MAX, create, join, leave, quick, browse, list, friends, mate, send, bin, mic, block: p => { blocked.add(p.id); drop(p, 'blocked'); }, leader, count, online, sim, get me() { return me; }, get room() { return room; }, get peers() { return peers; }, get up() { return full(); }, get status() { return status; }, get relays() { return links.map(l => [l.url.split('/')[2], l.up]); }, wake, ICE, say, ad, secret: () => word(26), ok: () => !!(VAULT.sub && window.RTCPeerConnection && window.WebSocket) };
}
