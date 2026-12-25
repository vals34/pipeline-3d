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
const drone = (c, x, y, z, k = 1) => [f(plaque(.62 * k, .2 * k, .18 * k, .8 * k), 'l', [x, y, z]), f(plaque(.4 * k, .16 * k, .1 * k), 'k', [x, y + .17 * k, z - .08 * k]), f(box(.2 * k, .08 * k, .1 * k), c + '*', [x, y + .13 * k, z + .32 * k]),
  ...[-1, 1].flatMap(s => [f(box(.2 * k, .16 * k, .5 * k), c, [x + s * .42 * k, y, z - .05 * k]), f(cyl(.09 * k, .05 * k, .1 * k), c + '*', [x + s * .42 * k, y - .13 * k, z - .05 * k])])];

export const SOCLE = c => ({ nom: 'Socle', txt: '', p: [0, 0, 0], e: [0, 0, 0], formes: [f(plaque(2.7, .3, .42), 'k', [0, .15, 0]), f(plaque(2.24, .12, .34), 's', [0, .34, 0]), ...coins(.86, (x, z) => [f(cyl(.1, .1, .1, 6), 'l', [x, .43, z])]),
  f(box(1.1, .1, .06), c + '*', [0, .17, 1.35]), f(box(.06, .1, 1.1), c + '*', [1.35, .17, 0])] });

export const E = {
  message: [
    P('Le relais', 'Une phrase suffit.', [0, .1, 0], [f(plaque(1.1, .3, .25), 'k', [0, .15, 0]), f(cyl(.14, .26, .8), 's', [0, .65, 0])]),
    P('La parabole', 'Rien n’est public.', [0, 1.1, 0], [f(tour([[0, 0], [.5, .08], [.95, .42], [.86, .46], [.45, .2], [0, .12]], 12), 'l', [0, 1.0, 0], [.75, 0, 0]), f(cyl(.03, .03, .7, 4), 'k', [0, 1.27, .26], [.75, 0, 0])], 'balance'),
    P('Le signal', 'Claude le reçoit aussitôt.', [0, 2.0, .7], [f(octa(.17), 'b*', [0, 1.56, .52]), f(tore(.34, .035), 'b*', [0, 1.72, .68], [.75 - Q, 0, 0])], 'pulse')],
  issue: [
    P('Le châssis', 'Une seule issue à la fois.', [0, 1.5, 0], [...coins(.78, (x, z) => [f(box(.24, 1.0, .24), 'k', [x, .5, z]), f(box(.14, .06, .14), 'g*', [x, 1.03, z])]), ...[-1, 1].flatMap(s => [f(box(1.4, .2, .18), 's', [0, .88, s * .78]), f(box(.18, .2, 1.4), 's', [s * .78, .88, 0])])]),
    P('La foreuse', 'Elle extrait la demande : titre et description.', [0, 2.4, 0], [f(cyl(.36, .36, .4), 'l', [0, 1.05, 0]), f(cone(.34, .75, 6), 's', [0, .48, 0], [Math.PI, 0, 0]), ...[0, 1, 2].map(i => f(box(.12, .5, .5), 'g', [Math.sin(i * 2.094) * .38, 1.05, Math.cos(i * 2.094) * .38], [0, i * 2.094, 0]))], 'toupie'),
    P('Le minerai', 'Libre, en cours, bloqué ou fini.', [0, .1, 1.3], [f(octa(.2), 'g', [-.34, .14, .34]), f(octa(.26), 'g*', [.3, .16, .4]), f(octa(.16), 'g', [.05, .1, -.4])])],
  horaire: [
    P('Le cadran', 'Quand ça part.', [0, .2, 0], [f(cyl(.95, 1.02, .3, 12), 'k', [0, .15, 0]), f(tore(.8, .05, 12), 'y*', [0, .32, 0], [Q, 0, 0])]),
    P('Les aiguilles', 'Chaque jour, chaque semaine…', [0, 1.5, 0], [f(box(1.5, .1, .12), 'l', [0, .46, 0]), f(box(.12, .1, .8), 'r*', [0, .5, .3]), f(cyl(.14, .14, .3), 's', [0, .48, 0])], 'toupie')],
  claude: [
    P('Le blindage', 'Ce qu’il faut faire, et comment vérifier.', [0, .2, 0], [f(plaque(1.9, .42, .5), 's', [0, .21, 0]), f(plaque(1.2, .16, .32), 'k', [0, .5, 0]), ...coins(.7, (x, z) => [f(box(.4, .85, .4), 'k', [x, .42, z]), f(box(.24, .1, .24), 'o*', [x, .88, z])])]),
    P('Le noyau', 'Chercher, choisir, décider.', [0, 1.5, 0], [f(octa(.56), 'o*', [0, 1.25, 0])], 'toupie'),
    P('L’anneau', 'Il relit aussi avant la fusion.', [0, 2.5, 0], [f(tore(.8, .06, 12), 'l', [0, 1.25, 0], [Q, 0, 0]), ...[0, 1, 2, 3].map(i => f(box(.22, .22, .22), 'o', [Math.sin(i * Q) * .8, 1.25, Math.cos(i * Q) * .8]))], 'toupie')],
  hermes: [
    P('Le fabricateur', 'Une branche à part : ton site n’est pas touché.', [0, .2, 0], [f(plaque(2.0, .3, .3), 'k', [0, .15, 0]), ...[-1, 1].flatMap(s => [f(box(.42, .8, 1.5), 's', [s * .78, .6, 0]), f(box(.44, .08, 1.1), 'v*', [s * .78, .98, 0])]), f(box(1.2, .7, .3), 'k', [0, .55, -.62]), f(box(.8, .08, .1), 'v*', [0, .6, -.45])]),
    P('Le chef', 'Il découpe la demande en tâches.', [0, 1.5, 0], [f(plaque(.7, .3, .2, .95), 'l', [0, .95, .05]), f(plaque(.44, .2, .12, .5), 'k', [0, 1.18, -.02]), f(box(.3, .1, .12), 'y*', [0, 1.14, .28]), ...[-1, 1].map(s => f(ext([[0, 0], [s * .62, -.3], [s * .78, .12], [s * .3, .34], [0, .3]], .12).rotateX(-Q), 'v', [s * .3, 1.0, .05]))], 'flotte'),
    P('Les pinces', 'Elles donnent une tâche à chaque sous-agent.', [0, 2.7, 0], [-1, 1].flatMap(s => [f(box(.14, .14, .9), 'l', [s * .5, 1.5, -.2]), f(box(.12, .4, .12), 's', [s * .5, 1.35, .26]), f(octa(.09), 'v*', [s * .5, 1.12, .26])]), 'balance')],
  agents: [
    P('Il écrit', 'Le code de la correction.', [-.9, .5, .4], drone('t', -.6, .5, .45), 'flotte'),
    P('Il cherche', 'L’endroit du problème.', [0, 1.6, -.5], drone('b', 0, .95, -.5), 'flotte'),
    P('Il essaie', 'Que rien d’autre ne casse.', [.9, .5, .4], drone('y', .6, .6, .45), 'flotte')],
  tests: [
    P('La cuve', 'Un environnement neuf à chaque fois.', [0, .1, 0], [f(plaque(1.6, .3, .4), 'k', [0, .15, 0]), ...coins(.58, (x, z) => [f(box(.16, 1.5, .16), 's', [x, .95, z])])]),
    P('Le liquide', 'Le code à vérifier.', [0, .9, 0], [f(cyl(.52, .52, .95), 'g*', [0, .82, 0]), f(cyl(.64, .64, 1.25), 'verre', [0, .95, 0])], 'souffle'),
    P('Les bulles', 'Une par test réussi.', [0, 1.7, 0], [f(octa(.12), 'y*', [-.1, 1.42, .1]), f(octa(.09), 'g', [.18, 1.5, -.06])], 'flotte'),
    P('Le couvercle', 'Rouge : retour chez Hermes.', [0, 2.4, 0], [f(plaque(1.5, .22, .4), 's', [0, 1.75, 0]), f(cyl(.3, .36, .2), 'k', [0, 1.94, 0]), f(cyl(.18, .18, .08), 'g*', [0, 2.06, 0])])],
  essai: [
    P('Le projecteur', 'Six essais en même temps au plus.', [0, .1, 0], [f(plaque(1.7, .26, .4, 1.1), 'k', [0, .13, 0]), f(box(1.3, .1, .3), 'b*', [0, .3, 0]), ...[-1, 1].map(s => f(box(.2, .5, .5), 's', [s * .85, .35, 0]))]),
    P('L’hologramme', 'La version de la branche.', [0, .8, 0], [f(box(1.7, 1.15, .06), 'holo', [0, 1.1, 0])], 'flotte'),
    P('La page', 'Ce que verront les visiteurs.', [0, .8, 1.2], [f(box(1.4, .13, .05), 'b*', [0, 1.5, .08]), f(box(.55, .5, .05), 'l', [-.42, 1.05, .08]), f(box(.7, .1, .05), 'l', [.34, 1.22, .08]), f(box(.7, .1, .05), 'l', [.34, 1.0, .08])], 'flotte'),
    P('Le curseur', 'Tu peux cliquer partout.', [.6, .9, 2.0], [f(octa(.14), 'y*', [.45, .9, .22])], 'pulse')],
  relecture: [
    P('Le changement', 'Chaque ligne ajoutée ou retirée.', [0, .1, 0], [f(plaque(1.7, .16, .25), 'k', [0, .08, 0]), ...[['g*', -.5, 1.1], ['r*', -.2, .8], ['g*', .1, 1.0], ['l', .4, .6]].map(([c, z, l]) => f(box(l, .06, .13), c, [-.65 + l / 2, .19, z]))]),
    P('Le portique', 'Un regard neuf, sans avoir écrit le code.', [0, 1.3, 0], [...[-1, 1].map(s => f(box(.2, 1.3, .3), 's', [s * .95, .65, 0])), f(box(2.1, .24, .36), 'l', [0, 1.38, 0])]),
    P('L’œil', 'Bugs, pertes de données, points sensibles.', [0, 2.2, .3], [f(cyl(.3, .36, .4), 'k', [0, 1.1, 0]), f(cyl(.2, .2, .1), 'o*', [0, .87, 0]), f(cone(.5, .75, 4), 'holo', [0, .52, 0])], 'glisse')],
  accord: [
    P('Le sas', 'Rien de sensible ne passe sans toi.', [0, .1, 0], [f(plaque(1.95, .4, .5), 'k', [0, .2, 0]), ...coins(.66, (x, z) => [f(box(.3, .12, .3), 'y', [x, .45, z], [0, Q / 2, 0])])]),
    P('L’anneau', 'La raison est affichée dans « À toi ».', [0, 1.0, 0], [f(tore(.72, .1, 8), 'y*', [0, .5, 0], [Q, 0, Math.PI / 8])], 'pulse'),
    P('Le bouton', 'Toi seul appuies.', [0, 1.9, 0], [f(cyl(.58, .62, .3), 's', [0, .55, 0]), f(cyl(.44, .5, .26), 'r*', [0, .8, 0])], 'flotte')],
  fusion: [
    P('Le creuset', 'La version principale, celle qui sera publiée.', [0, .1, 0], [f(tour([[0, 0], [.7, 0], [.92, .75], [.74, .75], [.6, .3], [0, .3]]), 'k', [0, 0, 0]), ...[-1, 1].map(s => f(box(.5, .34, .4), s < 0 ? 'v' : 'g', [s * 1.0, .4, 0]))]),
    P('La coulée', 'Ta nouveauté fond avec le reste.', [0, 1.1, 0], [f(cyl(.72, .64, .2), 'o*', [0, .6, 0])], 'pulse'),
    P('Le rotor', 'S’il coince, une annulation est prête.', [0, 2.1, 0], [f(ext(engrenage(8, .62), .18).rotateX(-Q), 'l', [0, 1.15, 0]), f(cyl(.16, .16, .7), 'k', [0, 1.05, 0]), f(cyl(.2, .2, .08), 'v*', [0, 1.42, 0])], 'toupie')],
  enligne: [
    P('La rampe', 'La nouvelle version démarre à côté de l’ancienne.', [0, 0, 0], [f(plaque(1.7, .2, .45), 'k', [0, .1, 0]), ...[-1, 1].flatMap(s => [f(box(.26, 1.5, .34), 's', [s * .82, .85, -.1]), f(box(.12, .1, .36), 'r*', [s * .82, 1.64, -.1])])]),
    P('La flamme', 'Vérifié toutes les 2 à 3 minutes.', [0, .7, 0], [f(cone(.26, .5, 6), 'o*', [0, .42, 0], [Math.PI, 0, 0])], 'souffle'),
    P('Le missile', 'Ton application.', [0, 1.6, 0], [f(cyl(.38, .3, 1.15), 'l', [0, 1.25, 0]), f(cyl(.4, .4, .14), 'k', [0, 1.3, 0]), ...[0, 1, 2, 3].map(i => f(box(.1, .5, .34), 'r', [Math.sin(i * Q + Q / 2) * .44, .85, Math.cos(i * Q + Q / 2) * .44], [0, i * Q + Q / 2, 0]))], 'flotte'),
    P('La coiffe', 'Tout le monde y accède.', [0, 2.6, 0], [f(cone(.38, .6), 'r', [0, 2.14, 0]), f(octa(.1), 'y*', [0, 2.5, 0])], 'flotte')],
  donnees: [0, 1, 2].map(i => P(['Archives', 'Copies', 'Données du jour'][i], ['Ce qu’on garde.', 'De quoi revenir en arrière.', 'Ce qui change.'][i], [0, i, 0], [f(plaque(1.75 - i * .16, .4, .4), i % 2 ? 's' : 'k', [0, .22 + i * .48, 0]), f(box(.7, .1, .06), 't*', [0, .22 + i * .48, .88 - i * .08]), f(box(.06, .1, .7), 't*', [.88 - i * .08, .22 + i * .48, 0])], i === 2 ? 'flotte' : ''))
  , cloche: [
    P('Le mât', 'Ce qui déclenche.', [0, 0, 0], [f(plaque(1.3, .24, .3), 'k', [0, .12, 0]), f(cyl(.2, .34, .7), 's', [0, .55, 0])]),
    P('La lampe', 'Le message envoyé.', [0, 1.0, 0], [f(cyl(.34, .34, .5), 'y*', [0, 1.15, 0]), f(cyl(.46, .46, .1), 'k', [0, 1.45, 0])], 'pulse'),
    P('Le faisceau', 'Le canal est à préciser dans la note.', [0, 1.9, 0], [f(cone(.42, 1.5, 6), 'holo', [0, 1.15, .85], [-Q, 0, 0]), f(box(.5, .36, .1), 'l', [0, 1.15, -.36])], 'toupie')],
  note: [
    P('La balise', 'Écris ce que tu veux.', [0, .1, 0], [f(plaque(1.2, .22, .3), 'k', [0, .11, 0]), f(cyl(.16, .24, .3), 's', [0, .36, 0]), f(cyl(.12, .12, .08), 'y*', [0, .54, 0])]),
    P('La plaque', 'Déplace-la où tu veux.', [0, 1.1, 0], [f(box(1.3, .9, .05), 'holo', [0, 1.15, 0]), f(box(.9, .08, .05), 'y*', [0, 1.35, .05]), f(box(.6, .08, .05), 'y*', [-.15, 1.12, .05])], 'flotte')],
};
