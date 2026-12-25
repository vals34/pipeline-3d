"""Le portier de /moi/ : oauth2-proxy demande une connexion Google et ne laisse passer qu'un seul compte.
Mêmes réglages en ligne (deployer.py) et dans les tests (tests/test_portier.py)."""
import json, pathlib, re
IMAGE = "quay.io/oauth2-proxy/oauth2-proxy:v7.15.6@sha256:c3415e8660af553f5e18f5d90db050614c02493c0ac6260ac59442f6d9b12048"
RETOUR = "/moi/oauth2/callback"

def arguments(hote, client, secrets="/secrets", amont="http://web/"):
    return ["--provider=oidc", "--oidc-issuer-url=https://accounts.google.com",   # « oidc » plutôt que « google » : signature, destinataire et date du jeton sont vérifiés
            "--insecure-oidc-skip-nonce=false", "--code-challenge-method=S256", "--scope=openid email", "--prompt=select_account",
            f"--client-id={client}", f"--client-secret-file={secrets}/client-secret", f"--cookie-secret-file={secrets}/cookie-secret", f"--authenticated-emails-file={secrets}/comptes",
            f"--redirect-url=https://{hote}{RETOUR}", "--proxy-prefix=/moi/oauth2", "--skip-provider-button=true",
            r"--api-route=^/moi/(api/|data\.json$)",      # la page reçoit 401, pas une redirection qu'elle ne peut pas suivre
            "--cookie-name=__Secure-pipeline", "--cookie-path=/moi", "--cookie-secure=true", "--cookie-httponly=true", "--cookie-samesite=lax", "--cookie-expire=168h", "--session-cookie-minimal=true",
            "--pass-user-headers=true", "--pass-basic-auth=false", f"--upstream={amont}", "--http-address=0.0.0.0:8080", "--request-logging=false", "--footer=-"]

def compte(conf):
    """L'unique adresse autorisée. Une liste, un domaine ou « * » sont refusés."""
    c = conf.get("proprietaire")
    if not isinstance(c, str) or not re.fullmatch(r"[^\s@,*]+@[^\s@,*]+\.[^\s@,*]+", c): raise ValueError("config.json : « proprietaire » doit être l'adresse du seul compte Google autorisé.")
    return c.lower()

def client_google(fichier, hote):
    """Lit le fichier JSON téléchargé depuis la console Google ; renvoie (identifiant, secret)."""
    f = pathlib.Path(fichier)
    if not f.exists(): raise ValueError(f"{f} manque : c'est le fichier JSON du client OAuth, à télécharger depuis la console Google (voir README).")
    if f.stat().st_mode & 0o077: raise ValueError(f"{f} est lisible par d'autres : chmod 600 {f}")
    try: w = json.loads(f.read_text())["web"]; i, s = w["client_id"], w["client_secret"]
    except (ValueError, KeyError, TypeError): raise ValueError(f"{f} : il faut le JSON d'un client OAuth de type « Application Web ».") from None
    if not i.endswith(".apps.googleusercontent.com") or not s: raise ValueError(f"{f} : client OAuth incomplet.")
    url = f"https://{hote}{RETOUR}"
    if url not in w.get("redirect_uris", []): raise ValueError(f"{f} : ajoute {url} aux URI de redirection autorisés dans la console Google, et dans « redirect_uris » de ce fichier (un nouveau téléchargement n'aurait plus le secret).")
    return i, s
