import json, os, pathlib, subprocess, sys, tempfile, unittest
R = pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R / "hote"))
from actions import Atelier, corps
from modele import Refus, pipeline, resume

def pipe(**k):
    return {"id": "p1", "nom": "Boutique", "depot": "moi/boutique", "objectif": "Ajouter un panier",
            "blocs": [{"id": "a", "type": "issue", "nom": "Issue", "note": "", "x": 0, "z": 0}, {"id": "b", "type": "hermes", "nom": "Hermes", "note": "Fais simple", "x": 5, "z": 0}],
            "liens": [{"de": "a", "vers": "b"}], **k}

class Modele(unittest.TestCase):
    def test_champs_inconnus_retires(self):
        p = pipeline(pipe(pirate=1)); self.assertNotIn("pirate", p); self.assertEqual(p["liens"][0]["retour"], False)
    def test_refus(self):
        b = pipe()["blocs"]
        for k in ({"id": "../x"}, {"nom": ""}, {"nom": "x" * 51}, {"blocs": []}, {"blocs": [b[0], b[0]]}, {"blocs": [{**b[0], "type": "shell"}]}, {"blocs": [{**b[0], "x": float("nan")}], "liens": []},
                  {"blocs": [{**b[0], "x": True}], "liens": []}, {"liens": [{"de": "a", "vers": "z"}]}, {"liens": [{"de": "a", "vers": "a"}]}, {"liens": [{"de": [], "vers": "a"}]}, {"blocs": b * 21}):
            with self.subTest(k), self.assertRaises(Refus): pipeline(pipe(**k))
    def test_resume(self):
        a, b = pipeline(pipe()), pipe(); b["blocs"].append({"id": "c", "type": "tests", "nom": "Essais", "x": 9, "z": 0}); b["liens"].append({"de": "b", "vers": "c"})
        s = resume(a, pipeline(b)); self.assertIn("ajouté : Essais", s); self.assertIn("lien ajouté : Hermes vers Essais", s); self.assertIn("nouveau", resume(None, a))

class Actions(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); self.d = pathlib.Path(t.name); self.issues = []
        def issue(depot, titre, texte): self.issues.append((depot, titre, texte)); n = len(self.issues); return f"https://github.com/{depot}/issues/{n}", f"{depot}#{n}"
        self.at = Atelier(self.d / "etat", self.d / "boite", R / "site/principal.json", self.d / "journal.md", lambda: [{"nom": "moi/boutique"}], issue); self.n = 0
    def poster(self, a):
        self.n += 1; i = f"{self.n:032x}"; (self.d / "boite" / f"{i}.json").write_text(json.dumps(a)); self.at.relever()
        return next(r for r in self.at.resultats() if r["id"] == i)
    def test_enregistrer_retirer_remettre(self):
        self.assertEqual(self.poster({"type": "enregistrer", "pipeline": pipe()})["etat"], "ok")
        self.poster({"type": "supprimer", "id": "p1"}); self.assertTrue(self.at.trouver("p1")["supprime"])
        self.poster({"type": "restaurer", "id": "p1"}); self.assertFalse(self.at.trouver("p1")["supprime"])
    def test_principal_protege(self):
        for a in ({"type": "enregistrer", "pipeline": pipe(id="principal")}, {"type": "supprimer", "id": "principal"}, {"type": "lancer", "id": "principal"}): self.assertEqual(self.poster(a)["etat"], "refus")
    def test_proposition_au_journal(self):
        avant = self.at.trouver("principal"); r = self.poster({"type": "proposer", "pipeline": pipe(id="principal"), "message": "Mon jeton\n## faux titre ghp_abcdefghijklmnop"})
        self.assertEqual(r["etat"], "ok"); self.assertEqual(self.at.trouver("principal"), avant)   # rien ne change avant la réponse
        j = (self.d / "journal.md").read_text(); self.assertIn("PROPOSITION 1", j); self.assertNotIn("ghp_", j); self.assertNotIn("\n## faux", j)
    def test_lancer(self):
        self.poster({"type": "enregistrer", "pipeline": pipe()}); r = self.poster({"type": "lancer", "id": "p1"})
        self.assertEqual(r["etat"], "ok"); self.assertIn("1. **Issue**", self.issues[0][2]); self.assertEqual(self.at.trouver("p1")["demandes"][0]["cle"], "moi/boutique#1")
        self.poster({"type": "enregistrer", "pipeline": pipe()}); self.assertEqual(len(self.at.trouver("p1")["demandes"]), 1)
    def test_lancer_refuse(self):
        for k in ({"depot": "autre/depot"}, {"objectif": ""}, {"objectif": "clé sk-abcdefghijklmnop"}, {"objectif": "écris à moi@exemple.fr"}):
            self.poster({"type": "enregistrer", "pipeline": pipe(**k)})
            with self.subTest(k): self.assertEqual(self.poster({"type": "lancer", "id": "p1"})["etat"], "refus")
        self.assertEqual(self.issues, [])
    def test_limite_du_jour(self):
        self.poster({"type": "enregistrer", "pipeline": pipe()}); e = [self.poster({"type": "lancer", "id": "p1"})["etat"] for _ in range(9)]
        self.assertEqual(e, ["ok"] * 8 + ["refus"]); self.assertEqual(len(self.issues), 8)
    def test_jamais_deux_fois(self):
        self.poster({"type": "enregistrer", "pipeline": pipe()}); self.poster({"type": "lancer", "id": "p1"}); self.n -= 1; self.poster({"type": "lancer", "id": "p1"}); self.assertEqual(len(self.issues), 1)
    def test_coupure(self):
        class Coupure(BaseException): pass   # comme un arrêt du programme : « except Exception » ne la voit pas
        self.poster({"type": "enregistrer", "pipeline": pipe()}); normale = self.at.issue
        def coupee(*a): normale(*a); raise Coupure
        self.at.issue = coupee; i = f"{self.n + 1:032x}"
        with self.assertRaises(Coupure): self.poster({"type": "lancer", "id": "p1"})
        etat = lambda at: next(r for r in at.resultats() if r["id"] == i)
        self.assertEqual(etat(self.at)["etat"], "en_cours")
        at = Atelier(self.d / "etat", self.d / "boite", R / "site/principal.json", None, lambda: [{"nom": "moi/boutique"}], normale)   # redémarrage
        self.assertEqual(at.relever(), 1)   # non nul : la collecte publie aussitôt le nouvel état
        self.assertEqual(etat(at)["etat"], "interrompu"); self.assertIn("avant de recommencer", etat(at)["message"])
        self.assertEqual(len(self.issues), 1); self.assertEqual(list((self.d / "boite").iterdir()), []); self.assertEqual(at.relever(), 0)
    def test_ancienne_action_bloquee(self):
        self.at.resultat({"id": "d" * 32, "ts": 1, "etat": "en_cours", "message": "En cours"})   # son dépôt a déjà été retiré
        self.assertEqual(self.at.relever(), 1); self.assertEqual(self.at.resultats()[0]["etat"], "interrompu")
    def test_depots_pieges(self):
        b = self.d / "boite"; secret = self.d / "secret"; secret.write_text("{}"); os.symlink(secret, b / ("a" * 32 + ".json")); os.mkfifo(b / ("b" * 32 + ".json")); (b / ("c" * 32 + ".json")).write_text("x" * 70000); (b / "autre.json").write_text("{}")
        self.assertEqual(self.at.relever(), 3); self.assertEqual({r["etat"] for r in self.at.resultats()}, {"refus"}); self.assertTrue(secret.exists())
    def test_ordre_avec_boucle(self):
        self.assertIn("1. **Issue**", corps(pipeline(pipe(liens=[{"de": "a", "vers": "b"}, {"de": "b", "vers": "a"}]))))

class Simultane(unittest.TestCase):
    """La collecte (ici) et propositions.py (autre processus) écrivent en même temps dans le même dossier."""
    N = 60
    def setUp(self):
        t = tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); self.d = pathlib.Path(t.name); self.n = 0
        self.conf = self.d / "c.json"; self.conf.write_text(json.dumps({"compte": "moi", "etat": str(self.d / "etat"), "boite": str(self.d / "boite")}))
        self.at = Atelier(self.d / "etat", self.d / "boite", R / "site/principal.json", depots=lambda: [{"nom": "moi/boutique"}], issue=self.issue)
    def issue(self, depot, titre, texte): return f"https://github.com/{depot}/issues/1", f"{depot}#1"
    def poster(self, a):
        self.n += 1; i = f"{self.n:032x}"; (self.d / "boite" / f"{i}.json").write_text(json.dumps(a)); self.at.relever()
        r = next(r for r in self.at.resultats() if r["id"] == i); self.assertEqual(r["etat"], "ok", r)
    def commande(self, code):
        """Lance propositions.py dans un autre processus et attend qu'il soit prêt à écrire."""
        p = subprocess.Popen([sys.executable, "-c", "import sys, contextlib, io; from propositions import main; print('pret', flush=True); sys.stdin.readline()\nwith contextlib.redirect_stdout(io.StringIO()):\n " + code],
                             env={**os.environ, "PIPELINE_CONFIG": str(self.conf), "PYTHONPATH": str(R / "hote")}, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.addCleanup(p.communicate); self.addCleanup(p.kill); self.assertEqual(p.stdout.readline(), "pret\n"); return p
    def partir(self, p): p.stdin.write("\n"); p.stdin.flush()
    def test_aucune_proposition_perdue(self):
        for _ in range(self.N): self.poster({"type": "proposer", "pipeline": pipe(id="principal"), "message": "avant"})
        p = self.commande(f"for n in range(1, {self.N + 1}): assert main(['repondre', str(n), f'réponse {{n}}']) == 0"); self.partir(p)
        for _ in range(self.N): self.poster({"type": "proposer", "pipeline": pipe(id="principal"), "message": "pendant"})
        self.assertEqual(p.wait(60), 0); q = self.at.propositions()
        self.assertEqual([x["num"] for x in q], list(range(1, 2 * self.N + 1)))
        self.assertEqual([x["reponse"] for x in q[:self.N]], [f"réponse {n}" for n in range(1, self.N + 1)])
    def test_aucun_pipeline_perdu(self):
        for n in range(12): self.poster({"type": "proposer", "pipeline": pipe(id=f"a{n}", nom="proposé"), "message": ""}); self.poster({"type": "enregistrer", "pipeline": pipe(id=f"a{n}", nom="autre")})
        p = self.commande("for n in range(1, 13): assert main(['accepter', str(n), 'oui']) == 0"); self.partir(p)
        for n in range(12): self.poster({"type": "enregistrer", "pipeline": pipe(id=f"b{n}")})
        self.assertEqual(p.wait(60), 0); noms = {x["id"]: x["nom"] for x in self.at.pipelines()}
        for n in range(12): self.assertEqual((noms.get(f"a{n}"), noms.get(f"b{n}")), ("proposé", "Boutique"))
    def test_accepter_pendant_un_lancement(self):
        """GitHub peut mettre une minute à répondre : une version acceptée entre-temps reste, et la commande n'attend pas."""
        self.poster({"type": "enregistrer", "pipeline": pipe()}); self.poster({"type": "proposer", "pipeline": pipe(nom="Version acceptée"), "message": ""}); self.poster({"type": "enregistrer", "pipeline": pipe()})
        def issue(*a):
            p = self.commande("assert main(['accepter', '1', 'oui']) == 0"); self.partir(p); self.assertEqual(p.wait(20), 0); return self.issue(*a)
        self.at.issue = issue; self.poster({"type": "lancer", "id": "p1"})
        x = self.at.trouver("p1"); self.assertEqual((x["nom"], len(x["demandes"])), ("Version acceptée", 1))

class Publique(unittest.TestCase):
    def test_rien_de_prive(self):
        with tempfile.TemporaryDirectory() as t:
            c = pathlib.Path(t) / "c.json"; c.write_text(json.dumps({"compte": "moi", "hote": "page.test", "etat": t})); os.environ["PIPELINE_CONFIG"] = str(c); import collecte
            X, e = "PRIVE", lambda d: {"ts": 1, "cle": f"moi/{d}#1", "etape": "code", "etat": "ok", "detail": X, "url": f"https://github.com/moi/{d}/issues/1"}
            g = lambda d: {"genre": "pr", "depot": d, "numero": 1, "titre": d, "url": "", "maj": "", "labels": []}; site = lambda n, h, **k: {"nom": n, "genre": "production", "hote": h, "pret": True, "code": False, "cree": "", **k}
            d = {"maj": 1, "sources": [X], "boucle_active": True, "evenements": [e("ouvert"), e("PRIVE")], "sujets": [X], "journal": [X], "resultats": [X], "propositions": [X], "crons_en_cours": [X], "sessions": {"sessions": 2, "sous_agents": 1, "cout": X, "tokens": X},
                 "agents": [{"id": X, "role": "Claude", "profil": X, "origine": X, "modele": X, "debut": 1, "fin": None, "actif": True, "cout": X, "gestes": [{"ts": 1, "quoi": q} for q in ("lit PRIVE.md", "commande : PRIVE", "lance les tests", X)]}],
                 "crons": [{"nom": n, "actif": True, "derniere": "", "prochaine": "", "etat": "ok"} for n in ("suivi-pr", X)], "github": [g("ouvert"), g(X)], "depots": [{"nom": "moi/ouvert", "public": True}, {"nom": "moi/PRIVE", "public": False}],
                 "environnements": [site("prod-ouvert", "a.test"), site("prod-PRIVE", "PRIVE.test"), site("prod-ouvert", "PRIVE.test", code=True), site("prod-page", "page.test")],
                 "pipelines": [pipe(id="principal", depot=X, objectif=X, blocs=[{**b, "note": X} for b in pipe()["blocs"]]), pipe(nom=X)]}
            v = collecte.publique(d); self.assertNotIn(X, json.dumps(v)); self.assertEqual((len(v["evenements"]), len(v["github"]), len(v["environnements"]), len(v["pipelines"])), (1, 0, 2, 1))
            for x in ("ouvert", "a.test", "page.test", "https://", "moi/"): self.assertNotIn(x, json.dumps(v))   # ni nom, ni adresse, ni lien, même pour un dépôt public
            self.assertEqual([g["quoi"] for g in v["agents"][0]["gestes"]], ["lit un fichier", "travaille", "lance les tests", "travaille"])
            self.assertEqual(collecte.publique({**d, "depots": []})["evenements"], [])   # visibilité inconnue : rien ne sort

if __name__ == "__main__": unittest.main()
