// État du serveur, façon btop. Ne lit rien tant que la page est cachée.
const $ = s => document.querySelector(s), lire = k => { try { return JSON.parse(localStorage.getItem('pl-' + k)); } catch { return null; } };
const params = new URLSearchParams(location.search); let habit = params.get('style') || lire('habit') || 'erekir'; if (habit !== 'croquis') habit = 'erekir'; document.documentElement.dataset.style = habit;
const el = (t, c = '', ...e) => { const n = document.createElement(t); if (c) n.className = c; n.append(...e); return n; };
const nb = (v, d = 1) => v.toLocaleString('fr-FR', { maximumFractionDigits: d }), pc = v => nb(v, v < 10 ? 1 : 0) + ' %';
const octets = v => { let i = 0; while (v >= 1000 && i < 4) { v /= 1024; i++; } return nb(v, v < 10 && i ? 1 : 0) + ' ' + ['o', 'Ko', 'Mo', 'Go', 'To'][i]; }, debit = v => octets(v) + '/s';
const duree = s => s < 60 ? s + ' s' : s < 3600 ? Math.floor(s / 60) + ' min' : s < 86400 ? Math.floor(s / 3600) + ' h ' + String(Math.floor(s % 3600 / 60)).padStart(2, '0') : Math.floor(s / 86400) + ' j ' + Math.floor(s % 86400 / 3600) + ' h';
const texte = (n, t) => { if (n.textContent !== t) n.textContent = t; }, FENETRE = 600, HAUT = 90, TROU = 45;

/* ---- Courbes en points : 10 minutes, la plus récente à droite ---- */
class Courbe {
  constructor(boite, nom, i, format, max) {
    Object.assign(this, { nom, i, format, max, points: [], vise: null }); this.c = el('canvas'); this.c.tabIndex = 0; this.c.setAttribute('role', 'img'); boite.append(this.c);
    new ResizeObserver(() => this.tracer()).observe(this.c);
    this.c.onpointermove = e => this.viser(Math.floor((e.clientX - this.c.getBoundingClientRect().left) / this.pas)); this.c.onpointerleave = this.c.onblur = () => this.viser(null);
    this.c.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); this.viser(Math.max(0, Math.min(this.cols.length - 1, (this.vise ?? this.cols.length) + d))); } };
  }
  viser(n) {
    this.vise = n; this.tracer(); const b = $('#bulle'), c = n === null ? null : this.cols[n]; b.hidden = !c; if (!c) return;
    b.textContent = `${new Date(c.t * 1000).toLocaleTimeString('fr-FR')} : ${this.format(c.v)}`; const r = this.c.getBoundingClientRect(); b.style.left = Math.max(4, Math.min(innerWidth - b.offsetWidth - 4, r.left + n * this.pas - b.offsetWidth / 2)) + 'px'; b.style.top = Math.max(4, r.top - b.offsetHeight - 4) + 'px';
  }
  donner(points) { this.points = points; this.tracer(); if (this.vise !== null) this.viser(this.vise); const d = points.at(-1), m = Math.max(0, ...points.map(p => p[this.i])); this.c.setAttribute('aria-label', d ? `${this.nom}, 10 dernières minutes : ${this.format(d[this.i])}, maximum ${this.format(m)}` : this.nom); }
  tracer() {
    const w = this.c.clientWidth, h = this.c.clientHeight, r = devicePixelRatio || 1; if (!w) return; if (this.c.width !== Math.round(w * r) || this.c.height !== Math.round(h * r)) { this.c.width = Math.round(w * r); this.c.height = Math.round(h * r); }
    const g = this.c.getContext('2d'), k = 4, n = Math.floor(w / k), fin = this.points.at(-1)?.[0] || 0, t0 = fin - FENETRE; this.pas = k; const cols = this.cols = Array(n).fill(null);
    for (const p of this.points) { const x = Math.min(n - 1, Math.floor((p[0] - t0) / FENETRE * n)); if (x < 0) continue; if (!cols[x] || p[this.i] >= cols[x].v) cols[x] = { t: p[0], v: p[this.i] }; }
    for (let x = 1; x < n; x++) if (!cols[x] && cols[x - 1]) { const p = this.points.find(p => p[0] >= cols[x - 1].t + .1); if (p && p[0] - cols[x - 1].t < TROU) cols[x] = cols[x - 1]; }   // plus de colonnes que de mesures
    const max = this.max || echelle(Math.max(1024, ...cols.map(c => c?.v || 0))), L = Math.floor((h - 14) / k), probe = {}; for (const v of ['violet', 'trait', 'doux', 'encre']) probe[v] = couleur(v);
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    for (let x = 0; x < n; x++) { const c = cols[x], q = c ? Math.round(c.v / max * L) : 0; g.fillStyle = x === this.vise ? probe.encre : probe.violet; for (let y = 0; y < q; y++) g.fillRect(x * k, h - (y + 1) * k, k - 1, k - 1); if (!q) { g.fillStyle = probe.trait; g.fillRect(x * k, h - k, k - 1, k - 1); } }
    g.fillStyle = probe.doux; g.font = '11px system-ui,sans-serif'; g.textBaseline = 'top'; g.fillText(this.format(max), 0, 0); g.textAlign = 'right'; g.fillText('10 min', w, 0); g.textAlign = 'left';
  }
}
const echelle = v => { let e = 1024; while (e < v) e *= 2; return e; };
const sonde = document.body.appendChild(el('i')); sonde.hidden = true; const couleur = v => { sonde.style.color = `var(--${v})`; return getComputedStyle(sonde).color; };
const [cCpu, cMem, cLu, cEc, cRx, cTx] = [['#cpu .courbe', 'Processeur', 1, pc, 100], ['#memoire .courbe', 'Mémoire', 2, pc, 100], ['#disques .paire>:first-child .courbe', 'Lecture des disques', 5, debit], ['#disques .paire>:last-child .courbe', 'Écriture des disques', 6, debit], ['#reseau .paire>:first-child .courbe', 'Réseau reçu', 3, debit], ['#reseau .paire>:last-child .courbe', 'Réseau envoyé', 4, debit]].map(([q, ...a]) => new Courbe($(q), ...a));

/* ---- Tableau des processus ---- */
const COLS = [['nom', 'Programme', 'g nom-p', p => p.nom], ['pid', 'PID', 'm', p => String(p.pid)], ['qui', 'Compte', 'g m', p => p.qui], ['cpu', 'CPU', '', p => pc(p.cpu)], ['mem', 'Mémoire', '', p => octets(p.mem)], ['fils', 'Fils', 'm', p => String(p.fils)], ['age', 'Depuis', 'm', p => duree(p.age)], ['etat', 'État', 'g m', p => p.etat]];
let tri = ['cpu', -1], D = null, tous = false;
const completer = v => { if (v === tous) return; tous = v; $('#tous').setAttribute('aria-pressed', v); tour(); };
$('thead tr').append(...COLS.map(([k, t, c]) => { const b = el('button', '', t); b.type = 'button'; b.onclick = () => { tri = tri[0] === k ? [k, -tri[1]] : [k, ['nom', 'qui', 'etat', 'pid'].includes(k) ? 1 : -1]; tableau(); if (!['cpu', 'mem'].includes(k)) completer(true); }; const h = el('th', c.replace('nom-p', ''), b); h.scope = 'col'; return h; }));
$('#filtre').oninput = () => { tableau(); if ($('#filtre').value) completer(true); }; $('#tous').onclick = () => completer(!tous);
function tableau() {
  const q = $('#filtre').value.trim().toLowerCase(), [k, s] = tri, l = D.processus.filter(p => !q || `${p.nom} ${p.qui} ${p.pid}`.toLowerCase().includes(q)).sort((a, b) => s * (typeof a[k] === 'string' ? a[k].localeCompare(b[k], 'fr') : a[k] - b[k]) || b.mem - a.mem);
  COLS.forEach(([c], i) => { const h = $('thead tr').children[i]; c === k ? h.setAttribute('aria-sort', s < 0 ? 'descending' : 'ascending') : h.removeAttribute('aria-sort'); });
  const v = el('td', 'vide', 'Aucun processus ne correspond.'); v.colSpan = COLS.length;
  $('tbody').replaceChildren(...(l.length ? l.map(p => { const r = el('tr', '', ...COLS.map(([, , c, f]) => el('td', c, f(p)))); r.firstChild.title = p.nom; return r; }) : [el('tr', '', v)]));
}

/* ---- Affichage ---- */
const jauge = (t, v) => { const i = el('i'); i.style.width = v + '%'; return el('div', 'jauge' + (v >= HAUT ? ' haut' : ''), el('span', '', t), el('div', 'barre', i), el('span', '', Math.round(v) + ' %')); };
function rendre() {
  const { cpu, memoire: m, flux: f } = D; $('#mesures').hidden = false; texte($('#resume'), `Allumé depuis ${duree(D.uptime)}`);
  texte($('#cpu h2 b'), pc(cpu.total)); $('#coeurs').replaceChildren(...cpu.coeurs.map((v, i) => jauge('C' + i, v)));
  texte($('#cpu .petit'), `Charge ${D.charge.map(v => nb(v, 2)).join(' · ')} sur 1, 5 et 15 min, pour ${cpu.coeurs.length} cœurs` + (cpu.vole >= 1 ? `. ${pc(cpu.vole)} pris par l’hébergeur` : ''));
  texte($('#memoire h2 b'), pc(100 * m.utilise / m.total)); $('#memoire dl').replaceChildren(...[['Utilisée', m.utilise], ['Disponible', m.disponible], ['Cache', m.cache], ['Total', m.total]].concat(m.swap_total ? [['Swap', m.swap, m.swap_total]] : []).flatMap(([t, v, sur]) => [el('dt', '', t), el('dd', '', octets(v) + (sur ? ' sur ' + octets(sur) : ''))]));
  $('#volumes').replaceChildren(...D.disques.map(d => { const i = el('i'), h = d.pc >= HAUT; i.style.width = d.pc + '%'; return el('div', 'volume' + (h ? ' haut' : ''), el('div', 'rang', el('span', '', d.nom), el('span', '', ...(h ? [el('em', '', 'presque plein'), ' '] : []), `${pc(d.pc)}, ${octets(d.libre)} libres`)), el('div', 'barre', i)); }));
  for (const [q, v] of [['#disques .paire>:first-child b', f.lu], ['#disques .paire>:last-child b', f.ecrit], ['#reseau .paire>:first-child b', f.recu], ['#reseau .paire>:last-child b', f.envoye]]) texte($(q), debit(v));
  texte($('#reseau .petit'), `Depuis l’allumage : ${octets(f.rx)} reçus, ${octets(f.tx)} envoyés`); for (const c of [cCpu, cMem, cLu, cEc, cRx, cTx]) c.donner(points);
  texte($('#processus h2 b'), tous || D.demo ? String(D.nb_processus) : `les plus gourmands sur ${D.nb_processus}`); tableau();
}
const alerte = (...n) => { const t = n.map(x => x.textContent ?? x).join(''); if ($('#alerte').textContent !== t) $('#alerte').replaceChildren(...n); };

/* ---- Lecture, en économisant les données : un résumé léger à chaque tour ; l'historique une fois, la liste complète seulement si on la demande ---- */
const REPIT = 5 * 60e3, LENT = 30, demo = params.has('demo') && await import('./vps-demo.js'); let points = [], minuteur, geste = Date.now(), octetsLus = 0;
const rythme = $('#rythme select'); rythme.value = String(lire('rythme') || (navigator.connection?.saveData ? LENT : 5)); rythme.onchange = () => { try { localStorage.setItem('pl-rythme', rythme.value); } catch { /* stockage refusé */ } tour(); };
new PerformanceObserver(l => { for (const e of l.getEntries()) octetsLus += e.transferSize || 0; }).observe({ type: 'resource', buffered: true });
const intervalle = () => Date.now() - geste > REPIT ? Math.max(LENT, +rythme.value) : +rythme.value;   // page laissée ouverte sans y toucher : on ralentit
for (const n of ['pointerdown', 'pointermove', 'keydown', 'scroll']) addEventListener(n, () => { const dormait = Date.now() - geste > REPIT; geste = Date.now(); if (dormait) tour(); }, { passive: true, capture: true });
const prendre = async f => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw r; return [await r.json(), Date.parse(r.headers.get('Date')) / 1000]; };
async function donnees() {
  if (demo) { const d = demo.donnees(); points = d.points; return d; }
  const [[d, h], p] = await Promise.all([prendre('vps.json'), tous && prendre('vps-processus.json')]); d.retard = h ? h - d.maj : 0; if (p) d.processus = p[0].processus;
  if (d.point && d.point[0] !== points.at(-1)?.[0]) { if (!points.length || d.point[0] - points.at(-1)[0] > TROU) points = (await prendre('vps-histoire.json'))[0].points; if (d.point[0] > (points.at(-1)?.[0] || 0)) points.push(d.point); points = points.filter(x => x[0] > d.point[0] - FENETRE); }
  return d;
}
let numero = 0;
async function tour() {
  clearTimeout(minuteur); if (document.hidden) return; const n = ++numero;
  try {
    const d = await donnees(); if (n !== numero) return; D = d; rendre(); alerte(...(d.demo ? ['Démonstration : ces données sont inventées.'] : d.retard > 25 ? [`Les mesures n’arrivent plus depuis ${duree(Math.round(d.retard))}.`] : []));
    texte($('#conso'), (demo ? '' : `${octets(octetsLus)} reçus depuis l’ouverture. `) + (intervalle() > +rythme.value ? `Page inactive : une mise à jour toutes les ${LENT} s.` : 'En pause quand la page est cachée, ralentie après 5 min sans y toucher.'));
  } catch (e) {
    if (n !== numero) return;
    if (e.status === 404 && !location.pathname.startsWith('/moi/')) { const a = el('a', '', 'Se connecter'); a.href = '/moi/vps.html'; return alerte('L’état du serveur est réservé au propriétaire. ', a); }
    alerte(e.status === 404 ? 'Aucune mesure pour l’instant : la collecte n’est pas lancée sur le serveur.' : 'Mesures illisibles. Recharge la page : ta connexion a peut-être expiré.'); if (!e.status) console.error(e);
  }
  minuteur = setTimeout(tour, intervalle() * 1000);
}
document.onvisibilitychange = tour; tour();
