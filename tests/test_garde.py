import base64, hashlib, http.client, json, os, pathlib, re, socket, subprocess, sys, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlencode, urlsplit
R = pathlib.Path(__file__).resolve().parent.parent; CLIENT, COMPTE = "123-abc.apps.googleusercontent.com", "moi@exemple.test"
b = lambda x: base64.urlsafe_b64encode(x if isinstance(x, bytes) else json.dumps(x).encode()).decode().rstrip("=")

class Garde(unittest.TestCase):
    @classmethod
    def setUpClass(c):
        c.t = tempfile.TemporaryDirectory(); c.cles = {}; jwks = []
        for nom, bits in (("bonne", 2048), ("pirate", 2048), ("courte", 1024)):
            f = f"{c.t.name}/{nom}"; subprocess.run(["openssl", "genrsa", "-out", f, str(bits)], check=True, capture_output=True); c.cles[nom] = f
            n = int(subprocess.run(["openssl", "rsa", "-in", f, "-noout", "-modulus"], check=True, capture_output=True, text=True).stdout.split("=")[1], 16)
            if nom != "pirate": jwks.append({"kty": "RSA", "alg": "RS256", "kid": nom, "n": b(n.to_bytes(bits // 8, "big")), "e": "AQAB"})
        class F(BaseHTTPRequestHandler):
            def do_GET(s): d = json.dumps({"keys": jwks}).encode(); s.send_response(200); s.send_header("Content-Length", str(len(d))); s.end_headers(); s.wfile.write(d)
            def log_message(s, *a): pass
        c.faux = HTTPServer(("127.0.0.1", 0), F); threading.Thread(target=c.faux.serve_forever, daemon=True).start()
        with socket.socket() as s: s.bind(("127.0.0.1", 0)); c.port = s.getsockname()[1]
        c.env = {**os.environ, "HOTE": "page.test", "CLIENT": CLIENT, "COMPTES": f"Second@exemple.test, {COMPTE}", "CLE": "k" * 40, "PORT": str(c.port), "CERTS": f"http://127.0.0.1:{c.faux.server_port}/"}
        c.p = subprocess.Popen([sys.executable, str(R / "garde/garde.py")], env=c.env, stdout=subprocess.DEVNULL)
        for _ in range(100):
            try: c.req("GET", "/sante"); break
            except OSError: time.sleep(.05)
    @classmethod
    def tearDownClass(c): c.p.kill(); c.p.wait(); c.faux.shutdown(); c.faux.server_close(); c.t.cleanup()
    @classmethod
    def req(c, m, u, corps=None, **h):
        x = http.client.HTTPConnection("127.0.0.1", c.port, timeout=5); x.request(m, u, corps, {k.replace("_", "-"): v for k, v in h.items()}); r = x.getresponse(); d = r.read().decode(); x.close(); return r, d
    def partir(self, suite="/moi/"):
        r = self.req("GET", "/__garde/entrer?" + urlencode({"suite": suite}))[0]; q = parse_qs(urlsplit(r.getheader("Location")).query); return r.getheader("Set-Cookie").split(";")[0], q["state"][0], q["nonce"][0], q
    def jeton(self, nonce, cle="bonne", kid=None, alg="RS256", **k):
        t = int(time.time()); c = {"iss": "https://accounts.google.com", "aud": CLIENT, "azp": CLIENT, "iat": t, "exp": t + 3600, "nonce": nonce, "email": COMPTE, "email_verified": True, "sub": "1", **k}
        s = f"{b({'alg': alg, 'kid': kid or cle})}.{b(c)}"; return s + "." + b(subprocess.run(["openssl", "dgst", "-sha256", "-sign", self.cles[cle]], input=s.encode(), check=True, capture_output=True).stdout)
    def rentrer(self, cookie, etat, jeton): return self.req("POST", "/__garde/retour", urlencode({"state": etat, "id_token": jeton}), Cookie=cookie, Content_Type="application/x-www-form-urlencoded")[0]
    def session(self, r): return next((c.split(";")[0] for c in r.headers.get_all("Set-Cookie", []) if c.startswith("__Host-garde=")), None)

    def test_bon_compte(self):
        c, e, n, q = self.partir("/moi/?style=erekir"); self.assertEqual((q["redirect_uri"], q["response_type"]), (["https://page.test/__garde/retour"], ["id_token"]))
        r = self.rentrer(c, e, self.jeton(n)); self.assertEqual((r.status, r.getheader("Location")), (303, "/moi/?style=erekir")); s = self.session(r)
        self.assertEqual(self.req("GET", "/verif", Cookie=s)[0].status, 200)
        fin, sig = s.split("=")[1].split(".")
        for faux in (f"__Host-garde={int(fin) + 9}.{sig}", f"__Host-garde={fin}.{'0' * 64}", s + "; " + s, "__Host-garde=", "__Host-garde=" + e): self.assertEqual(self.req("GET", "/verif", Cookie=faux)[0].status, 401)
    def test_refus(self):
        t = int(time.time()); cas = {"autre compte": {"email": "autre@exemple.test"}, "non vérifié": {"email_verified": False}, "vérifié en texte": {"email_verified": "true"}, "autre site": {"aud": "x"}, "autre site azp": {"azp": "x"}, "émetteur": {"iss": "https://pirate.test"}, "périmé": {"exp": t - 5}, "vieux": {"iat": t - 4000},
               "clé pirate": {"cle": "pirate", "kid": "bonne"}, "clé inconnue": {"cle": "pirate"}, "clé courte": {"cle": "courte"}, "alg none": {"alg": "none"}, "alg HS256": {"alg": "HS256"}, "nonce": {"nonce": "x"}}
        for nom, k in cas.items():
            with self.subTest(nom): c, e, n, _ = self.partir(); r = self.rentrer(c, e, self.jeton(**{"nonce": n, **k})); self.assertEqual(r.status, 403); self.assertIsNone(self.session(r))
    def test_deuxieme_compte(self): c, e, n, _ = self.partir(); self.assertEqual(self.rentrer(c, e, self.jeton(n, email="second@exemple.test")).status, 303)
    def test_retour_vole(self):
        c, e, n, _ = self.partir(); c2 = self.partir()[0]; j = self.jeton(n)
        for a in ((c2, e, j), ("", e, j), (c, e[:-1] + ("0" if e[-1] != "0" else "1"), j), (c, "", j), (c, e, ""), (c, e, "a.b.c"), (c, e, j[:-6] + "AAAAAA"), (c, e, j.rsplit(".", 1)[0] + ".")): self.assertEqual(self.rentrer(*a).status, 403)
    def test_page_et_suite(self):
        r, d = self.req("GET", "/verif", Accept="text/html", X_Forwarded_Uri='/moi/"><script>'); self.assertEqual(r.status, 401); self.assertIn("Se connecter avec Google", d); self.assertNotIn("<script", d); self.assertNotIn(COMPTE, d)
        self.assertEqual(self.req("GET", "/verif")[1], "")
        for s in ("https://pirate.test", "//pirate.test", "/moi/../x", "/autre", "/moi\\x"): c, e, n, _ = self.partir(s); self.assertEqual(self.rentrer(c, e, self.jeton(n)).getheader("Location"), "/moi/")
    def test_sortir(self): self.assertEqual([self.req("POST", "/__garde/sortir", "", Origin=o)[0].status for o in ("https://pirate.test", "https://page.test")], [403, 303])
    def test_reglages_manquants(self):
        for k in ({"CLIENT": ""}, {"COMPTES": " , "}, {"COMPTES": "pas-une-adresse"}, {"CLE": "court"}): self.assertNotEqual(subprocess.run([sys.executable, str(R / "garde/garde.py")], env={**self.env, **k}, capture_output=True, timeout=10).returncode, 0)

if __name__ == "__main__": unittest.main()
