// ==UserScript==
// @name         YouTube : pubs restantes + jeux intégrés
// @namespace    yt-pubs-jeux
// @version      1.1
// @description  Filet de sécurité derrière uBlock Origin Lite : une pub vidéo qui passe quand même est coupée, accélérée et sautée ; les pubs du flux et les « Jeux intégrés » (Playables) sont masqués.
// @match        *://*.youtube.com/*
// @exclude      *://music.youtube.com/*
// @run-at       document-start
// @inject-into  content
// @grant        none
// @noframes
// ==/UserScript==

(function () {
  'use strict';
  if (!/(^|\.)youtube\.com$/.test(location.hostname)) return;

  // ================== RÉGLAGES ==================
  const SAUTER_PUBS_VIDEO = true;      // pub dans le lecteur : muette, accélérée, sautée, « Ignorer » touché
  const MASQUER_PUBS_FLUX = true;      // encarts sponsorisés dans l'accueil, les recherches, sous la vidéo
  const MASQUER_JEUX = true;           // rayons, cartes et raccourcis « Jeux intégrés »
  const REDIRIGER_PAGE_JEUX = true;    // m.youtube.com/playables → accueil
  // ==============================================

  const LOG = '[Pubs/Jeux]';

  // ---------------------------------------------------------------
  // 1. Masquage en CSS (aucun innerHTML : simple <style> en textContent)
  // ---------------------------------------------------------------
  // Petits éléments (une carte, un raccourci) : masqués s'ils mènent à un jeu
  const PETITS = [
    'ytm-rich-item-renderer', 'ytm-video-with-context-renderer', 'ytm-pivot-bar-item-renderer',
    'ytm-compact-link-renderer', 'ytm-guide-entry-renderer', 'ytm-chip-cloud-chip-renderer', 'chip-view-model',
  ];
  const LIEN_JEU = ['a[href^="/playables"]', 'a[href^="https://m.youtube.com/playables"]', 'a[href^="https://www.youtube.com/playables"]'];
  // Rayons entiers : masqués seulement s'ils contiennent des cartes de jeu
  const RAYONS = [
    'ytm-rich-section-renderer', 'ytm-shelf-renderer', 'ytm-rich-shelf-renderer',
    'ytm-horizontal-card-list-renderer', 'grid-shelf-view-model', 'ytm-reel-shelf-renderer',
  ];
  const regles = [];
  if (MASQUER_JEUX) {
    const sel = ['mini-game-card-view-model']
      .concat(PETITS.map((c) => `${c}:has(mini-game-card-view-model, ${LIEN_JEU.join(', ')})`))
      .concat(RAYONS.map((c) => `${c}:has(mini-game-card-view-model)`));
    regles.push(sel.join(',\n') + ' { display: none !important; }');
  }
  if (MASQUER_PUBS_FLUX) {
    const PUBS = [
      'ad-slot-renderer', 'ytm-promoted-sparkles-web-renderer', 'ytm-promoted-video-renderer',
      'ytm-companion-ad-renderer', 'ytm-companion-slot', 'ytm-display-ad-renderer',
      'ytm-in-feed-ad-layout-renderer', 'ytm-banner-promo-renderer', 'ytm-statement-banner-renderer',
      'ytm-brand-video-singleton-renderer', 'ytm-mealbar-promo-renderer', 'ytm-paid-content-overlay-renderer',
    ];
    regles.push(`${PUBS.join(', ')},
      ytm-rich-item-renderer:has(ad-slot-renderer), ytm-rich-section-renderer:has(ad-slot-renderer)
      { display: none !important; }`);
  }

  let style = null;
  function poserStyle() {
    if (!regles.length || !document.documentElement) return;
    if (!style) {
      style = document.createElement('style');
      style.id = 'yt-pubs-jeux-style';
      style.textContent = regles.join('\n');
    }
    const parent = document.head || document.documentElement;
    if (style.parentNode !== parent) parent.appendChild(style);
  }

  // ---------------------------------------------------------------
  // 2. Page « Jeux intégrés » → accueil (y compris navigation sans rechargement)
  // ---------------------------------------------------------------
  function redirigerJeux() {
    if (REDIRIGER_PAGE_JEUX && /^\/playables(\/|$)/.test(location.pathname)) location.replace('/');
  }

  // ---------------------------------------------------------------
  // 3. Pub dans le lecteur : muette, accélérée, sautée
  // ---------------------------------------------------------------
  const BOUTONS_IGNORER = [
    '.ytp-ad-skip-button', '.ytp-ad-skip-button-modern', '.ytp-skip-ad-button',
    '.ytp-ad-skip-button-container button', 'button.ytp-ad-skip-button-slot',
    '.ytm-skip-ad-button', 'ytm-skip-ad-button button',
  ].join(', ');
  let etatAvantPub = null; // { muted, rate } de la vidéo avant la pub
  const DUREE_MAX_PUB = 180; // s : au-delà, ce n'est pas une pub séparée

  function lecteur() {
    return document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
  }

  function pubEnCours(p) {
    return !!p && (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting'));
  }

  function traiterPub() {
    if (!SAUTER_PUBS_VIDEO) return;
    const p = lecteur();
    const v = p && p.querySelector('video');
    if (!v) return;
    if (pubEnCours(p)) {
      if (!etatAvantPub) etatAvantPub = { muted: v.muted, rate: v.playbackRate || 1, saut: false, ignorer: 0 };
      if (!v.muted) v.muted = true;
      try { if (v.playbackRate < 16) v.playbackRate = 16; } catch (e) {
        try { v.playbackRate = 4; } catch (e2) { /* débit non modifiable */ }
      }
      // Saut à la fin seulement si la vidéo ressemble à une pub séparée (courte). Si la pub est
      // intégrée au flux de la vidéo, sauter enverrait à la fin du vrai contenu : on accélère seulement.
      if (isFinite(v.duration) && v.duration > 0.5 && v.duration <= DUREE_MAX_PUB && v.currentTime < v.duration - 0.25) {
        v.currentTime = v.duration - 0.1; // fin de la pub : YouTube passe à la vidéo
        etatAvantPub.saut = true;
      }
      for (const b of document.querySelectorAll(BOUTONS_IGNORER)) {
        if (b.offsetParent !== null || b.getClientRects().length) { b.click(); etatAvantPub.ignorer++; }
      }
      document.documentElement.dataset.ytPubsDernier = new Date().toLocaleTimeString('fr-FR') +
        ` pub : durée ${isFinite(v.duration) ? v.duration.toFixed(0) : v.duration} s, vitesse ${v.playbackRate}, ` +
        `muet ${v.muted}, saut ${etatAvantPub.saut ? 'oui' : 'non'}, « Ignorer » touché ${etatAvantPub.ignorer}`;
    } else if (etatAvantPub) {
      v.muted = etatAvantPub.muted;
      try { v.playbackRate = etatAvantPub.rate; } catch (e) { /* ignoré */ }
      etatAvantPub = null;
      console.info(LOG, 'pub sautée');
    }
  }

  // ---------------------------------------------------------------
  // 4. Boucle
  // ---------------------------------------------------------------
  let attente = null;
  function bientot() {
    if (attente) return;
    attente = setTimeout(() => { attente = null; poserStyle(); traiterPub(); }, 50);
  }
  new MutationObserver(bientot).observe(document, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['class'],
  });
  for (const evt of ['yt-navigate-start', 'yt-navigate-finish', 'popstate']) {
    window.addEventListener(evt, redirigerJeux);
    document.addEventListener(evt, redirigerJeux);
  }
  document.addEventListener('timeupdate', traiterPub, true);
  document.addEventListener('loadedmetadata', traiterPub, true);
  setInterval(() => { redirigerJeux(); poserStyle(); traiterPub(); }, 500);
  redirigerJeux();
  poserStyle();
})();
