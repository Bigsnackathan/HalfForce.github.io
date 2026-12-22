/* The owner. One name in the game is spoken for: "Ali". Typing the name / * Ali (without the spaces) asks for the owner's
   code; the code opens the locked box below, which holds a signing key. Neither the code nor the open key is in this
   repository, so reading the source does not help. Once opened, the key is kept by that browser (it can be used there
   but not copied out) and the code is not asked for again.
   The same key signs gifts: a gift is a link anyone can open, and only a link the owner made is accepted. */
/* What the owner's menu can turn up. Everyone else plays with these as they are. */
const POW = { size: 1, dmg: 1, speed: 1, jump: 1, grav: 1, fly: false, endless: false, rapid: false, slow: false };
const OWNER = (() => {
  const NAME = 'Ali', K = {"PUB": "BHyAX9MPTr0YFugM+DXlTXb7EptpYuUkUGpeAhOoMzXrZAo5F2O4X5Ba62nbSQuT12dpE3Cb2o2tXix6eqGAbH0=", "SALT": "5oyN8OCHK9pivpjxXTsBRw==", "IV": "A3eETBOhVMzBNKpY", "BOX": "d+17yfjMHBghntgN0NnxVmG+Fm09kuRTTz7p74Ov8LANFKiTIy2C8sjIGZZB0K1MyATzMssP0AulMTbuz1uWA7TbfnR1eOizblRySEgq2O7HdJgXaXLy5rH/GzXGvHw1Ql74lynmfVq4MydEC8l/SSSo5SA4wl5slEGgYmAscIFZsl0Y93NP8AnxImRosLaOCvMrcaTqwDckFw==", "N": 310000};
  const un = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), en = u => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const C = window.crypto && crypto.subtle, ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' }, utf = s => new TextEncoder().encode(s);
  let key = null; const subs = [];
  const pub = C ? C.importKey('raw', un(K.PUB), ALG, false, ['verify']) : null;
  const check = async (data, sig) => C ? C.verify(SIG, await pub, sig, data) : false;

  /* ---------- the key, kept by this browser ---------- */
  const db = (mode, f) => new Promise((ok, no) => { const r = indexedDB.open('halfforce', 1); r.onupgradeneeded = () => r.result.createObjectStore('keys'); r.onerror = () => no(r.error); r.onsuccess = () => { const t = r.result.transaction('keys', mode), q = f(t.objectStore('keys')); t.oncomplete = () => { r.result.close(); ok(q && q.result); }; t.onerror = () => no(t.error); }; });
  const prove = async k => { const n = crypto.getRandomValues(new Uint8Array(24)); return check(n, await C.sign(SIG, k, n)); };   // (a key counts only if what it signs checks out)
  const ready = (async () => { if (!C) return false; try { const k = await db('readonly', s => s.get('owner')); if (k && await prove(k)) { key = k; subs.forEach(f => f()); } } catch (e) {} return !!key; })();
  async function unlock(code) {   // -> 'ok', 'wrong' or 'unsupported'
    if (!C) return 'unsupported';
    try {
      const base = await C.importKey('raw', utf(code.toUpperCase().replace(/[^A-Z0-9]/g, '')), 'PBKDF2', false, ['deriveKey']), k = await C.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: un(K.SALT), iterations: K.N }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const got = await C.importKey('pkcs8', await C.decrypt({ name: 'AES-GCM', iv: un(K.IV) }, k, un(K.BOX)), ALG, false, ['sign']); if (!await prove(got)) return 'wrong'; key = got;
    } catch (e) { return 'wrong'; }
    try { await db('readwrite', s => s.put(key, 'owner')); } catch (e) {} subs.forEach(f => f()); return 'ok';
  }
  async function forget() { key = null; try { await db('readwrite', s => s.delete('owner')); } catch (e) {} subs.forEach(f => f()); }

  /* ---------- gifts ---------- */
  async function gift(o) { if (!key) return null; const p = utf(JSON.stringify(Object.assign({ n: en(crypto.getRandomValues(new Uint8Array(9))) }, o))); return `${location.origin}${location.pathname}#gift=${en(p)}.${en(await C.sign(SIG, key, p))}`; }
  async function read(hash) { const m = /^#gift=([\w-]+)\.([\w-]+)$/.exec(hash || ''); if (!m) return null; try { const p = un(m[1]); if (!await check(p, un(m[2]))) return null; return JSON.parse(new TextDecoder().decode(p)); } catch (e) { return null; } }
  const GOT = 'halfforce.gifts.1', seen = n => { let L = []; try { L = JSON.parse(localStorage.getItem(GOT) || '[]'); } catch (e) {} if (L.includes(n)) return true; L.push(n); try { localStorage.setItem(GOT, JSON.stringify(L.slice(-400))); } catch (e) {} return false; };

  const reserved = s => /^a[l1|][i1|!]$/i.test(s.replace(/[^a-z0-9|!]/gi, ''));   // nobody else gets the name, or one that looks like it
  return { NAME, ready, unlock, forget, gift, read, seen, reserved, isCall: s => /^\/\*\s*ali\s*$/i.test(s), get has() { return !!key; }, get on() { return !!key && BANK.S.name === NAME; }, onChange: f => subs.push(f) };
})();
