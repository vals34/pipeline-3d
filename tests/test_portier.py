"""La connexion, avec le vrai oauth2-proxy, les réglages mis en ligne et un faux Google local. OAUTH2_PROXY = chemin du programme ; sans lui, ces essais sont sautés."""
import base64, hashlib, http.client, http.server, json, os, pathlib, shutil, socket, subprocess, sys, tempfile, threading, time, unittest
from urllib.parse import parse_qs, urlencode, urlsplit
R = pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R / "deploiement")); import portier
PROG, HOTE, CLIENT, MOI = os.environ.get("OAUTH2_PROXY") or shutil.which("oauth2-proxy"), "exemple.test", "essai.apps.googleusercontent.com", "moi@exemple.test"
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()

def port():
    with socket.socket() as s: s.bind(("127.0.0.1", 0)); return s.getsockname()[1]
def openssl(*a, **k): return subprocess.run(["openssl", *a], check=True, capture_output=True, **k).stdout

class Google(http.server.BaseHTTPRequestHandler):
    """Juste ce qu'il faut d'OpenID Connect ; « jeton » règle ce que le prochain jeton contient."""
    def log_message(self, *a): pass
    def js(self, d, code=200):
        c = json.dumps(d).encode(); self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(c))); self.end_headers(); self.wfile.write(c)
    def do_GET(self):
        s, u = self.server, urlsplit(self.path)
        if u.path == "/cles": return self.js({"keys": [{"kty": "RSA", "alg": "RS256", "use": "sig", "kid": "k", "n": s.n, "e": "AQAB"}]})
        self.js({"issuer": s.url, "authorization_endpoint": s.url + "/auth", "token_endpoint": s.url + "/jeton", "jwks_uri": s.url + "/cles", "id_token_signing_alg_values_supported": ["RS256"], "code_challenge_methods_supported": ["S256"]})
    def do_POST(self):
        s = self.server; q = {k: v[0] for k, v in parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode()).items()}
        if b64(hashlib.sha256(q.get("code_verifier", "").encode()).digest()) != s.demande["code_challenge"]: return self.js({"error": "invalid_grant"}, 400)
        t = int(time.time()); c = {"iss": s.url, "aud": CLIENT, "sub": "1", "email": MOI, "email_verified": True, "iat": t, "exp": t + 3600, "nonce": s.demande["nonce"], **s.jeton}
        x = b64(b'{"alg":"RS256","kid":"k"}') + "." + b64(json.dumps(c).encode()); self.js({"access_token": "a", "token_type": "Bearer", "expires_in": 3600, "id_token": x + "." + b64(openssl("dgst", "-sha256", "-sign", s.cle, input=x.encode()))})

@unittest.skipUnless(PROG, "oauth2-proxy absent")
class Portier(unittest.TestCase):
    @classmethod
    def setUpClass(c):
        t = tempfile.TemporaryDirectory(); c.addClassCleanup(t.cleanup); d = pathlib.Path(t.name); c.boite = d / "boite"
        for n in ("boite", "donnees", "secrets"): (d / n).mkdir()
        (d / "donnees/data.json").write_text('{"prive":1}'); (d / "secrets/client-secret").write_text("s"); (d / "secrets/cookie-secret").write_bytes(b"k" * 32); (d / "secrets/comptes").write_text(MOI)
        for n in ("cle", "fausse"): openssl("genrsa", "-out", str(d / n), "2048")
        g = c.google = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Google); g.url = f"http://127.0.0.1:{g.server_port}"; g.jeton = {}; g.bonne, g.fausse = str(d / "cle"), str(d / "fausse"); g.cle = g.bonne
        g.n = b64(bytes.fromhex(openssl("rsa", "-in", g.cle, "-noout", "-modulus").decode().strip().split("=")[1])); threading.Thread(target=g.serve_forever, daemon=True).start(); c.addClassCleanup(g.server_close); c.addClassCleanup(g.shutdown)
        pw, c.port = port(), port()
        change = {"--oidc-issuer-url": g.url, "--http-address": f"127.0.0.1:{c.port}"}   # tout le reste est ce qui part en ligne
        a = [f"{k}={change.get(k, v)}" for k, v in (x.split("=", 1) for x in portier.arguments(HOTE, CLIENT, d / "secrets", f"http://127.0.0.1:{pw}/"))]
        env = {**os.environ, "SITE": str(R / "site"), "DONNEES": str(d / "donnees"), "BOITE": str(c.boite), "PREFIXE": "/moi", "PORT": str(pw), "ORIGINE": f"https://{HOTE}", "PROPRIETAIRE": MOI}
        for x in ([sys.executable, str(R / "serveur/serveur.py")], [PROG, *a]):
            p = subprocess.Popen(x, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); c.addClassCleanup(p.wait); c.addClassCleanup(p.kill)
        for p, u in ((pw, "/sante"), (c.port, "/ping")):
            for _ in range(200):
                try:
                    if c.req("GET", u, p=p)[0].status == 200: break
                except OSError: pass
                time.sleep(.05)
            else: raise RuntimeError(f"{u} ne répond pas")
    def setUp(self): self.google.jeton, self.google.cle = {}, self.google.bonne; [f.unlink() for f in self.boite.iterdir()]
    @classmethod
    def req(c, m, u, corps=None, p=None, **h):
        k = http.client.HTTPConnection("127.0.0.1", p or c.port, timeout=10); k.request(m, u, corps, {"Host": HOTE, **{a.replace("_", "-"): v for a, v in h.items()}}); r = k.getresponse(); b = r.read(); k.close(); return r, b
    def cookies(self, r): return "; ".join(v.split(";")[0] for v in r.headers.get_all("Set-Cookie", []) if v.split(";")[0].split("=", 1)[1])
    def depart(self):
        r = self.req("GET", "/moi/")[0]; self.assertEqual(r.status, 302); self.google.demande = q = {k: v[0] for k, v in parse_qs(urlsplit(r.getheader("Location")).query).items()}; return q, self.cookies(r)
    def connexion(self, cle=None, **jeton):
        """Tout le trajet : page, Google, retour. Renvoie (réponse du retour, cookies)."""
        self.google.jeton, self.google.cle = jeton, cle or self.google.bonne; q, c = self.depart()
        r = self.req("GET", "/moi/oauth2/callback?" + urlencode({"code": "x", "state": q["state"]}), Cookie=c)[0]; return r, self.cookies(r)
    def agir(self, **h): return self.req("POST", "/moi/api/action", '{"type":"proposer"}', **{"Origin": f"https://{HOTE}", "X_Pipeline": "1", "Content_Type": "application/json", **h})[0].status
    def ferme(self, **h):
        self.assertEqual([self.req("GET", "/moi/data.json", **h)[0].status, self.agir(**h)], [401, 401]); r, b = self.req("GET", "/moi/", **h); self.assertEqual(r.status, 302); self.assertNotIn(b"<title>Pipeline", b); self.assertEqual(list(self.boite.iterdir()), [])

    def test_proprietaire(self):
        q, _ = self.depart(); self.assertEqual((q["redirect_uri"], q["scope"], q["code_challenge_method"]), (f"https://{HOTE}{portier.RETOUR}", "openid email", "S256")); self.assertTrue(q["nonce"])
        r, c = self.connexion(); self.assertEqual((r.status, r.getheader("Location")), (302, "/moi/"))
        s = next(v for v in r.headers.get_all("Set-Cookie") if v.startswith("__Secure-pipeline=")); [self.assertIn(x, s) for x in ("Path=/moi", "HttpOnly", "Secure", "SameSite=Lax")]
        self.assertEqual(self.req("GET", "/moi/data.json", Cookie=c)[1], b'{"prive":1}'); self.assertEqual(self.agir(Cookie=c), 202)
        self.assertEqual(self.agir(Cookie=c, Origin="https://autre.test"), 403)
        r = self.req("GET", "/moi/oauth2/sign_out?rd=/", Cookie=c)[0]; self.assertEqual((r.status, r.getheader("Location")), (302, "/")); self.assertEqual(self.cookies(r), "")
    def test_sans_connexion(self): self.ferme()
    def test_adresse_inventee(self): self.ferme(X_Forwarded_Email=MOI, X_Forwarded_User=MOI, X_Auth_Request_Email=MOI, Authorization="Bearer x"); self.ferme(Cookie="__Secure-pipeline=" + b64(MOI.encode()))
    def test_adresse_ajoutee(self): _, c = self.connexion(); self.assertEqual(self.req("GET", "/moi/data.json", Cookie=c, X_Forwarded_Email="autre@exemple.test")[0].status, 200)   # le portier écrase l'en-tête du visiteur
    def test_jetons_refuses(self):
        for n, k, j in (("autre compte", None, {"email": "autre@exemple.test"}), ("adresse non vérifiée", None, {"email_verified": False}), ("autre site", None, {"aud": "autre.apps.googleusercontent.com"}), ("autre émetteur", None, {"iss": "https://pirate.test"}),
                        ("périmé", None, {"exp": int(time.time()) - 60}), ("rejoué", None, {"nonce": "ancien"}), ("mauvaise signature", self.google.fausse, {})):
            with self.subTest(n): r, c = self.connexion(k, **j); self.assertIn(r.status, (403, 500)); self.assertNotIn("__Secure-pipeline=", c); self.ferme(Cookie=c)
    def test_retour_force(self):
        q, _ = self.depart(); r = self.req("GET", "/moi/oauth2/callback?" + urlencode({"code": "x", "state": q["state"]}))[0]; self.assertEqual(r.status, 403); self.assertEqual(self.cookies(r), "")   # sans le cookie posé au départ

class Reglages(unittest.TestCase):
    def test_compte(self):
        self.assertEqual(portier.compte({"proprietaire": "Moi@Exemple.test"}), MOI)
        for v in (None, "", "*", "*@exemple.test", "@exemple.test", "a@b.test,c@d.test", "a@b.test\nc@d.test", ["a@b.test"]):
            with self.subTest(v), self.assertRaises(ValueError): portier.compte({"proprietaire": v})

class Deploiement(unittest.TestCase):
    """Le vrai deployer.py, avec un faux kubectl qui note ce qu'il reçoit."""
    def lancer(self, uris=None, droits=0o600, **conf):
        t = tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); d = pathlib.Path(t.name); (d / "etat/vitrine").mkdir(parents=True); (d / "etat/vitrine/data.json").write_text("{}"); (d / "bin").mkdir()
        for n in ("site", "serveur", "deploiement"): shutil.copytree(R / n, d / "depot" / n)
        g = d / "google.json"; g.write_text(json.dumps({"web": {"client_id": CLIENT, "client_secret": "TRES-SECRET", "redirect_uris": uris or [f"https://{HOTE}{portier.RETOUR}"]}})); g.chmod(droits)
        (d / "depot/config.json").write_text(json.dumps({"hote": HOTE, "etat": str(d / "etat"), "proprietaire": MOI, "client_google": str(g), **conf}))
        k = d / "bin/kubectl"; k.write_text(f'#!/bin/sh\n[ "$1" = apply ] && cat >> "{d}/recu" && echo >> "{d}/recu"\nexit 0\n'); k.chmod(0o755)
        r = subprocess.run([sys.executable, str(d / "depot/deploiement/deployer.py")], env={**os.environ, "HOME": t.name, "PATH": f"{d}/bin:{os.environ['PATH']}"}, capture_output=True, text=True)
        return r, [o for l in ((d / "recu").read_text().splitlines() if (d / "recu").exists() else []) for o in json.loads(l)["items"]]
    def test_objets(self):
        r, l = self.lancer(); self.assertEqual(r.returncode, 0, r.stderr); o = {(x["kind"], x["metadata"]["name"]): x for x in l}
        entrees = {x["spec"]["rules"][0]["http"]["paths"][0]["path"]: x["spec"]["rules"][0]["http"]["paths"][0]["backend"]["service"]["name"] for x in l if x["kind"] == "Ingress"}; self.assertEqual(entrees, {"/": "vitrine", "/moi": "portier"})
        self.assertEqual(o["NetworkPolicy", "rien-par-defaut"]["spec"], {"podSelector": {}, "policyTypes": ["Ingress", "Egress"], "ingress": [], "egress": []})
        vers = lambda a: [p["metadata"]["name"] for p in l if p["kind"] == "NetworkPolicy" and p["spec"]["ingress"] and a in p["spec"]["podSelector"]["matchExpressions"][0]["values"]]; self.assertEqual((vers("web"), vers("portier")), (["portier-vers-espace"], ["traefik-seulement"]))
        env = {e["name"]: e["value"] for e in o["Deployment", "web"]["spec"]["template"]["spec"]["containers"][0]["env"]}; self.assertEqual((env["PROPRIETAIRE"], env["PREFIXE"]), (MOI, "/moi"))
        self.assertNotIn("TRES-SECRET", json.dumps([x for x in l if x["kind"] != "Secret"]) + r.stdout + r.stderr); s = o["Secret", "portier"]["data"]; self.assertEqual((base64.b64decode(s["client-secret"]), base64.b64decode(s["comptes"]), len(base64.b64decode(s["cookie-secret"]))), (b"TRES-SECRET", MOI.encode(), 32))
    def test_refus(self):
        for n, a in {"sans propriétaire": {"proprietaire": ""}, "tout le monde": {"proprietaire": "*"}, "retour absent": {"uris": ["https://autre.test/"]}, "fichier lisible par tous": {"droits": 0o644}, "fichier absent": {"client_google": "/absent.json"}}.items():
            with self.subTest(n): r, l = self.lancer(**a); self.assertNotEqual(r.returncode, 0); self.assertEqual(l, []); self.assertNotIn("TRES-SECRET", r.stderr); self.assertNotIn("Traceback", r.stderr)

if __name__ == "__main__": unittest.main()
