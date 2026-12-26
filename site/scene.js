// La scène 3D : une usine en pixels, inspirée d'Erekir. Rien n'est redessiné quand la page est cachée ou l'animation en pause.
import * as T from './vendor/three.js';
import { animate, createSpring, stagger } from './vendor/anime.js';
import { M } from './machines.js';
import { E, SOCLE, drone } from './erekir.js';
import { creerMonde } from './monde.js';

T.ColorManagement.enabled = false;   // couleurs posées telles quelles
const ETAT = { actif: '#f76707', fait: '#2f9e44', attente: '#f59f00', echec: '#e03131', choisi: '#6965db' };
const calme = matchMedia('(prefers-reduced-motion: reduce)');   // réglage du système : la vue se déplace alors sans glisser ; le reste suit le bouton Pause
const U = { uRes: { value: new T.Vector2(1, 1) }, uEncre: { value: new T.Color('#120c0f') }, uFond: { value: new T.Color('#1b1215') }, uT: { value: 0 } };
const V3 = (x, y, z) => new T.Vector3(x, y, z);

const contour = new T.ShaderMaterial({ side: T.BackSide, uniforms: U, vertexShader: 'uniform vec2 uRes;void main(){vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);vec2 n=(projectionMatrix*vec4(normalMatrix*normal,0.)).xy;p.xy+=normalize(n+1e-5)*5./uRes*p.w;gl_Position=p;}'.replace('void main(){', 'void main(){vec4 q=vec4(position,1.);vec3 m=normal;\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;m=mat3(instanceMatrix)*m;\n#endif\n').replace('modelViewMatrix*vec4(position,1.)', 'modelViewMatrix*q').replace('normalMatrix*normal', 'normalMatrix*m'), fragmentShader: 'uniform vec3 uEncre;void main(){gl_FragColor=vec4(uEncre,1.);}' });
// Trois tons francs par métal ; une étoile (« o* ») marque ce qui brille.
const METAUX = { noir: '#0d090b', k: '#45434f', s: '#6f6d7c', l: '#a9a8b6', w: '#a9a8b6', roche: '#5b3f3d', b: '#5a86b0', g: '#3f9468', y: '#c79a4a', r: '#b0504a', v: '#84699f', o: '#c4683c', t: '#3f8f92' };
const LUEURS = { b: '#8fd0ff', g: '#8cf0b0', y: '#ffd37f', r: '#ff6a55', v: '#d3a4ff', o: '#ff8a47', t: '#7df0e0' };
const VS = 'varying vec3 vN,vP;void main(){vN=mat3(modelMatrix)*normal;vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;vN=mat3(modelMatrix)*mat3(instanceMatrix)*normal;\n#endif\nvP=(modelMatrix*p).xyz;gl_Position=projectionMatrix*viewMatrix*modelMatrix*p;}';
const metal = c => new T.ShaderMaterial({ uniforms: { ...U, uC: { value: new T.Color(c) } }, vertexShader: VS, fragmentShader: 'uniform vec3 uC;varying vec3 vN,vP;void main(){float l=dot(normalize(vN),normalize(vec3(-.35,.85,.45)));vec3 c=uC*(l>.72?1.12:l>.2?.8:.52);c=mix(c,c*vec3(1.12,.94,.88),step(vP.y,.5));gl_FragColor=vec4(c,1.);}' });
const lueur = c => new T.ShaderMaterial({ uniforms: { ...U, uC: { value: new T.Color(c) } }, vertexShader: VS, fragmentShader: 'uniform vec3 uC;uniform float uT;varying vec3 vN,vP;void main(){float l=dot(normalize(vN),normalize(vec3(-.35,.85,.45)));float p=.9+.1*sin(uT*2.6+vP.x*.7+vP.z*.5);gl_FragColor=vec4(mix(uC,vec3(1.),l>.55?.4:0.)*p*(l<0.?.82:1.),1.);}' });
const holo = (c, o) => new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { ...U, uC: { value: new T.Color(c) } }, vertexShader: VS, fragmentShader: `uniform vec3 uC;uniform float uT;varying vec3 vN,vP;void main(){float b=step(.5,fract(vP.y*5.-uT*.6));gl_FragColor=vec4(uC,${o}+b*.12);}` });
const MATS = { ...Object.fromEntries(Object.entries(METAUX).map(([k, c]) => [k, metal(c)])), ...Object.fromEntries(Object.entries(LUEURS).map(([k, c]) => [k + '*', lueur(c)])), verre: holo('#bfe9d6', '.16'), holo: holo('#7cc4ff', '.24') };

const cache = new Map();
function prepare(forme, cle) {
  if (!cache.has(cle)) {
    const nu = forme.g.clone(); for (const k of Object.keys(nu.attributes)) if (k !== 'position') nu.deleteAttribute(k);
    const h = T.mergeVertices(nu, 1e-3); h.computeVertexNormals();
    cache.set(cle, h);
  }
  return cache.get(cle);
}
// Les formes d'une même pièce bougent ensemble, on les soude donc par couleur (deux fois moins d'objets à dessiner).
const poseur = new T.Object3D(), soudures = new Map();
function souder(formes, centre, cle) {
  if (!soudures.has(cle)) {
    const par = new Map(), met = (c, g, o) => { poseur.position.set(...o.p).sub(centre); poseur.rotation.set(...o.r); poseur.updateMatrix(); const n = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(poseur.matrix); if (!par.has(c)) par.set(c, [[], []]); const [p, q] = par.get(c); p.push(n.attributes.position.array); q.push(n.attributes.normal.array); };
    formes.forEach((o, j) => { met(o.c, o.g, o); if (o.c !== 'verre' && o.c !== 'holo') met('', prepare(o, cle + '-' + j), o); });
    const joint = l => { const a = new Float32Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { a.set(x, i); i += x.length; } return new T.Float32BufferAttribute(a, 3); };
    soudures.set(cle, [...par].map(([c, [p, n]]) => { const g = new T.BufferGeometry(); g.setAttribute('position', joint(p)); g.setAttribute('normal', joint(n)); return [c, g]; }));
  }
  return soudures.get(cle).map(([c, g]) => new T.Mesh(g, c ? MATS[c] : contour));
}
function machine(type) {
  const m = M[type], g = new T.Group(); g.userData.pieces = [];
  [SOCLE(m.c), ...E[type]].forEach((d, i) => {
    const p = new T.Group(); p.position.set(...d.p); p.userData = { d, base: V3(...d.p), e: V3(...d.e), k: 0 };
    // la pièce tourne autour de son propre centre
    const c = new T.Box3(); d.formes.forEach(o => { o.g.computeBoundingBox(); const b = o.g.boundingBox.clone(); b.translate(V3(...o.p)); c.union(b); });
    const centre = c.getCenter(V3()), pivot = new T.Group(); pivot.position.copy(centre); p.add(pivot); p.userData.pivot = pivot; p.userData.centre = centre;
    pivot.add(...souder(d.formes, centre, (i ? type : 'socle-' + m.c) + i));
    g.add(p); g.userData.pieces.push(p);
  });
  return g;
}

export function creerScene(el, cb, anime = true) {
  const R = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 1, 400), ctl = new T.OrbitControls(cam, R.domElement), blocs = new Map(), liens = [];
  const couche = document.createElement('div'); couche.className = 'etiquettes'; R.domElement.setAttribute('aria-hidden', 'true'); el.append(R.domElement, couche);
  const monde = creerMonde(U, c => MATS[c], contour); scene.add(monde.g); let vuA = performance.now();
  Object.assign(ctl, { enableDamping: anime && !calme.matches, dampingFactor: .12, minPolarAngle: .35, maxPolarAngle: 1.35, minDistance: 9, maxDistance: 120, screenSpacePanning: false, mouseButtons: { LEFT: T.MOUSE.PAN, MIDDLE: T.MOUSE.DOLLY, RIGHT: T.MOUSE.ROTATE }, touches: { ONE: T.TOUCH.PAN, TWO: T.TOUCH.DOLLY_ROTATE } });
  let lent = 0, pause = 32, W = 1, H = 1, sale = true, raf = 0, dern = 0, choisi = null, edition = false, trajetNo = 0, colis = null, tmpLien = null, tAvant = 0, aTracer = false;
  const glob = { v: 0 }, DUR = d => anime ? d : 1;
  const demande = () => { sale = true; if (!raf && !document.hidden) raf = requestAnimationFrame(tic); };
  // Tout bouge tant que la page est visible, sauf si on appuie sur Pause. Après deux minutes sans geste ni travail, la cadence baisse.
  const calmeLong = () => performance.now() - vuA > 120000 && ![...blocs.values()].some(b => b.etat === 'actif');

  function tic(t) {
    raf = 0; const v = anime;
    if (!sale && v && t - dern < Math.max(calmeLong() ? 66 : 0, pause) - 4) { raf = requestAnimationFrame(tic); return; }   // 30 images/s au plus, 15 au calme
    // appareil lent : on baisse la cadence
    if (v && dern && t - dern < 3000) { lent = t - dern > 95 ? lent + 1 : Math.max(0, lent - 1); if (lent > 8 && pause < 85) { pause = pause < 60 ? 60 : 85; lent = 0; } }
    sale = false; dern = t; if (aTracer) retracer(); if (v) vie(t / 1000);
    if (ctl.update()) sale = true;
    R.render(scene, cam); place(); if ((sale || v) && !raf && !document.hidden) raf = requestAnimationFrame(tic);
  }
  document.addEventListener('visibilitychange', () => document.hidden ? (cancelAnimationFrame(raf), raf = 0) : (vuA = performance.now(), demande()));
  function vie(t) {
    const dt = Math.min(.1, Math.max(0, t - tAvant)); tAvant = t; U.uT.value = t % 1000; monde.maj(t % 1000, dt, liens); liens.forEach(l => { if (l.drone) voler(l, dt); });
    for (const b of blocs.values()) { // les moteurs montent en régime et ralentissent, sans à-coup
      b.v += ((b.etat === 'actif' ? 1 : .55) - b.v) * (1 - Math.exp(-dt * 1.5)); b.temps += dt * b.v; let k = 0; for (const l of liens) if (l.choc && l.d.vers === b.d.id) k = Math.max(k, l.choc); const m = Math.max(0, 1 - Math.max(glob.v, b.ecl) * 1.6), q = b.g.position, jet = (n, x, y, z, ...v) => { if (m > .5) monde.jeter(n, q.x + x, y, q.z + z, ...v); };
      for (const p of b.g.userData.pieces) { const { pivot, centre, d } = p.userData; if (d.vie) d.vie({ o: pivot, c: centre, t: b.temps, dt, a: b.v, k, m, jet }); } }
  }
  // Retour d'une demande : un drone cargo l'emporte par les airs, se pose, puis revient à vide.
  const vA = V3(), vB = V3();
  function creerDrone() { const g = new T.Group(), charge = new T.Group(); g.add(...souder(drone('r', 0, 0, 0, .95), V3(), 'drone'), charge); charge.add(...souder([{ g: new T.BoxGeometry(.34, .28, .34), c: 'y*', p: [0, -.3, 0], r: [0, 0, 0] }], V3(), 'charge')); g.userData.charge = charge; return g; }
  function voler(l, dt) {
    const T1 = 5, P = 1.4, q = (l.vt = ((l.vt || 0) + dt * (l.vif ? 1.6 : 1)) % (2 * (T1 + P))), va = q < T1 + P, s = va ? q : q - T1 - P, e = Math.min(1, s / T1), k = e * e * e * (e * (e * 6 - 15) + 10), u = va ? k : 1 - k, g = l.drone;
    l.c.getPoint(u, vA); l.c.getPoint(Math.max(0, Math.min(1, u + (va ? .02 : -.02))), vB); const v = Math.sin(Math.PI * e); vB.sub(vA); if (vB.x || vB.z) { const c = Math.atan2(vB.x, vB.z) - g.rotation.y; g.rotation.y += Math.atan2(Math.sin(c), Math.cos(c)) * Math.min(1, dt * 4); }
    g.position.copy(vA); g.position.y += .62 + Math.sin(tAvant * 2.2) * .04; g.rotation.x = Math.cos(Math.PI * e) * .3 * Math.min(1, v * 4); g.rotation.z = Math.sin(tAvant * 1.3) * .05; g.userData.charge.visible = va;
  }
  const poser = b => b.g.userData.pieces.forEach(p => { const u = p.userData, a = Math.max(glob.v, b.ecl), k = u.k; p.position.set(u.base.x + u.e.x * a, u.base.y + u.e.y * a + (1 - k) * 5, u.base.z + u.e.z * a); p.visible = k > .02; p.scale.setScalar(Math.max(.01, Math.min(1.15, k))); });

  // Étiquettes HTML : nettes, cliquables et accessibles au clavier.
  const vp = V3();
  const proj = (x, y, z) => { vp.set(x, y, z).project(cam); return [(vp.x + 1) / 2 * W, (1 - vp.y) / 2 * H]; };
  const met = (e, x, y) => { e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; };
  function place() {
    cam.updateMatrixWorld(); couche.classList.toggle('loin', H / (.46 * cam.position.distanceTo(ctl.target)) < 17);   // vu de loin : seulement les noms des blocs qui comptent
    for (const b of blocs.values()) { const { x, z } = b.g.position; met(b.nom, ...proj(x, 0, z + 1.75));
      if (b.bulle.textContent) met(b.bulle, ...proj(x, 3 + b.ecl * 2.2, z));
      b.legendes.forEach(([e, p]) => { const c = p.userData.centre; met(e, ...proj(x + p.position.x + c.x, p.position.y + c.y, z + p.position.z + c.z)); }); }
  }

  function ajouter(d, tard = 0) {
    const g = machine(d.type); g.position.set(d.x, 0, d.z);
    const anneau = new T.Mesh(new T.RingGeometry(2.2, 2.42, 4, 1, Math.PI / 4), new T.MeshBasicMaterial({ transparent: true, side: T.DoubleSide, depthWrite: false })); anneau.rotation.x = -Math.PI / 2; anneau.position.y = .01; anneau.visible = false; g.add(anneau);
    const prise = new T.Mesh(new T.BoxGeometry(2.8, 2.8, 2.8), new T.MeshBasicMaterial({ visible: false })); prise.position.y = 1.2; prise.userData.bloc = d.id; g.add(prise);
    const port = new T.Group(), boule = new T.Mesh(new T.SphereGeometry(.24, 16, 12), MATS['y*']), bord = new T.Mesh(boule.geometry, contour), zone = new T.Mesh(new T.SphereGeometry(.6, 8, 6), new T.MeshBasicMaterial({ visible: false })); zone.userData.port = d.id; port.add(boule, bord, zone); port.position.set(2, .2, 1.1); port.visible = edition; g.add(port);
    const nom = document.createElement('button'); nom.type = 'button'; nom.className = 'nom'; nom.dataset.etat = ''; nom.append(document.createElement('b'), document.createElement('span')); nom.onclick = () => cb.choix(d.id);
    const bulle = document.createElement('div'); bulle.className = 'bulle'; couche.append(nom, bulle); scene.add(g);
    const b = { d, g, anneau, prise, port, zone, nom, bulle, etat: '', ecl: 0, legendes: [], v: .55, temps: 2 + Math.random() * 4 }; blocs.set(d.id, b); ranger(); renommer(d.id, d.nom); poser(b);
    const ps = g.userData.pieces.map(p => p.userData);
    animate(ps, { k: [0, 1], duration: DUR(900), delay: anime ? stagger(90, { start: tard }) : 0, ease: anime ? createSpring({ stiffness: 90, damping: 11 }) : 'linear', onUpdate: () => { poser(b); demande(); }, onComplete: () => { ps.forEach(u => u.k = 1); poser(b); demande(); } });
    return b;
  }
  const renommer = (id, n) => { const b = blocs.get(id); if (b) { b.d.nom = n; b.nom.firstChild.textContent = n || M[b.d.type].nom; demande(); } };
  function retirer(id) { const b = blocs.get(id); if (!b) return; scene.remove(b.g); b.anneau.geometry.dispose(); b.anneau.material.dispose(); b.nom.remove(); b.bulle.remove(); b.legendes.forEach(([e]) => e.remove()); blocs.delete(id); if (choisi === id) choisi = null; ranger(); demande(); }

  // Liens : des convoyeurs au sol ; le retour passe par les airs, en pointillés.
  function courbe(a, b) {
    const p = V3(a.x, .06, a.z), q = V3(b.x, .06, b.z), d = q.clone().sub(p); d.y = 0; const L = d.length() || 1; d.divideScalar(L); const m = p.clone().add(q).multiplyScalar(.5), marge = Math.min(1.75 * Math.min(1.35, 1 / Math.max(Math.abs(d.x), Math.abs(d.z))), L * .4);
    p.addScaledVector(d, marge); q.addScaledVector(d, -marge); m.y = 4.6; m.x += -d.z * L * .35; m.z += d.x * L * .35;
    return new T.QuadraticBezierCurve3(p, m, q);
  }
  function dessinerLien(l) {
    const a = blocs.get(l.d.de), b = blocs.get(l.d.vers); if (!a || !b) return;
    if (l.duct) return ranger();
    l.c = courbe(a.g.position, b.g.position);
    const pts = l.c.getPoints(18), s = []; for (let i = 0; i < pts.length - 1; i++) s.push(...pts[i].toArray(), ...pts[i + 1].toArray());
    const fin = pts.at(-1), t = l.c.getTangent(1), n = V3(-t.z, 0, t.x).normalize(); for (const k of [-1, 1]) { const o = fin.clone().addScaledVector(t, -.45).addScaledVector(n, k * .28); s.push(...fin.toArray(), ...o.toArray()); }
    l.o.geometry.dispose(); l.o.geometry = new T.LineSegmentsGeometry().setPositions(s); l.o.computeLineDistances();
  }
  function lier(d) {
    const l = { d, vif: false };
    if (d.retour) { l.o = new T.LineSegments2(new T.LineSegmentsGeometry(), new T.LineMaterial({ linewidth: 2.4, color: '#ff6a55', dashed: true, dashSize: .3, gapSize: .22 })); l.o.frustumCulled = false; l.drone = creerDrone(); scene.add(l.o, l.drone); } else { l.duct = monde.conduit(); l.duct.frustumCulled = false; scene.add(l.duct); }
    liens.push(l); dessinerLien(l); if (l.drone && l.c) voler(l, 0); demande();
  }
  const ranger = () => { aTracer = true; demande(); };   // les convoyeurs sont retracés ensemble, une fois par image au plus
  function retracer() { aTracer = false; monde.tracer([...blocs.values()].map(b => ({ id: b.d.id, x: b.g.position.x, z: b.g.position.z })), liens); monde.maj(U.uT.value, 0, liens); }
  function delier(de, vers) { const i = liens.findIndex(l => l.d.de === de && l.d.vers === vers); if (i >= 0) { const [l] = liens.splice(i, 1); for (const o of [l.duct, l.o]) if (o) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); } if (l.drone) scene.remove(l.drone); ranger(); demande(); } }

  function charger(p) {
    trajetNo++; if (colis) { scene.remove(colis); colis = null; }
    [...blocs.keys()].forEach(retirer); [...liens].forEach(l => delier(l.d.de, l.d.vers));
    p.blocs.forEach((b, i) => ajouter({ ...b }, i * 70)); p.liens.forEach(l => lier({ ...l })); choisi = null; cadrer(null, 0);
  }
  function etats(m, bulles = {}) {
    for (const [id, b] of blocs) { b.etat = m[id]?.etat || ''; const s = b.nom.lastChild; s.textContent = m[id]?.mot || ''; b.nom.dataset.etat = b.etat; b.bulle.textContent = bulles[id] || ''; b.bulle.hidden = !bulles[id]; anneauDe(b); }
    for (const l of liens) { const v = blocs.get(l.d.vers)?.etat === 'actif' && !l.d.retour && ['actif', 'fait'].includes(blocs.get(l.d.de)?.etat); if (v !== l.vif) { l.vif = v; l.duct.material.uniforms.uV.value = v ? 1 : 0; } } demande();
  }
  const anneauDe = b => { const c = b.d.id === choisi ? ETAT.choisi : ETAT[b.etat]; b.anneau.visible = !!c; if (c) b.anneau.material.color.set(c); };

  function legender(b) { b.legendes.forEach(([e]) => e.remove()); b.legendes = [];
    if (b.d.id === choisi && b.ecl > .5) b.g.userData.pieces.slice(1).forEach((p, i) => { const e = document.createElement('div'), t = document.createElement('div'); e.className = 'legende' + (i % 2 ? ' gauche' : ''); const n = document.createElement('b'); n.textContent = p.userData.d.nom; t.append(n, p.userData.d.txt); e.append(t); couche.append(e); b.legendes.push([e, p]); }); demande(); }
  function eclaterBloc(id, v) { const b = blocs.get(id); if (!b) return; animate(b, { ecl: v, duration: DUR(v ? 1100 : 500), ease: v ? 'outElastic(1,.7)' : 'outQuad', onUpdate: () => { poser(b); demande(); }, onComplete: () => { b.ecl = v; poser(b); legender(b); } }); if (!v) { b.legendes.forEach(([e]) => e.remove()); b.legendes = []; } }
  function choisir(id, zoom = true) {
    if (choisi && blocs.has(choisi)) { const a = choisi; choisi = null; eclaterBloc(a, 0); anneauDe(blocs.get(a)); blocs.get(a).nom.setAttribute('aria-pressed', 'false'); }
    choisi = id && blocs.has(id) ? id : null; el.classList.toggle('zoom', !!choisi && zoom);
    if (choisi) { const b = blocs.get(id); anneauDe(b); b.nom.setAttribute('aria-pressed', 'true'); if (zoom) { eclaterBloc(id, 1); vers(V3(b.g.position.x, 2.3, b.g.position.z), W < 520 ? 24 : 20); } } demande();
  }
  function eclater(v, anime = true) { animate(glob, { v, duration: DUR(anime ? 1200 : 1), ease: 'outElastic(1,.75)', onUpdate: () => { blocs.forEach(poser); demande(); } }); }

  function vers(cible, dist, angle) {
    const o = cam.position.clone().sub(ctl.target), s = { x: ctl.target.x, y: ctl.target.y, z: ctl.target.z, d: o.length(), a: Math.atan2(o.x, o.z), p: Math.acos(o.y / o.length()) };
    animate(s, { x: cible.x, y: cible.y, z: cible.z, d: dist, ...(angle ? { a: angle[0], p: angle[1] } : {}), duration: calme.matches && !colis ? 1 : DUR(900), ease: 'inOutCubic', onUpdate: () => { ctl.target.set(s.x, s.y, s.z); cam.position.set(s.x + Math.sin(s.p) * Math.sin(s.a) * s.d, s.y + Math.cos(s.p) * s.d, s.z + Math.sin(s.p) * Math.cos(s.a) * s.d); demande(); } });
  }
  // le centre de la vue tient compte des barres posées sur le dessin
  const marges = () => [Math.min(56, H * .13), edition ? Math.min(178, H * .42) : 74];
  const decaler = () => { const [h, b] = marges(); cam.setViewOffset(W, H, 0, (b - h) / 2, W, H); };
  function cadrer(ids, a = 1) {
    const l = [...blocs.values()].filter(b => !ids || ids.includes(b.d.id)); if (!l.length) return;
    const angle = [W < H * .8 ? .28 : .5, W < H * .8 ? .62 : .88], dir = V3(Math.sin(angle[1]) * Math.sin(angle[0]), Math.cos(angle[1]), Math.sin(angle[1]) * Math.cos(angle[0]));
    const bo = new T.Box3(); const fin = b => V3(b.d.x, 0, b.d.z); l.forEach(b => bo.expandByPoint(fin(b))); const c = bo.getCenter(V3()); c.y = .6; let d = 14;
    const essai = cam.clone();   // recule jusqu'à ce que tout tienne, étiquettes comprises
    for (; d < 110; d += 1.5) { essai.position.copy(c).addScaledVector(dir, d); essai.lookAt(c); essai.updateMatrixWorld(); essai.updateProjectionMatrix(); const mx = 1 - Math.min(90, W * .08) / W, [ht, bs] = marges(), my = (ht + H - bs) / 2, dy = (H - bs - ht) / 2 - 12; if (l.every(b => [[-1.6, 0, 2.6], [1.6, 0, 2.6], [-1.6, 0, -1.6], [1.6, 2.6, -1.6]].every(k => { vp.copy(fin(b)).add(V3(...k)).project(essai); return Math.abs(vp.x) < mx && Math.abs((1 - vp.y) / 2 * H - my) < dy; }))) break; }
    if (a) vers(c, d, angle); else { ctl.target.copy(c); cam.position.copy(c).addScaledVector(dir, d); demande(); }
  }

  // Voyage d'un colis de bloc en bloc.
  async function trajet(ids, dire) {
    const no = ++trajetNo; choisir(null); if (colis) scene.remove(colis);
    colis = new T.Group(); const f = { g: new T.BoxGeometry(.7, .5, .5) }, q = prepare(f, 'colis'); colis.add(new T.Mesh(f.g, MATS['o*']), new T.Mesh(q, contour)); scene.add(colis);
    const moi = colis;
    for (let i = 0; i < ids.length && no === trajetNo; i++) {
      const b = blocs.get(ids[i]); if (!b) continue; dire?.(ids[i]); colis.position.set(b.g.position.x, 3.1, b.g.position.z); colis.visible = false; vers(V3(b.g.position.x, 1.2, b.g.position.z), W < 520 ? 30 : 25);
      await animate(b, { ecl: [0, .55, 0], duration: DUR(1500), ease: 'inOutSine', onUpdate: () => { poser(b); demande(); } });
      const l = liens.find(l => l.d.de === ids[i] && l.d.vers === ids[i + 1]); if (!l || no !== trajetNo) continue; const s = { t: 0 }; if (l.duct) { moi.visible = true; moi.scale.setScalar(.85); vers(V3(blocs.get(ids[i + 1]).g.position.x, 1.2, blocs.get(ids[i + 1]).g.position.z), W < 520 ? 30 : 25); await animate(s, { t: 1, duration: DUR(Math.max(700, l.c.L / 4.2 * 1000)), ease: 'inOut(1.6)', onUpdate: () => { l.c.getPoint(s.t, moi.position); moi.position.y = .36; moi.rotation.y = l.c.cap(s.t) + Math.PI / 2; demande(); } }); continue; }
      await animate(s, { t: 1, duration: DUR(800), ease: 'inOutQuad', onUpdate: () => { l.c.getPoint(s.t, moi.position); moi.position.y += .4 + Math.sin(s.t * Math.PI) * 1.5 + (Math.abs(s.t - .5) * 2) ** 4 * 2.2; moi.rotation.y = s.t * 6.3; demande(); } });
    }
    scene.remove(moi); if (no === trajetNo) { colis = null; dire?.(null); cadrer(); } demande();
  }

  // Souris et doigt : choisir, déplacer, relier.
  const ray = new T.Raycaster(), pt = new T.Vector2(), solP = new T.Plane(V3(0, 1, 0), 0); let g = null;
  const vise = e => { const r = R.domElement.getBoundingClientRect(); pt.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(pt, cam); };
  const touche = l => ray.intersectObjects(l, false)[0]?.object.userData, auSol = () => { const p = V3(); return ray.ray.intersectPlane(solP, p) ? p : null; };
  const prises = () => [...blocs.values()].map(b => b.prise), cran = v => Math.max(-100, Math.min(100, Math.round(v * 2) / 2));
  R.domElement.addEventListener('pointerdown', e => {
    if (g || (e.pointerType === 'mouse' && e.button)) { if (g) { g.annule = true; ctl.enabled = true; } return; } vise(e); g = { x: e.clientX, y: e.clientY, id: e.pointerId };
    if (edition) { const p = touche([...blocs.values()].map(b => b.zone)); if (p) g.port = p.port; else { const b = touche(prises()), s = auSol(); if (b && s) { g.bloc = b.bloc; const q = blocs.get(b.bloc).g.position; g.dx = q.x - s.x; g.dz = q.z - s.z; } } if (g.port || g.bloc) ctl.enabled = false; }
  }, true);
  addEventListener('pointermove', e => {
    if (!g || g.id !== e.pointerId || g.annule) return; if (!g.bouge && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 7) return; g.bouge = true; if (!g.port && !g.bloc) return; vise(e); const s = auSol(); if (!s) return;
    if (g.bloc) { const b = blocs.get(g.bloc); if (!b) return; b.d.x = cran(s.x + g.dx); b.d.z = cran(s.z + g.dz); b.g.position.set(b.d.x, .35, b.d.z); liens.filter(l => l.d.de === g.bloc || l.d.vers === g.bloc).forEach(dessinerLien); demande(); }
    else { if (!tmpLien) { tmpLien = new T.LineSegments2(new T.LineSegmentsGeometry(), new T.LineMaterial({ linewidth: 3, color: ETAT.choisi })); tmpLien.frustumCulled = false; scene.add(tmpLien); } const q = blocs.get(g.port).g.position; tmpLien.geometry.dispose(); tmpLien.geometry = new T.LineSegmentsGeometry().setPositions([q.x + 2, .3, q.z + 1.1, s.x, .3, s.z]); demande(); }
  });
  // les noms laissent passer le doigt (on peut glisser par-dessus) : le choix se fait ici
  const nomSous = e => [...blocs.values()].find(b => { const q = b.nom.getBoundingClientRect(); return getComputedStyle(b.nom).opacity > .5 && e.clientX > q.left && e.clientX < q.right && e.clientY > q.top && e.clientY < q.bottom; })?.d.id;
  const fin = e => {
    if (!g || g.id !== e.pointerId) return; const k = g; g = null; ctl.enabled = true; if (tmpLien) { scene.remove(tmpLien); tmpLien.geometry.dispose(); tmpLien = null; demande(); }
    if (k.bloc && k.bouge) { const b = blocs.get(k.bloc); if (b) { b.g.position.y = 0; demande(); cb.deplace(k.bloc, b.d.x, b.d.z); } return; } if (k.annule || e.type === 'pointercancel') return; vise(e);
    if (k.port && k.bouge) { const c = touche(prises()); if (c && c.bloc !== k.port) cb.lien(k.port, c.bloc); } else if (!k.bouge) cb.choix(touche(prises())?.bloc || nomSous(e) || null);
  };
  addEventListener('pointerup', fin); addEventListener('pointercancel', fin);
  R.domElement.addEventListener('contextmenu', e => e.preventDefault()); ctl.addEventListener('change', demande); R.domElement.addEventListener('webglcontextrestored', demande);

  R.outputColorSpace = 'srgb-linear';
  const taille = (w, h) => { W = w; H = h; const d = w < 700 ? 1 : .5; R.setPixelRatio(d); R.setSize(w, h); U.uRes.value.set(w, h); cam.aspect = w / h; decaler(); demande(); };
  let touchee = false; for (const t of ['pointerdown', 'wheel']) el.addEventListener(t, () => { touchee = true; vuA = performance.now(); demande(); }, { passive: true, capture: true }); const obs = new ResizeObserver(([e]) => { const { width: w, height: h } = e.contentRect; if (w < 10 || h < 10) return; const gros = Math.abs(w - W) > 60; taille(w, h); if (!choisi && (gros || !touchee)) cadrer(null, 0); }); obs.observe(el);

  // Petites images des machines pour la palette.
  function vignettes() {
    const s = new T.Scene(), c = new T.PerspectiveCamera(24, 1, 1, 60); c.position.set(5, 6.2, 9); c.lookAt(0, .95, 0); R.setPixelRatio(1); R.setSize(132, 132, false); U.uRes.value.set(100, 100); const out = {};
    for (const t in M) { const m = machine(t); s.add(m); R.render(s, c); out[t] = R.domElement.toDataURL(); s.remove(m); } if (W > 1) taille(W, H); return out;
  }
  function image(titre) {   // toujours le circuit entier, quel que soit l'écran
    const vue = [W, H, ctl.target.clone(), cam.position.clone()]; taille(1600, 1000); cadrer(null, 0); cam.lookAt(ctl.target); cam.updateMatrixWorld();
    if (aTracer) retracer(); R.render(scene, cam); const d = R.getPixelRatio(), k = document.createElement('canvas'); k.width = W * d; k.height = H * d; const x = k.getContext('2d'); x.scale(d, d); x.imageSmoothingEnabled = false; x.fillStyle = '#' + U.uFond.value.getHexString('srgb-linear'); x.fillRect(0, 0, W, H); x.drawImage(R.domElement, 0, 0, W, H);
    x.fillStyle = '#f3e2d2'; x.textAlign = 'center'; x.font = '22px Pixelify'; for (const b of blocs.values()) { const [a, y] = proj(b.g.position.x, 0, b.g.position.z + 1.75); x.fillText(b.nom.firstChild.textContent, a, y + 22); } x.textAlign = 'left'; x.font = '36px Pixelify'; x.fillText(titre, 24, 46); taille(vue[0], vue[1]); ctl.target.copy(vue[2]); cam.position.copy(vue[3]); demande(); return new Promise(r => k.toBlob(r));
  }
  return { charger, ajouter: b => ajouter({ ...b }), retirer, renommer, lier: l => lier({ ...l }), delier, etats, eclater, choisir, cadrer: () => cadrer(), trajet, stop: () => trajetNo++, vignettes, image, demande,
    animer(v) { anime = v; ctl.enableDamping = v && !calme.matches; vuA = performance.now(); demande(); },
    bouger: (id, x, z) => { const b = blocs.get(id); if (b) { b.d.x = x; b.d.z = z; b.g.position.set(x, 0, z); liens.forEach(dessinerLien); demande(); } },
    edition: v => { edition = v; decaler(); blocs.forEach(b => b.port.visible = v); demande(); }, surEcran: (x, y) => { vise({ clientX: x, clientY: y }); const p = auSol(); return p && { x: cran(p.x), z: cran(p.z) }; }, centre: () => ({ x: cran(ctl.target.x), z: cran(ctl.target.z) }), mesures: () => ({ ...R.info.render, images: R.info.render.frame }) };
}
