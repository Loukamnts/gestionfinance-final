# Userscripts YouTube

Safari iOS (app « Userscripts ») et Firefox sur PC (Violentmonkey ou Tampermonkey).
Pour la boucle des recommandations, lire d'abord [`GUIDE-recommandations.md`](GUIDE-recommandations.md).

| Fichier | Rôle |
|---|---|
| `youtube-pip.user.js` | Bouton « PiP » + lecture qui ne se met pas en pause quand on quitte Safari. |
| `youtube-icone-hd.user.js` | Pour « Sur l'écran d'accueil » : prend la plus grande icône officielle de YouTube (manifest de www.youtube.com, de préférence maskable) et la pose, sans la recadrer ni la redimensionner, sur un fond opaque (blanc par défaut). Toutes les icônes de YouTube sont transparentes, ce qu'iOS remplit en noir. |
| `youtube-pubs-jeux.user.js` | Filet de sécurité derrière uBlock Origin Lite : pub vidéo coupée, accélérée et sautée (« Ignorer » touché) ; pubs du flux et « Jeux intégrés » (Playables) masqués ; `/playables` redirigé vers l'accueil. |
| `youtube-anti-boucle.user.js` | **PC, Firefox** : sur l'accueil, masque les vidéos déjà vues, garde une vidéo par chaîne, met en sourdine les chaînes et vidéos qui reviennent en boucle ; boutons « Pas intéressé » / « Bloquer la chaîne » envoyés à YouTube (valables sur TV et téléphone) ; bouton « Surprenez-moi ». |
| `youtube-diagnostic.user.js` | **Temporaire** : panneau en bas de l'écran qui indique quels scripts tournent, l'état de la vidéo, du PiP et des pubs ; bouton « Copier » pour envoyer le rapport. |

## Installation sur iPhone

1. Copie les 3 fichiers `.user.js` dans le dossier choisi pour l'app Userscripts (app Fichiers → dossier « Userscripts » sur l'iPhone ou iCloud Drive), ou ouvre chaque fichier dans l'app Userscripts → « + » → coller le contenu → Enregistrer.
2. Réglages → Apps → Safari → Extensions → **Userscripts** : activer, et autoriser **youtube.com** (« Toujours autoriser sur ce site web »).
3. Dans Safari, ouvre `m.youtube.com`, touche **ᴀA** (ou l'icône puzzle) → Userscripts : les 3 scripts doivent être listés et activés.
4. Recharge la page.

Icône : une fois la page chargée, Partager → **Sur l'écran d'accueil**. Si une ancienne icône YouTube existe déjà sur l'écran d'accueil, supprime-la avant de la recréer.

## Installation sur PC (Firefox) — anti-boucle

1. Installer l'extension **Violentmonkey** (ou Tampermonkey) depuis addons.mozilla.org.
2. Icône Violentmonkey → ⚙ (tableau de bord) → **+** → **Nouveau** → remplacer tout le texte par le contenu de `youtube-anti-boucle.user.js` → **Enregistrer et fermer**.
3. Ouvrir ou recharger `www.youtube.com` : la pastille « Anti-boucle » apparaît en bas à gauche.

Pour effacer la mémoire du script : console du navigateur (F12) sur youtube.com → `antiBoucleOublier()`.

## Tests

WebKit (Playwright) en émulation « iPhone 15 », sur une page locale qui simule m.youtube.com :

```sh
node --check youtube-*.user.js
node tests/run-tests.js
```

Firefox (Playwright), bureau 1280×800, sur une page locale qui simule www.youtube.com avec sa CSP Trusted Types :

```sh
node tests/test-anti-boucle.js
```
