#!/usr/bin/env python3
"""Met la page en ligne sur K3s : copie figée du site, conteneurs sans jeton ni sortie réseau, joignables par Traefik seulement.
  /      vitrine publique : lecture seule, ne reçoit que les données publiques (deploy/vitrine)
  /moi/  espace du propriétaire, derrière l'authentification : tout voir, modifier, proposer (deploy/web)
Retour arrière : kubectl -n NAMESPACE rollout undo deploy/vitrine (ou deploy/web)"""
import json, os, pathlib, secrets, shutil, subprocess, sys
R = pathlib.Path(__file__).resolve().parent.parent; CONF = json.loads(pathlib.Path(os.environ.get("PIPELINE_CONFIG", R / "config.json")).read_text()); H = pathlib.Path.home()
NS, HOTE = CONF.get("namespace", "prod-pipeline"), CONF["hote"]; ETAT = pathlib.Path(os.path.expanduser(CONF.get("etat", "~/.local/state/pipeline-3d")))
IMAGE = "python:3.13-alpine@sha256:2dafa4c95926379dcc636436837cce19e084c7c42cf65f141e011529febca06e"
GOOGLE = bool(CONF.get("google_client") and CONF.get("google_comptes"))   # connexion Google (garde/), sinon « middleware »
if not GOOGLE and not CONF.get("middleware"): sys.exit("config.json : « google_client » et « google_comptes », ou « middleware », manquants. /moi/ montre des dépôts privés et accepte des actions : il doit être derrière une authentification.")

def kubectl(*a, **k): return subprocess.run(["kubectl", *a], text=True, env={**os.environ, "KUBECONFIG": os.environ.get("KUBECONFIG", str(H / ".kube/config"))}, check=True, **k)

version = subprocess.run(["git", "-C", str(R), "rev-parse", "--short", "HEAD"], text=True, capture_output=True).stdout.strip() or "local"
base = H / ".local/share/pipeline-3d"; copie = base / version; tmp = base / ".tmp"; shutil.rmtree(tmp, ignore_errors=True)
for d in ("site", "serveur", "garde"): shutil.copytree(R / d, tmp / d, ignore=shutil.ignore_patterns("__pycache__"))
if copie.exists(): copie = base / f"{version}-{os.getpid()}"
tmp.rename(copie)
for d in ("boite", "prive", "vitrine"): (ETAT / d).mkdir(parents=True, exist_ok=True)

if not (ETAT / "vitrine/data.json").exists(): sys.exit("Lance d'abord la collecte (hote/collecte.py) : les données publiques manquent.")

def appli(nom, env, vols, prog="/serveur/serveur.py", secret=None):
    lab = {"app": nom}; meta = {"name": nom, "namespace": NS}; sonde = {"httpGet": {"path": "/sante", "port": 8080}}
    pod = {"automountServiceAccountToken": False, "enableServiceLinks": False, "securityContext": {"runAsNonRoot": True, "runAsUser": os.getuid(), "runAsGroup": os.getgid(), "seccompProfile": {"type": "RuntimeDefault"}},
           "containers": [{"name": "web", "image": IMAGE, "command": ["python", "-I", prog], "env": [{"name": k, "value": v} for k, v in env.items()], "envFrom": [{"secretRef": {"name": secret}}] if secret else [], "ports": [{"containerPort": 8080}],
                           "resources": {"requests": {"cpu": "10m", "memory": "24Mi"}, "limits": {"cpu": "500m", "memory": "96Mi"}},
                           "securityContext": {"allowPrivilegeEscalation": False, "readOnlyRootFilesystem": True, "capabilities": {"drop": ["ALL"]}},
                           "readinessProbe": {**sonde, "periodSeconds": 5}, "livenessProbe": {**sonde, "periodSeconds": 20, "timeoutSeconds": 5},
                           "volumeMounts": [{"name": n, "mountPath": f"/{n}", "readOnly": ro} for n, (_, ro) in vols.items()]}],
           "volumes": [{"name": n, "hostPath": {"path": str(p), "type": "Directory"}} for n, (p, _) in vols.items()]}
    return [{"apiVersion": "apps/v1", "kind": "Deployment", "metadata": meta, "spec": {"replicas": 1, "revisionHistoryLimit": 5, "selector": {"matchLabels": lab}, "template": {"metadata": {"labels": lab}, "spec": pod}}},
            {"apiVersion": "v1", "kind": "Service", "metadata": meta, "spec": {"selector": lab, "ports": [{"port": 80, "targetPort": 8080}]}}]

def entree(nom, chemin, service, notes):
    return {"apiVersion": "networking.k8s.io/v1", "kind": "Ingress", "metadata": {"name": nom, "namespace": NS, "annotations": notes},
            "spec": {"ingressClassName": "traefik", "rules": [{"host": HOTE, "http": {"paths": [{"path": chemin, "pathType": "Prefix", "backend": {"service": {"name": service, "port": {"number": 80}}}}]}}]}}

def appliquer(objets): kubectl("apply", "-f", "-", input=json.dumps({"apiVersion": "v1", "kind": "List", "items": objets}))

code = {"site": (copie / "site", True), "serveur": (copie / "serveur", True)}
objets = [
    {"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": NS, "labels": CONF.get("etiquettes", {})}},
    {"apiVersion": "networking.k8s.io/v1", "kind": "NetworkPolicy", "metadata": {"name": "traefik-seulement", "namespace": NS},
     "spec": {"podSelector": {}, "policyTypes": ["Ingress", "Egress"], "egress": [], "ingress": [{"ports": [{"port": 8080}], "from": [{"namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "kube-system"}}, "podSelector": {"matchLabels": {"app.kubernetes.io/name": "traefik"}}}]}]}},
    # la vitrine ne monte ni les données privées ni la boîte : une erreur de route ne peut rien dévoiler
    *appli("vitrine", {}, {**code, "donnees": (ETAT / "vitrine", True)}),
    *appli("web", {"ORIGINE": f"https://{HOTE}", "BOITE": "/boite", "PREFIXE": "/moi"}, {**code, "donnees": (ETAT / "prive", True), "boite": (ETAT / "boite", False)}),
    ]
applis = ["web", "vitrine"]
if GOOGLE:
    f = ETAT / "garde.cle"
    if not f.exists():
        with os.fdopen(os.open(f, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as h: h.write(secrets.token_hex(32))
    applis.append("garde"); prives = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16", "100.64.0.0/10"]
    objets += [{"apiVersion": "v1", "kind": "Secret", "metadata": {"name": "garde", "namespace": NS}, "stringData": {"HOTE": HOTE, "CLIENT": CONF["google_client"], "COMPTES": ",".join(CONF["google_comptes"]), "CLE": f.read_text().strip()}},
        # la garde ne sort que vers Internet en HTTPS, pour lire les clés publiques de Google
        {"apiVersion": "networking.k8s.io/v1", "kind": "NetworkPolicy", "metadata": {"name": "garde-vers-google", "namespace": NS}, "spec": {"podSelector": {"matchLabels": {"app": "garde"}}, "policyTypes": ["Egress"], "egress": [
            {"ports": [{"port": 443}], "to": [{"ipBlock": {"cidr": "0.0.0.0/0", "except": prives}}]}, {"ports": [{"port": 53, "protocol": "UDP"}, {"port": 53}], "to": [{"namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "kube-system"}}}]}]}},
        *appli("garde", {}, {"garde": (copie / "garde", True)}, "/garde/garde.py", "garde"),
        {"apiVersion": "traefik.io/v1alpha1", "kind": "Middleware", "metadata": {"name": "garde", "namespace": NS}, "spec": {"forwardAuth": {"address": f"http://garde.{NS}.svc.cluster.local/verif"}}},
        entree("garde", "/__garde", "garde", {})]
appliquer(objets)
if GOOGLE: kubectl("-n", NS, "rollout", "restart", "deploy/garde")   # relit ses réglages
appliquer([entree("moi", "/moi", "web", {"traefik.ingress.kubernetes.io/router.middlewares": f"{NS}-garde@kubernetescrd" if GOOGLE else CONF["middleware"]})])
for d in applis: kubectl("-n", NS, "rollout", "status", f"deploy/{d}", "--timeout=100s")
appliquer([entree("web", "/", "vitrine", {})])   # l'entrée publique ne s'ouvre qu'une fois la vitrine prête
