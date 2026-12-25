// Données inventées : la page fonctionne ainsi sans serveur, pour la montrer à quelqu'un.
let principal, t0 = Date.now() / 1000, perso = [], props = [];
try { [perso, props] = JSON.parse(localStorage.getItem('pl-demo')) || [[], []]; } catch { /* stockage refusé */ }
const garder = () => { try { localStorage.setItem('pl-demo', JSON.stringify([perso, props])); } catch { /* idem */ } };
const SUITE = [['prise', 'Hermes', 'confie une tâche à un sous-agent'], ['code', 'sous-agent', 'modifie panier.js'], ['code', 'sous-agent', 'lance les tests'], ['ci', 'Hermes', 'surveille les tests GitHub'], ['relecture', 'Claude', 'relit le changement'], ['fusion', 'Hermes', 'note son avancée'], ['production', 'Hermes', 'vérifie une page']];
export async function donnees() {
  principal ||= await (await fetch('principal.json')).json(); const t = Math.floor(Date.now() / 1000), n = Math.floor(Math.max(0, t - t0) / 7) % SUITE.length, [etape, role, quoi] = SUITE[n], cle = 'demo/boutique#12';
  const agent = (id, r, actif, q, o) => ({ id, role: r, profil: '', origine: o, modele: 'modèle-exemple', debut: t - 200, fin: actif ? null : t - 60, actif, cout: .004, gestes: [{ ts: t - 2, quoi: q }, { ts: t - 21, quoi: 'cherche dans le code' }, { ts: t - 48, quoi: 'lit README.md' }] });
  return { demo: true, maj: t, sources: [], boucle_active: true, agents: [agent('a', 'Claude', role === 'Claude', 'relit le changement', 'conversation avec toi'), agent('b', 'Hermes', role !== 'Claude', role === 'Hermes' ? quoi : 'attend ses sous-agents', 'demande de Claude'), agent('c', 'sous-agent', role === 'sous-agent', quoi, 'envoyé par Hermes')],
    evenements: [...SUITE.slice(0, n).map((x, i) => ({ ts: t - (n - i) * 7, cle, etape: x[0], etat: 'ok', detail: '', url: '' })), { ts: t, cle, etape, etat: 'debut', detail: '', url: '' }, { ts: t - 9000, cle: 'demo/blog#4', etape: 'cloture', etat: 'ok', detail: '', url: '' }],
    sujets: [], sessions: { sessions: 21, sous_agents: 34, tokens: 48e6, cout: 1.27 }, crons: [{ nom: 'radar-issue-fix', actif: true, derniere: new Date((t - 100) * 1e3), prochaine: new Date((t + 200) * 1e3), etat: 'ok' }], crons_en_cours: [], journal: [],
    github: [{ genre: 'issue', depot: 'boutique', numero: 12, titre: 'Le panier se vide au rechargement', url: '', labels: ['agent:wip'] }, { genre: 'pr', depot: 'comptes', numero: 7, titre: 'Connexion par lien magique', url: '', labels: ['agent:review'] }],
    environnements: [{ nom: 'boutique', genre: 'production', hote: 'boutique.example.org', pret: true, cree: new Date() }], depots: [{ nom: 'demo/boutique', public: true }, { nom: 'demo/comptes', public: false }], pipelines: [principal, ...perso], propositions: props, resultats: [] };
}
export async function agir(a) {
  const mettre = p => { const i = perso.findIndex(x => x.id === p.id); i < 0 ? perso.push(p) : perso[i] = { ...perso[i], ...p }; }; let message = 'Fait (démonstration)';
  if (a.type === 'enregistrer') mettre(a.pipeline); if (a.type === 'supprimer') { agir.pris = perso.find(p => p.id === a.id); perso = perso.filter(p => p.id !== a.id); } if (a.type === 'restaurer' && agir.pris) mettre(agir.pris);
  if (a.type === 'proposer') { if (a.pipeline.id !== 'principal') mettre(a.pipeline); props.push({ num: props.length + 1, ts: Date.now() / 1e3, pipeline: a.pipeline.id, nom: a.pipeline.nom, resume: 'démonstration', message: a.message, etat: 'envoyee', reponse: '' }); message = 'Proposition gardée sur cet appareil (démonstration)'; }
  if (a.type === 'lancer') message = 'Rien n’est lancé en démonstration'; garder(); return { etat: 'ok', message };
}
