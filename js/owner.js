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
  const C = VAULT.sub, ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' }, utf = s => new TextEncoder().encode(s);
  let key = null; const subs = [];
  const pub = C ? C.importKey('raw', un(K.PUB), ALG, false, ['verify']) : null;
  const check = async (data, sig) => C ? C.verify(SIG, await pub, sig, data) : false;

  /* ---------- the key, kept by this browser ---------- */
  const prove = async k => { const n = VAULT.bytes(24); return check(n, await C.sign(SIG, k, n)); };   // (a key counts only if what it signs checks out)
  const ready = (async () => { if (!C) return false; try { const k = await VAULT.get('owner'); if (k && await prove(k)) { key = k; subs.forEach(f => f()); } } catch (e) {} return !!key; })();
  // five wrong codes and the lock shuts for half a minute, then twice as long each time after
  const TRY = 'halfforce.tries', tries = () => { try { return JSON.parse(localStorage.getItem(TRY) || '[0,0]'); } catch (e) { return [0, 0]; } }, locked = () => Math.max(0, Math.ceil((tries()[1] - VAULT.date()) / 1000)), miss = () => { const n = tries()[0] + 1; try { localStorage.setItem(TRY, JSON.stringify([n, n % 5 ? 0 : VAULT.date() + 3e4 * Math.pow(2, Math.min(9, n / 5 - 1))])); } catch (e) {} };
  const framed = (() => { try { return window.top !== window.self; } catch (e) { return true; } })();   // (inside somebody else's page: no place to type a code)
  async function unlock(code) {   // -> 'ok', 'wrong' or 'unsupported'
    if (!C) return 'unsupported'; if (framed) return 'framed'; const wait = locked(); if (wait) return 'wait:' + wait;
    try {
      const base = await C.importKey('raw', utf(code.toUpperCase().replace(/[^A-Z0-9]/g, '')), 'PBKDF2', false, ['deriveKey']), k = await C.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: un(K.SALT), iterations: K.N }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const got = await C.importKey('pkcs8', await C.decrypt({ name: 'AES-GCM', iv: un(K.IV) }, k, un(K.BOX)), ALG, false, ['sign']); if (!await prove(got)) { miss(); return 'wrong'; } key = got; try { localStorage.removeItem(TRY); } catch (e) {}
    } catch (e) { miss(); return 'wrong'; }
    try { await VAULT.put('owner', key); } catch (e) {} subs.forEach(f => f()); return 'ok';
  }
  async function forget() { key = null; try { await VAULT.del('owner'); } catch (e) {} subs.forEach(f => f()); }

  /* ---------- gifts ---------- */
  async function gift(o) { if (!key) return null; const p = utf(JSON.stringify(Object.assign({ n: en(VAULT.bytes(9)) }, o))); return `${location.origin}${location.pathname}#gift=${en(p)}.${en(await C.sign(SIG, key, p))}`; }
  const open = async cert => { const m = /^([\w-]+)\.([\w-]+)$/.exec(cert || ''); if (!m) return null; try { const p = un(m[1]); return await check(p, un(m[2])) ? JSON.parse(new TextDecoder().decode(p)) : null; } catch (e) { return null; } };   // what's in it, if he signed it
  async function read(hash) { const m = /^#gift=([\w.-]+)$/.exec(hash || ''), p = m && await open(m[1]); return p ? Object.assign(p, { cert: m[1] }) : null; }
  const GOT = 'halfforce.gifts.1', seen = n => { let L = []; try { L = JSON.parse(localStorage.getItem(GOT) || '[]'); } catch (e) {} if (L.includes(n)) return true; L.push(n); try { localStorage.setItem(GOT, JSON.stringify(L.slice(-400))); } catch (e) {} return false; };

  /* Proving who you are to another player: he makes up a word, the owner signs it together with both players' numbers, so
     the answer is no use to anyone else or at any other time. */
  const oath = (c, from, to) => utf(`half force owner|${c}|${from}|${to}`), vouch = async (c, from, to) => key ? en(await C.sign(SIG, key, oath(c, from, to))) : null, vouched = async (s, c, from, to) => { try { return await check(oath(c, from, to), un(s)); } catch (e) { return false; } };
  const reserved = s => /^a[l1|][i1|!]$/i.test(s.replace(/[^a-z0-9|!]/gi, ''));   // nobody else gets the name, or one that looks like it
  return { NAME, ready, vouch, vouched, open, framed, unlock, forget, gift, read, seen, reserved, isCall: s => /^\/\*\s*ali\s*$/i.test(s), get has() { return !!key; }, get on() { return !!key && BANK.S.name === NAME; }, onChange: f => subs.push(f) };
})();
