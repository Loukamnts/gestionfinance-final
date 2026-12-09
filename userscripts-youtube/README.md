# Userscripts YouTube mobile (Safari iOS + app « Userscripts »)

| Fichier | Rôle |
|---|---|
| `youtube-pip.user.js` | Bouton « PiP » + lecture qui ne se met pas en pause quand on quitte Safari. |
| `youtube-icone-hd.user.js` | Pour « Sur l'écran d'accueil » : prend la plus grande icône officielle de YouTube (manifest de www.youtube.com, de préférence maskable) et la pose, sans la recadrer ni la redimensionner, sur un fond opaque (blanc par défaut). Toutes les icônes de YouTube sont transparentes, ce qu'iOS remplit en noir. |
| `youtube-pubs-jeux.user.js` | Filet de sécurité derrière uBlock Origin Lite : pub vidéo coupée, accélérée et sautée (« Ignorer » touché) ; pubs du flux et « Jeux intégrés » (Playables) masqués ; `/playables` redirigé vers l'accueil. |
| `youtube-diagnostic.user.js` | **Temporaire** : panneau en bas de l'écran qui indique quels scripts tournent, l'état de la vidéo, du PiP et des pubs ; bouton « Copier » pour envoyer le rapport. |

## Installation sur iPhone

1. Copie les 3 fichiers `.user.js` dans le dossier choisi pour l'app Userscripts (app Fichiers → dossier « Userscripts » sur l'iPhone ou iCloud Drive), ou ouvre chaque fichier dans l'app Userscripts → « + » → coller le contenu → Enregistrer.
2. Réglages → Apps → Safari → Extensions → **Userscripts** : activer, et autoriser **youtube.com** (« Toujours autoriser sur ce site web »).
3. Dans Safari, ouvre `m.youtube.com`, touche **ᴀA** (ou l'icône puzzle) → Userscripts : les 3 scripts doivent être listés et activés.
4. Recharge la page.

Icône : une fois la page chargée, Partager → **Sur l'écran d'accueil**. Si une ancienne icône YouTube existe déjà sur l'écran d'accueil, supprime-la avant de la recréer.

## Tests

WebKit (Playwright) en émulation « iPhone 15 », sur une page locale qui simule m.youtube.com :

```sh
node --check youtube-*.user.js
node tests/run-tests.js
```
