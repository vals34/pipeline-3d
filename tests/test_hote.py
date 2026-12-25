import json, os, pathlib, sys, tempfile, unittest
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
    def test_depots_pieges(self):
        b = self.d / "boite"; secret = self.d / "secret"; secret.write_text("{}"); os.symlink(secret, b / ("a" * 32 + ".json")); os.mkfifo(b / ("b" * 32 + ".json")); (b / ("c" * 32 + ".json")).write_text("x" * 70000); (b / "autre.json").write_text("{}")
        self.assertEqual(self.at.relever(), 3); self.assertEqual({r["etat"] for r in self.at.resultats()}, {"refus"}); self.assertTrue(secret.exists())
    def test_ordre_avec_boucle(self):
        self.assertIn("1. **Issue**", corps(pipeline(pipe(liens=[{"de": "a", "vers": "b"}, {"de": "b", "vers": "a"}]))))

if __name__ == "__main__": unittest.main()
