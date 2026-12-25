#!/usr/bin/env python3
"""Met la page en ligne sur K3s : copie figée du site, conteneurs sans jeton ni sortie réseau.
  /      vitrine publique : lecture seule, ne reçoit que les données publiques (deploy/vitrine)
  /moi/  connexion Google (deploy/portier), puis l'espace du propriétaire : tout voir, modifier, proposer (deploy/web)
Traefik joint la vitrine et le portier ; l'espace n'est joignable que par le portier, seul à sortir sur Internet (vers Google).
Retour arrière : kubectl -n NAMESPACE rollout undo deploy/vitrine (ou deploy/web, deploy/portier)"""
import base64, hashlib, json, os, pathlib, secrets, shutil, subprocess, sys
import portier
R = pathlib.Path(__file__).resolve().parent.parent; CONF = json.loads((R / "config.json").read_text()); H = pathlib.Path.home()
NS, HOTE = CONF.get("namespace", "prod-pipeline"), CONF["hote"]; ETAT = pathlib.Path(os.path.expanduser(CONF.get("etat", "~/.local/state/pipeline-3d")))
IMAGE = "python:3.13-alpine@sha256:2dafa4c95926379dcc636436837cce19e084c7c42cf65f141e011529febca06e"
try: COMPTE = portier.compte(CONF); CLIENT, SECRET = portier.client_google(os.path.expanduser(CONF.get("client_google", "~/.config/pipeline-3d/client-google.json")), HOTE)
except ValueError as e: sys.exit(str(e))

def kubectl(*a, **k): return subprocess.run(["kubectl", *a], text=True, env={**os.environ, "KUBECONFIG": os.environ.get("KUBECONFIG", str(H / ".kube/config"))}, check=True, **k)

version = subprocess.run(["git", "-C", str(R), "rev-parse", "--short", "HEAD"], text=True, capture_output=True).stdout.strip() or "local"
base = H / ".local/share/pipeline-3d"; copie = base / version; tmp = base / ".tmp"; shutil.rmtree(tmp, ignore_errors=True)
for d in ("site", "serveur"): shutil.copytree(R / d, tmp / d, ignore=shutil.ignore_patterns("__pycache__"))
if copie.exists(): copie = base / f"{version}-{os.getpid()}"
tmp.rename(copie)
for d in ("boite", "prive", "vitrine"): (ETAT / d).mkdir(parents=True, exist_ok=True)

if not (ETAT / "vitrine/data.json").exists(): sys.exit("Lance d'abord la collecte (hote/collecte.py) : les données publiques manquent.")

def appli(nom, vols, env={}, image=IMAGE, lance={"command": ["python", "-I", "/serveur/serveur.py"]}, sante="/sante", version=""):
    """vols : dossier de la machine, ou nom d'un Secret. version : change quand un secret change, pour redémarrer le conteneur."""
    lab = {"app": nom}; meta = {"name": nom, "namespace": NS}; sonde = {"httpGet": {"path": sante, "port": 8080}}
    pod = {"automountServiceAccountToken": False, "enableServiceLinks": False, "securityContext": {"runAsNonRoot": True, "runAsUser": os.getuid(), "runAsGroup": os.getgid(), "fsGroup": os.getgid(), "seccompProfile": {"type": "RuntimeDefault"}},
           "containers": [{"name": "web", "image": image, **lance, "env": [{"name": k, "value": v} for k, v in env.items()], "ports": [{"containerPort": 8080}],
                           "resources": {"requests": {"cpu": "10m", "memory": "24Mi"}, "limits": {"cpu": "500m", "memory": "96Mi"}},
                           "securityContext": {"allowPrivilegeEscalation": False, "readOnlyRootFilesystem": True, "capabilities": {"drop": ["ALL"]}},
                           "readinessProbe": {**sonde, "periodSeconds": 5}, "livenessProbe": {**sonde, "periodSeconds": 20, "timeoutSeconds": 5},
                           "volumeMounts": [{"name": n, "mountPath": f"/{n}", "readOnly": ro} for n, (_, ro) in vols.items()]}],
           "volumes": [{"name": n, "secret": {"secretName": p, "defaultMode": 0o440}} if isinstance(p, str) else {"name": n, "hostPath": {"path": str(p), "type": "Directory"}} for n, (p, _) in vols.items()]}
    return [{"apiVersion": "apps/v1", "kind": "Deployment", "metadata": meta, "spec": {"replicas": 1, "revisionHistoryLimit": 5, "selector": {"matchLabels": lab}, "template": {"metadata": {"labels": lab, "annotations": {"version-secret": version}}, "spec": pod}}},
            {"apiVersion": "v1", "kind": "Service", "metadata": meta, "spec": {"selector": lab, "ports": [{"port": 80, "targetPort": 8080}]}}]

def entree(nom, chemin, service):
    return {"apiVersion": "networking.k8s.io/v1", "kind": "Ingress", "metadata": {"name": nom, "namespace": NS},
            "spec": {"ingressClassName": "traefik", "rules": [{"host": HOTE, "http": {"paths": [{"path": chemin, "pathType": "Prefix", "backend": {"service": {"name": service, "port": {"number": 80}}}}]}}]}}

def appliquer(objets): kubectl("apply", "-f", "-", input=json.dumps({"apiVersion": "v1", "kind": "List", "items": objets}))

def reseau(nom, apps, entrees=(), sorties=()):
    return {"apiVersion": "networking.k8s.io/v1", "kind": "NetworkPolicy", "metadata": {"name": nom, "namespace": NS},
            "spec": {"podSelector": {"matchExpressions": [{"key": "app", "operator": "In", "values": apps}]} if apps else {}, "policyTypes": ["Ingress", "Egress"], "ingress": list(entrees), "egress": list(sorties)}}

def cle_cookie():
    """Gardée d'une mise en ligne à l'autre : sinon chaque déploiement déconnecterait."""
    r = json.loads(kubectl("-n", NS, "get", "secret", "portier", "--ignore-not-found", "-o", "json", stdout=subprocess.PIPE).stdout or "{}").get("data", {}).get("cookie-secret", "")
    k = base64.b64decode(r); return k if len(k) == 32 else secrets.token_bytes(32)

code = {"site": (copie / "site", True), "serveur": (copie / "serveur", True)}
web8080 = [{"port": 8080}]; systeme = {"namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "kube-system"}}}
objets = [
    # par défaut rien n'entre ni ne sort ; chaque règle n'ouvre que le nécessaire
    reseau("rien-par-defaut", []),
    reseau("traefik-seulement", ["vitrine", "portier"], [{"ports": web8080, "from": [{**systeme, "podSelector": {"matchLabels": {"app.kubernetes.io/name": "traefik"}}}]}]),
    reseau("portier-vers-espace", ["web"], [{"ports": web8080, "from": [{"podSelector": {"matchLabels": {"app": "portier"}}}]}]),
    reseau("portier-sorties", ["portier"], sorties=[{"ports": web8080, "to": [{"podSelector": {"matchLabels": {"app": "web"}}}]},
        {"ports": [{"port": 53, "protocol": "UDP"}, {"port": 53, "protocol": "TCP"}], "to": [{**systeme, "podSelector": {"matchLabels": {"k8s-app": "kube-dns"}}}]},
        {"ports": [{"port": 443}], "to": [{"ipBlock": {"cidr": "0.0.0.0/0", "except": ["10.0.0.0/8", "100.64.0.0/10", "169.254.0.0/16", "172.16.0.0/12", "192.168.0.0/16"]}}]}]),
    # la vitrine ne monte ni les données privées ni la boîte : une erreur de route ne peut rien dévoiler
    *appli("vitrine", {**code, "donnees": (ETAT / "vitrine", True)}),
    *appli("web", {**code, "donnees": (ETAT / "prive", True), "boite": (ETAT / "boite", False)}, {"ORIGINE": f"https://{HOTE}", "BOITE": "/boite", "PREFIXE": "/moi", "PROPRIETAIRE": COMPTE})]
appliquer([{"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": NS, "labels": CONF.get("etiquettes", {})}}])
donnees = {"client-secret": SECRET.encode(), "cookie-secret": cle_cookie(), "comptes": COMPTE.encode()}
appliquer([{"apiVersion": "v1", "kind": "Secret", "metadata": {"name": "portier", "namespace": NS}, "type": "Opaque", "data": {k: base64.b64encode(v).decode() for k, v in donnees.items()}}])
empreinte = hashlib.sha256(b"\0".join(donnees[k] for k in sorted(donnees))).hexdigest()[:16]
appliquer(objets + appli("portier", {"secrets": ("portier", True)}, image=portier.IMAGE, lance={"args": portier.arguments(HOTE, CLIENT)}, sante="/ping", version=empreinte))
for d in ("web", "vitrine", "portier"): kubectl("-n", NS, "rollout", "status", f"deploy/{d}", "--timeout=100s")
appliquer([entree("moi", "/moi", "portier"), entree("web", "/", "vitrine")])   # les entrées ne changent qu'une fois tout prêt
