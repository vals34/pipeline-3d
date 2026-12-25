// Tracé des convoyeurs : node tests/convoyeurs.mjs
import { creerMonde } from '../site/monde.js'; import * as T from '../site/vendor/three.js'; import fs from 'node:fs';
const U = { uT: { value: 0 }, uFond: { value: new T.Color() } }, m = creerMonde(U, () => new T.MeshBasicMaterial(), new T.MeshBasicMaterial()); let ko = 0; const dit = (n, v, x = '') => { if (!v) ko++; console.log(v ? 'ok' : 'ÉCHEC', n, x); };
const tracer = (blocs, liens) => { const l = liens.map(([de, vers]) => ({ d: { de, vers }, duct: m.conduit() })), t = performance.now(); m.tracer(blocs, l); return [l, performance.now() - t]; };
function verifier(nom, blocs, liens, strict = true) {
  const [ls, ms] = tracer(blocs, liens); let saut = 0, coude = 0, dedans = 0, colle = 0;
  for (const l of ls) { const c = l.c, a = new T.Vector3(), b = new T.Vector3(), N = Math.ceil(c.L / .05); let ca = c.lire(0, a);
    for (let i = 1; i <= N; i++) { const cb = c.lire(c.L * i / N, b), d = b.clone().sub(a), av = Math.atan2(d.x, d.z), e = x => Math.abs(Math.atan2(Math.sin(x), Math.cos(x))); if (Math.abs(d.length() - c.L / N) > .004) saut++; if (e(cb - ca) > .16 || e(av - cb) > .16) coude++; for (const o of blocs) if (o.id !== l.d.de && o.id !== l.d.vers && Math.abs(o.x - b.x) < 1.35 && Math.abs(o.z - b.z) < 1.35) dedans++; a.copy(b); ca = cb; }
    for (const [o, st, s] of [[blocs.find(x => x.id === l.d.de), c.st[0], 1], [blocs.find(x => x.id === l.d.vers), c.st.at(-1), -1]]) if (strict && ((st.p.x - o.x) * Math.sin(st.a) + (st.p.z - o.z) * Math.cos(st.a)) * s < 1.2) colle++; }
  dit(nom + ' : vitesse constante', !saut, saut || ''); dit(nom + ' : la caisse suit le virage', !coude, coude || ''); dit(nom + ' : sort et entre de face', !colle, colle || ''); if (strict) dit(nom + ' : ne traverse aucune machine', !dedans, dedans || ''); return ms;
}
const P = JSON.parse(fs.readFileSync(new URL('../site/principal.json', import.meta.url))); console.log('circuit principal', verifier('principal', P.blocs, P.liens.filter(l => !l.retour).map(l => [l.de, l.vers])).toFixed(1), 'ms');
const B = (...l) => l.map(([id, x, z]) => ({ id, x, z }));
verifier('croisement', B(['a', -8, 0], ['b', 8, 0], ['c', 0, -8], ['d', 0, 8]), [['a', 'b'], ['c', 'd']]);
for (const [x, z] of [[5, 0], [-5, 0], [0, 5], [0, -5], [5, 5], [-5, 5], [5, -5], [-5, -5], [5, 1], [6, 2], [1.5, 5], [-6, 2.5], [4, 4], [3.5, .5]]) verifier(`vers ${x};${z}`, B(['a', 0, 0], ['b', x, z]), [['a', 'b'], ['b', 'a']].slice(0, 1));
let g = 7; const al = () => (g = g * 16807 % 2147483647) / 2147483647, bl = []; while (bl.length < 40) { const x = Math.round(al() * 80 - 40) / 1, z = Math.round(al() * 60 - 30) / 1; if (!bl.some(b => Math.abs(b.x - x) < 5 && Math.abs(b.z - z) < 5)) bl.push({ id: 'b' + bl.length, x, z }); }
const L = Array.from({ length: 60 }, (_, i) => ['b' + i % 40, 'b' + (i * 7 + 3) % 40]).filter(([a, b]) => a !== b); tracer(bl, L); const [, gros] = tracer(bl, L), rap = Math.min(...[1, 2, 3].map(() => tracer(P.blocs, P.liens.filter(l => !l.retour).map(l => [l.de, l.vers]))[1])); console.log('principal, à chaud', rap.toFixed(1), 'ms'); dit('40 machines, 60 convoyeurs', gros < 1500, gros.toFixed(0) + ' ms');
verifier('machines collées', B(['a', 0, 0], ['b', 1, .5]), [['a', 'b']], false); process.exit(ko ? 1 : 0);
