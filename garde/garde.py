"""Garde de l'espace privé : connexion avec Google, seuls les comptes choisis sont acceptés. Appelée par Traefik (forwardAuth).
  GET  /verif            200 si la session est valable, sinon 401 et la page de connexion
  GET  /__garde/entrer   part chez Google
  POST /__garde/retour   Google renvoie un jeton d'identité signé : on le vérifie ici, sans mot de passe d'application
  POST /__garde/sortir   ferme la session
Réglages (variables) : HOTE, CLIENT (identifiant OAuth), COMPTES (adresses acceptées, séparées par des virgules), CLE (aléatoire ; la changer ferme toutes les sessions)."""
import base64, hashlib, hmac, html, json, os, re, secrets, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlencode, urlsplit

E_ = os.environ
HOTE, CLIENT, COMPTES, CLE = E_["HOTE"], E_["CLIENT"].strip(), sorted(c.strip().lower() for c in E_["COMPTES"].split(",") if c.strip()), E_["CLE"].strip().encode()
if not re.fullmatch(r"[\w-]+\.apps\.googleusercontent\.com", CLIENT) or not COMPTES or not all(re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", c) for c in COMPTES) or len(CLE) < 32: raise SystemExit("réglages invalides : la garde refuse de démarrer")
CERTS = E_.get("CERTS", "https://www.googleapis.com/oauth2/v3/certs")   # remplacé seulement par les tests
GOOGLE, EMETTEURS = "https://accounts.google.com/o/oauth2/v2/auth", ("https://accounts.google.com", "accounts.google.com")
SESSION, ESSAI, JOURS = "__Host-garde", "__Host-garde-essai", 7
RETOUR = f"https://{HOTE}/__garde/retour"
verrou, certs = threading.Lock(), {"cles": {}, "fin": 0, "essai": 0}

class Refus(Exception): pass
def signe(genre, texte): return hmac.new(CLE, f"{genre}|{CLIENT}|{','.join(COMPTES)}|{texte}".encode(), hashlib.sha256).hexdigest()
def b64(s):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", s): raise Refus("jeton illisible")
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))
def scelle(genre, texte): return f"{texte}.{signe(genre, texte)}"
def ouvre(genre, v):
    texte, _, s = (v or "").rpartition(".")
    return texte if texte and s.isascii() and hmac.compare_digest(s, signe(genre, texte)) else None
def chemin(s): return s if re.fullmatch(r"/moi(/[\w./?=&-]*)?", s or "") and ".." not in s else "/moi/"

def cle(kid):
    """Clés publiques de Google, gardées en mémoire ; une clé inconnue ne relance qu'une lecture par minute."""
    with verrou:
        t = time.time()
        if t > certs["fin"] or (kid not in certs["cles"] and t > certs["essai"] + 60):
            certs["essai"] = t
            try:
                with urllib.request.urlopen(CERTS, timeout=8) as r:
                    age = re.search(r"max-age=(\d+)", r.headers.get("Cache-Control", "")); d = json.loads(r.read(200_000))
                certs.update(cles={k["kid"]: k for k in d["keys"] if k.get("kty") == "RSA" and k.get("alg", "RS256") == "RS256"}, fin=t + min(86400, max(300, int(age[1]) if age else 300)))
            except Exception as e:
                if t > certs["fin"]: raise Refus("Google ne répond pas, réessaie") from e
        if kid not in certs["cles"]: raise Refus("signature inconnue")
        return certs["cles"][kid]

PREFIXE = bytes.fromhex("3031300d060960864801650304020105000420")   # SHA-256, RFC 8017 § 9.2
def identite(jeton, nonce):
    """Vérifie le jeton de Google et renvoie son contenu. Tout doute est un refus."""
    p = jeton.split(".")
    if len(p) != 3 or len(jeton) > 8000: raise Refus("jeton illisible")
    try: tete, corps, sig = json.loads(b64(p[0])), json.loads(b64(p[1])), b64(p[2])
    except (ValueError, UnicodeDecodeError): raise Refus("jeton illisible")
    if not isinstance(tete, dict) or not isinstance(corps, dict) or tete.get("alg") != "RS256" or not isinstance(tete.get("kid"), str): raise Refus("signature refusée")
    k = cle(tete["kid"]); n, e = int.from_bytes(b64(k["n"]), "big"), int.from_bytes(b64(k["e"]), "big"); t = (n.bit_length() + 7) // 8
    if n.bit_length() < 2048 or e != 65537 or len(sig) != t or int.from_bytes(sig, "big") >= n: raise Refus("signature refusée")
    voulu = PREFIXE + hashlib.sha256(f"{p[0]}.{p[1]}".encode()).digest(); voulu = b"\0\1" + b"\xff" * (t - len(voulu) - 3) + b"\0" + voulu
    if not hmac.compare_digest(pow(int.from_bytes(sig, "big"), e, n).to_bytes(t, "big"), voulu): raise Refus("signature refusée")
    m = time.time(); num = lambda c: corps.get(c) if isinstance(corps.get(c), (int, float)) and not isinstance(corps.get(c), bool) else 0
    if corps.get("iss") not in EMETTEURS or corps.get("aud") != CLIENT or corps.get("azp", CLIENT) != CLIENT: raise Refus("jeton destiné à un autre site")
    if num("exp") < m or not m - 900 < num("iat") < m + 60: raise Refus("connexion expirée, recommence")
    if not hmac.compare_digest(str(corps.get("nonce", "")).encode(), nonce.encode()): raise Refus("connexion expirée, recommence")
    if corps.get("email_verified") is not True or str(corps.get("email", "")).lower() not in COMPTES: raise Refus("ce compte Google n’a pas accès")
    return corps

PAGE = """<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Connexion</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#1b1215;color:#f3e2d2}main{width:min(320px,86vw)}h1{font-size:22px;margin:0 0 6px}p{margin:0 0 18px;color:#bda79c}
a.g{display:block;text-align:center;padding:13px;background:#ffd37f;color:#1b1215;font-weight:700;text-decoration:none}a.g:focus-visible{outline:3px solid #fff;outline-offset:3px}.m{color:#ff8a78}a.r{color:#bda79c;display:inline-block;margin-top:18px}
</style><main><h1>Espace privé</h1><p>Réservé au propriétaire de cette page.</p>@MSG@<a class="g" href="/__garde/entrer?suite=@SUITE@">Se connecter avec Google</a><a class="r" href="/">Voir la page publique</a></main></html>"""

class H(BaseHTTPRequestHandler):
    timeout = 10
    def rep(self, code, corps=b"", cookies=(), **ent):
        self.send_response(code)
        for k, v in {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Length": str(len(corps)), **{k.replace("_", "-"): v for k, v in ent.items()}}.items(): self.send_header(k, v)
        for c in cookies: self.send_header("Set-Cookie", c)
        self.end_headers()
        if self.command != "HEAD": self.wfile.write(corps)
    def page(self, code, suite="/moi/", msg="", cookies=()):
        b = PAGE.replace("@SUITE@", html.escape(urlencode({"": chemin(suite)})[1:], quote=True)).replace("@MSG@", f'<p class="m" role="alert">{html.escape(msg)}</p>' if msg else "").encode()
        self.rep(code, b, cookies, Content_Type="text/html; charset=utf-8", Content_Security_Policy="default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
    def cookie(self, nom):
        l = [v for c in self.headers.get("Cookie", "").split(";") for n, _, v in [c.strip().partition("=")] if n == nom]
        return l[0] if len(l) == 1 else ""
    def do_GET(self):
        u = urlsplit(self.path)
        if u.path == "/sante": return self.rep(200, b"ok")
        if u.path == "/verif":
            fin = ouvre("session", self.cookie(SESSION))
            if fin and fin.isdigit() and int(fin) > time.time(): return self.rep(200)
            if "text/html" in self.headers.get("Accept", ""): return self.page(401, self.headers.get("X-Forwarded-Uri", ""))
            return self.rep(401)
        if u.path == "/__garde/entrer":
            secret = secrets.token_urlsafe(32); suite = chemin(parse_qs(u.query).get("suite", [""])[0]); nonce = hashlib.sha256(secret.encode()).hexdigest()
            etat = scelle("etat", f"{int(time.time()) + 600}~{nonce}~{base64.urlsafe_b64encode(suite.encode()).decode().rstrip('=')}")
            q = urlencode({"client_id": CLIENT, "redirect_uri": RETOUR, "response_type": "id_token", "response_mode": "form_post", "scope": "openid email", "nonce": nonce, "state": etat, "prompt": "select_account"})
            # SameSite=None : le retour de Google est un envoi venu d'un autre site
            return self.rep(303, b"", [f"{ESSAI}={secret}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=None"], Location=f"{GOOGLE}?{q}")
        self.rep(404)
    do_HEAD = do_GET
    def do_POST(self):
        try: n = int(self.headers.get("Content-Length", ""))
        except ValueError: n = -1
        if not 0 <= n <= 20000: self.close_connection = True; return self.rep(400)
        corps = self.rfile.read(n)
        if self.path == "/__garde/sortir":
            if self.headers.get("Origin") != f"https://{HOTE}": return self.rep(403)
            return self.rep(303, b"", [f"{SESSION}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax"], Location="/")
        if self.path != "/__garde/retour": return self.rep(404)
        vide = f"{ESSAI}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None"; q = {k: v[0] for k, v in parse_qs(corps.decode("utf-8", "replace")).items()}
        try:
            fin, nonce, suite = ((ouvre("etat", q.get("state")) or "").split("~") + ["", "", ""])[:3]
            if not fin.isdigit() or int(fin) < time.time() or not hmac.compare_digest(nonce, hashlib.sha256(self.cookie(ESSAI).encode()).hexdigest()): raise Refus("connexion expirée, recommence")
            if "id_token" not in q: raise Refus("connexion annulée")
            identite(q["id_token"], nonce)
        except Refus as e: print("refus :", e, flush=True); return self.page(403, msg=f"Refusé : {e}.", cookies=[vide])
        print("connexion acceptée", flush=True)
        self.rep(303, b"", [vide, f"{SESSION}={scelle('session', str(int(time.time()) + JOURS * 86400))}; Path=/; Max-Age={JOURS * 86400}; HttpOnly; Secure; SameSite=Lax"], Location=chemin(b64(suite).decode()))
    def log_message(self, *a): pass

if __name__ == "__main__": ThreadingHTTPServer(("", int(E_.get("PORT", "8080"))), H).serve_forever()
