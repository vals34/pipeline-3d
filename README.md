# Pipeline 3D

Un circuit d'agents dessiné à la main, en 3D : on le regarde tourner, on ouvre chaque machine en vue éclatée, on ajoute des blocs et on propose des changements à Claude.

![Aperçu avec des données inventées](docs/apercu.png)

## Essayer

```sh
cd site && python3 -m http.server 8000
```

Ouvre <http://localhost:8000> : sans serveur, la page affiche une démonstration avec des données inventées.

## Ce qu'on peut faire

- **Deux vues** : une vitrine publique en lecture seule, et `/moi/` pour le propriétaire, après connexion avec son compte Google.
- **Suivre** chaque agent en direct : ce qu'il fait, pour quelle demande, à quelle étape.
- **Éclater** une machine : touche un bloc.
- **Créer un pipeline** : glisse des blocs, tire la boule violette pour relier. Annuler et rétablir compris.
- **Proposer à Claude** une modification : elle arrive dans son journal, sa réponse s'affiche sur la page.
- **Lancer** un pipeline : une issue GitHub est créée et la boucle autonome la traite.

## Comment ça marche

| Dossier | Rôle |
|---|---|
| `site/` | la page (three.js, anime.js, police Virgil), sans étape de construction |
| `serveur/` | sert la page et dépose les actions dans un dossier ; n'a ni jeton ni sortie réseau, et revérifie le compte à chaque demande |
| `hote/` | rassemble les données, vérifie chaque action, puis agit |
| `deploiement/` | mise en ligne sur K3s, connexion Google ([oauth2-proxy](https://oauth2-proxy.github.io/oauth2-proxy/)) et service systemd |

La collecte passe toutes les 30 secondes, ou 4 secondes quand le propriétaire regarde. L'image n'est redessinée que si quelque chose bouge.

## Installer chez toi

1. Copie `config.exemple.json` en `config.json` et adapte-le.
2. Mets dans `proprietaire` l'adresse du **seul** compte Google autorisé. `/moi/` montre des dépôts privés et accepte des actions : sans connexion réglée, la mise en ligne s'arrête. La vitrine ne reçoit que les données des dépôts publics.
3. Crée la connexion Google (ci-dessous).
4. Lance `python3 deploiement/deployer.py`, puis installe `deploiement/pipeline-collecte.service`.

`hote/collecte.py` lit les fichiers de [Hermes](https://github.com/NousResearch/hermes-agent) et de Claude Code ; pour d'autres agents, c'est le fichier à adapter.

### Créer la connexion Google

À faire une fois, avec ton compte, dans la [console Google](https://console.cloud.google.com/auth/overview) :

1. Choisis ou crée un projet, puis **Get started** : un nom, ton adresse, audience **External**.
2. Dans **Audience**, laisse l'état **Testing**. Inutile d'ajouter des **Test users** : c'est `proprietaire` qui décide qui entre.
3. Dans **Clients**, **Create client**, type **Web application**. Dans **Authorized redirect URIs**, mets exactement `https://TON-HOTE/moi/oauth2/callback`.
4. Télécharge le JSON **au moment de la création** : le secret n'est plus affiché en entier ensuite.
5. Pose ce fichier sur la machine hôte, hors du dépôt, dans `~/.config/pipeline-3d/client-google.json`, puis `chmod 600` dessus.

Aucune API à activer, aucun autre droit demandé que l'adresse e-mail. Pour changer de compte autorisé, modifie `proprietaire` et relance `deployer.py` : l'ancien compte est refusé aussitôt.

## Tests

```sh
npm test                                  # règles, actions, serveur
OAUTH2_PROXY=/chemin/oauth2-proxy npm test  # avec en plus la connexion et ses refus
node outils/vitrine.mjs                   # la vitrine ne permet aucune modification
node outils/capture.mjs demo              # parcours complet dans un navigateur (Playwright)
```

Licence MIT. Bibliothèques incluses : voir `site/vendor/LICENCES.txt`.
