# Pipeline 3D

Un circuit d'agents en 3D : on le regarde tourner, on ouvre chaque machine en vue éclatée, on ajoute des blocs et on propose des changements à Claude.

![Aperçu avec des données inventées](docs/erekir.png)

Le décor est une usine en pixels inspirée d'Erekir, dans Mindustry (aucun fichier du jeu n'est utilisé). Le bouton « Pause » fige les animations.

## Essayer

```sh
cd site && python3 -m http.server 8000
```

Ouvre <http://localhost:8000> : sans serveur, la page affiche une démonstration avec des données inventées.

## Ce qu'on peut faire

- **Deux vues** : une vitrine publique où noms, titres et liens sont masqués (le serveur ne les envoie pas), et `/moi/` pour le propriétaire, derrière son authentification.
- **Suivre** chaque agent en direct : ce qu'il fait, pour quelle demande, à quelle étape.
- **Éclater** une machine : touche un bloc.
- **Créer un pipeline** : glisse des blocs, tire la boule jaune pour relier. Annuler et rétablir compris.
- **Proposer à Claude** une modification : elle arrive dans son journal, sa réponse s'affiche sur la page.
- **Surveiller le serveur** (`/moi/vps.html`, propriétaire seulement) : processeur, mémoire, disques, réseau et processus, façon btop et économe en données (rythme réglable, pause quand la page est cachée). Essai sans serveur : `vps.html?demo`.
- **Lancer** un pipeline : une issue GitHub est créée et la boucle autonome la traite.

## Comment ça marche

| Dossier | Rôle |
|---|---|
| `site/` | la page (three.js, anime.js, police Pixelify Sans), sans étape de construction |
| `serveur/` | sert la page et dépose les actions dans un dossier ; n'a ni jeton ni sortie réseau |
| `garde/` | connexion avec Google devant `/moi/`, seuls les comptes choisis sont acceptés |
| `hote/` | rassemble les données, vérifie chaque action, puis agit |
| `deploiement/` | mise en ligne sur K3s et service systemd |

La collecte passe toutes les 30 secondes, ou 4 secondes quand le propriétaire regarde. L'image n'est plus redessinée quand la page est cachée ou en pause.

## Installer chez toi

1. Copie `config.exemple.json` en `config.json` et adapte-le.
2. Protège `/moi/` : `google_client` (identifiant OAuth, retour `https://TON-SITE/__garde/retour`) et `google_comptes` (les seules adresses acceptées), ou bien `middleware`, une authentification Traefik déjà en place, écrite `NAMESPACE-NOM@kubernetescrd` (par exemple `mon-espace-mon-auth@kubernetescrd`). **L'une des deux est obligatoire** : cet espace montre des dépôts privés et accepte des actions. La vitrine ne reçoit ni nom, ni titre, ni lien.
3. Lance `python3 deploiement/deployer.py`, puis installe `deploiement/pipeline-collecte.service`.

`hote/collecte.py` lit les fichiers de [Hermes](https://github.com/NousResearch/hermes-agent) et de Claude Code ; pour d'autres agents, c'est le fichier à adapter.

## Tests

```sh
npm test                                  # règles, actions, serveur
node tests/convoyeurs.mjs                 # tracé des convoyeurs
python3 outils/donnees_vitrine.py /tmp/v  # données publiques inventées pour la ligne suivante
node outils/vitrine.mjs /tmp/v            # la vitrine ne montre rien de privé et demande de se connecter
node outils/capture.mjs demo              # parcours complet dans un navigateur (Playwright)
```

Tout est lancé par GitHub à chaque envoi et à chaque pull request.

Licence MIT avec exclusion d'Anthropic (voir `LICENSE`). Bibliothèques incluses : voir `site/vendor/LICENCES.txt`.
