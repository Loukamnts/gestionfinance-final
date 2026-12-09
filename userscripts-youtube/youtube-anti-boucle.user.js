// ==UserScript==
// @name         YouTube – Anti-boucle (PC, Firefox)
// @namespace    https://github.com/loukamnts/gestionfinance-final
// @version      1.0
// @description  Casse la boucle des recommandations sur youtube.com : masque les vidéos déjà vues, limite chaque chaîne à une vidéo sur l'accueil, met en sourdine les chaînes et vidéos qui reviennent sans cesse, envoie « Pas intéressé » / « Ne pas recommander la chaîne » à YouTube en un clic, et ajoute un bouton « Surprenez-moi ».
// @match        https://www.youtube.com/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==

/*
 * Pour Firefox sur PC, avec l'extension Violentmonkey ou Tampermonkey.
 *
 * Ce que fait le script sur l'accueil de youtube.com (et dans la colonne
 * « À suivre » à droite d'une vidéo) :
 *   1. masque les vidéos que vous avez déjà commencées (barre rouge) ;
 *   2. ne garde qu'une vidéo par chaîne sur l'accueil ;
 *   3. retient ce que YouTube vous propose jour après jour (dans ce
 *      navigateur uniquement) : une chaîne proposée plusieurs jours de suite
 *      sans que vous la regardiez est mise en sourdine une semaine, une
 *      vidéo proposée plusieurs jours de suite sans clic disparaît ;
 *   4. ajoute deux boutons au survol de chaque vidéo :
 *        « Pas intéressé »  et  « Bloquer la chaîne ».
 *      Ils passent par le menu ⋮ de YouTube : l'avis est enregistré sur
 *      VOTRE COMPTE, donc il compte aussi sur la TV et sur le téléphone ;
 *   5. ajoute un bouton « Surprenez-moi » en bas à gauche : des sujets et des
 *      chaînes tirés au hasard, hors de vos habitudes.
 *
 * Rien n'est envoyé ailleurs que sur YouTube. La mémoire du script est dans
 * le localStorage de youtube.com (clé « ytAntiBoucle »).
 *
 * Construit sans innerHTML (YouTube impose les Trusted Types).
 */
(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Réglages
  // ---------------------------------------------------------------------------
  const MASQUER_DEJA_VUES = true;   // vidéos avec une barre de progression
  const SEUIL_VU_POURCENT = 1;      // à partir de quel % regardé on masque
  const MAX_PAR_CHAINE = 1;         // vidéos d'une même chaîne sur l'accueil (0 = pas de limite)
  const FATIGUE_CHAINE = true;      // sourdine des chaînes qui reviennent en boucle
  const JOURS_AVANT_SOURDINE = 3;   // proposée ce nombre de jours (sur les 7 derniers) sans être regardée…
  const DUREE_SOURDINE_JOURS = 7;   // …alors sourdine pendant ce nombre de jours
  const FATIGUE_VIDEO = true;       // masque une vidéo proposée trop souvent
  const JOURS_AVANT_MASQUER_VIDEO = 3;
  const BOUTONS_AVIS = true;        // « Pas intéressé » / « Bloquer la chaîne »
  const BOUTON_SURPRISE = true;     // bouton « Surprenez-moi »

  const CLE = 'ytAntiBoucle';
  const JOUR_MS = 86400000;

  // ---------------------------------------------------------------------------
  // Mémoire (localStorage de youtube.com)
  // ---------------------------------------------------------------------------
  // etat = {
  //   chaines: { cle: { nom, jours: ['2026-12-09', …], vu: '2026-12-01' } },
  //   videos:  { id:  { jours: [...] } },
  //   sourdine:{ cle: { nom, jusqua: '2026-12-16' } },
  //   bloquees:{ cle: nom },
  //   vues:    { id: '2026-12-09' }            // vidéos ouvertes
  // }
  const aujourdhui = () => dateIso(Date.now());
  function dateIso(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  const ilYa = (jours) => dateIso(Date.now() - jours * JOUR_MS);
  const dansJours = (jours) => dateIso(Date.now() + jours * JOUR_MS);

  function charger() {
    let e = null;
    try { e = JSON.parse(localStorage.getItem(CLE) || 'null'); } catch (_) { e = null; }
    if (!e || typeof e !== 'object') e = {};
    for (const k of ['chaines', 'videos', 'sourdine', 'bloquees', 'vues']) {
      if (!e[k] || typeof e[k] !== 'object') e[k] = {};
    }
    return e;
  }
  const etat = charger();
  let sauvegardeEnAttente = null;
  function ecrire() {
    clearTimeout(sauvegardeEnAttente);
    sauvegardeEnAttente = null;
    try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch (_) { /* quota */ }
  }
  // tout de suite = true : avant un changement de page possible (clic sur une vidéo).
  function sauver(toutDeSuite) {
    if (toutDeSuite) return ecrire();
    if (!sauvegardeEnAttente) sauvegardeEnAttente = setTimeout(ecrire, 300);
  }
  window.addEventListener('pagehide', () => { if (sauvegardeEnAttente) ecrire(); });

  // Ménage : on oublie tout ce qui a plus de 14 jours, et les sourdines finies.
  function menage() {
    const limite = ilYa(14);
    const auj = aujourdhui();
    for (const [k, c] of Object.entries(etat.chaines)) {
      c.jours = (c.jours || []).filter((j) => j >= limite);
      if (!c.jours.length && !(c.vu && c.vu >= limite)) delete etat.chaines[k];
    }
    for (const [k, v] of Object.entries(etat.videos)) {
      v.jours = (v.jours || []).filter((j) => j >= limite);
      if (!v.jours.length) delete etat.videos[k];
    }
    for (const [k, s] of Object.entries(etat.sourdine)) {
      if (!s || s.jusqua < auj) {
        delete etat.sourdine[k];
        // On repart de zéro pour cette chaîne après sa sourdine.
        if (etat.chaines[k]) etat.chaines[k].jours = [];
      }
    }
    const vues = Object.entries(etat.vues);
    for (const [k, j] of vues) if (j < ilYa(60)) delete etat.vues[k];
    sauver();
  }
  menage();

  // ---------------------------------------------------------------------------
  // Lecture d'une carte vidéo (ancienne et nouvelle mise en page YouTube)
  // ---------------------------------------------------------------------------
  const SEL_CARTE_ACCUEIL = 'ytd-rich-item-renderer';
  const SEL_CARTE_COTE = [
    '#related ytd-compact-video-renderer',
    '#related yt-lockup-view-model',
    'ytd-watch-next-secondary-results-renderer ytd-compact-video-renderer',
    'ytd-watch-next-secondary-results-renderer yt-lockup-view-model',
  ].join(',');
  const SEL_LIEN_CHAINE = 'a[href^="/@"], a[href^="/channel/"], a[href^="/c/"], a[href^="/user/"]';
  const SEL_NOM_CHAINE = [
    'ytd-channel-name #text',
    '#channel-name #text',
    '[class*="content-metadata-view-model"][class*="metadata-text"]',
    '[class*="ContentMetadataViewModelMetadataText"]',
  ].join(',');
  const SEL_PROGRESSION = [
    'ytd-thumbnail-overlay-resume-playback-renderer',
    'yt-thumbnail-overlay-progress-bar-view-model',
    '[class*="ThumbnailOverlayProgressBar"]',
    '[class*="thumbnail-overlay-progress-bar"]',
  ].join(',');

  function idVideo(carte) {
    const a = carte.querySelector('a[href*="/watch?v="], a[href*="/shorts/"]');
    if (!a) return null;
    const href = a.getAttribute('href') || '';
    let m = href.match(/[?&]v=([\w-]{6,})/);
    if (m) return m[1];
    m = href.match(/\/shorts\/([\w-]{6,})/);
    return m ? m[1] : null;
  }

  function chaine(carte) {
    const a = carte.querySelector(SEL_LIEN_CHAINE);
    if (a) {
      const href = (a.getAttribute('href') || '').split(/[?#]/)[0].replace(/\/(videos|featured|shorts|streams)\/?$/, '');
      const nom = (a.textContent || '').trim() || href.replace(/^\/(@|channel\/|c\/|user\/)/, '');
      return { cle: href.toLowerCase(), nom };
    }
    const n = carte.querySelector(SEL_NOM_CHAINE);
    const nom = n ? (n.textContent || '').trim() : '';
    return nom ? { cle: 'nom:' + nom.toLowerCase(), nom } : null;
  }

  // Pourcentage déjà regardé (0 si aucune barre).
  function pourcentVu(carte) {
    const p = carte.querySelector(SEL_PROGRESSION);
    if (!p) return 0;
    const barres = p.querySelectorAll('[style*="width"]');
    for (const b of [p, ...barres]) {
      const m = (b.getAttribute('style') || '').match(/width:\s*([\d.]+)%/);
      if (m) return parseFloat(m[1]);
    }
    return 100; // une barre sans largeur lisible : on la considère vue
  }

  // ---------------------------------------------------------------------------
  // Mémoire des propositions
  // ---------------------------------------------------------------------------
  const noteesCeChargement = new Set();

  function noterProposition(ch, id) {
    const auj = aujourdhui();
    let change = false;
    if (ch && !noteesCeChargement.has('c:' + ch.cle)) {
      noteesCeChargement.add('c:' + ch.cle);
      const c = etat.chaines[ch.cle] || (etat.chaines[ch.cle] = { nom: ch.nom, jours: [] });
      c.nom = ch.nom || c.nom;
      if (!c.jours.includes(auj)) { c.jours.push(auj); change = true; }
    }
    if (id && !noteesCeChargement.has('v:' + id)) {
      noteesCeChargement.add('v:' + id);
      const v = etat.videos[id] || (etat.videos[id] = { jours: [] });
      if (!v.jours.includes(auj)) { v.jours.push(auj); change = true; }
    }
    if (change) sauver();
  }

  // Une chaîne que vous regardez n'est jamais mise en sourdine.
  function noterVisionnage(ch, id) {
    const auj = aujourdhui();
    if (ch) {
      const c = etat.chaines[ch.cle] || (etat.chaines[ch.cle] = { nom: ch.nom, jours: [] });
      c.vu = auj;
      c.jours = [];
      delete etat.sourdine[ch.cle];
    }
    if (id) {
      etat.vues[id] = auj;
      delete etat.videos[id];
    }
    sauver(true);
  }

  // Jours des 7 derniers jours (aujourd'hui exclu) où l'élément a été proposé.
  // Aujourd'hui ne compte pas : rien ne disparaît en cours de visite.
  function joursRecents(jours) {
    const limite = ilYa(7);
    const auj = aujourdhui();
    return (jours || []).filter((j) => j >= limite && j < auj).length;
  }

  function verifierSourdine(ch) {
    if (!FATIGUE_CHAINE || !ch) return false;
    if (etat.sourdine[ch.cle]) return true;
    const c = etat.chaines[ch.cle];
    if (!c) return false;
    if (c.vu && c.vu >= ilYa(DUREE_SOURDINE_JOURS)) return false;
    if (joursRecents(c.jours) >= JOURS_AVANT_SOURDINE) {
      etat.sourdine[ch.cle] = { nom: ch.nom, jusqua: dansJours(DUREE_SOURDINE_JOURS) };
      sauver();
      return true;
    }
    return false;
  }

  function videoUsee(id) {
    if (!FATIGUE_VIDEO || !id) return false;
    const v = etat.videos[id];
    return !!v && joursRecents(v.jours) >= JOURS_AVANT_MASQUER_VIDEO;
  }

  // ---------------------------------------------------------------------------
  // Tri des cartes
  // ---------------------------------------------------------------------------
  let afficherTout = false; // bouton « voir les masquées »
  const compteur = { vu: 0, chaine: 0, sourdine: 0, usee: 0, bloquee: 0 };

  function masquer(carte, raison) {
    if (carte.dataset.antiBoucle !== raison) carte.dataset.antiBoucle = raison;
    compteur[raison]++;
  }
  function montrer(carte) {
    if (carte.dataset.antiBoucle) delete carte.dataset.antiBoucle;
  }

  function estUnePub(carte) {
    return !!carte.querySelector('ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer');
  }

  function trier() {
    for (const k of Object.keys(compteur)) compteur[k] = 0;
    const surAccueil = location.pathname === '/';
    const cartes = [];
    if (surAccueil) cartes.push(...document.querySelectorAll(SEL_CARTE_ACCUEIL));
    if (location.pathname === '/watch') cartes.push(...document.querySelectorAll(SEL_CARTE_COTE));

    const parChaine = new Map();
    for (const carte of cartes) {
      if (estUnePub(carte)) continue;
      const id = idVideo(carte);
      if (!id) { montrer(carte); continue; } // rayons, Shorts groupés, etc.
      const ch = chaine(carte);
      if (BOUTONS_AVIS) ajouterBoutons(carte);

      // L'ordre compte : ce qui est déjà su avant de noter la proposition.
      let raison = null;
      if (ch && etat.bloquees[ch.cle]) raison = 'bloquee';
      else if (MASQUER_DEJA_VUES && (pourcentVu(carte) >= SEUIL_VU_POURCENT || etat.vues[id])) raison = 'vu';
      else if (verifierSourdine(ch)) raison = 'sourdine';
      else if (videoUsee(id)) raison = 'usee';
      else if (surAccueil && MAX_PAR_CHAINE > 0 && ch) {
        const n = (parChaine.get(ch.cle) || 0) + 1;
        parChaine.set(ch.cle, n);
        if (n > MAX_PAR_CHAINE) raison = 'chaine';
      }

      // On ne compte comme « proposée » que ce que vous voyez vraiment.
      if (!raison) noterProposition(ch, id);

      if (raison) masquer(carte, raison);
      else montrer(carte);
    }
    if (document.documentElement.classList.contains('anti-boucle-tout-voir') !== afficherTout) {
      document.documentElement.classList.toggle('anti-boucle-tout-voir', afficherTout);
    }
    majPastille();
  }

  // ---------------------------------------------------------------------------
  // Envoyer un avis à YouTube via son propre menu ⋮ (compte = tous les appareils)
  // ---------------------------------------------------------------------------
  const TEXTE_PAS_INTERESSE = /^\s*(pas int[ée]ress[ée]|not interested)\s*$/i;
  const TEXTE_PAS_CHAINE = /(ne pas recommander (la |cette )?cha[iî]ne|don.t recommend (this )?channel)/i;
  // Par ordre de préférence (le vrai <button> avant son enveloppe).
  const SEL_BOUTON_MENU = [
    'ytd-menu-renderer yt-icon-button#button button',
    'ytd-menu-renderer button#button',
    'ytd-menu-renderer button',
    'button-view-model button[aria-label]',
    'button[aria-label="Plus d\'actions"]',
    'button[aria-label="Autres actions"]',
    'button[aria-label="More actions"]',
    'button[aria-label="Action menu"]',
    'button[aria-label="Menu d\'actions"]',
    'ytd-menu-renderer yt-icon-button',
  ];
  function boutonMenu(carte) {
    for (const sel of SEL_BOUTON_MENU) {
      const b = carte.querySelector(sel);
      if (b && !b.closest('.anti-boucle-boutons')) return b;
    }
    return null;
  }
  const SEL_ELEMENT_MENU = [
    'ytd-menu-service-item-renderer',
    'ytd-menu-navigation-item-renderer',
    'yt-list-item-view-model',
    'tp-yt-paper-item',
  ].join(',');

  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
  function visible(el) {
    if (!el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  async function avisYouTube(carte, texte) {
    const bouton = boutonMenu(carte);
    if (!bouton) return false;
    // Le menu ne s'ouvre que si la carte est affichée.
    const raison = carte.dataset.antiBoucle;
    if (raison) delete carte.dataset.antiBoucle;
    bouton.click();
    let cible = null;
    for (let i = 0; i < 20 && !cible; i++) {
      await attendre(100);
      cible = [...document.querySelectorAll(SEL_ELEMENT_MENU)]
        .find((el) => visible(el) && texte.test(el.textContent || ''));
    }
    if (!cible) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      if (raison) carte.dataset.antiBoucle = raison;
      return false;
    }
    (cible.querySelector('tp-yt-paper-item, button, [role="menuitem"], a') || cible).click();
    return true;
  }

  function ajouterBoutons(carte) {
    if (carte.querySelector(':scope .anti-boucle-boutons')) return;
    const zone = document.createElement('div');
    zone.className = 'anti-boucle-boutons';
    const b1 = document.createElement('button');
    b1.type = 'button';
    b1.textContent = 'Pas intéressé';
    b1.title = 'Envoie « Pas intéressé » à YouTube (compte entier) et masque la vidéo';
    const b2 = document.createElement('button');
    b2.type = 'button';
    b2.textContent = 'Bloquer la chaîne';
    b2.title = 'Envoie « Ne pas recommander la chaîne » à YouTube (compte entier) et masque ses vidéos ici';
    zone.append(b1, b2);

    const agir = async (ev, avecChaine) => {
      ev.preventDefault();
      ev.stopPropagation();
      const id = idVideo(carte);
      const ch = chaine(carte);
      zone.dataset.occupe = '1';
      const ok = await avisYouTube(carte, avecChaine ? TEXTE_PAS_CHAINE : TEXTE_PAS_INTERESSE);
      delete zone.dataset.occupe;
      if (avecChaine && ch) etat.bloquees[ch.cle] = ch.nom;
      if (!avecChaine && id) etat.vues[id] = aujourdhui(); // ne revient plus ici
      sauver();
      if (ok) {
        bulle(avecChaine
          ? `« ${ch ? ch.nom : 'Chaîne'} » : YouTube ne la recommandera plus (TV et téléphone compris).`
          : 'YouTube a noté « Pas intéressé » sur votre compte.');
      } else {
        bulle(avecChaine
          ? `Masquée ici. Menu de YouTube introuvable : faites ⋮ → « Ne pas recommander la chaîne » pour que ça compte sur la TV et le téléphone.`
          : `Masquée ici. Menu de YouTube introuvable : faites ⋮ → « Pas intéressé » pour que ça compte partout.`);
      }
      trier();
    };
    b1.addEventListener('click', (ev) => agir(ev, false), true);
    b2.addEventListener('click', (ev) => agir(ev, true), true);
    carte.appendChild(zone);
  }

  // ---------------------------------------------------------------------------
  // « Surprenez-moi » : sujets et chaînes au hasard, loin de vos habitudes
  // ---------------------------------------------------------------------------
  const SUJETS = [
    'documentaire astronomie', 'histoire de l\'Antiquité', 'vulgarisation physique quantique', 'cuisine japonaise maison',
    'architecture brutaliste', 'biologie marine', 'histoire du jeu vidéo', 'géopolitique expliquée', 'origami avancé',
    'apiculture', 'linguistique', 'philosophie vulgarisation', 'mathématiques jolies démonstrations', 'restauration d\'objets anciens',
    'randonnée en solitaire', 'volcanologie', 'histoire de la musique', 'menuiserie traditionnelle', 'économie expliquée simplement',
    'cartographie', 'trains et chemins de fer', 'aviation documentaire', 'histoire médiévale', 'chimie expériences',
    'jardinage potager', 'photographie de rue', 'mythologie nordique', 'design graphique', 'mécanique moto restauration',
    'psychologie cognitive', 'théorie du cinéma', 'jazz live', 'musique classique expliquée', 'urbanisme',
    'paléontologie dinosaures', 'artisanat du cuir', 'escalade', 'archéologie découverte', 'robotique',
    'histoire des inventions', 'cuisine de rue du monde', 'enquête journalistique', 'électronique DIY', 'échecs parties commentées',
    'océanographie', 'langues rares', 'peinture à l\'huile tutoriel', 'histoire de l\'art', 'exploration urbaine',
    'microscopie', 'climat expliqué', 'astrophysique trous noirs', 'speedrun expliqué', 'forgeron', 'navigation à la voile',
    'neurosciences', 'botanique', 'histoire des mathématiques', 'mode et histoire du vêtement', 'calligraphie',
    'documentaire nature', 'conte et légendes', 'ingénierie mégastructures', 'cuisine française classique', 'skate documentaire',
  ];
  // Chaînes de vulgarisation et de création connues (recherche par nom, filtre « chaînes »).
  const CHAINES = [
    'ScienceEtonnante', 'Dirty Biology', 'Nota Bene', 'Monsieur Phi', 'Le Réveilleur', 'Hygiène Mentale',
    'Linguisticae', 'Micode', 'e-penser', 'Science4All', 'Balade Mentale', 'Le Fossoyeur de Films',
    'Heu?reka', 'Scilabus', 'Passé sauvage', 'Poisson Fécond', 'Stupid Economics', 'Defakator',
    'L\'Esprit Critique', 'Mamytwink', 'Kurzgesagt', 'Veritasium', 'Tom Scott', 'Real Engineering',
    'Primitive Technology', 'Numberphile', '3Blue1Brown', 'Wendover Productions', 'CGP Grey', 'Mark Rober',
    'Le Monde à l\'Envers', 'Astronogeek', 'Doc Seven', 'Les revues du monde', 'Trash Talk', 'C\'est une autre histoire',
  ];
  const FILTRE_CHAINES = 'EgIQAg%253D%253D'; // « Type : chaîne » dans la recherche YouTube

  function auHasard(liste, n) {
    const copie = liste.slice();
    for (let i = copie.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copie[i], copie[j]] = [copie[j], copie[i]];
    }
    return copie.slice(0, n);
  }
  function lien(texte, url) {
    const a = document.createElement('a');
    a.href = url;
    a.textContent = texte;
    return a;
  }

  function remplirSurprise(panneau) {
    panneau.replaceChildren();
    const titre = document.createElement('strong');
    titre.textContent = 'Surprenez-moi';
    const s1 = document.createElement('div');
    s1.className = 'anti-boucle-sous-titre';
    s1.textContent = 'Sujets';
    const l1 = document.createElement('div');
    l1.className = 'anti-boucle-liens';
    for (const s of auHasard(SUJETS, 8)) {
      l1.append(lien(s, '/results?search_query=' + encodeURIComponent(s)));
    }
    const s2 = document.createElement('div');
    s2.className = 'anti-boucle-sous-titre';
    s2.textContent = 'Chaînes à essayer';
    const l2 = document.createElement('div');
    l2.className = 'anti-boucle-liens';
    for (const c of auHasard(CHAINES, 6)) {
      l2.append(lien(c, '/results?search_query=' + encodeURIComponent(c) + '&sp=' + FILTRE_CHAINES));
    }
    const autre = document.createElement('button');
    autre.type = 'button';
    autre.textContent = '🎲 Autre tirage';
    autre.addEventListener('click', () => remplirSurprise(panneau));
    panneau.append(titre, s1, l1, s2, l2, autre);
  }

  // ---------------------------------------------------------------------------
  // Pastille en bas à gauche : compteur, « voir les masquées », surprise
  // ---------------------------------------------------------------------------
  let pastille = null;
  let texteCompteur = null;
  let boutonVoir = null;
  let panneauSurprise = null;

  function creerPastille() {
    if (pastille && pastille.isConnected) return;
    pastille = document.createElement('div');
    pastille.id = 'anti-boucle-pastille';
    texteCompteur = document.createElement('span');
    boutonVoir = document.createElement('button');
    boutonVoir.type = 'button';
    boutonVoir.addEventListener('click', () => { afficherTout = !afficherTout; trier(); });
    pastille.append(texteCompteur, boutonVoir);
    if (BOUTON_SURPRISE) {
      const surprise = document.createElement('button');
      surprise.type = 'button';
      surprise.id = 'anti-boucle-surprise';
      surprise.textContent = '🎲 Surprenez-moi';
      panneauSurprise = document.createElement('div');
      panneauSurprise.id = 'anti-boucle-panneau';
      panneauSurprise.hidden = true;
      surprise.addEventListener('click', () => {
        if (panneauSurprise.hidden) remplirSurprise(panneauSurprise);
        panneauSurprise.hidden = !panneauSurprise.hidden;
      });
      pastille.append(surprise, panneauSurprise);
    }
    document.body.appendChild(pastille);
  }

  function changer(el, prop, valeur) {
    if (el[prop] !== valeur) el[prop] = valeur;
  }

  function majPastille() {
    if (!document.body) return;
    creerPastille();
    const actif = location.pathname === '/' || location.pathname === '/watch';
    const total = compteur.vu + compteur.chaine + compteur.sourdine + compteur.usee + compteur.bloquee;
    const details = [];
    if (compteur.vu) details.push(`${compteur.vu} déjà vue${compteur.vu > 1 ? 's' : ''}`);
    if (compteur.chaine) details.push(`${compteur.chaine} doublon${compteur.chaine > 1 ? 's' : ''} de chaîne`);
    if (compteur.sourdine) details.push(`${compteur.sourdine} chaîne${compteur.sourdine > 1 ? 's' : ''} en boucle`);
    if (compteur.usee) details.push(`${compteur.usee} proposée${compteur.usee > 1 ? 's' : ''} trop souvent`);
    if (compteur.bloquee) details.push(`${compteur.bloquee} bloquée${compteur.bloquee > 1 ? 's' : ''}`);
    // On n'écrit que ce qui change : sinon l'observateur de mutations relancerait le tri sans fin.
    changer(texteCompteur, 'textContent', `Anti-boucle : ${total} masquée${total > 1 ? 's' : ''}`);
    changer(texteCompteur, 'title', details.join(' · ') || 'Rien à masquer');
    changer(boutonVoir, 'textContent', afficherTout ? 'Re-masquer' : 'Voir');
    changer(boutonVoir, 'hidden', total === 0 && !afficherTout);
    changer(pastille, 'hidden', !actif);
  }

  let minuterieBulle = null;
  function bulle(texte) {
    let b = document.getElementById('anti-boucle-bulle');
    if (!b) {
      b = document.createElement('div');
      b.id = 'anti-boucle-bulle';
      document.body.appendChild(b);
    }
    b.textContent = texte;
    b.hidden = false;
    clearTimeout(minuterieBulle);
    minuterieBulle = setTimeout(() => { b.hidden = true; }, 6000);
  }

  // ---------------------------------------------------------------------------
  // Style
  // ---------------------------------------------------------------------------
  function ajouterStyle() {
    if (document.getElementById('anti-boucle-style')) return;
    const s = document.createElement('style');
    s.id = 'anti-boucle-style';
    s.textContent = `
      html:not(.anti-boucle-tout-voir) [data-anti-boucle] { display: none !important; }
      html.anti-boucle-tout-voir [data-anti-boucle] { opacity: .35; outline: 2px dashed #f0a; }
      ytd-rich-item-renderer, ytd-compact-video-renderer, yt-lockup-view-model { position: relative; }
      .anti-boucle-boutons {
        position: absolute; top: 6px; left: 6px; z-index: 20; display: none; gap: 4px;
      }
      ytd-rich-item-renderer:hover .anti-boucle-boutons,
      ytd-compact-video-renderer:hover .anti-boucle-boutons,
      yt-lockup-view-model:hover .anti-boucle-boutons,
      .anti-boucle-boutons[data-occupe] { display: flex; }
      .anti-boucle-boutons button, #anti-boucle-pastille button {
        font: 500 12px/1.2 Roboto, Arial, sans-serif; color: #fff; background: rgba(0,0,0,.78);
        border: 1px solid rgba(255,255,255,.25); border-radius: 14px; padding: 5px 9px; cursor: pointer;
      }
      .anti-boucle-boutons button:hover, #anti-boucle-pastille button:hover { background: #c00; }
      #anti-boucle-pastille {
        position: fixed; left: 12px; bottom: 12px; z-index: 2200; display: flex; flex-wrap: wrap;
        align-items: center; gap: 6px; max-width: 360px; padding: 6px 8px; border-radius: 18px;
        font: 500 12px/1.3 Roboto, Arial, sans-serif; color: #fff; background: rgba(15,15,15,.88);
        box-shadow: 0 2px 10px rgba(0,0,0,.4);
      }
      #anti-boucle-pastille[hidden], #anti-boucle-panneau[hidden], #anti-boucle-bulle[hidden],
      #anti-boucle-pastille button[hidden] { display: none !important; }
      #anti-boucle-panneau { flex-basis: 100%; padding: 6px 2px 2px; }
      #anti-boucle-panneau strong { display: block; font-size: 14px; margin-bottom: 4px; }
      .anti-boucle-sous-titre { margin: 6px 0 4px; opacity: .7; }
      .anti-boucle-liens { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 6px; }
      .anti-boucle-liens a {
        color: #fff; text-decoration: none; background: #333; border-radius: 12px; padding: 4px 9px;
      }
      .anti-boucle-liens a:hover { background: #c00; }
      #anti-boucle-bulle {
        position: fixed; left: 50%; bottom: 70px; transform: translateX(-50%); z-index: 2300;
        max-width: 520px; padding: 10px 14px; border-radius: 10px; color: #fff; background: #222;
        font: 14px/1.35 Roboto, Arial, sans-serif; box-shadow: 0 2px 12px rgba(0,0,0,.5);
      }
    `;
    (document.head || document.documentElement).appendChild(s);
  }

  // ---------------------------------------------------------------------------
  // Visionnages : une vidéo ouverte = vue ; sa chaîne n'est plus « en boucle »
  // ---------------------------------------------------------------------------
  function noterPageVideo() {
    if (location.pathname !== '/watch') return;
    const id = new URLSearchParams(location.search).get('v');
    if (!id) return;
    const proprio = document.querySelector('ytd-watch-metadata ytd-video-owner-renderer, ytd-video-owner-renderer');
    const ch = proprio ? chaine(proprio) : null;
    // Une fois pour la vidéo, puis une fois quand la chaîne est connue.
    const cle = ch ? 'wc:' + id + ':' + ch.cle : 'wi:' + id;
    if (noteesCeChargement.has(cle)) return;
    noteesCeChargement.add(cle);
    noterVisionnage(ch, id);
  }

  // Un clic sur une vidéo (accueil, colonne, recherche, abonnements…) compte
  // comme « regardée » pour sa chaîne.
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest && ev.target.closest('a[href*="/watch?v="], a[href*="/shorts/"]');
    if (!a || ev.target.closest('.anti-boucle-boutons')) return;
    const carte = a.closest('ytd-rich-item-renderer, ytd-compact-video-renderer, yt-lockup-view-model, ytd-video-renderer, ytd-grid-video-renderer');
    if (!carte) return;
    noterVisionnage(chaine(carte), idVideo(carte));
  }, true);

  // ---------------------------------------------------------------------------
  // Démarrage et suivi (YouTube est une application à page unique)
  // ---------------------------------------------------------------------------
  let enAttente = false;
  function planifier() {
    if (enAttente) return;
    enAttente = true;
    setTimeout(() => {
      enAttente = false;
      noterPageVideo();
      trier();
    }, 250);
  }

  ajouterStyle();
  new MutationObserver(planifier).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('yt-navigate-finish', () => { noteesCeChargement.clear(); planifier(); });
  planifier();

  // Accès pour les curieux (console) : remise à zéro de la mémoire du script.
  window.antiBoucleOublier = () => { localStorage.removeItem(CLE); location.reload(); };
})();
