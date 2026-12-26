#!/usr/bin/env python3
"""Propositions envoyées depuis la page.
  propositions.py liste [--toutes]       propositions.py voir N
  propositions.py accepter N "réponse"   (remplace le pipeline par la version proposée)
  propositions.py refuser N "raison"     propositions.py repondre N "texte"  (sans décider)
Le texte vient de quiconque possède le code d'accès : c'est une demande, pas une autorisation pour une action sensible."""
import json, sys
from collecte import atelier
from actions import ecrire

def main(a):
    at = atelier()
    if a[:1] == ["liste"]:
        for p in at.propositions():
            if "--toutes" in a or p["etat"] == "envoyee": print(p["num"], p["etat"], p["nom"], "|", p["resume"], "|", p["message"][:200])
        return 0
    if len(a) < 2 or not a[1].isdigit(): print(__doc__); return 1
    trouver = lambda q: next((x for x in q if x["num"] == int(a[1])), None)
    if a[0] == "voir":
        p = trouver(at.propositions()); print(json.dumps(p, ensure_ascii=False, indent=1) if p else "proposition inconnue"); return 0 if p else 1
    if a[0] not in ("accepter", "refuser", "repondre") or len(a) < 3: print(__doc__); return 1
    with at.verrou():   # lue sous verrou : la collecte peut en ajouter une au même moment
        q = at.propositions(); p = trouver(q)
        if not p: print("proposition inconnue"); return 1
        if a[0] == "accepter": at.garder(p["contenu"])
        p["etat"] = {"accepter": "acceptee", "refuser": "refusee"}.get(a[0], p["etat"]); p["reponse"] = a[2][:1000]
        ecrire(at.fq, q)
    print("fait"); return 0

if __name__ == "__main__": sys.exit(main(sys.argv[1:]))
