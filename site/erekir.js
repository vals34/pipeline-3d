// Style « Erekir » : machines d'usine inspirées de la deuxième planète de Mindustry. Formes originales, aucun fichier du jeu.
import * as T from './vendor/three.js';
const box = (x, y, z) => new T.BoxGeometry(x, y, z), cyl = (a, b, h, n = 8) => new T.CylinderGeometry(a, b, h, n), cone = (r, h, n = 8) => new T.ConeGeometry(r, h, n), octa = r => new T.OctahedronGeometry(r),
  tore = (r, t, n = 8) => new T.TorusGeometry(r, t, 6, n), tour = (p, n = 8) => new T.LatheGeometry(p.map(q => new T.Vector2(...q)), n);
const ext = (pts, h) => { const s = new T.Shape(); pts.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }); g.translate(0, 0, -h / 2); return g; };
// plaque carrée aux coins coupés, posée à plat
const plaque = (l, h, c = .3, p = l) => { const x = l / 2, z = p / 2; return ext([[-x + c, -z], [x - c, -z], [x, -z + c], [x, z - c], [x - c, z], [-x + c, z], [-x, z - c], [-x, -z + c]], h).rotateX(-Math.PI / 2); };
const Q = Math.PI / 2, f = (g, c, p = [0, 0, 0], r = [0, 0, 0]) => ({ g, c, p, r }), P = (nom, txt, e, formes, vie) => ({ nom, txt, p: [0, .4, 0], e, formes, vie });
const coins = (d, fn) => [[-d, -d], [d, -d], [d, d], [-d, d]].flatMap(([x, z], i) => fn(x, z, i));
const engrenage = (n, R) => Array.from({ length: n * 4 }, (_, i) => { const a = (i + .5) * Math.PI / (n * 2), k = i % 4 < 2 ? R : R * .76; return [Math.sin(a) * k, Math.cos(a) * k]; });
export const drone = (c, x, y, z, k = 1) => [f(plaque(.62 * k, .2 * k, .18 * k, .8 * k), 'l', [x, y, z]), f(plaque(.4 * k, .16 * k, .1 * k), 'k', [x, y + .17 * k, z - .08 * k]), f(box(.2 * k, .08 * k, .1 * k), c + '*', [x, y + .13 * k, z + .32 * k]),
  ...[-1, 1].flatMap(s => [f(box(.2 * k, .16 * k, .5 * k), c, [x + s * .42 * k, y, z - .05 * k]), f(cyl(.09 * k, .05 * k, .1 * k), c + '*', [x + s * .42 * k, y - .13 * k, z - .05 * k])])];

/* ---- Mouvements ----
   Chaque pièce reçoit : o (ce qui bouge), c (son centre au repos), t (temps propre de la machine, qui accélère et ralentit avec l'inertie du moteur),
   dt, a (allure, de 0 à 1), k (choc d'une caisse qui vient d'arriver), m (ampleur, réduite en vue éclatée), jet (particules). */
const mod = (t, p) => ((t % p) + p) % p, borne = x => Math.max(0, Math.min(1, x)), doux = x => { x = borne(x); return x * x * (3 - 2 * x); };
/** Suite de poses [instant, valeur], reliées en douceur. */
const poses = (t, l) => { for (let i = 1; i < l.length; i++) if (t < l[i][0]) return l[i - 1][1] + (l[i][1] - l[i - 1][1]) * doux((t - l[i - 1][0]) / (l[i][0] - l[i - 1][0])); return l.at(-1)[1]; };
const ressort = x => x <= 0 ? 0 : 1 - Math.exp(-7 * x) * Math.cos(16 * x);   // arrivée avec un léger rebond
const axe = (o, c, a) => { const s = Math.sin(a), q = Math.cos(a); o.rotation.y = a; o.position.x = c.x * q + c.z * s; o.position.z = -c.x * s + c.z * q; };   // tourne autour du milieu de la machine
/** Vol stationnaire : l'engin se penche du côté où il se déplace. */
const vol = (o, c, t, g, m, r = .1) => { const x = Math.sin(t * 1.3 + g) * r, z = Math.cos(t * .97 + g * 2) * r * .8; o.position.set(c.x + x * m, c.y + Math.sin(t * 2.1 + g) * .045 * m, c.z + z * m); o.rotation.set(-z * 2 * m, Math.sin(t * .5 + g) * .25 * m, x * 2.2 * m); };
const alea = () => Math.random() * 2 - 1;

const parabole = ({ o, c, t, m }) => axe(o, c, poses(mod(t, 11), [[0, 0], [1.4, .75], [3.4, .75], [5.6, -.6], [7.6, -.6], [9, 0], [11, 0]]) * m);
const onde = ({ o, c, t, m }) => { const k = mod(t * .7, 1), v = 1 + (.35 + k * 1.15 - 1) * m; o.scale.setScalar(v * (1 - m * k ** 5)); o.position.set(c.x, c.y + k * .5 * m, c.z + k * .55 * m); };
const foreuse = ({ o, c, t, dt, a, m, jet }) => { const q = mod(t, 4.2), y = poses(q, [[0, 0], [1.5, -.3], [3.1, -.34], [3.5, .06], [4.2, 0]]), mord = q > 1.1 && q < 3.1; axe(o, c, t * 7); const v = mord ? .012 * m : 0; o.position.x += alea() * v; o.position.z += alea() * v; o.position.y = c.y + y * m; if (mord && Math.random() < 26 * a * dt) { const w = Math.random() * 6.3; jet('gravat', Math.sin(w) * .3, .45, Math.cos(w) * .3, Math.sin(w) * 1.5, 1.8 + Math.random() * 1.4, Math.cos(w) * 1.5); } };
const aiguilles = ({ o, c, t }) => axe(o, c, -(Math.floor(t) + ressort(mod(t, 1))) * Math.PI / 6);
const noyau = ({ o, c, t, k, m }) => { o.rotation.set(Math.sin(t * .7) * .18 * m, t * 1.1, 0); o.position.y = c.y + Math.sin(t * 1.6) * .06 * m; o.scale.setScalar(1 + (.025 * Math.sin(t * 3.2) + .1 * k) * m); };
const gyroscope = ({ o, t, m }) => o.rotation.set(Math.sin(t * .9) * .42 * m, t * .8, Math.cos(t * .7) * .42 * m);
const chef = ({ o, c, t, m }) => vol(o, c, t, 0, m, .09);
const pinces = ({ o, c, t, dt, a, m, jet }) => { const q = mod(t, 4.4), y = poses(q, [[0, 0], [.7, 0], [1.05, -.34], [1.7, -.34], [2.05, 0], [2.9, 0], [3.25, -.34], [3.9, -.34], [4.3, 0]]); axe(o, c, poses(q, [[0, -.32], [2, -.32], [2.8, .32], [4.1, .32], [4.4, -.32]]) * m); o.position.y = c.y + y * m; if (y < -.32 && Math.random() < 34 * a * dt) { const s = Math.random() < .5 ? -1 : 1; jet('etincelle', s * .5, .8, .3, alea() * 1.8, 1.4 + Math.random() * 1.6, alea() * 1.8); } };
const ouvrier = g => ({ o, c, t, dt, a, m, jet }) => { vol(o, c, t, g * 2.1, m, .1); const q = mod(t + g * 1.9, 5.4), y = poses(q, [[0, 0], [2.2, 0], [2.9, -.2], [4.4, -.2], [5.1, 0]]); o.position.y += y * m; if (y < -.18 && Math.random() < 28 * a * dt) jet('etincelle', c.x, c.y - .4, c.z + .3, alea() * 1.6, 1 + Math.random() * 1.6, alea() * 1.6); };
const niveau = ({ o, c, t, m }) => { const v = 1 - (1 - poses(mod(t, 9), [[0, .3], [3.4, 1], [7, 1], [8.6, .3], [9, .3]])) * m; o.scale.y = v; o.position.y = c.y - .475 * (1 - v); o.rotation.z = Math.sin(t * 2.4) * .025 * m; };
const bulles = ({ o, c, t, m }) => { const k = mod(t * .55, 1); o.position.set(c.x + Math.sin(t * 5) * .07 * m, c.y - (1 - k) * .95 * m, c.z + Math.cos(t * 4) * .05 * m); o.scale.setScalar(1 - m + m * Math.min(1, .35 + k) * (k > .93 ? (1 - k) * 14 : 1)); };
const soupape = ({ o, c, t, dt, k, m, jet }) => { const q = mod(t, 9), p = q > 7 && q < 8.6; o.position.y = c.y + (p ? .05 + Math.random() * .02 : .05 * k) * m; if (p && m > .5 && Math.random() < 14 * dt) jet('fumee', alea() * .5, 1.75, alea() * .5, alea() * .9, .5, alea() * .9); };
const hologramme = g => ({ o, c, t, m }) => { const q = mod(t - g, 7), s = q < .45 ? .04 + .96 * ressort(q / .45) : 1, f = Math.sin(t * 31) > .97 ? .03 : 0; o.scale.set(1 + f * m, 1 - (1 - s) * m, 1); o.position.set(c.x + f * m, c.y + Math.sin(t * 1.2) * .035 * m, c.z); };
const curseur = ({ o, c, t, m }) => { const q = mod(t, 7), clic = [1.5, 3.4, 5.4].some(x => q > x && q < x + .22); o.position.set(c.x + poses(q, [[.4, 0], [1.3, -.85], [2.2, -.85], [3.2, -.1], [4.2, -.1], [5.2, 0], [7, 0]]) * m, c.y + poses(q, [[.4, 0], [1.3, .15], [2.2, .15], [3.2, .4], [4.2, .4], [5.2, 0], [7, 0]]) * m, c.z - (clic ? .08 : 0) * m); o.scale.setScalar(clic ? 1 - .3 * m : 1); };
const scanner = ({ o, c, t, m }) => { o.position.x = c.x + poses(mod(t, 6), [[0, -.58], [.5, -.58], [2.7, .58], [3.4, .58], [5.6, -.58], [6, -.58]]) * m; };
const balise = ({ o, t, k, m }) => o.scale.setScalar(1 + (.05 * Math.sin(t * 2.4) + .08 * k) * m);
const pression = ({ o, c, t, m }) => { const q = mod(t, 5); o.position.y = c.y - (q < .12 ? q / .12 : 1 - ressort((q - .12) / .9)) * .13 * m; };
const coulee = ({ o, c, t, dt, a, k, m, jet }) => { o.rotation.set(Math.sin(t * 1.7) * .07 * m, 0, Math.cos(t * 1.4) * .07 * m); o.position.y = c.y + .06 * k * m; if (Math.random() < (6 * a + 18 * k) * dt) jet('braise', alea() * .5, .75, alea() * .5, alea() * .5, 1.3 + Math.random() * 1.4, alea() * .5); };
const rotor = ({ o, c, t, m }) => { o.rotation.y = t * 2.8; o.position.y = c.y + Math.sin(t * 11) * .008 * m; };
/* Lancement : vapeur, allumage, tremblement, montée qui accélère, puis une nouvelle fusée sort du sol. */
const CYCLE = 13, hauteur = q => q < 6 ? 0 : q < 8.6 ? 1.9 * (q - 6) ** 2 : q < 9.4 ? -3 : -3 * (1 - doux((q - 9.4) / 2.8));
const fusee = ({ o, c, t, m }) => { const q = mod(t, CYCLE), v = q > 4.6 && q < 6.4 ? .014 * m : 0; o.position.set(c.x + alea() * v, c.y + hauteur(q) * m, c.z + alea() * v); o.visible = m < .5 || q < 8.6 || q > 9.4; };
const flamme = ({ o, c, t, dt, m, jet }) => { const q = mod(t, CYCLE), f = poses(q, [[0, 0], [4.4, 0], [5.2, .7], [6, 1.5], [8.6, 1.9], [8.7, 0]]), y = hauteur(q) * m, s = 1 - m + m * f * (.8 + Math.random() * .4); o.visible = s > .02; o.scale.set(1, Math.max(.01, s), 1); o.position.y = c.y + y - (s - 1) * .25; if (m < .5) return; if (q < 4.4 && Math.random() < 3 * dt) jet('fumee', .4, 1.2, -.1, .9, .1, .2); if (f > .3 && y < 7) { if (Math.random() < 45 * dt) { const w = Math.random() * 6.3; jet('fumee', Math.sin(w) * .3, Math.max(.2, y), Math.cos(w) * .3, Math.sin(w) * 2.6, .2, Math.cos(w) * 2.6); } if (Math.random() < 30 * dt) jet('feu', alea() * .15, y + .3, alea() * .15, alea() * .4, -2, alea() * .4); } };
const tiroir = i => ({ o, c, t, k, m }) => { o.position.z = c.z + (poses(mod(t + i * 2.3, 7), [[0, 0], [.8, .34], [2, .34], [2.7, 0], [7, 0]]) + .05 * k) * m; };
const gyrophare = ({ o, c, t }) => axe(o, c, t * 2.4), eclat = ({ o, t, m }) => o.scale.setScalar(1 + .07 * Math.max(0, Math.sin(t * 2.4)) * m);
const feuille = ({ o, c, t, m }) => { o.position.y = c.y + Math.sin(t * 1.4) * .05 * m; o.rotation.y = Math.sin(t * .6) * .14 * m; };

export const SOCLE = c => ({ nom: 'Socle', txt: '', p: [0, 0, 0], e: [0, 0, 0], formes: [f(plaque(2.7, .3, .42), 'k', [0, .15, 0]), f(plaque(2.24, .12, .34), 's', [0, .34, 0]), ...coins(.86, (x, z) => [f(cyl(.1, .1, .1, 6), 'l', [x, .43, z])]),
  f(box(1.1, .1, .06), c + '*', [0, .17, 1.35]), f(box(.06, .1, 1.1), c + '*', [1.35, .17, 0])] });

export const E = {
  message: [
    P('Le relais', 'Une phrase suffit.', [0, .1, 0], [f(plaque(1.1, .3, .25), 'k', [0, .15, 0]), f(cyl(.14, .26, .8), 's', [0, .65, 0])]),
    P('La parabole', 'Rien n’est public.', [0, 1.1, 0], [f(tour([[0, 0], [.5, .08], [.95, .42], [.86, .46], [.45, .2], [0, .12]], 12), 'l', [0, 1.0, 0], [.75, 0, 0]), f(cyl(.03, .03, .7, 4), 'k', [0, 1.27, .26], [.75, 0, 0])], parabole),
    P('Le signal', 'Claude le reçoit aussitôt.', [0, 2.0, .7], [f(octa(.17), 'b*', [0, 1.56, .52]), f(tore(.34, .035), 'b*', [0, 1.72, .68], [.75 - Q, 0, 0])], onde)],
  issue: [
    P('Le châssis', 'Une seule issue à la fois.', [0, 1.5, 0], [...coins(.78, (x, z) => [f(box(.24, 1.0, .24), 'k', [x, .5, z]), f(box(.14, .06, .14), 'g*', [x, 1.03, z])]), ...[-1, 1].flatMap(s => [f(box(1.4, .2, .18), 's', [0, .88, s * .78]), f(box(.18, .2, 1.4), 's', [s * .78, .88, 0])])]),
    P('La foreuse', 'Elle extrait la demande : titre et description.', [0, 2.4, 0], [f(cyl(.36, .36, .4), 'l', [0, 1.05, 0]), f(cone(.34, .75, 6), 's', [0, .48, 0], [Math.PI, 0, 0]), ...[0, 1, 2].map(i => f(box(.12, .5, .5), 'g', [Math.sin(i * 2.094) * .38, 1.05, Math.cos(i * 2.094) * .38], [0, i * 2.094, 0]))], foreuse),
    P('Le minerai', 'Libre, en cours, bloqué ou fini.', [0, .1, 1.3], [f(octa(.2), 'g', [-.34, .14, .34]), f(octa(.26), 'g*', [.3, .16, .4]), f(octa(.16), 'g', [.05, .1, -.4])])],
  horaire: [
    P('Le cadran', 'Quand ça part.', [0, .2, 0], [f(cyl(.95, 1.02, .3, 12), 'k', [0, .15, 0]), f(tore(.8, .05, 12), 'y*', [0, .32, 0], [Q, 0, 0])]),
    P('Les aiguilles', 'Chaque jour, chaque semaine…', [0, 1.5, 0], [f(box(1.5, .1, .12), 'l', [0, .46, 0]), f(box(.12, .1, .8), 'r*', [0, .5, .3]), f(cyl(.14, .14, .3), 's', [0, .48, 0])], aiguilles)],
  claude: [
    P('Le blindage', 'Ce qu’il faut faire, et comment vérifier.', [0, .2, 0], [f(plaque(1.9, .42, .5), 's', [0, .21, 0]), f(plaque(1.2, .16, .32), 'k', [0, .5, 0]), ...coins(.7, (x, z) => [f(box(.4, .85, .4), 'k', [x, .42, z]), f(box(.24, .1, .24), 'o*', [x, .88, z])])]),
    P('Le noyau', 'Chercher, choisir, décider.', [0, 1.5, 0], [f(octa(.56), 'o*', [0, 1.25, 0])], noyau),
    P('L’anneau', 'Il relit aussi avant la fusion.', [0, 2.5, 0], [f(tore(.8, .06, 12), 'l', [0, 1.25, 0], [Q, 0, 0]), ...[0, 1, 2, 3].map(i => f(box(.22, .22, .22), 'o', [Math.sin(i * Q) * .8, 1.25, Math.cos(i * Q) * .8]))], gyroscope)],
  hermes: [
    P('Le fabricateur', 'Une branche à part : ton site n’est pas touché.', [0, .2, 0], [f(plaque(2.0, .3, .3), 'k', [0, .15, 0]), ...[-1, 1].flatMap(s => [f(box(.42, .8, 1.5), 's', [s * .78, .6, 0]), f(box(.44, .08, 1.1), 'v*', [s * .78, .98, 0])]), f(box(1.2, .7, .3), 'k', [0, .55, -.62]), f(box(.8, .08, .1), 'v*', [0, .6, -.45])]),
    P('Le chef', 'Il découpe la demande en tâches.', [0, 1.5, 0], [f(plaque(.7, .3, .2, .95), 'l', [0, .95, .05]), f(plaque(.44, .2, .12, .5), 'k', [0, 1.18, -.02]), f(box(.3, .1, .12), 'y*', [0, 1.14, .28]), ...[-1, 1].map(s => f(ext([[0, 0], [s * .62, -.3], [s * .78, .12], [s * .3, .34], [0, .3]], .12).rotateX(-Q), 'v', [s * .3, 1.0, .05]))], chef),
    P('Les pinces', 'Elles donnent une tâche à chaque sous-agent.', [0, 2.7, 0], [-1, 1].flatMap(s => [f(box(.14, .14, .9), 'l', [s * .5, 1.5, -.2]), f(box(.12, .4, .12), 's', [s * .5, 1.35, .26]), f(octa(.09), 'v*', [s * .5, 1.12, .26])]), pinces)],
  agents: [
    P('Il écrit', 'Le code de la correction.', [-.9, .5, .4], drone('t', -.6, .5, .45), ouvrier(0)),
    P('Il cherche', 'L’endroit du problème.', [0, 1.6, -.5], drone('b', 0, .95, -.5), ouvrier(1)),
    P('Il essaie', 'Que rien d’autre ne casse.', [.9, .5, .4], drone('y', .6, .6, .45), ouvrier(2))],
  tests: [
    P('La cuve', 'Un environnement neuf à chaque fois.', [0, .1, 0], [f(plaque(1.6, .3, .4), 'k', [0, .15, 0]), ...coins(.58, (x, z) => [f(box(.16, 1.5, .16), 's', [x, .95, z])]), f(cyl(.64, .64, 1.25), 'verre', [0, .95, 0])]),
    P('Le liquide', 'Le code à vérifier.', [0, .9, 0], [f(cyl(.52, .52, .95), 'g*', [0, .82, 0])], niveau),
    P('Les bulles', 'Une par test réussi.', [0, 1.7, 0], [f(octa(.12), 'y*', [-.1, 1.42, .1]), f(octa(.09), 'g', [.18, 1.5, -.06])], bulles),
    P('Le couvercle', 'Rouge : retour chez Hermes.', [0, 2.4, 0], [f(plaque(1.5, .22, .4), 's', [0, 1.75, 0]), f(cyl(.3, .36, .2), 'k', [0, 1.94, 0]), f(cyl(.18, .18, .08), 'g*', [0, 2.06, 0])], soupape)],
  essai: [
    P('Le projecteur', 'Six essais en même temps au plus.', [0, .1, 0], [f(plaque(1.7, .26, .4, 1.1), 'k', [0, .13, 0]), f(box(1.3, .1, .3), 'b*', [0, .3, 0]), ...[-1, 1].map(s => f(box(.2, .5, .5), 's', [s * .85, .35, 0]))]),
    P('L’hologramme', 'La version de la branche.', [0, .8, 0], [f(box(1.7, 1.15, .06), 'holo', [0, 1.1, 0])], hologramme(0)),
    P('La page', 'Ce que verront les visiteurs.', [0, .8, 1.2], [f(box(1.4, .13, .05), 'b*', [0, 1.5, .08]), f(box(.55, .5, .05), 'l', [-.42, 1.05, .08]), f(box(.7, .1, .05), 'l', [.34, 1.22, .08]), f(box(.7, .1, .05), 'l', [.34, 1.0, .08])], hologramme(.25)),
    P('Le curseur', 'Tu peux cliquer partout.', [.6, .9, 2.0], [f(octa(.14), 'y*', [.45, .9, .22])], curseur)],
  relecture: [
    P('Le changement', 'Chaque ligne ajoutée ou retirée.', [0, .1, 0], [f(plaque(1.7, .16, .25), 'k', [0, .08, 0]), ...[['g*', -.5, 1.1], ['r*', -.2, .8], ['g*', .1, 1.0], ['l', .4, .6]].map(([c, z, l]) => f(box(l, .06, .13), c, [-.65 + l / 2, .19, z]))]),
    P('Le portique', 'Un regard neuf, sans avoir écrit le code.', [0, 1.3, 0], [...[-1, 1].map(s => f(box(.2, 1.3, .3), 's', [s * .95, .65, 0])), f(box(2.1, .24, .36), 'l', [0, 1.38, 0])]),
    P('L’œil', 'Bugs, pertes de données, points sensibles.', [0, 2.2, .3], [f(cyl(.3, .36, .4), 'k', [0, 1.1, 0]), f(cyl(.2, .2, .1), 'o*', [0, .87, 0]), f(cone(.5, .75, 4), 'holo', [0, .52, 0])], scanner)],
  accord: [
    P('Le sas', 'Rien de sensible ne passe sans toi.', [0, .1, 0], [f(plaque(1.95, .4, .5), 'k', [0, .2, 0]), ...coins(.66, (x, z) => [f(box(.3, .12, .3), 'y', [x, .45, z], [0, Q / 2, 0])])]),
    P('L’anneau', 'La raison est affichée dans « À toi ».', [0, 1.0, 0], [f(tore(.72, .1, 8), 'y*', [0, .5, 0], [Q, 0, Math.PI / 8])], balise),
    P('Le bouton', 'Toi seul appuies.', [0, 1.9, 0], [f(cyl(.58, .62, .3), 's', [0, .55, 0]), f(cyl(.44, .5, .26), 'r*', [0, .8, 0])], pression)],
  fusion: [
    P('Le creuset', 'La version principale, celle qui sera publiée.', [0, .1, 0], [f(tour([[0, 0], [.7, 0], [.92, .75], [.74, .75], [.6, .3], [0, .3]]), 'k', [0, 0, 0]), ...[-1, 1].map(s => f(box(.5, .34, .4), s < 0 ? 'v' : 'g', [s * 1.0, .4, 0]))]),
    P('La coulée', 'Ta nouveauté fond avec le reste.', [0, 1.1, 0], [f(cyl(.72, .64, .2), 'o*', [0, .6, 0])], coulee),
    P('Le rotor', 'S’il coince, une annulation est prête.', [0, 2.1, 0], [f(ext(engrenage(8, .62), .18).rotateX(-Q), 'l', [0, 1.15, 0]), f(cyl(.16, .16, .7), 'k', [0, 1.05, 0]), f(cyl(.2, .2, .08), 'v*', [0, 1.42, 0])], rotor)],
  enligne: [
    P('La rampe', 'La nouvelle version démarre à côté de l’ancienne.', [0, 0, 0], [f(plaque(1.7, .2, .45), 'k', [0, .1, 0]), ...[-1, 1].flatMap(s => [f(box(.26, 1.5, .34), 's', [s * .82, .85, -.1]), f(box(.12, .1, .36), 'r*', [s * .82, 1.64, -.1])])]),
    P('La flamme', 'Vérifié toutes les 2 à 3 minutes.', [0, .7, 0], [f(cone(.26, .5, 6), 'o*', [0, .42, 0], [Math.PI, 0, 0])], flamme),
    P('Le missile', 'Ton application.', [0, 1.6, 0], [f(cyl(.38, .3, 1.15), 'l', [0, 1.25, 0]), f(cyl(.4, .4, .14), 'k', [0, 1.3, 0]), ...[0, 1, 2, 3].map(i => f(box(.1, .5, .34), 'r', [Math.sin(i * Q + Q / 2) * .44, .85, Math.cos(i * Q + Q / 2) * .44], [0, i * Q + Q / 2, 0]))], fusee),
    P('La coiffe', 'Tout le monde y accède.', [0, 2.6, 0], [f(cone(.38, .6), 'r', [0, 2.14, 0]), f(octa(.1), 'y*', [0, 2.5, 0])], fusee)],
  donnees: [0, 1, 2].map(i => P(['Archives', 'Copies', 'Données du jour'][i], ['Ce qu’on garde.', 'De quoi revenir en arrière.', 'Ce qui change.'][i], [0, i, 0], [f(plaque(1.75 - i * .16, .4, .4), i % 2 ? 's' : 'k', [0, .22 + i * .48, 0]), f(box(.7, .1, .06), 't*', [0, .22 + i * .48, .88 - i * .08]), f(box(.06, .1, .7), 't*', [.88 - i * .08, .22 + i * .48, 0])], tiroir(i)))
  , cloche: [
    P('Le mât', 'Ce qui déclenche.', [0, 0, 0], [f(plaque(1.3, .24, .3), 'k', [0, .12, 0]), f(cyl(.2, .34, .7), 's', [0, .55, 0])]),
    P('La lampe', 'Le message envoyé.', [0, 1.0, 0], [f(cyl(.34, .34, .5), 'y*', [0, 1.15, 0]), f(cyl(.46, .46, .1), 'k', [0, 1.45, 0])], eclat),
    P('Le faisceau', 'Le canal est à préciser dans la note.', [0, 1.9, 0], [f(cone(.42, 1.5, 6), 'holo', [0, 1.15, .85], [-Q, 0, 0]), f(box(.5, .36, .1), 'l', [0, 1.15, -.36])], gyrophare)],
  note: [
    P('La balise', 'Écris ce que tu veux.', [0, .1, 0], [f(plaque(1.2, .22, .3), 'k', [0, .11, 0]), f(cyl(.16, .24, .3), 's', [0, .36, 0]), f(cyl(.12, .12, .08), 'y*', [0, .54, 0])]),
    P('La plaque', 'Déplace-la où tu veux.', [0, 1.1, 0], [f(box(1.3, .9, .05), 'holo', [0, 1.15, 0]), f(box(.9, .08, .05), 'y*', [0, 1.35, .05]), f(box(.6, .08, .05), 'y*', [-.15, 1.12, .05])], feuille)],
};
