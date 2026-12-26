#!/usr/bin/env python3
"""Rassemble l'état du circuit dans data.json et traite les actions de la page.
  collecte.py [--boucle]        réglages : config.json (voir config.exemple.json)
Aucun texte de message ni de brief n'est repris : titres d'issues, noms, dates, états et nature des gestes de chaque agent."""
import argparse, datetime, fcntl, hashlib, json, os, pathlib, re, sqlite3, subprocess, time
from actions import Atelier, ecrire
from modele import SECRET
import vps

H = pathlib.Path.home(); ICI = pathlib.Path(__file__).resolve().parent
CONF = json.loads(pathlib.Path(os.environ.get("PIPELINE_CONFIG", ICI.parent / "config.json")).read_text())
C = lambda k, d: pathlib.Path(os.path.expanduser(CONF.get(k, d)))
HER, ETAT, COMPTE = C("hermes", "~/.hermes"), C("etat", "~/.local/state/pipeline-3d"), CONF["compte"]
LENT = {}   # nom -> (heure, valeur)

def propre(v):
    if isinstance(v, str): return SECRET.sub("[masqué]", v)[:3000]
    if isinstance(v, dict): return {k: propre(x) for k, x in v.items()}
    if isinstance(v, list): return [propre(x) for x in v]
    return v

def cmd(*a, t=40):
    r = subprocess.run(a, text=True, capture_output=True, timeout=t, env={**os.environ, "KUBECONFIG": str(H / ".kube/config")})
    if r.returncode: raise RuntimeError(f"{a[0].split('/')[-1]} a échoué")
    return json.loads(r.stdout)

def lignes(f):
    out = []
    if f.exists():
        for l in f.read_text(errors="replace").splitlines()[-3000:]:
            try: out.append(json.loads(l))
            except ValueError: pass
    return out

def evenements(f):
    return [{k: e.get(k, "") for k in ("ts", "cle", "etape", "etat", "detail", "url")} for e in lignes(f)
            if isinstance(e, dict) and isinstance(e.get("ts"), (int, float)) and e.get("cle") and e.get("etape")]

def sujets():
    out = []
    for f in sorted((HER / "chef/sujets").glob("*.json")):
        occupe, v = False, f.with_suffix(".lock")
        if v.exists():
            with open(v) as h:
                try: fcntl.flock(h, fcntl.LOCK_SH | fcntl.LOCK_NB)
                except BlockingIOError: occupe = True
        out.append(sujet(f.stem, json.loads(f.read_text()), occupe))
    # un sujet tout neuf n'a pas encore de .json, seulement un verrou
    for v in (HER / "chef/sujets").glob("*.lock"):
        if not v.with_suffix(".json").exists():
            with open(v) as h:
                try: fcntl.flock(h, fcntl.LOCK_SH | fcntl.LOCK_NB)
                except BlockingIOError: out.append(sujet(v.stem, {}, True))
    return out

def sujet(nom, d, occupe):
    e = lignes(HER / f"chef/sujets/{nom}.jsonl"); der = e[-1] if e else {}
    return {"nom": nom, "profil": d.get("profil", ""), "occupe": occupe, "maj": d.get("maj", ""), "echanges": len(e), "min": der.get("min"), "code": der.get("code"),
            "depuis": int((HER / f"chef/sujets/{nom}.lock").stat().st_mtime) if occupe else None}

def sessions():
    out, depuis = [], time.time() - 7 * 86400
    for profil, f in (("default", HER / "state.db"), ("soft", HER / "profiles/soft/state.db")):
        c = sqlite3.connect(f"file:{f}?mode=ro", uri=True, timeout=5)
        try:
            for r in c.execute("select source,model,started_at,ended_at,last_activity_at,estimated_cost_usd,input_tokens+output_tokens+cache_read_tokens from sessions where started_at>? order by started_at desc", (depuis,)):
                out.append({"profil": profil, "source": r[0], "modele": (r[1] or "").split("/")[-1], "debut": int(r[2]), "fin": int(r[3]) if r[3] else None,
                            "actif": not r[3] and time.time() - (r[4] or r[2]) < 300, "cout": round(r[5] or 0, 4), "tokens": r[6] or 0})
        finally: c.close()
    return out

def crons():
    d = json.loads((HER / "cron/jobs.json").read_text())
    r = subprocess.run(["systemctl", "--user", "show", "suivi-pr.timer", "suivi-pr.service", "-p", "ActiveState,LastTriggerUSec,Result"], text=True, capture_output=True, timeout=10).stdout
    v = [dict(l.split("=", 1) for l in b.splitlines() if "=" in l) for b in r.strip().split("\n\n")]
    m = re.search(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d", v[0].get("LastTriggerUSec", "")) if v else None
    suivi = [{"nom": "suivi-pr", "actif": v[0].get("ActiveState") == "active", "derniere": datetime.datetime.fromisoformat(m[0]).astimezone().isoformat() if m else None,
              "prochaine": None, "etat": "ok" if v[-1].get("Result") == "success" else "erreur"}] if v and v[0] else []
    return suivi + [{"nom": j["name"], "actif": j.get("enabled"), "derniere": j.get("last_run_at"), "prochaine": j.get("next_run_at"), "etat": j.get("last_status")} for j in d["jobs"]]

def crons_en_cours():
    c = sqlite3.connect(f"file:{HER / 'cron/executions.db'}?mode=ro", uri=True, timeout=5)
    try:
        noms = {j["id"]: j["name"] for j in json.loads((HER / "cron/jobs.json").read_text())["jobs"]}
        lim = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=3)).timestamp()
        out = []
        for i, d in c.execute("select job_id,started_at from executions where status='running' and started_at is not null"):
            t = datetime.datetime.fromisoformat(d).timestamp()
            if t > lim: out.append({"nom": noms.get(i, "tâche"), "debut": int(t)})
        return out
    finally: c.close()

def github():
    out = []
    for genre, champs in (("prs", "number,title,repository,url,updatedAt,labels,isDraft"), ("issues", "number,title,repository,url,updatedAt,labels")):
        for i in cmd("gh", "search", genre, "--owner", COMPTE, "--state", "open", "--limit", "60", "--json", champs):
            out.append({"genre": "pr" if genre == "prs" else "issue", "depot": i["repository"]["nameWithOwner"].split("/")[1], "numero": i["number"], "titre": i["title"],
                        "url": i["url"], "maj": i["updatedAt"], "labels": [l["name"] for l in i["labels"]]})
    return out

def environnements():
    K = "/usr/local/bin/kubectl"; pret = {}
    for d in cmd(K, "get", "deploy", "-A", "-o", "json")["items"]:
        n = d["metadata"]["namespace"]; pret[n] = pret.get(n, True) and d["status"].get("readyReplicas", 0) >= d["spec"]["replicas"]
    out = []
    for i in cmd(K, "get", "ingress", "-A", "-o", "json")["items"]:
        m = i["metadata"]; n = m["namespace"]
        if i["spec"]["rules"][0]["http"]["paths"][0].get("path", "/") != "/": continue   # sous-chemin d'un site déjà compté
        out.append({"nom": n, "genre": "production" if n.startswith("prod-") else "essai" if n.startswith("dev-") else "service", "hote": i["spec"]["rules"][0]["host"],
                    "pret": pret.get(n, False), "code": "porte-code" in m.get("annotations", {}).get("traefik.ingress.kubernetes.io/router.middlewares", ""), "cree": m["creationTimestamp"]})
    return [e for e in out if e["genre"] != "service" or e["nom"] == "postiz"]

def journal():
    f = HER / "chef/journal.md"; types = "RELECTURE|FUSION|DÉPLOIEMENT ÉCHOUÉ|DÉPLOIEMENT|RETOUR ARRIÈRE"
    t = f.read_text(); out = []
    for m in re.finditer(rf"^## (\d{{4}}-\d\d-\d\d \d\d:\d\d) ({types})(?: (\S+/\S+#\d+\S*))?[^\n]*\n([^\n]*)", t, re.M):
        suite = m[4]; ref = m[3] or (re.match(r"\S+/\S+#\d+", suite) or re.match(r"[\w-]+", suite) or [""])[0]
        out.append({"date": m[1], "type": m[2], "ref": ref, "avis": suite.split()[0] if m[2] == "RELECTURE" and suite else ""})
    return out[-25:][::-1]

GESTES = [(r"npm (run )?test|pytest|unittest|node --test|gradlew\S* .*test|cargo test", "lance les tests"), (r"npm (ci|install)|pnpm i|pip install", "installe les outils du projet"),
          (r"npm run build|gradlew|cargo build|docker build", "construit le projet"), (r"git push", "envoie le code sur GitHub"), (r"git commit", "enregistre son travail"), (r"git worktree|git clone", "prépare une copie du projet"),
          (r"gh pr (create|edit)", "ouvre une proposition"), (r"gh pr checks|gh run", "surveille les tests GitHub"), (r"gh issue", "lit ou met à jour l'issue"), (r"branch_env|kubectl", "prépare un essai en ligne"),
          (r"evenement\.py|radar_ack", "note son avancée"), (r"\bgh\b", "consulte GitHub"), (r"\bgit\b", "regarde l'historique du code"), (r"\bcurl\b|playwright", "vérifie une page"), (r"\b(cat|ls|sed -n|head|tail|grep|rg|find)\b", "lit les fichiers")]
OUTILS = {"terminal": "utilise le terminal", "Bash": "utilise le terminal", "execute_code": "exécute un script", "delegate_task": "confie une tâche à un sous-agent", "Agent": "confie une tâche à un sous-agent", "vision_analyze": "regarde une image",
          "browser_exec": "utilise le navigateur", "web_search": "cherche sur le web", "WebSearch": "cherche sur le web", "web_extract": "lit une page web", "search_files": "cherche dans le code", "skill_view": "relit une méthode", "tool_call": "utilise un outil connecté"}
FICHIERS = {"read_file": "lit", "Read": "lit", "write_file": "écrit", "Write": "écrit", "patch": "modifie", "Edit": "modifie"}

def geste(outil, args):
    """Phrase simple décrivant un geste : jamais la commande ni le contenu, seulement un nom de fichier."""
    if outil in ("terminal", "Bash"):
        if outil == "Bash" and args.get("description"): return "commande : " + str(args["description"])[:110]   # résumé écrit pour être montré
        for r, t in GESTES:
            if re.search(r, str(args.get("command", ""))[:4000]): return t
    if outil in FICHIERS:
        n = os.path.basename(str(args.get("path") or args.get("file_path") or ""))
        return FICHIERS[outil] + " " + (n if re.fullmatch(r"\w[\w.-]{0,60}", n) else "un fichier")
    return OUTILS.get(outil, "travaille")

def agents():
    """Ce que fait chaque agent : sessions Hermes en cours ou finies depuis moins de 2 h, et Claude."""
    out, t = claude(), time.time()
    for profil, f in (("default", HER / "state.db"), ("soft", HER / "profiles/soft/state.db")):
        if not f.exists(): continue
        c = sqlite3.connect(f"file:{f}?mode=ro", uri=True, timeout=3)
        try:
            for i, src, mod, deb, fin, cout in c.execute("select id,source,model,started_at,ended_at,estimated_cost_usd from sessions where coalesce(ended_at,started_at)>? order by started_at desc limit 12", (t - 7200 if not CONF.get("tout") else 0,)):
                g = []
                for ts, tc in c.execute("select timestamp,tool_calls from messages where session_id=? and role='assistant' and tool_calls is not null order by id desc limit 6", (i,)):
                    try:
                        for x in reversed(json.loads(tc)):
                            a = x["function"].get("arguments") or "{}"; a = json.loads(a) if isinstance(a, str) else a
                            g.append({"ts": int(ts), "quoi": geste(x["function"]["name"], a if isinstance(a, dict) else {})})
                    except (ValueError, KeyError, TypeError): pass
                der = c.execute("select max(timestamp) from messages where session_id=?", (i,)).fetchone()[0] or deb
                out.append({"id": hashlib.sha256(i.encode()).hexdigest()[:8], "role": "sous-agent" if src == "subagent" else "Hermes", "profil": profil, "origine": {"cron": "rendez-vous automatique", "oneshot": "demande de Claude", "subagent": "envoyé par Hermes"}.get(src, "conversation"),
                            "modele": (mod or "").split("/")[-1], "debut": int(deb), "fin": int(fin) if fin else None, "actif": not fin and t - der < 600, "cout": round(cout or 0, 4), "gestes": g[:6]})
        finally: c.close()
    return out[:16]

def claude():
    out = []
    fs = sorted((H / ".claude/projects").glob("*/*.jsonl"), key=lambda f: -f.stat().st_mtime)[:2]
    for f in fs:
        m = f.stat().st_mtime
        if time.time() - m > 7200: continue
        with open(f, "rb") as h:
            h.seek(max(0, f.stat().st_size - 400_000)); L = h.read().split(b"\n")[1:]
        g = []
        for l in reversed(L):
            if len(g) >= 6: break
            if b'"tool_use"' not in l: continue
            try:
                d = json.loads(l); ts = int(datetime.datetime.fromisoformat(d["timestamp"]).timestamp())
                g += [{"ts": ts, "quoi": geste(x["name"], x.get("input") or {})} for x in reversed(d["message"]["content"]) if x.get("type") == "tool_use"]
            except (ValueError, KeyError, TypeError, AttributeError): pass
        out.append({"id": hashlib.sha256(f.name.encode()).hexdigest()[:8], "role": "Claude", "profil": "", "origine": "conversation avec toi", "modele": "", "debut": int(m), "fin": None, "actif": time.time() - m < 180, "cout": 0, "gestes": g[:6]})
    return out

def depots():
    """Dépôts que la boucle suit, avec leur visibilité (une issue publique est lisible par tous)."""
    d = json.loads(C("depots", "").read_text()); vis = {r["nameWithOwner"]: r["visibility"] for r in cmd("gh", "repo", "list", COMPTE, "--limit", "200", "--json", "nameWithOwner,visibility")}
    return [{"nom": n, "public": vis[n] == "PUBLIC"} for n in (f"{d['owner']}/{r}" for r in d["repos"] if r not in d.get("exclude", [])) if n in vis]

PHRASES = {t for _, t in GESTES} | set(OUTILS.values()) | {"travaille"}
def publique(d):
    """Ce que tout le monde peut voir. Liste blanche : ce qui n'est pas recopié ici n'est pas publié.
    Ni nom de dépôt, ni titre, ni adresse, ni lien : la page affiche une barre vide à la place et propose de se connecter."""
    pub = {x["nom"] for x in d["depots"] if x.get("public") is True}; num = {}
    def dire(q):
        if q in PHRASES: return q
        return next((f"{v} un fichier" for v in ("lit", "écrit", "modifie") if q.startswith(v + " ")), "travaille")
    p = next((p for p in d["pipelines"] if p["id"] == "principal"), None)
    return {"public": True, "google": bool(d.get("google")), "maj": d["maj"], "sources": [], "boucle_active": d["boucle_active"], "sujets": [], "journal": [], "depots": [], "propositions": [], "resultats": [], "crons_en_cours": [], "github": [],
            "evenements": [{**{k: e[k] for k in ("ts", "etape", "etat")}, "cle": f"demande-{num.setdefault(e['cle'], len(num) + 1)}", "detail": "", "url": ""} for e in d["evenements"] if e["cle"].split("#")[0] in pub],
            "agents": [{"id": str(n), "role": a["role"], "profil": "", "origine": "", "modele": "", "debut": a["debut"], "fin": a["fin"], "actif": a["actif"], "cout": 0, "gestes": [{"ts": g["ts"], "quoi": dire(g["quoi"])} for g in a["gestes"]]} for n, a in enumerate(d["agents"])],
            "sessions": {k: d["sessions"].get(k, 0) for k in ("sessions", "sous_agents")},
            "crons": [{k: c[k] for k in ("nom", "actif", "derniere", "prochaine", "etat")} for c in d["crons"] if c["nom"] in ("radar-issue-fix", "suivi-pr")],
            "environnements": [{"nom": "", "genre": "production", "hote": "", "pret": e["pret"], "code": False, "cree": ""} for e in d["environnements"] if e["genre"] == "production" and not e["code"] and (e["hote"] == CONF.get("hote") or f"{COMPTE}/{e['nom'].removeprefix('prod-')}" in pub)],
            "pipelines": [{"id": "principal", "nom": p["nom"], "depot": "", "objectif": "", "blocs": [{**{k: b[k] for k in ("id", "type", "nom", "x", "z")}, "note": ""} for b in p["blocs"]], "liens": p["liens"]}] if p else []}

_at = None
def atelier():
    global _at
    if not _at: _at = Atelier(ETAT, C("boite", ETAT / "boite"), ICI.parent / "site/principal.json", C("journal", "") if CONF.get("journal") else None, lambda: LENT.get("depots", (0, []))[1])
    return _at

def passe(vu=True):
    d = {"maj": int(time.time()), "sources": [], "boucle_active": (HER / "scripts/suivi_pr.py").exists(), "google": bool(CONF.get("google_client"))}; at = atelier()
    def src(nom, f, vide, lent=0):
        h, v = LENT.get(nom, (0, vide))
        if lent and time.time() - h < lent * (1 if vu else 5): d[nom] = v; return
        try: v = f()
        except Exception as e: d["sources"].append({"nom": nom, "erreur": type(e).__name__})
        d[nom] = v; LENT[nom] = (time.time(), v)
    src("evenements", lambda: evenements(HER / "chef/evenements.jsonl"), []); src("sujets", sujets, []); src("agents", agents, [])
    src("sessions", bilan, {}, 60); src("crons", crons, [], 20); src("crons_en_cours", crons_en_cours, []); src("journal", journal, [], 20)
    src("depots", depots, [], 300); src("github", github, [], 120); src("environnements", environnements, [], 60)
    d["pipelines"] = [p for p in at.pipelines() if not p.get("supprime")]; d["resultats"] = at.resultats()[-20:]
    d["propositions"] = [{k: v for k, v in p.items() if k != "contenu"} for p in at.propositions()[-20:]]
    for nom, v in (("prive", d), ("vitrine", publique(d))): s = ETAT / nom; s.mkdir(exist_ok=True); ecrire(s / "data.json", propre(v), 0o644)
    return d

def bilan():
    s = sessions()
    return {"sessions": sum(x["source"] != "subagent" for x in s), "sous_agents": sum(x["source"] == "subagent" for x in s), "tokens": sum(x["tokens"] for x in s), "cout": round(sum(x["cout"] for x in s), 2)}

def principal():
    p = argparse.ArgumentParser(); p.add_argument("--boucle", action="store_true"); a = p.parse_args()
    at = atelier(); vu = at.boite / "vu"
    if not a.boucle:
        at.relever(); d = passe(); print({k: len(v) if isinstance(v, (list, dict)) else v for k, v in d.items()}, d["sources"]); return
    der = 0; vps.suivre(ETAT, at.boite)
    while True:
        try:
            regarde = vu.exists() and time.time() - vu.stat().st_mtime < 25
            if at.relever() or time.time() - der > (4 if regarde else 30): passe(regarde); der = time.time()
        except Exception as e: print("passe ratée :", type(e).__name__, e, flush=True); time.sleep(5)
        time.sleep(1)

if __name__ == "__main__": principal()
