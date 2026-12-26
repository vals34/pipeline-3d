import gzip, http.client, json, os, pathlib, re, socket, subprocess, sys, tempfile, time, unittest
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
    def test_versions(self):
        p = getattr(self, "prefixe", ""); h = self.req("GET", p + "/")[1].decode(); l = re.findall(r'(?:href|src)="(v-[0-9a-f]{12}/[^"]+)"', h); self.assertEqual(sorted(x.split("/", 1)[1] for x in l), ["app.js", "icone.svg", "style.css", "vendor/pixelify.woff2"])
        for x in l + [l[0].split("/")[0] + "/scene.js"]: r = self.req("GET", f"{p}/{x}")[0]; self.assertEqual((r.status, "immutable" in r.getheader("Cache-Control")), (200, True))
        self.assertEqual(self.req("GET", p + "/")[0].getheader("Cache-Control"), "no-cache")
        for x in ("/v-000000000000/app.js", "/" + l[0].split("/")[0] + "/../secret.json", "/" + l[0].split("/")[0] + "/data.json"): r = self.req("GET", p + x)[0]; self.assertEqual((r.status, r.getheader("Cache-Control")), (404, "no-store"))
    def test_serveur(self):
        p = getattr(self, "prefixe", ""); h = self.req("GET", p + "/vps.html")[1].decode(); self.assertEqual(len(re.findall(r'(?:href|src)="v-[0-9a-f]{12}/(?:icone.svg|style.css|vps.css|vps.js)"', h)), 4)
        self.assertEqual(self.req("GET", p + "/vps.json")[0].status, 404); self.assertEqual((self.b / "vu-vps").exists(), "BOITE" in self.env())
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
    """Sous /moi : rien ne répond en dehors du chemin protégé."""
    prefixe = "/moi"
    def env(self): return {"BOITE": str(self.b), "PREFIXE": "/moi"}
    def test_page(self):
        r = self.req("GET", "/moi")[0]; self.assertEqual((r.status, r.getheader("Location")), (308, "/moi/")); self.assertEqual([self.req("GET", u)[0].status for u in ("/moi/", "/moi/app.js", "/moi/data.json")], [200] * 3)
        self.assertEqual([self.req("GET", u)[0].status for u in ("/", "/data.json", "/moix/data.json", "/moi/../data.json")], [404] * 4)
    def test_action(self): self.assertEqual(self.agir(), 400); self.assertEqual(self.req("POST", "/moi/api/action", '{"type":"proposer"}', Origin=O, X_Pipeline="1", Content_Type="application/json")[0].status, 202)
    test_refus = test_trop = test_action

if __name__ == "__main__": unittest.main()
