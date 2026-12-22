/* Where secrets are kept, and what watches over the game. The browser's own tools are taken hold of here, first thing,
   before anything on the page could have swapped them for something else.
   A game that runs in your browser can't be made proof against you: this makes tampering hard, notices it, and puts
   things back. What it does guarantee is in owner.js: nobody without the owner's key can sign an owner's item or gift. */
const VAULT = (() => {
  const C = window.crypto && window.crypto.subtle, bind = n => C && C[n] ? C[n].bind(C) : null, sub = C ? Object.freeze({ importKey: bind('importKey'), deriveKey: bind('deriveKey'), deriveBits: bind('deriveBits'), generateKey: bind('generateKey'), sign: bind('sign'), verify: bind('verify'), encrypt: bind('encrypt'), decrypt: bind('decrypt'), digest: bind('digest') }) : null;
  const fill = window.crypto && crypto.getRandomValues.bind(crypto), IDB = window.indexedDB, now = performance.now.bind(performance), date = Date.now.bind(Date);
  const bytes = n => fill(new Uint8Array(n));
  // a fair number in 0..1 that no script can fix the way it can fix Math.random
  const fair = () => { const a = fill(new Uint32Array(2)); return (a[0] * 2097152 + (a[1] >>> 11)) / 9007199254740992; };
  // the store, opened once and kept open, so that a save is one short step
  let conn = null; const opened = () => conn || (conn = new Promise((ok, no) => { if (!IDB) return no(new Error('no store')); const r = IDB.open('halfforce', 1); r.onupgradeneeded = () => r.result.createObjectStore('keys'); r.onerror = () => { conn = null; no(r.error); }; r.onsuccess = () => { const d = r.result; d.onclose = () => { conn = null; }; d.onversionchange = () => { d.close(); conn = null; }; ok(d); }; }));
  const db = async (mode, f) => { const d = await opened(); return new Promise((ok, no) => { try { const t = d.transaction('keys', mode), q = f(t.objectStore('keys')); t.oncomplete = () => ok(q && q.result); t.onabort = t.onerror = () => no(t.error); if (mode === 'readwrite' && t.commit) t.commit(); } catch (e) { conn = null; no(e); } }); };
  const get = k => db('readonly', s => s.get(k)), put = (k, v) => db('readwrite', s => s.put(v, k)), del = k => db('readwrite', s => s.delete(k)), puts = o => db('readwrite', s => { for (const k in o) s.put(o[k], k); });
  const native = f => { try { return /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(f)); } catch (e) { return false; } };

  // a number kept under a mask that changes every time, with a second copy under another: poking at memory breaks the pair
  function safe(v) { let a, b, m, n; const set = x => { [m, n] = fill(new Int32Array(2)); a = x ^ m; b = ~x ^ n; }; set(v | 0); return { get() { const x = a ^ m; if (x !== ~(b ^ n)) { GUARD.catch('memory'); set(0); return 0; } return x; }, set: x => set(Math.max(0, Math.min(2e9, Math.floor(x) || 0))) }; }
  return Object.freeze({ sub, fill, bytes, fair, get, put, puts, del, native, now, date, safe });
})();

/* The watch: is time running at its proper speed, are the browser's tools still the browser's, is anyone using powers
   they weren't given. Nothing here ever bans or deletes: it pauses rewards while something is off, or puts it right. */
const GUARD = (() => {
  const seen = {}, subs = []; let fast = 0, p0 = VAULT.now(), d0 = VAULT.date(), t = 0;
  const caught = what => { seen[what] = (seen[what] || 0) + 1; for (const f of subs) f(what, seen[what]); };
  function update() {   // (each frame; looks about every two seconds)
    const p = VAULT.now(); if (p - t < 2000) return; t = p; const d = VAULT.date(), dp = p - p0, dd = d - d0; p0 = p; d0 = d;
    if (dp < 6000 && dd > 0 && dd < 20000) { const k = dp / dd; if (k > 1.3) { if (++fast === 4) caught('clock'); } else fast = Math.max(0, fast - 2); }   // (a sleeping laptop or a clock being set is one odd reading, not four in a row)
    if (VAULT.sub && !(VAULT.native(window.crypto.subtle.verify) && VAULT.native(window.crypto.getRandomValues))) { if (!seen.tools) caught('tools'); }
    if (!OWNER.on && (POW.size !== 1 || POW.dmg !== 1 || POW.speed !== 1 || POW.jump !== 1 || POW.grav !== 1 || POW.fly || POW.endless || POW.rapid || POW.slow)) { Object.assign(POW, { size: 1, dmg: 1, speed: 1, jump: 1, grav: 1, fly: false, endless: false, rapid: false, slow: false }); caught('powers'); }
  }
  return { update, catch: caught, on: f => subs.push(f), seen, get paused() { return fast >= 4; } };
})();
