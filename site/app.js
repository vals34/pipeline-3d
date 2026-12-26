import { creerScene } from './scene.js';
import { M } from './machines.js';
const $ = i => document.getElementById(i), copie = o => JSON.parse(JSON.stringify(o));
const el = (t, c, ...k) => { const e = document.createElement(t); if (c) e.className = c; e.append(...k.flat().filter(x => x != null && x !== '' && x !== false)); return e; };
const bouton = (t, f, c = '') => { const b = el('button', c, t); b.type = 'button'; b.onclick = f; return b; };
const lien = (u, t) => { if (!/^https:\/\//.test(u || '')) return el('span', '', t); const a = el('a', '', t); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
const TZ = { timeZone: 'Europe/Paris' }, heure = s => new Date(s).toLocaleTimeString('fr-FR', { ...TZ, hour: '2-digit', minute: '2-digit' }), jour = s => new Date(s).toLocaleDateString('fr-FR', { ...TZ, day: 'numeric', month: 'short' });
const quand = s => (jour(s) === jour(Date.now()) ? '' : jour(s) + ' à ') + heure(s), duree = s => s < 90 ? '1 min' : s < 5400 ? Math.round(s / 60) + ' min' : s < 172800 ? Math.round(s / 3600) + ' h' : Math.round(s / 86400) + ' jours', court = c => c.replace(/^[^/]+\//, '').replace('#', ' n° ');
const ETAPES = ['issue', 'prise', 'code', 'pr', 'ci', 'relecture', 'fusion', 'production', 'cloture'], BLOC = { issue: 'issue', prise: 'hermes', code: 'agents', pr: 'tests', ci: 'tests', relecture: 'relecture', fusion: 'fusion', production: 'enligne' };
const FAIRE = { issue: 'reçue', prise: 'Hermes s’en charge', code: 'le code s’écrit', pr: 'proposition envoyée', ci: 'tests', relecture: 'relecture', fusion: 'fusion', production: 'mise en ligne', cloture: 'terminée' };
const CRON = { 'radar-issue-fix': 'Prendre les issues', 'suivi-pr': 'Suivre les propositions', 'radar-veille-outils': 'Chercher des outils', 'radar-infra-apply': 'Notes d’infrastructure' };

let D = null, P = null, id = 'principal', edition = false, choisi = null, onglet = 'direct', hist = [], refaire = [], reliant = null, demo = null, voyage = false, brut = '';
const local = { lire: k => { try { return JSON.parse(localStorage.getItem('pl-' + k)); } catch { return null; } }, ecrire: (k, v) => { try { v ? localStorage.setItem('pl-' + k, JSON.stringify(v)) : localStorage.removeItem('pl-' + k); } catch { /* stockage refusé */ } } };
const nu = p => ({ id: p.id, nom: p.nom, depot: p.depot || '', objectif: p.objectif || '', blocs: p.blocs, liens: p.liens });
const serveur = i => D.pipelines.find(p => p.id === i), change = () => { const s = serveur(id); return !s || JSON.stringify(nu(s)) !== JSON.stringify(nu(P)); };
let minuteur; const toast = (t, action, f) => { $('toast').replaceChildren(t, action ? bouton(action, () => { $('toast').replaceChildren(); f(); }) : ''); clearTimeout(minuteur); minuteur = setTimeout(() => $('toast').replaceChildren(), action ? 9000 : 5000); };

let S; try { S = creerScene($('scene'), { choix, deplace, lien: relier }); } catch { $('scene').append(el('p', 'petit', 'La 3D n’est pas disponible sur cet appareil. Le suivi reste à jour ci-contre.')); const rien = () => { }; S = new Proxy({}, { get: (_, k) => k === 'vignettes' ? () => ({}) : k === 'centre' ? () => ({ x: 0, z: 0 }) : k === 'trajet' ? async () => { } : rien }); }
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') window.__scene = S;

/* ---- Style ---- */
let habit = new URLSearchParams(location.search).get('style') || local.lire('habit') || 'erekir'; if (habit !== 'croquis') habit = 'erekir';
function habiller(n) { habit = n; document.documentElement.dataset.style = n; $('style').textContent = (innerWidth < 480 ? '' : 'Style ') + (n === 'erekir' ? 'Croquis' : 'Erekir'); S.style(n); $('palette').replaceChildren(); if (edition) palette(); }
$('style').onclick = () => { habiller(habit === 'erekir' ? 'croquis' : 'erekir'); local.ecrire('habit', habit); };

/* ---- Connexion : en public, tout ce qui est réservé propose de se connecter ---- */
const ouvrirSession = async () => { let ok = false; try { ok = (await fetch('/moi/data.json', { cache: 'no-store' })).ok; } catch { /* hors ligne */ } location.href = ok || !D.google ? '/moi/' : '/__garde/entrer?suite=%2Fmoi%2F'; };
const connexion = quoi => dialogue('Connecte-toi', [el('p', '', quoi)], D.google ? 'Se connecter avec Google' : 'Se connecter', ouvrirSession);
const cache = (n = 9) => { const e = el('span', 'cache'); e.style.width = n + 'ch'; e.setAttribute('role', 'img'); e.setAttribute('aria-label', 'masqué'); return e; };   // aucune donnée derrière : le serveur ne l'envoie pas
const invite = (t, quoi) => el('div', 'invite', el('p', 'petit', t), bouton('Se connecter', () => connexion(quoi), 'fort'));
$('acces').onclick = e => { e.preventDefault(); ouvrirSession(); };

$('sortir').onclick = async () => { await fetch('/__garde/sortir', { method: 'POST', redirect: 'manual' }); location.href = '/'; };

/* ---- Données ---- */
async function lire() {
  try {
    if (demo) D = await demo.donnees();
    else {
      const r = await fetch('data.json', { cache: 'no-cache' });
      if (r.status === 404 && !D || new URLSearchParams(location.search).has('demo')) { demo = await import('./demo.js'); return lire(); }
      if (!r.ok) throw 0; const t = await r.text(); if (t === brut) return perime(); const d = JSON.parse(t); brut = t; D = d;
    }
    perime(); $('acces').hidden = !D.public; $('vps').hidden = !!D.public; $('sortir').hidden = !D.google || !!D.public; if (!P) ouvrir(local.lire('dernier') || 'principal'); rendre();
  } catch (e) { alerte('Données illisibles. Recharge la page : ta connexion a peut-être expiré.'); if (e) console.error(e); }
}
const alerte = t => { if ($('alerte').textContent !== t) $('alerte').textContent = t; }, debut = Date.now();
const perime = () => { const a = Date.now() / 1000 - D.maj; alerte(D.demo ? 'Démonstration : ces données sont inventées.' : a > (D.public ? 150 : 40) && Date.now() - debut > 15000 ? `Données arrêtées depuis ${duree(a)}.` : ''); };
async function agir(a) {
  if (demo) { const r = await demo.agir(a); await lire(); return r; }
  const r = await fetch('api/action', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pipeline': '1' }, body: JSON.stringify(a) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erreur || 'envoi impossible');
  for (let i = 0; i < 25; i++) { await new Promise(k => setTimeout(k, 1200)); await lire(); const x = D.resultats.find(x => x.id === j.id); if (x && x.etat !== 'en_cours') { if (x.etat === 'ok') return x; throw new Error(x.message); } }
  throw new Error('pas encore de réponse du serveur : vérifie dans une minute avant de recommencer');
}
let occupe = false; const envoyer = async (a, apres) => { if (occupe) return; occupe = true; toast('Envoi…'); panneau(); try { const r = await agir(a); occupe = false; apres?.(r); toast(r.message); } catch (e) { toast('Refusé : ' + e.message); } occupe = false; rendre(); panneau(); };

/* ---- Pipelines ---- */
function ouvrir(i) {
  const b = D.public ? null : local.lire('brouillon-' + i), s = serveur(i); if (!b && !s) i = 'principal'; id = i; P = copie(b?.blocs ? b : nu(serveur(i))); local.ecrire('dernier', i); hist = []; refaire = []; choisi = null; reliant = null; voyage = false; S.charger(P); rendre();
}
function nouveau() {
  const i = 'p-' + Date.now().toString(36), f = (t, n) => ({ id: t, type: t, nom: M[t].nom, note: '', x: -7.5 + n * 5, z: 0 });
  const p = { id: i, nom: 'Nouveau pipeline', depot: '', objectif: '', blocs: ['issue', 'hermes', 'tests', 'enligne'].map(f), liens: [['issue', 'hermes'], ['hermes', 'tests'], ['tests', 'enligne']].map(([de, vers]) => ({ de, vers, retour: false })) };
  local.ecrire('brouillon-' + i, p); local.ecrire('brouillons', [...(local.lire('brouillons') || []), i]); ouvrir(i); modifier(true);
}
const brouillons = () => D.public ? [] : (local.lire('brouillons') || []).filter(i => !serveur(i) && local.lire('brouillon-' + i)?.blocs).map(i => local.lire('brouillon-' + i));
const oublier = i => { local.ecrire('brouillon-' + i); local.ecrire('brouillons', (local.lire('brouillons') || []).filter(x => x !== i)); };
function modifier(v) { if (D.public) return connexion('Pour modifier le circuit, il faut être connecté.'); edition = v; if (v) palette(); S.edition(v); reliant = null; S.stop(); voyage = false; onglet = v ? 'reglages' : 'direct'; if (choisi) { const c = choisi; choisi = null; S.choisir(null); if (v) choix(c); } rendre(); if (v) S.cadrer(); }
function changer(f) { hist.push(JSON.stringify(P)); if (hist.length > 60) hist.shift(); refaire = []; f(); sauver(); }
const sauver = () => { local.ecrire('brouillon-' + id, change() ? P : null); outils(); };
function remonter(a, b) { if (!a.length) return; b.push(JSON.stringify(P)); P = JSON.parse(a.pop()); choisi = null; S.charger(P); sauver(); rendre(); }

/* ---- Blocs ---- */
const bloc = i => P.blocs.find(b => b.id === i);
function choix(i) { if (reliant) { const de = reliant; reliant = null; if (i && i !== de) return relier(de, i); outils(); return; } if (voyage) { voyage = false; S.stop(); } choisi = i === choisi && !edition ? null : i; S.choisir(choisi, !edition); if (!choisi && !edition) S.cadrer(); panneau(); outils(); if (choisi && innerWidth <= 820) $('panneau').scrollTop = 0; }
function deplace(i, x, z) { changer(() => Object.assign(bloc(i), { x, z })); }
function relier(de, vers) { if (P.liens.some(l => l.de === de && l.vers === vers)) return toast('Déjà reliés'); changer(() => { const l = { de, vers, retour: false }; P.liens.push(l); S.lier(l); }); outils(); panneau(); }
function delier(l) { changer(() => { P.liens = P.liens.filter(x => x !== l); S.delier(l.de, l.vers); }); panneau(); }
function ajouter(type, pos, modele) {
  if (P.blocs.length >= 40) return toast('40 blocs au plus'); let { x, z } = pos || S.centre(); while (P.blocs.some(b => Math.abs(b.x - x) < 4.5 && Math.abs(b.z - z) < 3.5)) pos ? x += 1 : z += 1;
  const b = { id: type + '-' + Math.random().toString(36).slice(2, 7), type, nom: modele?.nom || M[type].nom, note: modele?.note || '', x: Math.min(100, x), z }; changer(() => { P.blocs.push(b); S.ajouter(b); }); choix(b.id);
}
function retirer(i) { if (P.blocs.length < 2) return toast('Garde au moins un bloc'); changer(() => { P.liens = P.liens.filter(l => { const k = l.de !== i && l.vers !== i; if (!k) S.delier(l.de, l.vers); return k; }); P.blocs = P.blocs.filter(b => b.id !== i); S.retirer(i); }); choisi = null; rendre(); toast('Bloc retiré', 'Annuler', () => remonter(hist, refaire)); }

/* ---- État en direct ---- */
function demandes() {
  const m = new Map(); for (const e of D.evenements) { if (!m.has(e.cle)) m.set(e.cle, []); m.get(e.cle).push(e); }
  let l = [...m].map(([cle, ev]) => ({ cle, ev, f: ev.reduce((a, b) => b.ts >= a.ts ? b : a) })); const s = serveur(id);
  if (id !== 'principal') { const k = s?.demandes || []; l = l.filter(x => k.some(d => d.cle === x.cle)); for (const d of k) if (!m.has(d.cle)) l.push({ cle: d.cle, ev: [], f: { ts: d.ts, etape: 'issue', etat: 'attente', detail: 'en attente de prise en charge', url: d.url } }); }
  return l.map(x => ({ ...x, fini: x.f.etape === 'cloture' && x.f.etat === 'ok' })).sort((a, b) => b.f.ts - a.f.ts);
}
const attentes = () => { const R = { 'agent:review': 'Ton accord est demandé', 'agent:hold': 'En pause, à ta demande', 'agent:blocked': 'Bloquée : réponds dans l’issue' }; return D.github.map(g => ({ ...g, r: R[g.labels.find(l => R[l])] || (g.genre === 'pr' && !D.evenements.some(e => e.url && e.url === g.url) ? 'Proposition ouverte, hors de la boucle' : '') })).filter(g => g.r); };
function etats() {
  const e = {}, b = {}, met = (t, etat, mot) => { for (const x of P.blocs) if (x.type === t) e[x.id] = { etat, mot }; }, dit = (t, q) => { for (const x of P.blocs) if (x.type === t && q) b[x.id] = q; };
  const d = demandes(), t = Date.now() / 1000, vif = d.find(x => !x.fini && x.f.etat === 'debut' && t - x.f.ts < 10800) || d.find(x => !x.fini && t - x.f.ts < 10800);
  if (vif) { const n = ETAPES.indexOf(vif.f.etape); ETAPES.slice(0, n).forEach(x => BLOC[x] && BLOC[x] !== BLOC[vif.f.etape] && met(BLOC[x], 'fait', 'fait')); const k = { debut: ['actif', 'en marche'], ok: ['fait', 'fait'], attente: ['attente', 'en attente'], echec: ['echec', 'à corriger'] }[vif.f.etat]; if (k && BLOC[vif.f.etape]) met(BLOC[vif.f.etape], ...k); }
  if (id === 'principal') {
    const act = r => D.agents.filter(a => a.actif && a.role === r), g = l => l[0]?.gestes[0]?.quoi, c = act('Claude'), h = act('Hermes'), s = act('sous-agent'), n = attentes().length;
    if (c.length) { met('claude', 'actif', 'en marche'); dit('claude', g(c)); } if (h.length) { met('hermes', 'actif', 'en marche'); dit('hermes', g(h)); } if (s.length) { met('agents', 'actif', s.length + ' au travail'); dit('agents', g(s)); } if (n) met('accord', 'attente', n + ' à voir');
  }
  if (!edition && !voyage) S.etats(e, b); else S.etats({}); return vif;
}
function phrase(vif) {
  const a = D.agents.filter(x => x.actif), h = a.find(x => x.role !== 'Claude') || a[0], pro = D.crons.find(c => c.nom === 'radar-issue-fix')?.prochaine;
  $('phrase').textContent = voyage ? voyage === true ? '' : voyage : edition ? (reliant ? 'Touche le bloc d’arrivée' : 'Glisse un bloc, tire la boule violette pour relier') : vif?.f.etat === 'debut' ? `${D.public ? 'Une demande' : court(vif.cle)}\u00a0: ${FAIRE[vif.f.etape]}` : id !== 'principal' ? P.nom : h ? `${h.role} travaille` : pro ? `Tout est calme. Prochaine vérification à ${heure(pro)}` : 'Tout est calme';
}

/* ---- Affichage ---- */
function rendre() { if (!D || !P) return; const v = etats(); phrase(v); pipes(); outils(); if (!$('panneau').contains(document.activeElement) || !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) panneau(); }
let sPipes = ''; function pipes() { const l = [...D.pipelines, ...brouillons()], s = JSON.stringify([l.map(p => [p.id, p.id === id ? P.nom : p.nom]), id]); if (s === sPipes) return; sPipes = s; $('pipes').replaceChildren(...l.map(p => { const b = bouton(p.id === id ? P.nom : p.nom, () => { if (edition) modifier(false); ouvrir(p.id); }); b.setAttribute('aria-pressed', p.id === id); return b; }), bouton('+ Nouveau', () => D.public ? connexion('Pour créer un pipeline, il faut être connecté.') : nouveau(), 'plus')); }
let eclate = false; function outils() {
  const b = (t, f, o = {}) => { const x = bouton(t, f); if ('on' in o) x.setAttribute('aria-pressed', o.on); x.disabled = !!o.non; return x; }, O = $('outils'), x = O.scrollLeft, cle = [edition, hist.length > 0, refaire.length > 0, !!reliant, !!choisi, eclate, !!voyage, innerWidth < 480].join(); if (cle === O.dataset.cle) return; O.dataset.cle = cle;   // ne pas remplacer un bouton pendant qu'on appuie dessus
  O.replaceChildren(...(edition ? [b('Terminer', () => modifier(false), { on: true }), b('Annuler', () => remonter(hist, refaire), { non: !hist.length }), b('Rétablir', () => remonter(refaire, hist), { non: !refaire.length }), b('Relier', () => { reliant = reliant ? null : choisi; outils(); phrase(); }, { on: !!reliant, non: !choisi }), b('Recentrer', () => S.cadrer())]
    : [b('Modifier', () => modifier(true)), b('Éclater', () => { eclate = !eclate; S.eclater(eclate ? 1 : 0); outils(); }, { on: eclate }), b(voyage ? 'Arrêter' : innerWidth < 480 ? 'Trajet' : 'Voir un trajet', parcourir), b('Recentrer', () => { choisi = null; S.choisir(null); S.cadrer(); panneau(); }), b('Image', async () => { const f = await S.image(P.nom); if (!f) return; const a = el('a'); a.href = URL.createObjectURL(f); a.download = 'pipeline.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); })])); O.scrollLeft = x; $('palette').hidden = !edition;
}
async function parcourir() {
  if (voyage) { voyage = false; S.stop(); S.cadrer(); return rendre(); } const vus = new Set(), ch = []; const ent = i => P.liens.some(l => l.vers === i && !l.retour);
  let i = (P.blocs.find(b => b.type === 'issue') || P.blocs.find(b => !ent(b.id)) || P.blocs[0]).id; while (i && !vus.has(i)) { vus.add(i); ch.push(i); const s = P.liens.filter(l => l.de === i && !l.retour && !vus.has(l.vers)); i = (s.find(l => bloc(l.vers)?.type !== 'accord') || s[0])?.vers; }
  voyage = true; choisi = null; panneau(); rendre(); const moi = voyage = ' '; await S.trajet(ch, k => { if (!voyage) return; voyage = k ? `Exemple : ${bloc(k)?.nom || ''}` : false; phrase(); }); if (!voyage || voyage === moi) voyage = false; rendre();
}
// La palette n'est dessinée qu'à la première modification : l'ouverture reste rapide.
function palette() { const Z = $('palette'); if (Z.firstChild) return; const VIGN = S.vignettes(); Object.entries(M).forEach(([t, m]) => { const i = el('img'); i.alt = ''; if (VIGN[t]) i.src = VIGN[t]; const b = bouton([i, m.nom].flat()[0], null); b.append(m.nom); b.title = m.aide; let g = null, f = null;
  b.onpointerdown = e => { if (e.button) return; g = [e.clientX, e.clientY]; if (e.pointerType !== 'mouse') return; e.preventDefault(); const bouge = v => { if (!f && Math.hypot(v.clientX - g[0], v.clientY - g[1]) > 8) { f = el('img', 'fantome'); f.src = i.src; document.body.append(f); } if (f) { f.style.left = v.clientX + 'px'; f.style.top = v.clientY + 'px'; } }, fin = v => { removeEventListener('pointermove', bouge); removeEventListener('pointerup', fin); const r = $('scene').getBoundingClientRect(); if (f) { f.remove(); f = null; b.dataset.glisse = 1; setTimeout(() => delete b.dataset.glisse); if (v.clientX < r.right && v.clientY > r.top && v.clientY < Z.getBoundingClientRect().top) ajouter(t, S.surEcran(v.clientX, v.clientY)); } }; addEventListener('pointermove', bouge); addEventListener('pointerup', fin); };
  b.onclick = () => { if (!b.dataset.glisse) ajouter(t); }; Z.append(b); }); }

const etat = (c, t) => el('span', 'etat ' + c, t), vide = t => el('p', 'petit', t), liste = (l, v) => l.length ? el('ul', '', l) : vide(v);
const carteAgent = a => el('li', '', el('div', 'rang', el('span', '', a.role[0].toUpperCase() + a.role.slice(1) + (a.profil && a.role === 'Hermes' ? ` (${a.profil})` : '')), etat(a.actif ? 'actif' : '', a.actif ? 'au travail' : 'fini à ' + heure((a.fin || a.debut) * 1000))), el('div', 'petit', [a.origine, a.modele, a.cout ? a.cout.toLocaleString('fr-FR', { maximumFractionDigits: 3 }) + ' $' : ''].filter(Boolean).join(' · ')), el('ul', 'gestes', a.gestes.slice(0, a.actif ? 5 : 2).map(g => el('li', '', el('time', '', heure(g.ts * 1000)), el('span', '', g.quoi)))));
const carteDemande = x => { const n = ETAPES.indexOf(x.f.etape), p = el('div', 'pas', ETAPES.map((_, i) => el('i', x.fini || i < n ? 'f' : i === n ? 'c' : ''))), g = D.github.find(g => court(x.cle) === `${g.depot} n° ${g.numero}`); p.setAttribute('aria-hidden', 'true'); const k = { debut: 'actif', attente: 'attente', echec: 'echec', ok: 'fait' }[x.f.etat]; return el('li', '', el('div', 'rang', D.public ? cache(14) : lien(x.ev.find(e => e.url)?.url || x.f.url, court(x.cle)), el('span', 'petit', quand(x.f.ts * 1000))), g && el('div', '', g.titre), p, etat(k, FAIRE[x.f.etape]), x.f.detail && !x.fini && el('span', 'petit', '  ' + x.f.detail)); };
const VUES = {
  direct: ['En direct', () => [liste(D.agents.map(carteAgent), 'Personne ne travaille en ce moment.'), el('p', 'petit', `Sur 7 jours : ${D.sessions.sessions || 0} sessions d’Hermes, ${D.sessions.sous_agents || 0} sous-agents${D.public ? '' : `, environ ${(D.sessions.cout || 0).toLocaleString('fr-FR')} $ (hors Claude)`}.`), el('h3', 'titre', 'Rendez-vous automatiques'), liste(D.crons.map(c => el('li', '', el('div', 'rang', el('span', '', CRON[c.nom] || c.nom), el('span', 'petit', !c.actif ? 'arrêté' : c.prochaine ? quand(c.prochaine) : 'toutes les 10 min')))), 'Aucun.')]],
  demandes: ['Demandes', () => [liste(demandes().slice(0, 25).map(carteDemande), id === 'principal' ? D.public ? 'Aucune demande pour le moment.' : 'Aucune demande. Ouvre une issue sur un dépôt suivi.' : 'Ce pipeline n’a pas encore été lancé.'), D.public && invite('Les noms et les liens sont masqués.', 'Pour voir les demandes, il faut être connecté.')]],
  toi: ['À toi', () => D.public ? [invite('Cette partie est réservée.', 'Pour voir ce qui attend une réponse, il faut être connecté.')] : [liste(attentes().map(g => el('li', '', lien(g.url, g.titre), el('div', 'petit', `${g.depot} n° ${g.numero}. ${g.r}`))), 'Rien ne t’attend.'), D.propositions.length ? el('h3', 'titre', 'Tes propositions') : null, ...D.propositions.slice().reverse().map(carteProp)]],
  sites: ['Sites', () => [liste(D.environnements.slice().sort((a, b) => (b.genre === 'production') - (a.genre === 'production')).map(e => el('li', '', el('div', 'rang', D.public ? cache(18) : lien('https://' + e.hote, e.hote), etat(e.pret ? 'fait' : 'echec', e.pret ? 'fonctionne' : 'arrêté')), el('div', 'petit', { production: 'En production', essai: 'Essai', service: 'Outil' }[e.genre]))), 'Aucun site.'), D.public && invite('Les adresses sont masquées.', 'Pour voir les sites, il faut être connecté.')]],
  reglages: ['Réglages', reglages],
};
const carteProp = p => el('div', '', el('div', 'rang', el('span', '', `${p.num}. ${p.nom}`), etat({ envoyee: 'attente', acceptee: 'fait', refusee: 'echec' }[p.etat], { envoyee: 'envoyée', acceptee: 'acceptée', refusee: 'refusée' }[p.etat])), el('div', 'petit', p.message || p.resume), p.reponse && el('div', '', 'Claude : ' + p.reponse));
function champ(nom, type, val, f, x = {}) { const e = el(type); e.id = 'c-' + nom.toLowerCase().replace(/[^a-z]/g, ''); e.value = val; Object.assign(e, x); let avant = val; e.oninput = () => f(e.value); e.onfocus = () => { avant = JSON.stringify(P); }; e.onchange = () => { if (avant !== JSON.stringify(P)) { hist.push(avant); refaire = []; } sauver(); rendre(); panneau(); }; const l = el('label', '', nom); l.htmlFor = e.id; return [l, e]; }
function reglages() {
  const s = serveur(id), pr = id === 'principal', m = change(), dep = el('select'); let depot = [];
  if (!pr) { const [l, e] = champ('Dépôt GitHub', 'select', '', v => { P.depot = v; }); e.append(...['', ...D.depots.map(d => d.nom)].map(n => { const o = el('option', '', n ? n.split('/')[1] : 'À choisir'); o.value = n; return o; })); e.value = P.depot; depot = [l, e]; }
  return [...champ('Nom', 'input', P.nom, v => { P.nom = v; }, { maxLength: 50 }), ...depot, ...(pr ? [] : champ('Objectif', 'textarea', P.objectif, v => { P.objectif = v; }, { maxLength: 3000, placeholder: 'Ce que tu veux obtenir, en une ou deux phrases.' })),
    el('div', 'boutons', !pr && (() => { const b = bouton('Enregistrer', () => envoyer({ type: 'enregistrer', pipeline: nu(P) }, () => oublier(id)), 'fort'); b.disabled = !m || occupe || !P.nom.trim(); return b; })(), (() => { const b = bouton('Proposer à Claude', proposer, pr ? 'fort' : ''); b.disabled = occupe || (pr && !m); return b; })(), !pr && (() => { const b = bouton('Lancer', lancer); b.disabled = occupe || m || !P.depot || !P.objectif.trim(); return b; })(), m && s && bouton('Abandonner mes changements', () => { const j = P; local.ecrire('brouillon-' + id); ouvrir(id); toast('Changements abandonnés', 'Annuler', () => { P = j; S.charger(P); sauver(); rendre(); }); }), !pr && bouton('Retirer', () => { const i = id, j = copie(P); if (!s) { oublier(i); modifier(false); return ouvrir('principal'); } envoyer({ type: 'supprimer', id: i }, () => { oublier(i); modifier(false); ouvrir('principal'); setTimeout(() => toast('Pipeline retiré', 'Remettre', () => envoyer({ type: 'restaurer', id: i }, () => ouvrir(i))), 50); }); }, 'danger')),
    el('p', 'petit', pr ? 'Le vrai circuit ne change pas tout de suite : ta proposition est transmise à Claude, qui l’applique ou te répond.' : 'Lancer ouvre une issue sur le dépôt choisi : la boucle fait ensuite le travail. Enregistre avant de lancer.'), ...D.propositions.filter(p => p.pipeline === id).reverse().slice(0, 5).map(carteProp)];
}
function dialogue(titre, corps, ok, f) { const d = $('dialogue'); d.replaceChildren(el('h2', 'titre', titre), ...corps, el('div', 'boutons', bouton(ok, () => { d.close(); f(); }, 'fort'), bouton('Annuler', () => d.close()))); d.showModal(); }
function proposer() { const t = el('textarea'); t.id = 'c-message'; t.maxLength = 2000; t.placeholder = 'Ex. : préviens-moi quand un site est en ligne'; const l = el('label', '', 'Ce que tu veux changer, et pourquoi'); l.htmlFor = t.id; dialogue('Proposer à Claude', [l, t, el('p', 'petit', 'Claude la lira à votre prochaine conversation. Sa réponse s’affichera dans « À toi ».')], 'Envoyer', () => envoyer({ type: 'proposer', pipeline: nu(P), message: t.value }, () => { if (id !== 'principal') oublier(id); })); }
function lancer() { const d = D.depots.find(d => d.nom === P.depot); dialogue('Lancer ce pipeline ?', [el('p', '', `Une issue « ${P.nom} » sera créée sur ${P.depot}, puis les agents feront le travail.`), d?.public && el('p', '', el('b', '', 'Ce dépôt est public : l’objectif et les notes seront visibles par tous.'))].filter(Boolean), 'Lancer', () => envoyer({ type: 'lancer', id }, () => { modifier(false); onglet = 'demandes'; })); }

function panneau() {
  if (!D) return; const y = $('panneau').scrollTop, F = $('fiche'), b = choisi && bloc(choisi); F.hidden = !b;
  if (b) { const m = M[b.type], f = bouton('×', () => choix(null), 'fermer'); f.setAttribute('aria-label', 'Fermer');
    if (edition) F.replaceChildren(el('h2', '', m.nom), f, el('p', 'petit', m.aide), ...champ('Nom du bloc', 'input', b.nom, v => { b.nom = v; S.renommer(b.id, v); }, { maxLength: 40 }), ...champ('Consigne', 'textarea', b.note, v => { b.note = v; }, { maxLength: 600, placeholder: 'Ce que ce bloc doit faire' }), liste(P.liens.filter(l => l.de === b.id || l.vers === b.id).map(l => el('li', 'rang', el('span', '', l.de === b.id ? 'vers ' + bloc(l.vers).nom : 'depuis ' + bloc(l.de).nom), bouton('Couper', () => delier(l)))), 'Aucun lien.'), el('div', 'boutons', bouton('Relier', () => { reliant = b.id; outils(); phrase(); }), bouton('Dupliquer', () => ajouter(b.type, { x: b.x + 3.5, z: b.z }, b)), bouton('Retirer', () => retirer(b.id), 'danger')));
    else { const r = { claude: 'Claude', hermes: 'Hermes', agents: 'sous-agent' }[b.type], d = demandes().filter(x => !x.fini && BLOC[x.f.etape] === b.type); F.replaceChildren(...[el('h2', '', b.nom), f, el('p', '', m.aide), b.note && el('p', 'petit', b.note), r && id === 'principal' && liste(D.agents.filter(a => a.role === r).map(carteAgent), 'Au repos.'), d.length ? el('ul', '', d.map(carteDemande)) : '', b.type === 'accord' ? VUES.toi[1]()[0] : '', b.type === 'enligne' ? VUES.sites[1]() : ''].flat().filter(Boolean)); } }
  const on = edition ? ['reglages', 'toi'] : ['direct', 'demandes', 'toi', 'sites']; if (!on.includes(onglet)) onglet = on[0]; const n = attentes().length;
  $('onglets').replaceChildren(...on.map(k => { const x = bouton(VUES[k][0], () => { onglet = k; panneau(); }); if (k === 'toi' && n) x.append(el('span', 'compte', n)); x.role = 'tab'; x.setAttribute('aria-selected', k === onglet); return x; }));
  $('vue').replaceChildren(...VUES[onglet][1]().flat().filter(Boolean)); $('panneau').scrollTop = y;
}
$('tirette').onclick = () => { const g = $('panneau').classList.toggle('grand'); $('tirette').textContent = g ? 'Réduire' : 'Agrandir'; $('tirette').setAttribute('aria-expanded', g); };
addEventListener('keydown', e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || $('dialogue').open) return; if (e.key === 'Escape') { reliant = null; choix(null); phrase(); } if (!edition) return; if (choisi && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); retirer(choisi); } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? remonter(refaire, hist) : remonter(hist, refaire); } });
habiller(habit); let tour; const boucle = async () => { clearTimeout(tour); if (document.hidden) return; await lire(); tour = setTimeout(boucle, D?.public ? 15000 : 4000); };
document.addEventListener('visibilitychange', boucle); boucle();
