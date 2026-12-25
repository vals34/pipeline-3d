"""Règles communes : ce qu'est un pipeline valable et un résumé lisible des changements."""
import re
TYPES = {"message", "issue", "horaire", "claude", "hermes", "agents", "tests", "essai", "relecture", "accord", "fusion", "enligne", "donnees", "cloche", "note"}
ID = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")
SECRET = re.compile(r"gh[pousr]_\w{10,}|github_pat_\w+|sk-[\w-]{12,}|AKIA\w{12,}|Bearer\s+\S+|-----BEGIN[^\n]*|[\w.+-]+@[\w-]+\.[\w.]+", re.I)

class Refus(ValueError): pass

def texte(v, n, vide=True):
    if not isinstance(v, str): raise Refus("texte attendu")
    v = "".join(c for c in v if c == "\n" or c.isprintable()).strip()
    if len(v) > n: raise Refus(f"texte trop long ({n} caractères au plus)")
    if not v and not vide: raise Refus("texte vide")
    return v

def ident(v):
    if not isinstance(v, str) or not ID.fullmatch(v): raise Refus("identifiant invalide")
    return v

def nombre(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not -200 <= v <= 200: raise Refus("position invalide")
    return round(float(v), 2)

def pipeline(p):
    """Reconstruit un pipeline champ par champ : rien d'inconnu ne passe."""
    if not isinstance(p, dict) or not isinstance(p.get("blocs"), list) or not isinstance(p.get("liens"), list): raise Refus("pipeline illisible")
    if not 1 <= len(p["blocs"]) <= 40 or len(p["liens"]) > 80: raise Refus("40 blocs et 80 liens au plus")
    blocs, vus = [], set()
    for b in p["blocs"]:
        if not isinstance(b, dict) or b.get("type") not in TYPES: raise Refus("type de bloc inconnu")
        i = ident(b.get("id"))
        if i in vus: raise Refus("bloc en double")
        vus.add(i)
        blocs.append({"id": i, "type": b["type"], "nom": texte(b.get("nom", ""), 40), "note": texte(b.get("note", ""), 600), "x": nombre(b.get("x")), "z": nombre(b.get("z"))})
    liens, dv = [], set()
    for l in p["liens"]:
        if not isinstance(l, dict): raise Refus("lien illisible")
        k = (l.get("de"), l.get("vers"))
        if not all(isinstance(x, str) for x in k): raise Refus("lien illisible")
        if k[0] not in vus or k[1] not in vus or k[0] == k[1]: raise Refus("lien vers un bloc absent")
        if k in dv: continue
        dv.add(k); liens.append({"de": k[0], "vers": k[1], "retour": l.get("retour") is True})
    return {"id": ident(p.get("id")), "nom": texte(p.get("nom", ""), 50, False), "depot": texte(p.get("depot", ""), 100), "objectif": texte(p.get("objectif", ""), 3000), "blocs": blocs, "liens": liens}

def resume(avant, apres):
    """Différences en français, sans recopier les notes."""
    a = {b["id"]: b for b in (avant or {}).get("blocs", [])}; b = {x["id"]: x for x in apres["blocs"]}
    nom = lambda x: x["nom"] or x["type"]
    out = []
    if not avant: out.append(f"nouveau pipeline de {len(b)} bloc(s)")
    else:
        if avant["nom"] != apres["nom"]: out.append("renommé")
        for titre, l in (("ajouté", [nom(b[i]) for i in b if i not in a]), ("retiré", [nom(a[i]) for i in a if i not in b]),
                         ("modifié", [nom(b[i]) for i in b if i in a and any(a[i][k] != b[i][k] for k in ("nom", "note", "type"))])):
            if l: out.append(f"{titre} : " + ", ".join(l[:8]))
        n = sum(1 for i in b if i in a and (a[i]["x"], a[i]["z"]) != (b[i]["x"], b[i]["z"]))
        if n: out.append(f"{n} bloc(s) déplacé(s)")
        noms = {**{i: nom(x) for i, x in a.items()}, **{i: nom(x) for i, x in b.items()}}
        f = lambda p: {(l["de"], l["vers"]) for l in p["liens"]}
        for titre, s in (("lien ajouté", f(apres) - f(avant)), ("lien retiré", f(avant) - f(apres))):
            if s: out.append(f"{titre} : " + ", ".join(f"{noms[x]} vers {noms[y]}" for x, y in sorted(s)[:6]))
        if avant.get("objectif", "") != apres["objectif"]: out.append("objectif modifié")
    return " ; ".join(out) or "aucun changement de structure"
