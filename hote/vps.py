"""Mesures de la machine, façon btop : processeur, mémoire, disques, réseau, processus. Lit /proc, sans dépendance ni droit particulier.
Une ligne de commande peut contenir un secret : seuls le nom du programme et, pour un script, le nom de son fichier sont repris."""
import collections, os, pathlib, pwd, re, threading, time
from actions import ecrire
from modele import SECRET

PAS, REPOS, POINTS, MAX, TETE = 2, 10, 300, 600, 12   # secondes entre deux mesures, entre deux écritures sans visiteur ; points gardés (10 min) ; processus au plus, et dans le résumé
VIRTUELLES = re.compile(r"lo$|veth|cni|flannel|docker|podman|br-|tailscale|kube|cali|virbr|tun|wg|dummy")
INTERPRETES = re.compile(r"(python|node|bash|sh|dash|ruby|perl|bun|deno|java)[\d.]*$")
SCRIPT = re.compile(r"[\w@][\w@.-]{0,50}\.(?:py|m?js|cjs|ts|sh|rb|pl|jar)")
ETATS = {"R": "actif", "S": "attend", "I": "attend", "D": "disque", "Z": "zombie", "T": "arrêté", "t": "arrêté"}

def nom(comm, args):
    """« python3 collecte.py » : jamais un autre argument."""
    if INTERPRETES.match(os.path.basename(args[0]) if args else ""):
        for a in args[1:8]:
            if a in ("-c", "-e", "-p", "--eval"): break
            if not a.startswith("-") and SCRIPT.fullmatch(os.path.basename(a)): comm = f"{comm} {os.path.basename(a)}"; break
    return SECRET.sub("[masqué]", "".join(c if c.isprintable() else "?" for c in comm))[:80]

class Machine:
    def __init__(self, proc="/proc", sys="/sys"):
        self.p, self.s = pathlib.Path(proc), pathlib.Path(sys); self.avant, self.cpus = {}, {}; self.points = collections.deque(maxlen=POINTS); self.noms = {}
        self.page, self.tic = os.sysconf("SC_PAGE_SIZE"), os.sysconf("SC_CLK_TCK")

    def debit(self, cle, v, t):
        """Unités par seconde depuis la mesure précédente ; un compteur remis à zéro donne 0."""
        a = self.avant.get(cle); self.avant[cle] = (v, t)
        return max(0, (v - a[0]) / (t - a[1])) if a and t > a[1] else 0

    def cpu(self):
        r = {}
        for l in (self.p / "stat").read_text().splitlines():
            if not l.startswith("cpu"): break
            n, *v = l.split(); v = [int(x) for x in v[:8]]; r[n] = (sum(v), v[3] + v[4], v[7])   # total, au repos, volé par l'hébergeur
        a, self.cpus = self.cpus, r; pc = lambda n, i: round(100 * (r[n][i] - a[n][i]) / d, 1) if n in a and (d := r[n][0] - a[n][0]) > 0 else 0
        occ = lambda n: round(min(100, max(0, 100 - pc(n, 1))), 1) if n in a and r[n][0] > a[n][0] else 0
        self.ecart = r["cpu"][0] - a["cpu"][0] if a else 0
        return {"total": occ("cpu"), "vole": max(0, pc("cpu", 2)), "coeurs": [occ(n) for n in r if n != "cpu"]}

    def memoire(self):
        m = {k: int(v.split()[0]) * 1024 for k, v in (l.split(":", 1) for l in (self.p / "meminfo").read_text().splitlines())}; libre = m.get("MemAvailable", m["MemFree"])
        return {"total": m["MemTotal"], "utilise": m["MemTotal"] - libre, "disponible": libre, "cache": m.get("Cached", 0) + m.get("Buffers", 0), "swap_total": m.get("SwapTotal", 0), "swap": m.get("SwapTotal", 0) - m.get("SwapFree", 0)}

    def disques(self):
        vus = {}
        for l in (self.p / "mounts").read_text().splitlines():
            d, m, _, o = l.split()[:4]; m = m.encode().decode("unicode_escape")
            if d.startswith("/dev/") and "ro" not in o.split(",") and not d.startswith("/dev/loop") and (d not in vus or len(m) < len(vus[d])): vus[d] = m
        out = []
        for m in sorted(vus.values()):
            try: s = os.statvfs(m)
            except OSError: continue
            u = (s.f_blocks - s.f_bfree) * s.f_frsize
            if s.f_blocks: out.append({"nom": m, "total": s.f_blocks * s.f_frsize, "utilise": u, "libre": s.f_bavail * s.f_frsize, "pc": round(100 * u / max(1, u + s.f_bavail * s.f_frsize), 1)})
        return out[:12]

    def flux(self, t):
        rx = tx = lu = ec = 0
        for l in (self.p / "net/dev").read_text().splitlines()[2:]:
            n, v = l.split(":", 1); v = v.split()
            if not VIRTUELLES.match(n.strip()): rx += int(v[0]); tx += int(v[8])
        for l in (self.p / "diskstats").read_text().splitlines():
            v = l.split()
            if re.match(r"loop|ram|zram|dm-|md|sr", v[2]) or not (self.s / "block" / v[2]).exists(): continue   # disques entiers, pas leurs partitions
            lu += int(v[5]) * 512; ec += int(v[9]) * 512
        return {"rx": rx, "tx": tx, **{k: round(self.debit(k, v, t)) for k, v in (("recu", rx), ("envoye", tx), ("lu", lu), ("ecrit", ec))}}

    def processus(self, uptime):
        out, tics = [], {}
        for d in self.p.iterdir():
            if not d.name.isdigit(): continue
            try:
                comm, _, r = (d / "stat").read_text(errors="replace").partition("(")[2].rpartition(")"); f = r.split()
                if f[1] == "2" or d.name == "2": continue   # fils du noyau
                cle = (d.name, f[19]); tics[cle] = int(f[11]) + int(f[12]); a = self.tics.get(cle)
                if cle not in self.noms:
                    uid = d.stat().st_uid
                    try: u = pwd.getpwuid(uid).pw_name
                    except KeyError: u = str(uid)
                    self.noms[cle] = [comm, nom(comm, (d / "cmdline").read_bytes().decode(errors="replace").split("\0")), u]
                elif self.noms[cle][0] != comm: self.noms[cle][:2] = [comm, nom(comm, (d / "cmdline").read_bytes().decode(errors="replace").split("\0"))]   # le programme a changé (exec)
                rss = int(f[21]) * self.page
                out.append({"pid": int(d.name), "nom": self.noms[cle][1], "qui": self.noms[cle][2], "etat": ETATS.get(f[0], f[0]), "cpu": round(100 * max(0, tics[cle] - a) / self.ecart_p, 1) if a is not None and self.ecart_p else 0,
                            "mem": rss, "fils": int(f[17]), "age": max(0, round(uptime - int(f[19]) / self.tic))})
            except (OSError, IndexError, ValueError): continue   # terminé pendant la lecture
        self.tics = tics; self.noms = {k: v for k, v in self.noms.items() if k in tics}
        return sorted(out, key=lambda p: (-p["cpu"], -p["mem"]))
    tics, ecart_p, total_p = {}, 0, 0

    def mesurer(self, detail=True):
        t = time.time(); c, m, f = self.cpu(), self.memoire(), self.flux(time.monotonic()); up = float((self.p / "uptime").read_text().split()[0])
        if self.avant.get("pret"): self.points.append([round(t, 1), c["total"], round(100 * m["utilise"] / m["total"], 1), f["recu"], f["envoye"], f["lu"], f["ecrit"]])
        self.avant["pret"] = True
        d = {"maj": round(t, 1), "uptime": round(up), "charge": [float(x) for x in (self.p / "loadavg").read_text().split()[:3]], "cpu": c, "memoire": m, "flux": f, "disques": self.disques(), "points": list(self.points)}
        if detail:
            tot = self.cpus["cpu"][0]; self.ecart_p = tot - self.total_p if self.total_p else 0; self.total_p = tot
            l = self.processus(up); d["processus"], d["nb_processus"] = l[:MAX], len(l)
        return d

def fichiers(d):
    """Trois fichiers, pour économiser les données du visiteur : un résumé léger relu en continu, le reste seulement à la demande."""
    l = d["processus"]; tete = {p["pid"] for p in l[:TETE] + sorted(l, key=lambda p: -p["mem"])[:TETE]}
    return {"vps": {**{k: v for k, v in d.items() if k != "points"}, "point": d["points"][-1] if d["points"] else None, "processus": [p for p in l if p["pid"] in tete]},
            "vps-histoire": {"points": d["points"]}, "vps-processus": {"processus": l}}

def suivre(etat, boite):
    """Mesure en continu dans un fil à part, pour que la collecte (GitHub, K3s) ne le ralentisse pas."""
    def boucle():
        m, der = Machine(), 0
        while True:
            try:
                vu = boite / "vu-vps"; regarde = vu.exists() and time.time() - vu.stat().st_mtime < 15; ecrit = regarde or time.time() - der >= REPOS
                d = m.mesurer(ecrit)
                if ecrit: s = etat / "prive"; s.mkdir(exist_ok=True); [ecrire(s / f"{n}.json", v, 0o644) for n, v in fichiers(d).items()]; der = time.time()
            except Exception as e: print("mesure ratée :", type(e).__name__, e, flush=True); time.sleep(10)
            time.sleep(PAS)
    threading.Thread(target=boucle, daemon=True, name="vps").start()
