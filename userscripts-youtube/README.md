# Userscripts YouTube mobile (Safari iOS + app « Userscripts »)

| Fichier | Rôle |
|---|---|
| `youtube-sponsorblock.user.js` | SponsorBlock **manuel** : bouton « ⏭ Passer : … » pendant un segment, sous-titre en plein écran/PiP, ⏩/⏭ de la Media Session passent le segment. |
| `youtube-pip.user.js` | Bouton « PiP » + lecture qui ne se met pas en pause quand on quitte Safari. |
| `youtube-icone-hd.user.js` | Pour « Sur l'écran d'accueil » : la plus grande icône du manifest de YouTube (de préférence maskable) devient l'unique `apple-touch-icon`. |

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
