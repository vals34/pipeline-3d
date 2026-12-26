"""Écrit des données publiques inventées pour outils/vitrine.mjs : python3 outils/donnees_vitrine.py DOSSIER
Elles passent par le vrai filtre de hote/collecte.py : ce que le navigateur vérifie est ce que la vitrine recevrait."""
import json, os, pathlib, sys, tempfile, time
R = pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R / "hote"))
with tempfile.TemporaryDirectory() as d:
    c = pathlib.Path(d) / "config.json"; c.write_text(json.dumps({"compte": "demo", "hote": "page.example.org", "etat": d})); os.environ["PIPELINE_CONFIG"] = str(c); import collecte
t = int(time.time()); cle = "demo/boutique#12"
agent = lambda role, actif, quoi: {"id": role, "role": role, "profil": "secret", "origine": "conversation", "modele": "modèle-exemple", "debut": t - 200, "fin": None if actif else t - 60, "actif": actif, "cout": .5, "gestes": [{"ts": t - 5, "quoi": quoi}]}
prive = {"maj": t, "sources": [], "boucle_active": True, "google": True, "sujets": [], "journal": [], "resultats": [], "propositions": [], "crons_en_cours": [],
         "evenements": [{"ts": t - 60 + 20 * n, "cle": cle, "etape": e, "etat": s, "detail": "", "url": "https://github.com/demo/boutique/issues/12"} for n, (e, s) in enumerate((("prise", "ok"), ("code", "debut")))],
         "agents": [agent("Claude", False, "lit panier.js"), agent("Hermes", True, "lance les tests")], "sessions": {"sessions": 21, "sous_agents": 34, "tokens": 48_000_000, "cout": 1.27},
         "crons": [{"nom": "radar-issue-fix", "actif": True, "derniere": None, "prochaine": None, "etat": "ok"}], "github": [{"genre": "issue", "depot": "boutique", "numero": 12, "titre": "Le panier se vide", "url": "https://github.com/demo/boutique/issues/12", "maj": "", "labels": ["agent:wip"]}],
         "environnements": [{"nom": "prod-boutique", "genre": "production", "hote": "boutique.example.org", "pret": True, "code": False, "cree": ""}], "depots": [{"nom": "demo/boutique", "public": True}],
         "pipelines": [json.loads((R / "site/principal.json").read_text())]}
s = pathlib.Path(sys.argv[1]); s.mkdir(parents=True, exist_ok=True); (s / "data.json").write_text(json.dumps(collecte.publique(prive), ensure_ascii=False))
