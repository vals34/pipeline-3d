"""Sert la page et reçoit ses actions. Ne connaît aucun jeton : une action est un fichier déposé dans /boite.
Deux usages : la vitrine (sans BOITE : lecture seule, données publiques) et l'espace du propriétaire (BOITE + PREFIXE),
à placer derrière une authentification (ici, le code d'accès de Traefik)."""
import collections, gzip, hashlib, json, os, pathlib, re, secrets, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
E_ = os.environ.get
SITE, DONNEES = (pathlib.Path(E_(k, d)).resolve() for k, d in (("SITE", "/site"), ("DONNEES", "/donnees")))
BOITE, PREFIXE = pathlib.Path(E_("BOITE")).resolve() if E_("BOITE") else None, E_("PREFIXE", "")   # PREFIXE : « /moi », sans barre finale
ORIGINE = E_("ORIGINE", "")
MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8"}
CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
# Chaque version du site a sa propre adresse (/v-xxxx/app.js) : ni Cloudflare ni un navigateur ne peut resservir d'anciens fichiers.
VERSION = "v-" + hashlib.sha256(b"".join(f.relative_to(SITE).as_posix().encode() + hashlib.sha256(f.read_bytes()).digest() for f in sorted(SITE.rglob("*")) if f.is_file())).hexdigest()[:12]
cache, verrou, recents = {}, threading.Lock(), collections.deque()

class H(BaseHTTPRequestHandler):
    timeout = 15; protocol_version = "HTTP/1.1"
    def rep(self, code, corps=b"", **ent):
        self.send_response(code)
        for k, v in {"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Security-Policy": CSP, "Content-Length": str(len(corps)), **{k.replace("_", "-"): v for k, v in ent.items()}}.items(): self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD": self.wfile.write(corps)
    def js(self, code, d): self.rep(code, json.dumps(d, ensure_ascii=False).encode(), Content_Type="application/json", Cache_Control="no-store")

    def do_GET(self):
        u = self.path.split("?")[0]
        if u == "/sante": return self.rep(200, b"ok")
        if PREFIXE:
            if u == PREFIXE: return self.rep(308, Location=PREFIXE + "/")
            if not u.startswith(PREFIXE + "/"): return self.rep(404)
            u = u[len(PREFIXE):]
        fige = u.startswith(f"/{VERSION}/")
        if fige: u = u[len(VERSION) + 1:]
        if u in ("/data.json", "/vps.json", "/vps-histoire.json", "/vps-processus.json") and not fige:
            f = DONNEES / u[1:]
            try: BOITE and (BOITE / ("vu" if u == "/data.json" else "vu-vps")).touch()      # la collecte n'accélère que si le propriétaire regarde
            except OSError: pass
        else:
            f = (SITE / (u.lstrip("/") or "index.html"))
            if ".." in u or "%" in u or "\\" in u or any(p.startswith(".") for p in u.split("/")) or SITE not in f.resolve().parents: return self.rep(404, Cache_Control="no-store")
        if f.suffix not in MIME: return self.rep(404)
        try: s = f.stat(); tag = f'"{s.st_mtime_ns:x}-{s.st_size:x}-{VERSION[2:]}"'
        except OSError: return self.rep(404, Cache_Control="no-store")
        ent = {"ETag": tag, "Cache-Control": "public, max-age=31536000, immutable" if fige else "no-cache", "Vary": "Accept-Encoding", "Content-Type": MIME[f.suffix]}
        if self.headers.get("If-None-Match", "").removeprefix("W/") == tag: return self.rep(304, **ent)
        with verrou: c = cache.get(f)
        if not c or c[0] != tag:
            try: b = f.read_bytes()
            except OSError: return self.rep(404)
            if f.suffix == ".html": b = re.sub(rb'(href|src)="(?=(?:icone|style|app|vps\.(?:css|js)|vendor/)[^":]*")', rb'\1="' + VERSION.encode() + b"/", b)
            c = (tag, b, None if f.suffix == ".woff2" else gzip.compress(b, 6))
            with verrou: cache[f] = c
        if c[2] and "gzip" in self.headers.get("Accept-Encoding", ""): return self.rep(200, c[2], Content_Encoding="gzip", **ent)
        self.rep(200, c[1], **ent)
    do_HEAD = do_GET

    def do_POST(self):
        try: n = int(self.headers.get("Content-Length", ""))
        except ValueError: n = -1
        if not BOITE: self.close_connection = True; return self.js(405, {"erreur": "connecte-toi pour modifier"})
        if self.path != PREFIXE + "/api/action" or not 0 < n <= 65536: self.close_connection = True; return self.js(400, {"erreur": "demande invalide"})
        corps = self.rfile.read(n)
        # seule la page elle-même peut envoyer : un autre site ne peut poser ni cette origine ni cet en-tête
        if self.headers.get("X-Pipeline") != "1" or not ORIGINE or self.headers.get("Origin") != ORIGINE or self.headers.get("Content-Type") != "application/json": return self.js(403, {"erreur": "origine refusée"})
        try: a = json.loads(corps)
        except ValueError: a = None
        if not isinstance(a, dict) or not isinstance(a.get("type"), str): return self.js(400, {"erreur": "demande illisible"})
        with verrou:
            t = time.time()
            while recents and recents[0] < t - 60: recents.popleft()
            if len(recents) >= 30 or sum(1 for _ in BOITE.iterdir()) > 100: return self.js(429, {"erreur": "trop de demandes, attends une minute"})
            recents.append(t)
        i = secrets.token_hex(16); tmp = BOITE / f".{i}"
        tmp.write_bytes(corps); os.replace(tmp, BOITE / f"{i}.json")
        self.js(202, {"id": i})
    def log_message(self, *a): pass

if __name__ == "__main__": ThreadingHTTPServer(("", int(E_("PORT", "8080"))), H).serve_forever()
