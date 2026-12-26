"""Traite sur la machine hôte les actions déposées par la page (dossier boite/). La page, elle, n'a ni jeton ni accès au serveur."""
import contextlib, datetime, fcntl, json, os, pathlib, re, stat, subprocess, tempfile, time
from modele import Refus, SECRET, ident, pipeline, resume, texte

FICHIER = re.compile(r"[0-9a-f]{32}\.json")
MAX_LANCES = 8     # par 24 h
INTERROMPUE = "Action interrompue par une coupure : vérifie si elle a abouti avant de recommencer"

def lire(f, defaut):
    try: return json.loads(f.read_text())
    except FileNotFoundError: return defaut

def ecrire(f, d, mode=0o600):
    fd, t = tempfile.mkstemp(dir=f.parent, prefix=".t-")
    with os.fdopen(fd, "w") as h: json.dump(d, h, ensure_ascii=False, indent=1)
    os.chmod(t, mode); os.replace(t, f)

def creer_issue(depot, titre, corps):
    r = subprocess.run(["gh", "issue", "create", "-R", depot, "--title", titre, "--body-file", "-"], input=corps, text=True, capture_output=True, timeout=60)
    m = re.search(r"https://github\.com/([\w.-]+/[\w.-]+)/issues/(\d+)", r.stdout)
    if r.returncode or not m: raise Refus("GitHub a refusé la création de l'issue")
    return m[0], f"{m[1]}#{m[2]}"

class Atelier:
    def __init__(self, etat, boite, principal, journal=None, depots=lambda: [], issue=creer_issue):
        self.etat, self.boite, self.journal, self.depots, self.issue = etat, boite, journal, depots, issue
        for d in (etat, boite): d.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.fp, self.fq, self.fr = etat / "pipelines.json", etat / "propositions.json", etat / "resultats.json"
        self.tenu = 0
        with self.verrou():
            if not self.fp.exists(): ecrire(self.fp, [json.loads(principal.read_text())])

    @contextlib.contextmanager
    def verrou(self):
        """Un seul programme à la fois entre une lecture et l'écriture qui en dépend (la collecte et propositions.py partagent ces fichiers).
        Réentrant. À ne pas tenir pendant un appel réseau. Le système le libère si le programme meurt."""
        if self.tenu: yield; return
        with open(os.open(self.etat / ".verrou", os.O_RDWR | os.O_CREAT, 0o600), "r+") as h:
            fcntl.flock(h, fcntl.LOCK_EX); self.tenu = 1
            try: yield
            finally: self.tenu = 0

    def pipelines(self): return lire(self.fp, [])
    def propositions(self): return lire(self.fq, [])
    def resultats(self): return lire(self.fr, [])

    def noter(self, titre, corps):
        if not self.journal: return
        corps = SECRET.sub("[masqué]", " ".join(corps.split()))[:900]
        with open(os.open(self.journal, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600), "a") as f:
            f.write(f"\n## {datetime.datetime.now():%Y-%m-%d %H:%M} {titre}\n{corps}\n")

    def relever(self):
        """Traite les dépôts en attente ; renvoie leur nombre."""
        n = 0
        # rien n'est encore commencé ici : une action « en cours » date d'avant une coupure. On ignore où elle s'est arrêtée, donc on ne la relance pas
        for r in self.resultats():
            if r["etat"] == "en_cours": self.resultat({**r, "etat": "interrompu", "message": INTERROMPUE}); n += 1
        for f in sorted((p for p in self.boite.iterdir() if FICHIER.fullmatch(p.name)), key=lambda p: p.lstat().st_mtime):
            i = f.stem; r = {"id": i, "ts": int(time.time())}
            if any(x["id"] == i for x in self.resultats()): f.unlink(); continue
            try:
                fd = os.open(f, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
                with os.fdopen(fd, "rb") as h:
                    s = os.fstat(h.fileno())
                    if not stat.S_ISREG(s.st_mode) or s.st_size > 65536: raise Refus("dépôt invalide")
                    a = json.loads(h.read(65537))
                # noté AVANT d'agir : une coupure ne peut pas créer deux fois la même issue
                self.resultat({**r, "etat": "en_cours", "message": "En cours"})
                r.update(etat="ok", **self.faire(a if isinstance(a, dict) else {}, i))
            except Refus as e: r.update(etat="refus", message=str(e))
            except Exception as e: r.update(etat="refus", message=f"erreur interne ({type(e).__name__})")
            self.resultat(r); f.unlink(missing_ok=True); n += 1
        return n

    def resultat(self, r): ecrire(self.fr, ([x for x in self.resultats() if x["id"] != r["id"]] + [r])[-60:])

    def trouver(self, i):
        p = next((p for p in self.pipelines() if p["id"] == i), None)
        if not p: raise Refus("pipeline introuvable : enregistre-le d'abord")
        return p

    def garder(self, p):
        with self.verrou():
            l = self.pipelines(); k = next((n for n, x in enumerate(l) if x["id"] == p["id"]), None)
            if k is None:
                if sum(not x.get("supprime") for x in l) >= 30: raise Refus("30 pipelines au plus")
                l.append(p)
            else: l[k] = {**{c: l[k][c] for c in ("demandes",) if c in l[k]}, **p}
            ecrire(self.fp, l)

    def faire(self, a, i):
        t = a.get("type")
        if t == "enregistrer":
            p = pipeline(a.get("pipeline"))
            if p["id"] == "principal": raise Refus("le circuit principal se modifie par une proposition")
            self.garder({**p, "maj": int(time.time())}); return {"message": "Pipeline enregistré"}
        if t in ("supprimer", "restaurer"):
            with self.verrou():
                p = self.trouver(ident(a.get("id")))
                if p["id"] == "principal": raise Refus("le circuit principal ne se supprime pas")
                self.garder({**p, "supprime": t == "supprimer"})
            return {"message": "Pipeline retiré" if t == "supprimer" else "Pipeline remis"}
        if t == "proposer":
            p, msg = pipeline(a.get("pipeline")), texte(a.get("message", ""), 2000)
            with self.verrou():
                avant = next((x for x in self.pipelines() if x["id"] == p["id"] and not x.get("supprime")), None); d = resume(avant, p)
                if p["id"] != "principal": self.garder({**p, "maj": int(time.time())})
                q = self.propositions(); num = max([x["num"] for x in q], default=0) + 1
                q.append({"num": num, "ts": int(time.time()), "pipeline": p["id"], "nom": p["nom"], "resume": d, "message": msg, "etat": "envoyee", "reponse": "", "contenu": p})
                ecrire(self.fq, q[-200:])
            self.noter(f"PROPOSITION {num} (page pipeline)", f"« {p['nom']} » : {d}. Message : {msg or 'aucun'}. Détail : hote/propositions.py voir {num}")
            return {"message": f"Proposition {num} transmise à Claude"}
        if t == "lancer":
            p = self.trouver(ident(a.get("id")))
            if p["id"] == "principal": raise Refus("choisis un de tes pipelines")
            if p["depot"] not in [d["nom"] for d in self.depots()]: raise Refus("dépôt non suivi par la boucle")
            if not p["objectif"]: raise Refus("écris d'abord l'objectif")
            if SECRET.search(p["objectif"] + json.dumps(p["blocs"], ensure_ascii=False)): raise Refus("le texte contient un secret ou une adresse e-mail")
            f = self.etat / "lances.json"; l = [x for x in lire(f, []) if x > time.time() - 86400]
            if len(l) >= MAX_LANCES: raise Refus(f"{MAX_LANCES} lancements par jour au plus")
            ecrire(f, l + [int(time.time())])
            url, cle = self.issue(p["depot"], p["nom"], corps(p))
            with self.verrou():
                p = self.trouver(p["id"])   # relu : une proposition a pu être acceptée pendant l'appel à GitHub
                self.garder({**p, "demandes": (p.get("demandes", []) + [{"cle": cle, "url": url, "ts": int(time.time())}])[-20:]})
            return {"message": "Lancé : la boucle le prend dans 5 minutes environ", "url": url}
        raise Refus("action inconnue")

def ordre(p):
    """Blocs dans le sens des flèches, sans tourner en rond."""
    ent = {b["id"]: 0 for b in p["blocs"]}; suite = [l for l in p["liens"] if not l["retour"]]
    for l in suite: ent[l["vers"]] += 1
    reste, out = {b["id"]: b for b in p["blocs"]}, []
    while reste:
        i = min(reste, key=lambda k: (ent[k] > 0, reste[k]["x"], reste[k]["z"]))
        out.append(reste.pop(i))
        for l in suite:
            if l["de"] == i: ent[l["vers"]] -= 1
    return out

def corps(p):
    pas = [f"{n}. **{b['nom'] or b['type']}**" + (f" : {b['note']}" if b["note"] else "") for n, b in enumerate((b for b in ordre(p) if b["type"] != "note"), 1)]
    return f"{p['objectif']}\n\n### Étapes souhaitées\n" + "\n".join(pas) + "\n\nLancé depuis la page pipeline.\n"
