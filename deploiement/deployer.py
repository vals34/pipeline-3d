#!/usr/bin/env python3
"""Met la page en ligne sur K3s : copie figée du site, conteneur sans jeton ni sortie réseau, joignable par Traefik seulement.
  deployer.py            retour arrière : kubectl -n prod-pipeline rollout undo deploy/web"""
import json, os, pathlib, shutil, subprocess, sys
R = pathlib.Path(__file__).resolve().parent.parent; CONF = json.loads((R / "config.json").read_text()); H = pathlib.Path.home()
NS, HOTE = CONF.get("namespace", "prod-pipeline"), CONF["hote"]; ETAT = pathlib.Path(os.path.expanduser(CONF.get("etat", "~/.local/state/pipeline-3d")))
IMAGE = "python:3.13-alpine@sha256:2dafa4c95926379dcc636436837cce19e084c7c42cf65f141e011529febca06e"
if not CONF.get("middleware"): sys.exit("config.json : « middleware » manquant. La page montre des dépôts privés et accepte des actions : elle doit être derrière une authentification.")

def kubectl(*a, **k): return subprocess.run(["kubectl", *a], text=True, env={**os.environ, "KUBECONFIG": os.environ.get("KUBECONFIG", str(H / ".kube/config"))}, check=True, **k)

version = subprocess.run(["git", "-C", str(R), "rev-parse", "--short", "HEAD"], text=True, capture_output=True).stdout.strip() or "local"
base = H / ".local/share/pipeline-3d"; copie = base / version; tmp = base / ".tmp"; shutil.rmtree(tmp, ignore_errors=True)
for d in ("site", "serveur"): shutil.copytree(R / d, tmp / d, ignore=shutil.ignore_patterns("__pycache__"))
if copie.exists(): copie = base / f"{version}-{os.getpid()}"
tmp.rename(copie)
for d in ("boite", "public"): (ETAT / d).mkdir(parents=True, exist_ok=True)

vols = {"site": (copie / "site", True), "serveur": (copie / "serveur", True), "donnees": (ETAT / "public", True), "boite": (ETAT / "boite", False)}
sonde = {"httpGet": {"path": "/sante", "port": 8080}}
pod = {"automountServiceAccountToken": False, "enableServiceLinks": False, "securityContext": {"runAsNonRoot": True, "runAsUser": os.getuid(), "runAsGroup": os.getgid(), "seccompProfile": {"type": "RuntimeDefault"}},
       "containers": [{"name": "web", "image": IMAGE, "command": ["python", "-I", "/serveur/serveur.py"], "env": [{"name": "ORIGINE", "value": f"https://{HOTE}"}], "ports": [{"containerPort": 8080}],
                       "resources": {"requests": {"cpu": "10m", "memory": "24Mi"}, "limits": {"cpu": "500m", "memory": "96Mi"}},
                       "securityContext": {"allowPrivilegeEscalation": False, "readOnlyRootFilesystem": True, "capabilities": {"drop": ["ALL"]}},
                       "readinessProbe": {**sonde, "periodSeconds": 5}, "livenessProbe": {**sonde, "periodSeconds": 20, "timeoutSeconds": 5},
                       "volumeMounts": [{"name": n, "mountPath": f"/{n}", "readOnly": ro} for n, (_, ro) in vols.items()]}],
       "volumes": [{"name": n, "hostPath": {"path": str(p), "type": "Directory"}} for n, (p, _) in vols.items()]}
lab = {"app": "web"}; meta = {"name": "web", "namespace": NS}
objets = [
    {"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": NS, "labels": {"bl360.link/prod": "true"}}},
    {"apiVersion": "networking.k8s.io/v1", "kind": "NetworkPolicy", "metadata": {"name": "traefik-seulement", "namespace": NS},
     "spec": {"podSelector": {}, "policyTypes": ["Ingress", "Egress"], "egress": [], "ingress": [{"ports": [{"port": 8080}], "from": [{"namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "kube-system"}}, "podSelector": {"matchLabels": {"app.kubernetes.io/name": "traefik"}}}]}]}},
    {"apiVersion": "apps/v1", "kind": "Deployment", "metadata": meta, "spec": {"replicas": 1, "revisionHistoryLimit": 5, "selector": {"matchLabels": lab}, "template": {"metadata": {"labels": lab}, "spec": pod}}},
    {"apiVersion": "v1", "kind": "Service", "metadata": meta, "spec": {"selector": lab, "ports": [{"port": 80, "targetPort": 8080}]}},
    {"apiVersion": "networking.k8s.io/v1", "kind": "Ingress", "metadata": {**meta, "annotations": {"traefik.ingress.kubernetes.io/router.middlewares": CONF["middleware"]}},
     "spec": {"ingressClassName": "traefik", "rules": [{"host": HOTE, "http": {"paths": [{"path": "/", "pathType": "Prefix", "backend": {"service": {"name": "web", "port": {"number": 80}}}}]}}]}}]
kubectl("apply", "-f", "-", input=json.dumps({"apiVersion": "v1", "kind": "List", "items": objets}))
kubectl("-n", NS, "rollout", "status", "deploy/web", "--timeout=100s")
