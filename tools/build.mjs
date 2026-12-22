/* Builds the page people play. All the scripts become one file inside one closed function, so nothing in the game can be
   reached from the browser's console, and the page will run that exact file and no other (a hash of it is in the page).
     npm i terser   (anywhere above this folder, or set NODE_PATH)
     node tools/build.mjs            -> index.html and game.<hash>.js
     node tools/build.mjs --dev DIR  -> an open page in DIR for testing (never publish it) */
import fs from 'fs'; import path from 'path'; import { createHash } from 'crypto'; import { createRequire } from 'module';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), rd = f => fs.readFileSync(path.join(root, f), 'utf8'), sha = (b, a, e) => createHash(a).update(b).digest(e), v = rd('version.txt').trim(), list = JSON.parse(rd('src/scripts.json'));
const head = dev => `const DEV=${dev},SUMS=${JSON.stringify({ v, monkey: sha(fs.readFileSync(path.join(root, 'models/monkey.bin')), 'sha256', 'hex') })};`, page = rd('src/page.html').replaceAll('%V%', v), d = process.argv.indexOf('--dev');
if (d > 0) {
  const out = path.resolve(process.argv[d + 1]); fs.mkdirSync(out, { recursive: true }); for (const f of ['js', 'models', 'textures', 'vendor', 'version.txt']) { const t = path.join(out, f); if (!fs.existsSync(t)) fs.symlinkSync(path.join(root, f), t); }
  fs.writeFileSync(path.join(out, 'head.js'), head(true) + "function startGame(){const s=document.createElement('script');s.src='js/main.js?v='+SUMS.v;document.body.appendChild(s)}");
  fs.writeFileSync(path.join(out, 'index.html'), page.replace('<!--POLICY-->', '').replace('<!--SCRIPTS-->', ['vendor/three.min.js', 'vendor/cannon.js', 'vendor/earcut.min.js', 'head.js', ...list, 'js/boot.js'].map(f => `<script src="${f}?v=${v}"></script>`).join('\n'))); console.log('dev page in', out);
} else {
  const { minify } = createRequire(path.join(process.env.NODE_PATH || root, 'x.js'))('terser'), mod = (n, f) => `const ${n}=(()=>{const module={exports:{}},exports=module.exports;(function(){${rd(f)}\n}).call(exports);const r=module.exports;return r.default&&typeof r.default==='function'?r.default:r})();`;
  const src = `(()=>{${head(false)}\n${mod('THREE', 'vendor/three.min.js')}\n${mod('CANNON', 'vendor/cannon.js')}\n${mod('earcut', 'vendor/earcut.min.js')}\n${list.map(rd).join('\n;\n')}\n;function startGame(){\n${rd('js/main.js')}\n}\n${rd('js/boot.js')}\n})();`;
  const r = await minify(src, { ecma: 2020, compress: { passes: 2, drop_debugger: true }, mangle: true, format: { comments: /@license|MIT|ISC|Copyright/ } }), code = r.code, name = `game.${sha(code, 'sha256', 'hex').slice(0, 12)}.js`;
  // the connection check: the same network code on a page of its own
  const ck = await minify(`(()=>{${head(false)}\nconst GUARD={catch(){}};\n${['js/vault.js'].map(f => rd(f).split('/* The watch:')[0]).join('')}\n;${rd('js/net.js')}\n;${rd('js/check.js')}\n})();`, { ecma: 2020, mangle: true }), cn = `check.${sha(ck.code, 'sha256', 'hex').slice(0, 12)}.js`; for (const f of fs.readdirSync(root)) if (/^check\.\w+\.js$/.test(f) && f !== cn) fs.unlinkSync(path.join(root, f)); fs.writeFileSync(path.join(root, cn), ck.code);
  // (the build before this one stays a while, for pages already open or cached)
  const old = fs.readdirSync(root).filter(f => /^game\.\w+\.js$/.test(f) && f !== name).map(f => [f, fs.statSync(path.join(root, f)).mtimeMs]).sort((a, b) => b[1] - a[1]); for (const [f] of old.slice(1)) fs.unlinkSync(path.join(root, f));
  fs.writeFileSync(path.join(root, name), code);
  const csp = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' wss://broker.emqx.io:8084 wss://mqtt.eclipseprojects.io wss://broker.hivemq.com:8884 wss://test.mosquitto.org:8081; font-src 'self'; media-src 'self' blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'";
  fs.writeFileSync(path.join(root, 'check.html'), rd('src/check.html').replace('<!--POLICY-->', `<meta http-equiv="Content-Security-Policy" content="${csp}">`).replace('<!--SCRIPTS-->', `<script src="${cn}"></script>`));
  fs.writeFileSync(path.join(root, 'index.html'), page.replace('<!--POLICY-->', `<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="referrer" content="no-referrer">`).replace('<!--SCRIPTS-->', `<script src="${name}" integrity="sha384-${sha(code, 'sha384', 'base64')}" crossorigin="anonymous"></script>`)); console.log(name, (code.length / 1e6).toFixed(2), 'MB');
}
