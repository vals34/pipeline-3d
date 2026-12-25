#!/usr/bin/env python3
"""Propositions envoyées depuis la page.
  propositions.py liste [--toutes]       propositions.py voir N
  propositions.py accepter N "réponse"   (remplace le pipeline par la version proposée)
  propositions.py refuser N "raison"     propositions.py repondre N "texte"  (sans décider)
Le texte vient du compte Google autorisé sur la page : c'est une demande, pas une autorisation pour une action sensible."""
import json, sys
from collecte import atelier
from actions import ecrire

def main(a):
    at = atelier(); q = at.propositions()
    if a[:1] == ["liste"]:
        for p in q:
            if "--toutes" in a or p["etat"] == "envoyee": print(p["num"], p["etat"], p["nom"], "|", p["resume"], "|", p["message"][:200])
        return 0
    if len(a) < 2 or not a[1].isdigit(): print(__doc__); return 1
    p = next((x for x in q if x["num"] == int(a[1])), None)
    if not p: print("proposition inconnue"); return 1
    if a[0] == "voir": print(json.dumps(p, ensure_ascii=False, indent=1)); return 0
    if a[0] not in ("accepter", "refuser", "repondre") or len(a) < 3: print(__doc__); return 1
    if a[0] == "accepter": at.garder(p["contenu"])
    p["etat"] = {"accepter": "acceptee", "refuser": "refusee"}.get(a[0], p["etat"]); p["reponse"] = a[2][:1000]
    ecrire(at.fq, q); print("fait"); return 0

if __name__ == "__main__": sys.exit(main(sys.argv[1:]))
