// Le décor du style « Erekir » : roche, cheminées de vapeur, cristaux, conduits où circulent des caisses.
import * as T from './vendor/three.js';
const V3 = (x, y, z) => new T.Vector3(x, y, z), VERT = 'varying vec3 w;varying vec2 vU;void main(){vU=uv;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const BRUIT = 'float h2(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}';

/** Chemin en angle droit, comme les conduits du jeu. Même interface que les courbes de three.js. */
class Chemin {
  constructor(pts) { this.pts = pts.filter((p, i) => !i || p.distanceTo(pts[i - 1]) > .02); this.l = [0]; for (let i = 1; i < this.pts.length; i++) this.l.push(this.l[i - 1] + this.pts[i].distanceTo(this.pts[i - 1])); this.L = this.l.at(-1) || 1e-3; }
  getPoint(t, o = V3()) { const d = t * this.L; let i = 1; while (i < this.pts.length - 1 && this.l[i] < d) i++; return this.pts.length < 2 ? o.copy(this.pts[0]) : o.lerpVectors(this.pts[i - 1], this.pts[i], Math.min(1, (d - this.l[i - 1]) / (this.l[i] - this.l[i - 1]))); }
}
const LARGE = .42, BORD = 1.38;
function trace(a, b, autres, pris) {
  const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, y = .07, C = (...l) => l.map(([x, z]) => V3(x, y, z)), A = [a.x, a.z], B = [b.x, b.z];
  const essais = Math.abs(a.z - b.z) < .1 || Math.abs(a.x - b.x) < .1 ? [C(A, B)] : [C(A, [b.x, a.z], B), C(A, [a.x, b.z], B), C(A, [mx, a.z], [mx, b.z], B), C(A, [a.x, mz], [b.x, mz], B)];
  let mieux = null, score = 1e9;
  for (const pts of essais) {
    // on part du bord des socles, pas de leur centre
    for (const [i, j] of [[0, 1], [pts.length - 1, pts.length - 2]]) { const d = pts[j].clone().sub(pts[i]), L = d.length(); if (L > 0) pts[i].addScaledVector(d.divideScalar(L), Math.min(BORD, L)); }
    const c = new Chemin(pts); let s = c.pts.length * .3 + (c.L < .5 ? 50 : 0); const n = Math.ceil(c.L * 2);
    for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n); if (autres.some(o => Math.abs(o.x - p.x) < 1.75 && Math.abs(o.z - p.z) < 1.75)) s += 10; if (i && i < n && pris.some(q => Math.abs(q.x - p.x) < .7 && Math.abs(q.z - p.z) < .7)) s += 1; }
    if (s < score) { score = s; mieux = c; }
  }
  return mieux;
}
function ruban(c) {   // rectangles posés bout à bout, sans recouvrement dans les angles
  const pos = [], uv = [], p = c.pts;
  for (let i = 0; i < p.length - 1; i++) {
    const d = p[i + 1].clone().sub(p[i]).normalize(), n = V3(-d.z, 0, d.x).multiplyScalar(LARGE), a = p[i].clone(), b = p[i + 1].clone(); let u = c.l[i], v = c.l[i + 1];
    if (i) { a.addScaledVector(d, LARGE); u += LARGE; } if (i < p.length - 2) { b.addScaledVector(d, LARGE); v += LARGE; }
    const q = [a.clone().sub(n), a.clone().add(n), b.clone().add(n), b.clone().sub(n)], t = [[u, -1], [u, 1], [v, 1], [v, -1]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k].toArray()); uv.push(...t[k]); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); return g;
}

export function creerMonde(U, peindre, contour) {
  const g = new T.Group(), obj = new T.Object3D();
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
  const caisses = new T.InstancedMesh(new T.BoxGeometry(.34, .34, .34), peindre('y*'), 240), bord = new T.InstancedMesh(new T.BoxGeometry(.46, .3, .46), peindre('k'), 240); for (const m of [caisses, bord]) { m.frustumCulled = false; m.count = 0; g.add(m); }

  return {
    g, trace,
    ranger(blocs, conduits) { for (const d of decor) d.visible = !blocs.some(b => Math.abs(b.x - d.position.x) < 3 && Math.abs(b.z - d.position.z) < 3) && !conduits.some(c => { const n = Math.ceil(c.L); for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n); if (Math.hypot(p.x - d.position.x, p.z - d.position.z) < 1.7) return true; } return false; }); },
    conduit: () => new T.Mesh(new T.BufferGeometry(), new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...U, uV: { value: 0 } }, vertexShader: VERT, fragmentShader: `uniform float uT,uV;varying vec2 vU;varying vec3 w;
    void main(){vec2 p=floor(vU*vec2(9.,5.))/vec2(9.,5.)+.05;float a=abs(vU.y);vec3 c=vec3(.2,.19,.23);if(a>.74)c=vec3(.42,.41,.47);if(a>.93)c=vec3(.09,.08,.1);
    float t=fract(p.x*.9+abs(p.y)*.55-uT*(.35+uV*.9));if(a<.62&&t<.3)c=mix(vec3(.36,.34,.4),vec3(1.,.55,.2),uV);if(a>.74&&a<.93&&fract(vU.x*.5)<.08)c*=.6;gl_FragColor=vec4(c,1.);}` })),
    poser(l) { l.duct.geometry.dispose(); l.duct.geometry = ruban(l.c); },
    maj(t, liens) {
      let n = 0; cheminees.forEach((c, i) => { for (let j = 0; j < N; j++) { const k = (t * .22 + j / N + i * .37) % 1; obj.position.set(c.position.x + Math.sin(j * 5 + t * .4) * .3 * k + k * .9, .5 + k * 3.4, c.position.z + Math.cos(j * 3 + i) * .3 * k); obj.rotation.set(0, j + t * .3, 0); obj.scale.setScalar(c.visible ? (.35 + k * .9) * Math.min(1, (1 - k) * 2.5) : 0); obj.updateMatrix(); nuage.setMatrixAt(n++, obj.matrix); } }); nuage.instanceMatrix.needsUpdate = true;
      n = 0; for (const l of liens) { if (!l.duct || !l.c) continue; const q = Math.max(1, Math.floor(l.c.L / (l.vif ? 1.3 : 3))), v = (l.vif ? 1.7 : .55) / l.c.L; for (let j = 0; j < q && n < 240; j++) { l.c.getPoint((t * v + j / q) % 1, obj.position); obj.position.y = .3; obj.rotation.set(0, 0, 0); obj.scale.setScalar(1); obj.updateMatrix(); caisses.setMatrixAt(n, obj.matrix); obj.position.y = .22; obj.updateMatrix(); bord.setMatrixAt(n++, obj.matrix); } }
      caisses.count = bord.count = n; caisses.instanceMatrix.needsUpdate = bord.instanceMatrix.needsUpdate = true;
    },
  };
}
