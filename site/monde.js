// Le décor du style « Erekir » : roche, cheminées de vapeur, cristaux, conduits où circulent des caisses.
import * as T from './vendor/three.js';
const V3 = (x, y, z) => new T.Vector3(x, y, z), VERT = 'varying vec3 w;varying vec2 vU;void main(){vU=uv;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const BRUIT = 'float h2(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}';

const LARGE = .42, TAPIS = .32, BORD = 1.3, SOCLE = 1.35, RAYON = .7, VOIE = .9, PAS = 1.7;

/** Tracé d'un convoyeur : lignes droites et virages arrondis. Même interface que les courbes de three.js. */
class Chemin {
  constructor(pts) {
    this.pts = pts; this.st = []; const met = (p, a) => { const q = this.st.at(-1); if (q && q.p.distanceTo(p) < 1e-3) { q.a = a; return; } this.st.push({ p, a, l: q ? q.l + q.p.distanceTo(p) : 0 }); };
    const dir = i => pts[i + 1].clone().sub(pts[i]).normalize(), cap = d => Math.atan2(d.x, d.z); met(pts[0].clone(), cap(dir(0)));
    for (let i = 1; i < pts.length - 1; i++) {   // quart de cercle : le cap tourne en même temps que la position
      const d = dir(i - 1), e = dir(i), r = Math.min(RAYON, pts[i].distanceTo(pts[i - 1]) / (i > 1 ? 2 : 1), pts[i].distanceTo(pts[i + 1]) / (i < pts.length - 2 ? 2 : 1)), c = pts[i].clone().addScaledVector(d, -r).addScaledVector(e, r), a = cap(d); let da = cap(e) - a; da = Math.atan2(Math.sin(da), Math.cos(da));
      for (let k = 0; k <= 8; k++) { const w = k / 8 * Math.PI / 2; met(c.clone().addScaledVector(e, -r * Math.cos(w)).addScaledVector(d, r * Math.sin(w)), a + da * k / 8); }
    }
    met(pts.at(-1).clone(), cap(dir(pts.length - 2))); this.L = this.st.at(-1).l || 1e-3;
  }
  lire(d, o) { const s = this.st; let i = 1; while (i < s.length - 1 && s[i].l < d) i++; const a = s[i - 1], b = s[i], k = Math.max(0, Math.min(1, (d - a.l) / (b.l - a.l || 1))); let da = b.a - a.a; da = Math.atan2(Math.sin(da), Math.cos(da)); o.lerpVectors(a.p, b.p, k); return a.a + da * k; }
  getPoint(t, o = V3()) { this.lire(t * this.L, o); return o; }
  cap(t) { return this.lire(t * this.L, V3()); }
}

/* Choix du tracé : on essaie chaque côté des deux machines, avec trois places par côté, et on garde le moins coûteux. */
const COTES = [[1, 0], [-1, 0], [0, 1], [0, -1]], PLACES = [0, VOIE, -VOIE], entre = (v, a, b, m = 0) => v > Math.min(a, b) - m && v < Math.max(a, b) + m;
const touche = (p, q, c, r) => c.x > Math.min(p[0], q[0]) - r && c.x < Math.max(p[0], q[0]) + r && c.z > Math.min(p[1], q[1]) - r && c.z < Math.max(p[1], q[1]) + r;
const seg = pts => pts.slice(1).map((q, i) => [pts[i], q]), longueur = ([p, q]) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]), couche = ([p, q]) => Math.abs(p[1] - q[1]) < 1e-6;
/** Croisement franc de deux tronçons droits (assez loin des virages et des machines), ou null. */
function croise(s, o) { if (couche(s) === couche(o)) return null; const [h, v] = couche(s) ? [s, o] : [o, s], x = v[0][0], z = h[0][1], m = -1.1; return entre(x, h[0][0], h[1][0], m) && entre(z, v[0][1], v[1][1], m) && longueur(h) > 2.2 && longueur(v) > 2.2 ? [x, z] : null; }
const M2 = 2 * LARGE + .02, chevauche = ([p, q], [r, s]) => Math.max(p[0], q[0]) + M2 > Math.min(r[0], s[0]) && Math.max(r[0], s[0]) + M2 > Math.min(p[0], q[0]) && Math.max(p[1], q[1]) + M2 > Math.min(r[1], s[1]) && Math.max(r[1], s[1]) + M2 > Math.min(p[1], q[1]);
function trace(a, b, autres, pris) {
  const essais = [], ajoute = (pts, prix) => { for (let i = 1; i < pts.length; i++) if (longueur([pts[i - 1], pts[i]]) < RAYON * (i > 1 && i < pts.length - 1 ? 2 : 1) - 1e-6) return; const s = seg(pts); essais.push([s.reduce((n, x) => n + longueur(x), 0) + (pts.length - 2) * 1.6 + prix, pts, s]); };
  for (const u of COTES) for (const w of COTES) {
    const face = u[0] === -w[0] && u[1] === -w[1], n = u[0] ? 1 : 0, ab = [b.x - a.x, b.z - a.z], ecart = ab[n], bas = (u[1] > 0) * .8 + (w[1] > 0) * .8;   // le nom de la machine est écrit en dessous
    const S = o => { const p = [a.x + u[0] * BORD, a.z + u[1] * BORD]; p[u[0] ? 1 : 0] += o; return p; }, F = o => { const p = [b.x + w[0] * BORD, b.z + w[1] * BORD]; p[w[0] ? 1 : 0] += o; return p; };
    if (face && Math.abs(ecart) <= 2 * VOIE) for (const o of [0, ...(Math.abs(ecart) < 1e-6 ? [VOIE, -VOIE] : [])]) { const s = S(o + ecart / 2), f = F(o - ecart / 2), k = u[0] ? 0 : 1; if ((f[k] - s[k]) * u[k] > .3) { const x = seg([s, f]); essais.push([longueur(x[0]) + bas + Math.abs(o) * .6, [s, f], x]); } }
    for (const o of PLACES) for (const q of PLACES) {
      const s = S(o), f = F(q), k = u[0] ? 0 : 1, l = 1 - k, av = (f[k] - s[k]) * u[k], prix = bas + (Math.abs(o) + Math.abs(q)) * .6, coin = v => { const x = [0, 0]; x[k] = v; x[l] = s[l]; const y = [0, 0]; y[k] = v; y[l] = f[l]; return [s, x, y, f]; };
      if (face) { if (av > 0) for (const m of [.5, .3, .7]) ajoute(coin(s[k] + u[k] * av * m), prix + (m !== .5) * .2); }
      else if (u[0] === w[0] && u[1] === w[1]) for (const r of [1.3, 2.3]) ajoute(coin(s[k] + u[k] * (Math.max(av, 0) + r)), prix);
      else { const x = [0, 0]; x[k] = f[k]; x[l] = s[l]; if (av > 0 && (f[l] - s[l]) * -w[l] > 0) ajoute([s, x, f], prix); }
    }
  }
  let mieux = null, score = 1e9; essais.sort((x, y) => x[0] - y[0]);
  const cout = (base, s) => {   // s'arrête dès que ce tracé ne peut plus gagner
    let c = base;
    for (let i = 0; i < s.length; i++) { const x = s[i]; if (i && touche(...x, a, SOCLE + LARGE)) c += 60; if (i < s.length - 1 && touche(...x, b, SOCLE + LARGE)) c += 60; for (const o of autres) if (touche(...x, o, SOCLE + LARGE)) { c += 60; if (c >= score) return c; } for (const o of pris) if (chevauche(x, o)) { c += croise(x, o) ? 3 : 30; if (c >= score) return c; } if (c >= score) return c; }
    return c;
  };
  for (const [base, pts, s] of essais) { if (base >= score) break; const c = cout(base, s); if (c < score) { score = c; mieux = [pts, s]; } }
  if (!mieux) { const d = V3(b.x - a.x, 0, b.z - a.z), n = d.length() || 1; d.divideScalar(n); const m = Math.min(BORD, n * .4); mieux = [[[a.x + d.x * m, a.z + d.z * m], [b.x - d.x * m + 1e-3, b.z - d.z * m]], []]; }   // machines collées : ligne directe
  const c = new Chemin(mieux[0].map(([x, z]) => V3(x, 0, z))); c.segs = mieux[1]; return c;
}
// Coupe du convoyeur, d'un bord à l'autre : [x, y, x, y, repère du shader au début, à la fin]
const COUPE = [[-LARGE, 0, -LARGE, .24, 4, 4], [-LARGE, .24, -TAPIS, .24, 2, 3], [-TAPIS, .24, -TAPIS, .13, 4, 4], [-TAPIS, .13, TAPIS, .13, -1, 1], [TAPIS, .13, TAPIS, .24, 4, 4], [TAPIS, .24, LARGE, .24, 3, 2], [LARGE, .24, LARGE, 0, 4, 4]];
function ruban(c) {
  const pos = [], uv = [], nor = [], idx = [];
  for (const [x0, y0, x1, y1, r0, r1] of COUPE) {
    const n0 = pos.length / 3, L = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
    c.st.forEach(({ p, a, l }, i) => { const gx = Math.cos(a), gz = -Math.sin(a); for (const [x, y, r] of [[x0, y0, r0], [x1, y1, r1]]) { pos.push(p.x + gx * x, y, p.z + gz * x); nor.push(gx * nx, ny, gz * nx); uv.push(l, r); } if (i) { const k = n0 + i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
  }
  const g = new T.BufferGeometry(); for (const [n, v, k] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) g.setAttribute(n, new T.Float32BufferAttribute(v, k)); g.setIndex(idx); return g;
}

export function creerMonde(U, peindre, contour) {
  const g = new T.Group(), obj = new T.Object3D(), V = V3();
  const sol = new T.Mesh(new T.PlaneGeometry(240, 240), new T.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: `uniform vec3 uFond;uniform float uT;varying vec3 w;varying vec2 vU;${BRUIT}
  void main(){vec2 p=floor(w.xz*7.)/7.;float a=n2(p*.16+7.)*.6+n2(p*.5)*.28+n2(p*1.7)*.12;float g=h2(p*3.1);float t=floor((a+(g-.5)*.05)*9.)/9.;
  vec3 c=mix(vec3(.17,.115,.125),vec3(.39,.235,.215),smoothstep(.22,.75,t));c=mix(c,vec3(.27,.29,.235),step(.6,n2(p*.11+40.))*.75);
  vec2 q=p+vec2(n2(p*.7),n2(p*.7+9.))*2.2;float f=abs(n2(q*.32+20.)-.5);c*=mix(.62,1.,step(.03,f));
  float lave=step(f,.01)*step(.6,n2(p*.09+70.));c=mix(c,vec3(1.,.42,.16)*(.75+.25*sin(uT*1.3+p.x+p.y)),lave);
  vec2 k=abs(fract(w.xz/2.+.5)-.5);c*=1.-.06*step(.485,max(k.x,k.y));float r=smoothstep(20.,44.,length(w.xz));gl_FragColor=vec4(mix(c,uFond,r),1.);}` }));
  sol.rotation.x = -Math.PI / 2; sol.position.y = -.02; g.add(sol);

  // Décor : placé au hasard mais toujours pareil, et masqué là où se trouve un bloc ou un conduit.
  let s = 4711; const al = () => (s = s * 16807 % 2147483647) / 2147483647, decor = [], cheminees = [];
  const piece = (geo, c, x, y, z, rx = 0, rz = 0, ry = 0) => { const m = new T.Group(); m.add(new T.Mesh(geo, peindre(c)), new T.Mesh(geo, contour)); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); return m; };
  const cristal = new T.OctahedronGeometry(.5), roche = new T.OctahedronGeometry(.7), anneau = new T.CylinderGeometry(.75, 1.25, .5, 8), trou = new T.CylinderGeometry(.55, .55, .52, 8);
  for (let i = 0; i < 46; i++) {
    const x = Math.round((al() * 46 - 23) * 2) / 2, z = Math.round((al() * 40 - 18) * 2) / 2, k = i % 6, d = new T.Group(); if (decor.some(o => Math.hypot(o.position.x - x, o.position.z - z) < 2.6)) continue;
    if (!k) { d.add(piece(anneau, 'roche', 0, .2, 0), piece(trou, 'k', 0, .22, 0)); cheminees.push(d); }
    else if (k < 3) for (let j = 0; j < 3; j++) { const c = piece(cristal, k === 1 ? 'g' : 'v', al() * 1.4 - .7, .35, al() * 1.4 - .7, al() * .6 - .3, al() * .6 - .3); c.scale.set(.45, .9 + al() * .7, .45); d.add(c); }
    else for (let j = 0; j < 2; j++) { const c = piece(roche, 'roche', al() * 1.4 - .7, .1, al() * 1.2 - .6, al(), al(), al() * 3); c.scale.setScalar(.5 + al() * .6); d.add(c); }
    d.position.set(x, 0, z); decor.push(d); g.add(d);
  }
  const N = 7, nuage = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ color: '#c9b3a6', transparent: true, opacity: .2, depthWrite: false }), Math.max(1, cheminees.length * N)); nuage.frustumCulled = false; g.add(nuage);
  const serie = (geo, c, n, trait = true) => { const m = [peindre(c), ...(trait ? [contour] : [])].map(x => { const k = new T.InstancedMesh(geo, x, n); k.frustumCulled = false; k.count = 0; g.add(k); return k; }); return { n: 0, met(o) { if (this.n < n) { for (const k of m) k.setMatrixAt(this.n, o.matrix); this.n++; } }, fin() { for (const k of m) { k.count = this.n; k.instanceMatrix.needsUpdate = true; } this.n = 0; } }; };
  const boite = (x, y, z, dx = 0, dy = 0, dz = 0) => new T.BoxGeometry(x, y, z).translate(dx, dy, dz);
  const caisse = [serie(boite(.44, .3, .44, 0, .15), 's', 260), serie(boite(.46, .09, .46, 0, .17), 'y*', 260, false)];
  // bouche d'entrée et de sortie des machines : les caisses y disparaissent, ou en sortent
  const bouche = [serie(boite(.9, .66, .62, 0, .33), 's', 160), serie(boite(.62, .4, .02, 0, .3, .315), 'noir', 160, false), serie(boite(.62, .07, .3, 0, .69, .05), 'y*', 160, false)];
  const noeud = [serie(boite(1.02, .6, 1.02, 0, .3), 's', 60), serie(boite(.62, .4, 1.05, 0, .3), 'noir', 60, false), serie(boite(1.05, .4, .62, 0, .3), 'noir', 60, false), serie(boite(.5, .1, .16, 0, .63), 'y*', 60, false), serie(boite(.16, .1, .5, 0, .63), 'y*', 60, false)];

  // Étincelles, gravats et fumée : petites particules soumises à la gravité, au frottement et au rebond.
  const MAXP = 170, grains = [], nuee = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), MAXP), teinte = new T.Color(); nuee.frustumCulled = false; nuee.count = 0; nuee.setColorAt(0, teinte); g.add(nuee);
  const GENRES = { gravat: ['#9a6b5f', -9, .11, 1.1], etincelle: ['#ffe9a8', -7, .07, .5], braise: ['#ff8a47', -1.2, .07, 1.1], fumee: ['#b7a297', 1.1, .3, 1.5], feu: ['#ffb060', .5, .24, .35] };
  function jeter(genre, x, y, z, vx, vy, vz) { if (grains.length >= MAXP) return; const [c, p, t, d] = GENRES[genre]; grains.push({ c, p, t: t * (.7 + Math.random() * .6), d: d * (.7 + Math.random() * .6), x, y, z, vx, vy, vz, a: 0, r: Math.random() * 6 }); }
  function souffler(dt) {
    for (let i = grains.length - 1; i >= 0; i--) { const q = grains[i]; q.a += dt; if (q.a >= q.d) { grains.splice(i, 1); continue; } q.vy += q.p * dt; const f = Math.exp(-dt * (q.p > 0 ? 1.8 : .5)); q.vx *= f; q.vz *= f; if (q.p > 0) q.vy *= f; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < .05 && q.vy < 0) { q.y = .05; q.vy *= -.38; q.vx *= .6; q.vz *= .6; } }
    grains.forEach((q, i) => { const k = q.a / q.d; obj.position.set(q.x, q.y, q.z); obj.rotation.set(q.r + q.a * 3, q.r + q.a * 4, 0); obj.scale.setScalar(q.t * (q.p > 0 ? (.5 + k * 1.4) * Math.min(1, (1 - k) * 3) : 1 - k * k)); obj.updateMatrix(); nuee.setMatrixAt(i, obj.matrix); nuee.setColorAt(i, teinte.set(q.c)); });
    nuee.count = grains.length; nuee.instanceMatrix.needsUpdate = nuee.instanceColor.needsUpdate = true;
  }
  const place = (s, x, y, z, a = 0) => { obj.position.set(x, y, z); obj.rotation.set(0, a, 0); obj.scale.setScalar(1); obj.updateMatrix(); for (const k of s) k.met(obj); };

  return {
    g, jeter, vider: () => { grains.length = 0; souffler(0); },
    /** Trace tous les convoyeurs d'un coup, les plus courts d'abord : le dessin ne dépend pas de l'ordre des gestes. */
    tracer(blocs, liens) {
      const pris = [], conduits = liens.filter(l => l.duct).map(l => [l, blocs.find(b => b.id === l.d.de), blocs.find(b => b.id === l.d.vers)]).filter(([, a, b]) => a && b).sort((x, y) => Math.hypot(x[1].x - x[2].x, x[1].z - x[2].z) - Math.hypot(y[1].x - y[2].x, y[1].z - y[2].z));
      for (const [l, a, b] of conduits) {
        l.c = trace(a, b, blocs.filter(o => o !== a && o !== b), pris); for (const s of l.c.segs) for (const o of pris) { const k = croise(s, o); if (k) place(noeud, k[0], 0, k[1]); } pris.push(...l.c.segs);
        l.duct.geometry.dispose(); l.duct.geometry = ruban(l.c); const p = l.c.st[0], q = l.c.st.at(-1); place(bouche, p.p.x, 0, p.p.z, p.a); place(bouche, q.p.x, 0, q.p.z, q.a + Math.PI);
      }
      for (const s of [...bouche, ...noeud]) s.fin(); const C = conduits.map(([l]) => l.c);
      for (const d of decor) d.visible = !blocs.some(b => Math.abs(b.x - d.position.x) < 3 && Math.abs(b.z - d.position.z) < 3) && !C.some(c => { const n = Math.ceil(c.L); for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n); if (Math.hypot(p.x - d.position.x, p.z - d.position.z) < 1.7) return true; } return false; });
    },
    conduit: () => new T.Mesh(new T.BufferGeometry(), new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...U, uV: { value: 0 }, uS: { value: 0 } }, vertexShader: VERT.replace('void main(){', 'varying vec3 vN;void main(){vN=mat3(modelMatrix)*normal;'), fragmentShader: `uniform float uV,uS;varying vec2 vU;varying vec3 vN;
    void main(){float l=dot(normalize(vN),normalize(vec3(-.35,.85,.45)));vec3 c;
    if(vU.y<1.5){float u=vU.x-uS,v=abs(floor(vU.y*7.)/7.+.07);c=vec3(.17,.16,.19);if(fract(u/.225)<.22)c=vec3(.12,.11,.14);if(v<.72&&fract((u+v*.34)/.9)<.27)c=mix(vec3(.38,.36,.43),vec3(1.,.55,.2),uV);if(v>.86)c*=.6;}
    else if(vU.y<3.5){c=vec3(.47,.46,.53);if(fract(vU.x/.9)<.09)c=vec3(.27,.26,.31);}
    else{c=vec3(.33,.32,.38)*(l>.2?1.:.62);}gl_FragColor=vec4(c,1.);}` })),
    /** Fait avancer le tapis et ses caisses ensemble : même distance, donc jamais de glissement. */
    maj(t, dt, liens) {
      let n = 0; cheminees.forEach((c, i) => { for (let j = 0; j < N; j++) { const k = (t * .22 + j / N + i * .37) % 1; obj.position.set(c.position.x + Math.sin(j * 5 + t * .4) * .3 * k + k * .9, .5 + k * 3.4, c.position.z + Math.cos(j * 3 + i) * .3 * k); obj.rotation.set(0, j + t * .3, 0); obj.scale.setScalar(c.visible ? (.35 + k * .9) * Math.min(1, (1 - k) * 2.5) : 0); obj.updateMatrix(); nuage.setMatrixAt(n++, obj.matrix); } }); nuage.instanceMatrix.needsUpdate = true;
      for (const l of liens) {
        if (!l.duct || !l.c) continue; const vise = l.vif ? 1.9 : .75; l.vit = (l.vit ?? vise) + (vise - (l.vit ?? vise)) * (1 - Math.exp(-dt * 2)); l.s = (l.s ?? 0) + dt * l.vit; const q = Math.max(1, Math.round(l.c.L / PAS)), ecart = l.c.L / q; l.s %= ecart * q * 900;
        l.duct.material.uniforms.uS.value = l.s % .9; l.choc = Math.exp(-(l.s % ecart) / l.vit * 5);
        for (let j = 0; j < q; j++) { const a = l.c.lire((l.s + j * ecart) % l.c.L, V); place(caisse, V.x, .135, V.z, a); }
      }
      for (const s of caisse) s.fin(); souffler(dt);
    },
  };
}
