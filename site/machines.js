// Chaque bloc est une petite machine : des pièces, leur place, leur écart en vue éclatée (e) et ce qu'elles veulent dire.
import * as T from './vendor/three.js';
const box = (x, y, z) => new T.BoxGeometry(x, y, z), cyl = (a, b, h, n = 24) => new T.CylinderGeometry(a, b, h, n), sph = r => new T.SphereGeometry(r, 20, 14),
  cone = (r, h, n = 24) => new T.ConeGeometry(r, h, n), tore = (r, t, a) => new T.TorusGeometry(r, t, 10, 32, a), tour = p => new T.LatheGeometry(p.map(q => new T.Vector2(...q)), 28);
const ext = (pts, h) => { const s = new T.Shape(); pts.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }); g.translate(0, 0, -h / 2); return g; };
const etoile = (n, R, r) => Array.from({ length: n * 2 }, (_, i) => { const a = i * Math.PI / n, k = i % 2 ? r : R; return [Math.sin(a) * k, Math.cos(a) * k]; });
const engrenage = (n, R) => Array.from({ length: n * 4 }, (_, i) => { const a = (i + .5) * Math.PI / (n * 2), k = i % 4 < 2 ? R : R * .78; return [Math.sin(a) * k, Math.cos(a) * k]; });
const Q = Math.PI / 2, f = (g, c, p = [0, 0, 0], r = [0, 0, 0]) => ({ g, c, p, r });
const robot = (c, k = 1) => [f(box(.7 * k, .6 * k, .5 * k), c, [0, .3 * k, 0]), f(box(.56 * k, .42 * k, .46 * k), 'w', [0, .86 * k, 0]), f(sph(.055 * k), 'k', [-.13 * k, .88 * k, .25 * k]), f(sph(.055 * k), 'k', [.13 * k, .88 * k, .25 * k]), f(cyl(.02 * k, .02 * k, .22 * k, 6), 'k', [0, 1.18 * k, 0]), f(sph(.07 * k), 'r', [0, 1.32 * k, 0])];
const P = (nom, txt, y, e, formes, x = {}) => ({ nom, txt, p: [0, y, 0], e, formes, ...x });
export const SOCLE = c => P('Socle', '', 0, [0, 0, 0], [f(box(2.6, .26, 2.6), c, [0, .13, 0]), f(box(2.1, .1, 2.1), 'w', [0, .31, 0])]);
export const M = {
  message: { nom: 'Message', c: 'b', aide: 'Tu écris à Claude. C’est un des deux départs du circuit.', pieces: [
    P('Ta demande', 'Une phrase suffit.', .36, [0, .5, 0], [f(box(1.9, 1.2, .16), 'w', [0, .66, 0], [-.18, 0, 0]), ...[.28, 0, -.26].map((y, i) => f(box(1.3 - i * .3, .06, .04), 'b', [-.1 - i * .12, .62 + y, .12 - y * .18], [-.18, 0, 0]))]),
    P('Le rabat', 'Rien n’est public.', .36, [0, 1.9, .4], [f(ext([[-.95, 0], [.95, 0], [0, -.75]], .06), 'b', [0, 1.26, .12], [-.18, 0, 0])]),
    P('L’alerte', 'Claude le reçoit aussitôt.', .36, [1.3, 1.6, 0], [f(sph(.2), 'r', [.95, 1.35, .1])], { vie: 'saute' })] },
  issue: { nom: 'Issue GitHub', c: 'g', aide: 'Une issue ouverte par le propriétaire des dépôts : la boucle la prend seule, en 5 minutes environ.', pieces: [
    P('Le tableau', 'Une seule issue à la fois.', .36, [0, .3, 0], [f(box(1.8, 1.4, .12), 'w', [0, .95, 0]), f(box(.1, .5, .1), 'k', [-.6, .25, 0]), f(box(.1, .5, .1), 'k', [.6, .25, 0])]),
    P('Les lignes', 'Titre et description.', .36, [0, .5, 1.3], [.35, 0, -.35].map((y, i) => f(box(1.0 - i * .15, .09, .05), 'g', [.18 - i * .07, .95 + y, .09]))),
    P('L’état', 'Libre, en cours, bloquée ou finie.', .36, [-.2, 1.6, 1.0], [f(tore(.17, .05), 'g', [-.6, 1.3, .12]), f(sph(.07), 'g', [-.6, 1.3, .12])], { vie: 'saute' })] },
  horaire: { nom: 'Horaire', c: 'y', aide: 'Un départ à heure fixe. À proposer à Claude : c’est lui qui le met en place.', pieces: [
    P('Le cadran', 'Quand ça part.', .36, [0, .4, 0], [f(cyl(.85, .85, .24, 32), 'w', [0, .98, 0], [Q, 0, 0]), f(tore(.85, .07), 'y', [0, .98, .1])]),
    P('Les aiguilles', 'Chaque jour, chaque semaine…', .36, [0, .4, 1.4], [f(box(.07, .55, .05), 'k', [0, 1.22, .18]), f(box(.4, .07, .05), 'r', [.18, .98, .18])], { vie: 'balance' })] },
  claude: { nom: 'Claude', c: 'o', aide: 'Claude réfléchit, écrit le brief et contrôle. L’exécution part chez Hermes.', pieces: [
    P('Le brief', 'Ce qu’il faut faire, et comment vérifier.', .36, [0, .3, .3], [f(box(.85, .1, 1.2), 'w', [-.44, .12, 0], [0, 0, .12]), f(box(.85, .1, 1.2), 'w', [.44, .12, 0], [0, 0, -.12]), f(box(.06, .16, 1.24), 'o', [0, .08, 0])]),
    P('La réflexion', 'Chercher, choisir, décider.', .36, [0, 1.7, 0], [f(ext(etoile(8, .62, .24), .2), 'o', [0, 1.15, 0])], { vie: 'tourne' }),
    P('Le crayon', 'Il relit aussi avant la fusion.', .36, [1.3, 1.2, 0], [f(cyl(.08, .08, .8, 6), 'y', [.85, .75, .3], [0, 0, -.35]), f(cone(.08, .2, 6), 'k', [.68, .28, .3], [Math.PI, 0, -.35])])] },
  hermes: { nom: 'Hermes', c: 'v', aide: 'Le chef d’orchestre : il découpe le travail, le distribue et vérifie.', pieces: [
    P('Le corps', 'Une branche à part : ton site n’est pas touché.', .36, [0, .2, 0], [f(box(1.0, .8, .7), 'v', [0, .42, 0]), f(box(.6, .3, .04), 'w', [0, .5, .37]), f(cyl(.1, .1, .5, 10), 'w', [-.62, .5, 0], [0, 0, .5]), f(cyl(.1, .1, .5, 10), 'w', [.62, .5, 0], [0, 0, -.5])]),
    P('La tête', 'Il découpe la demande en tâches.', .36, [0, 1.2, 0], [f(box(.86, .62, .66), 'w', [0, 1.18, 0]), f(sph(.08), 'k', [-.2, 1.2, .34]), f(sph(.08), 'k', [.2, 1.2, .34]), f(box(.3, .05, .04), 'k', [0, 1.0, .34])], { vie: 'balance' }),
    P('Le casque ailé', 'Il donne une tâche à chaque sous-agent.', .36, [0, 2.3, 0], [f(cyl(.34, .5, .24), 'y', [0, 1.6, 0]), ...[-1, 1].map(s => f(ext([[0, 0], [s * .62, .5], [s * .5, .2], [s * .66, .18], [s * .42, -.05]], .08), 'w', [s * .42, 1.55, 0]))])] },
  agents: { nom: 'Sous-agents', c: 't', aide: 'De petits modèles économiques qui codent, parfois plusieurs en même temps.', pieces: [
    P('Il écrit', 'Le code de la correction.', .36, [-.9, .5, .4], robot('t', .85).map(o => ({ ...o, p: [o.p[0] - .62, o.p[1], o.p[2] + .45] })), { vie: 'saute' }),
    P('Il cherche', 'L’endroit du problème.', .36, [0, 1.6, -.5], robot('b', .85).map(o => ({ ...o, p: [o.p[0], o.p[1], o.p[2] - .5] })), { vie: 'saute' }),
    P('Il essaie', 'Que rien d’autre ne casse.', .36, [.9, .5, .4], robot('y', .85).map(o => ({ ...o, p: [o.p[0] + .62, o.p[1], o.p[2] + .45] })), { vie: 'saute' })] },
  tests: { nom: 'Tests', c: 'y', aide: 'GitHub construit le projet et lance ses tests. Rouge : retour chez Hermes.', pieces: [
    P('Le produit', 'Le code à vérifier.', .36, [0, .2, 0], [f(tour([[0, .03], [.72, .03], [.42, .62], [0, .62]]), 'g')]),
    P('La fiole', 'Un environnement neuf à chaque fois.', .36, [0, 1.3, 0], [f(tour([[.8, 0], [.24, .98], [.24, 1.42], [.32, 1.46]]), 'verre'), f(tore(.29, .05), 'w', [0, 1.45, 0], [Q, 0, 0])]),
    P('Les bulles', 'Une par test réussi.', .36, [0, 2.6, 0], [f(sph(.13), 'g', [.05, 1.68, 0]), f(sph(.09), 'g', [-.14, 1.95, .05]), f(sph(.06), 'g', [.12, 2.12, 0])], { vie: 'saute' })] },
  essai: { nom: 'Essai en ligne', c: 'b', aide: 'Une adresse temporaire pour regarder avant de publier. Supprimée à la fin.', pieces: [
    P('Le pied', 'Six essais en même temps au plus.', .36, [0, 0, 0], [f(cyl(.5, .6, .1), 'k', [0, .05, 0]), f(box(.2, .4, .14), 'k', [0, .28, 0])]),
    P('L’écran', 'La version de la branche.', .36, [0, .9, 0], [f(box(1.9, 1.2, .14), 'k', [0, 1.05, 0]), f(box(1.74, 1.04, .05), 'b', [0, 1.05, .08])]),
    P('La page', 'Ce que verront les visiteurs.', .36, [0, .9, 1.4], [f(box(1.5, .14, .04), 'w', [0, 1.42, .13]), f(box(.6, .5, .04), 'w', [-.45, 1.0, .13]), f(box(.75, .1, .04), 'w', [.35, 1.18, .13]), f(box(.75, .1, .04), 'w', [.35, .98, .13])]),
    P('Le curseur', 'Tu peux cliquer partout.', .36, [.8, 1.0, 2.0], [f(ext([[0, 0], [.36, -.18], [.17, -.22], [.08, -.4]], .05), 'r', [.3, .95, .22])], { vie: 'saute' })] },
  relecture: { nom: 'Relecture', c: 'o', aide: 'Claude lit tout le changement : bugs, pertes de données, points sensibles.', pieces: [
    P('Le changement', 'Chaque ligne ajoutée ou retirée.', .36, [0, .2, 0], [f(box(1.5, .08, 1.8), 'w', [-.1, .06, 0]), f(box(1.0, .05, .1), 'g', [-.2, .12, -.5]), f(box(.8, .05, .1), 'r', [-.3, .12, -.2]), f(box(1.05, .05, .1), 'g', [-.18, .12, .1]), f(box(.6, .05, .1), 'k', [-.4, .12, .4])]),
    P('La loupe', 'Un regard neuf, sans avoir écrit le code.', .36, [.4, 1.5, 0], [f(tore(.5, .08), 'o', [.25, .85, .2], [-.7, 0, 0]), f(cyl(.44, .44, .05), 'verre', [.25, .85, .2], [Q - .7, 0, 0]), f(cyl(.07, .1, .75, 10), 'k', [.72, .5, .62], [-.7, 0, .85])], { vie: 'balance' })] },
  accord: { nom: 'Ton accord', c: 'r', aide: 'Seulement pour le sensible : accès, paiement, données, serveur. Tu fusionnes sur GitHub.', pieces: [
    P('Le boîtier', 'Rien de sensible ne passe sans toi.', .36, [0, .1, 0], [f(cyl(.85, .95, .4), 'k', [0, .2, 0])]),
    P('L’anneau', 'La raison est affichée dans « À toi ».', .36, [0, .9, 0], [f(tore(.68, .09), 'y', [0, .44, 0], [Q, 0, 0])], { vie: 'saute' }),
    P('Le bouton', 'Toi seul appuies.', .36, [0, 1.8, 0], [f(cyl(.56, .6, .3), 'r', [0, .55, 0]), f(tour([[0, .22], [.34, .15], [.56, 0]]), 'r', [0, .7, 0])], { vie: 'saute' })] },
  fusion: { nom: 'Fusion', c: 'v', aide: 'Le changement rejoint la version principale, puis les tests repassent.', pieces: [
    P('Version principale', 'Celle qui sera publiée.', .36, [0, .2, 0], [f(cyl(.22, .22, 2.0, 16), 'v', [0, .5, 0], [0, 0, Q])]),
    P('Ta nouveauté', 'La branche de l’issue.', .36, [-.5, 1.0, .8], [f(cyl(.18, .18, 1.1, 16), 'g', [-.42, .82, .38], [.75, 0, .5])]),
    P('L’engrenage', 'S’il coince, une annulation est prête.', .36, [0, 1.9, 0], [f(ext(engrenage(9, .55), .2), 'y', [.35, 1.05, 0]), f(cyl(.14, .14, .3, 12), 'k', [.35, 1.05, 0], [Q, 0, 0])], { vie: 'tourne' })] },
  enligne: { nom: 'En ligne', c: 'r', aide: 'Le serveur installe la nouvelle version. Si elle échoue, la précédente revient.', pieces: [
    P('Les flammes', 'Vérifié toutes les 2 à 3 minutes.', .36, [0, 0, 0], [f(cone(.26, .5), 'y', [0, .28, 0], [Math.PI, 0, 0]), f(cone(.14, .34), 'r', [0, .34, 0], [Math.PI, 0, 0])], { vie: 'souffle' }),
    P('Le réacteur', 'La nouvelle version démarre à côté de l’ancienne.', .36, [0, .8, 0], [f(cyl(.3, .38, .24), 'k', [0, .62, 0]), ...[0, 1, 2].map(i => f(ext([[0, 0], [.5, -.3], [.5, .06], [0, .55]], .08), 'r', [Math.cos(i * 2.094) * .36, .75, -Math.sin(i * 2.094) * .36], [0, i * 2.094, 0]))]),
    P('La cabine', 'Ton application.', .36, [0, 1.7, 0], [f(tour([[0, 0], [.42, 0], [.48, .5], [.42, 1.0], [0, 1.0]]), 'w', [0, .74, 0]), f(tore(.17, .05), 'b', [0, 1.35, .45]), f(cyl(.16, .16, .06), 'b', [0, 1.35, .44], [Q, 0, 0])]),
    P('La coiffe', 'Tout le monde y accède.', .36, [0, 2.7, 0], [f(tour([[0, .62], [.2, .4], [.42, 0]]), 'r', [0, 1.75, 0])])] },
  donnees: { nom: 'Données', c: 't', aide: 'Une base, un fichier, un tableur. Y toucher demandera ton accord.', pieces: [0, 1, 2].map(i => P(['Archives', 'Copies', 'Données du jour'][i], ['Ce qu’on garde.', 'De quoi revenir en arrière.', 'Ce qui change.'][i], .36, [0, i * 1.0, 0], [f(cyl(.8, .8, .4), i === 1 ? 'w' : 't', [0, .22 + i * .47, 0])], i === 2 ? { vie: 'saute' } : {})) },
  cloche: { nom: 'Alerte', c: 'y', aide: 'Te prévenir : message, e-mail… Le canal est à préciser dans la note.', pieces: [
    P('Le battant', 'Ce qui déclenche.', .36, [0, 0, 0], [f(sph(.18), 'k', [0, .24, 0])]),
    P('La cloche', 'Le message envoyé.', .36, [0, 1.2, 0], [f(tour([[.8, .28], [.6, .5], [.5, 1.05], [.3, 1.35], [0, 1.42]]), 'y'), f(sph(.12), 'y', [0, 1.52, 0])], { vie: 'balance' })] },
  note: { nom: 'Note', c: 'y', aide: 'Un pense-bête. Il n’est jamais exécuté.', pieces: [
    P('Le papier', 'Écris ce que tu veux.', .36, [0, .3, 0], [f(box(1.6, .08, 1.6), 'y', [0, .1, 0], [.1, .15, 0])]),
    P('La punaise', 'Déplace-la où tu veux.', .36, [0, 1.3, 0], [f(cyl(.16, .1, .22, 12), 'r', [0, .38, -.5]), f(cone(.03, .24, 6), 'k', [0, .2, -.5], [Math.PI, 0, 0])])] },
};
