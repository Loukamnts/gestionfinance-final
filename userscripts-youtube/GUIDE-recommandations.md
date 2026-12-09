# Casser la boucle des recommandations YouTube

Pour : TV, téléphone (appli YouTube) et PC (Firefox), sur le même compte.

## Pourquoi tout effacer n'a rien changé

Effacer l'historique et les « J'aime » ne vide pas tout. YouTube se sert aussi :

- de vos **abonnements** ;
- de ce que vous regardez **juste après** l'effacement : 3 ou 4 vidéos sur les mêmes sujets suffisent à relancer la boucle ;
- des avis « Pas intéressé » que vous ne lui avez jamais donnés.

L'effacement ne marche donc que si on change aussi ce qui suit. D'où les trois leviers ci-dessous, du plus doux au plus radical.

---

## Levier 1 — Apprendre à YouTube ce que vous ne voulez plus (5 min par jour, une semaine)

Ces avis sont enregistrés **sur le compte** : ce que vous faites sur le PC compte aussi sur la TV et le téléphone.

| Où | Comment |
|---|---|
| Téléphone | ⋮ à côté de la vidéo → **Pas intéressé**, ou **Ne pas recommander la chaîne** |
| TV | Appui long (bouton OK maintenu) sur la vidéo → **Pas intéressé** / **Ne pas recommander la chaîne** |
| PC (Firefox) | Le script `youtube-anti-boucle.user.js` ajoute ces deux boutons au survol de chaque vidéo : **un clic**, et c'est envoyé à YouTube |

Règles qui font la différence :

1. Pour une chaîne qui revient en boucle, utilisez **« Ne pas recommander la chaîne »** (plus fort que « Pas intéressé »).
2. Pendant cette semaine, **ne cliquez pas** sur une vidéo « par réflexe » dans l'accueil : chaque clic relance la boucle. Passez par la recherche ou par « Surprenez-moi » (PC).
3. **Désabonnez-vous** des chaînes que vous ne regardez plus (Abonnements → Gérer). C'est souvent elles qui tournent en boucle.

## Levier 2 — Le script anti-boucle sur le PC (Firefox)

`youtube-anti-boucle.user.js`, sur l'accueil de youtube.com et dans la colonne « À suivre » :

- masque les vidéos **déjà vues** (barre rouge, ou ouvertes dans ce navigateur) ;
- garde **une seule vidéo par chaîne** sur l'accueil ;
- retient ce que YouTube vous propose jour après jour :
  - une chaîne proposée **3 jours** sur les 7 derniers sans que vous la regardiez est mise **en sourdine 7 jours** ;
  - une vidéo proposée 3 jours sans clic disparaît ;
- ajoute **Pas intéressé** / **Bloquer la chaîne** au survol de chaque vidéo. Ces boutons passent par le menu ⋮ de YouTube, donc ça compte aussi sur la TV et le téléphone ;
- ajoute un bouton **🎲 Surprenez-moi** (en bas à gauche) : 8 sujets et 6 chaînes de qualité tirés au hasard, loin de vos habitudes ;
- affiche une pastille « Anti-boucle : N masquées » ; **Voir** ré-affiche ce qui est masqué.

Les réglages sont en haut du fichier (nombre de jours, une vidéo par chaîne, etc.). Le filtrage (masquer, sourdine, une vidéo par chaîne) ne s'applique que dans Firefox. En revanche, les boutons d'avis comptent partout.

## Levier 3 — Repartir de zéro avec un « compte de marque » (le plus radical)

### C'est quoi ?

Un **compte de marque**, c'est une deuxième chaîne YouTube **rattachée à votre compte Google actuel**.

- Même e-mail, même mot de passe : pas de nouveau compte à créer.
- **Historique, abonnements et recommandations à part**, qui partent de zéro.
- Vous passez de l'un à l'autre en deux touches (photo de profil → **Changer de compte**), sur la TV, le téléphone et le PC.
- Votre compte actuel ne bouge pas : vous pouvez y revenir quand vous voulez.

C'est l'équivalent d'un « YouTube neuf », sans rien perdre et sans nouvelle adresse e-mail.

### Le créer (sur PC, 2 minutes)

1. youtube.com → photo de profil → **Paramètres** → **Ajouter ou gérer vos chaînes** (ou directement `youtube.com/channel_switcher`).
2. **Créer une chaîne** → donnez-lui un nom (personne ne le verra si vous ne publiez rien) → Créer.
3. Photo de profil → **Changer de compte** → choisissez la nouvelle chaîne.

### L'utiliser partout

- **Téléphone** : photo de profil → **Changer de compte** → la nouvelle chaîne.
- **TV** : écran de choix du compte (ou Paramètres → Comptes) → la nouvelle chaîne apparaît sous votre compte Google.
- **PC** : comme à l'étape 3.

### Pour que le neuf reste neuf

- Ne vous réabonnez qu'à **10 chaînes maximum** au début : celles que vous regardez vraiment.
- Les premiers jours, cherchez activement des sujets variés (bouton « Surprenez-moi » sur PC). Les premières vidéos regardées décident de tout le reste.
- Utilisez « Pas intéressé » dès qu'un sujet en boucle réapparaît.
- Si vous avez YouTube Premium, vérifiez qu'il apparaît bien sur la nouvelle chaîne avant de l'adopter.

## Option bonus — Un accueil vide, plus de recommandations du tout

Si vous ne voulez **plus aucune** recommandation : **myactivity.google.com** → **Historique YouTube** → **Désactiver**.

- YouTube affiche alors un **accueil vide**. Vous passez par **Abonnements** et la recherche.
- C'est réversible à tout moment.
- Le défaut : plus de « Reprendre la lecture », et presque plus de suggestions.

---

## Le plan conseillé

1. **Aujourd'hui** : installer le script sur Firefox. Faire un tri dans vos abonnements.
2. **Pendant 7 jours** : « Ne pas recommander la chaîne » sur tout ce qui tourne en boucle (bouton du script sur PC, ⋮ sur le téléphone, appui long sur la TV), sans cliquer par réflexe dans l'accueil.
3. **Si ce n'est toujours pas mieux au bout de 7 jours** : passer au compte de marque (levier 3). C'est la seule vraie remise à zéro.
