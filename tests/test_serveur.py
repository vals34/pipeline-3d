import gzip, http.client, json, os, pathlib, socket, subprocess, sys, tempfile, time, unittest
R = pathlib.Path(__file__).resolve().parent.parent; O = "https://exemple.test"

class Serveur(unittest.TestCase):
    def env(self): return {"BOITE": str(self.b)}
    def setUp(self):
        t = tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); d = pathlib.Path(t.name); self.b = d / "boite"; self.b.mkdir(); (d / "donnees").mkdir(); (d / "donnees/data.json").write_text('{"a":1}'); (d / "secret.json").write_text("{}")
        with socket.socket() as s: s.bind(("127.0.0.1", 0)); self.port = s.getsockname()[1]
        p = subprocess.Popen([sys.executable, str(R / "serveur/serveur.py")], env={**os.environ, "SITE": str(R / "site"), "DONNEES": str(d / "donnees"), "ORIGINE": O, "PORT": str(self.port), **self.env()})
        self.addCleanup(p.wait); self.addCleanup(p.kill)
        for _ in range(100):
            try: self.req("GET", "/sante"); break
            except OSError: time.sleep(.05)
    def req(self, m, u, corps=None, **h):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5); c.request(m, u, corps, {k.replace("_", "-"): v for k, v in h.items()}); r = c.getresponse(); b = r.read(); c.close(); return r, b
    def agir(self, corps='{"type":"proposer"}', **h):
        return self.req("POST", "/api/action", corps, **{"Origin": O, "X_Pipeline": "1", "Content_Type": "application/json", **h})[0].status
    def depots(self): return [f for f in self.b.iterdir() if f.suffix == ".json"]
    def test_page(self):
        r, b = self.req("GET", "/", Accept_Encoding="gzip"); self.assertEqual(r.status, 200); self.assertIn(b"<title>", gzip.decompress(b)); self.assertIn("script-src 'self'", r.getheader("Content-Security-Policy"))
        self.assertEqual(self.req("GET", "/", If_None_Match=r.getheader("ETag"))[0].status, 304)
        self.assertEqual(self.req("GET", "/data.json")[1], b'{"a":1}'); self.assertTrue((self.b / "vu").exists())
    def test_chemins_interdits(self):
        for u in ("/../secret.json", "/%2e%2e/secret.json", "//etc/passwd", "/.git/config", "/absent.js", "/vendor", "/boite"):
            with self.subTest(u): self.assertEqual(self.req("GET", u)[0].status, 404)
    def test_action(self):
        self.assertEqual(self.agir(), 202); self.assertEqual(json.loads(self.depots()[0].read_text()), {"type": "proposer"})
    def test_refus(self):
        self.assertEqual([self.agir(Origin="https://autre.test"), self.agir(X_Pipeline="0"), self.agir(Content_Type="text/plain"), self.agir("pas du json"), self.agir("[]"), self.agir(Content_Length="70000")], [403, 403, 403, 400, 400, 400])
        self.assertEqual(self.depots(), [])
    def test_trop(self): self.assertEqual([self.agir() for _ in range(31)][-2:], [202, 429])

class Vitrine(Serveur):
    """Sans boîte : on lit, on ne demande rien."""
    def env(self): return {}
    def test_page(self): self.assertEqual(self.req("GET", "/data.json")[0].status, 200); self.assertFalse((self.b / "vu").exists())
    def test_action(self): self.assertEqual([self.agir(), self.req("POST", "/moi/api/action", "{}")[0].status], [405, 405]); self.assertEqual(self.depots(), [])
    test_refus = test_trop = test_action

class Espace(Serveur):
    """Sous /moi : rien ne répond en dehors du chemin protégé, ni à quelqu'un d'autre que le propriétaire."""
    MOI = {"X_Forwarded_Email": "moi@exemple.test"}
    def env(self): return {"BOITE": str(self.b), "PREFIXE": "/moi", "PROPRIETAIRE": "Moi@exemple.test"}
    def lire(self, *us, **h): return [self.req("GET", u, **h)[0].status for u in us]
    def poster(self, **h): return self.req("POST", "/moi/api/action", '{"type":"proposer"}', **{"Origin": O, "X_Pipeline": "1", "Content_Type": "application/json", **h})[0].status
    def test_page(self):
        r = self.req("GET", "/moi", **self.MOI)[0]; self.assertEqual((r.status, r.getheader("Location")), (308, "/moi/")); self.assertEqual(self.lire("/moi/", "/moi/app.js", "/moi/data.json", **self.MOI), [200] * 3)
        self.assertEqual(self.lire("/", "/data.json", "/moix/data.json", "/moi/../data.json", **self.MOI), [404] * 4)
    def test_chemins_interdits(self): self.assertEqual(self.lire("/moi/../secret.json", "/moi/%2e%2e/secret.json", "/moi/.git/config", "/moi/absent.js", **self.MOI), [404] * 4)
    def test_action(self): self.assertEqual(self.agir(**self.MOI), 400); self.assertEqual(self.poster(**self.MOI), 202); self.assertEqual(len(self.depots()), 1)
    def test_refus(self):
        for n, h in {"sans connexion": {}, "autre compte": {"X_Forwarded_Email": "autre@exemple.test"}, "adresse vide": {"X_Forwarded_Email": ""}, "adresse qui contient la bonne": {"X_Forwarded_Email": "moi@exemple.test.pirate.test"}, "deux adresses": {"X_Forwarded_Email": "moi@exemple.test, autre@exemple.test"}, "autre en-tête": {"X_Forwarded_User": "moi@exemple.test"}}.items():
            with self.subTest(n): self.assertEqual(self.lire("/moi", "/moi/", "/moi/app.js", "/moi/data.json", **h), [403] * 4); self.assertEqual(self.poster(**h), 403)
        self.assertEqual([self.poster(**self.MOI, Origin="https://autre.test"), self.poster(**self.MOI, X_Pipeline="0")], [403, 403])
        self.assertEqual(self.depots(), []); self.assertFalse((self.b / "vu").exists())
    def test_trop(self): self.assertEqual([self.poster(**self.MOI) for _ in range(31)][-2:], [202, 429])

if __name__ == "__main__": unittest.main()
