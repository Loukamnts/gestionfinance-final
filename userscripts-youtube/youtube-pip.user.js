// ==UserScript==
// @name         YouTube PiP + lecture en arrière-plan
// @namespace    yt-pip
// @version      3.1
// @description  Ajoute un bouton « PiP » sur les vidéos YouTube et empêche la lecture de se mettre en pause quand tu quittes Safari.
// @match        *://*.youtube.com/*
// @exclude      *://music.youtube.com/*
// @run-at       document-start
// @inject-into  content
// @grant        none
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const LOG = '[PiP]';

  // NB : le script tourne dans le contexte « content » de l'app Userscripts.
  // En mode « page », l'app injecte le code via script.textContent = '…', ce que la
  // politique Trusted Types de m.youtube.com refuse : le script ne s'exécutait jamais.

  // ---------------------------------------------------------------
  // 1. La page reste « visible » pour YouTube
  //    (sinon il met la vidéo en pause quand tu changes d'app ou verrouilles l'écran)
  // ---------------------------------------------------------------
  // a) Les événements de visibilité n'atteignent jamais YouTube. Le DOM est partagé entre
  //    les contextes : un écouteur posé en premier sur window (capture) les arrête pour tous.
  const bloquer = (e) => e.stopImmediatePropagation();
  for (const evt of ['visibilitychange', 'webkitvisibilitychange']) {
    window.addEventListener(evt, bloquer, true);
    document.addEventListener(evt, bloquer, true);
  }

  // b) document.hidden / visibilityState et disablePictureInPicture doivent être modifiés
  //    dans le contexte de la page : petit script injecté avec le nonce de YouTube et une
  //    politique Trusted Types (sans innerHTML).
  function codePage() {
    const valeurs = { hidden: false, webkitHidden: false, visibilityState: 'visible', webkitVisibilityState: 'visible' };
    for (const [cle, valeur] of Object.entries(valeurs)) {
      for (const cible of [Document.prototype, document]) {
        try { Object.defineProperty(cible, cle, { get: () => valeur, configurable: true, enumerable: true }); } catch (e) { /* ignoré */ }
      }
    }
    const bloquerPage = (e) => e.stopImmediatePropagation();
    for (const evt of ['visibilitychange', 'webkitvisibilitychange']) {
      window.addEventListener(evt, bloquerPage, true);
      document.addEventListener(evt, bloquerPage, true);
    }
    try {
      const desc = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'disablePictureInPicture');
      Object.defineProperty(HTMLVideoElement.prototype, 'disablePictureInPicture', {
        configurable: true,
        enumerable: desc ? desc.enumerable : true,
        get() { return false; },
        set() { if (desc && desc.set) desc.set.call(this, false); }, // toute tentative de l'activer est ignorée
      });
    } catch (e) { /* ignoré */ }
    document.documentElement.dataset.ytPipPage = '1';
  }

  let pageInjectee = false;
  function injecterDansLaPage() {
    if (pageInjectee) return true;
    if (document.documentElement && document.documentElement.dataset.ytPipPage === '1') return (pageInjectee = true);
    const avecNonce = document.querySelector('script[nonce]');
    const nonce = avecNonce && (avecNonce.nonce || avecNonce.getAttribute('nonce'));
    if (!nonce && document.readyState === 'loading') return false; // on attend le 1er script de YouTube
    pageInjectee = true;
    try {
      const code = '(' + codePage.toString() + ')();';
      let texte = code;
      if (window.trustedTypes && typeof window.trustedTypes.createPolicy === 'function') {
        texte = window.trustedTypes.createPolicy('yt-pip-userscript', { createScript: (x) => x }).createScript(code);
      }
      const s = document.createElement('script');
      if (nonce) s.nonce = nonce;
      s.textContent = texte;
      (document.head || document.documentElement).appendChild(s);
      s.remove();
    } catch (e) {
      console.info(LOG, 'injection dans la page impossible (les événements restent bloqués) :', e && e.message);
    }
    return true;
  }
  if (!injecterDansLaPage()) {
    const attenteNonce = new MutationObserver(() => { if (injecterDansLaPage()) attenteNonce.disconnect(); });
    attenteNonce.observe(document, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', () => { injecterDansLaPage(); attenteNonce.disconnect(); }, { once: true });
  }

  // ---------------------------------------------------------------
  // 2. Autoriser le PiP sur la vidéo (retire l'attribut disablepictureinpicture)
  // ---------------------------------------------------------------
  function autoriserPip(v) {
    if (!v) return;
    if (v.hasAttribute('disablepictureinpicture')) v.removeAttribute('disablepictureinpicture');
  }

  function video() {
    return document.querySelector('#movie_player video, .html5-video-player video') ||
      document.querySelector('video');
  }

  function surPageVideo() {
    return /^\/(watch|shorts\/|live\/|embed\/)/.test(location.pathname);
  }

  new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes') autoriserPip(m.target);
      else for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.tagName === 'VIDEO') autoriserPip(n);
        else if (n.querySelectorAll) n.querySelectorAll('video').forEach(autoriserPip);
      }
    }
    majBoutonBientot();
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disablepictureinpicture'],
  });

  // ---------------------------------------------------------------
  // 3. Basculer en PiP
  // ---------------------------------------------------------------
  function enPip(v) {
    return v.webkitPresentationMode === 'picture-in-picture' || document.pictureInPictureElement === v;
  }

  // Trace lisible par le script de diagnostic (attribut sur <html>)
  function tracer(msg) {
    const t = new Date().toLocaleTimeString('fr-FR');
    if (document.documentElement) document.documentElement.dataset.ytPipDernier = t + ' ' + msg;
  }

  function basculerPip() {
    const v = video();
    if (!v) return tracer('aucune vidéo trouvée');
    autoriserPip(v);
    try {
      if (typeof v.webkitSetPresentationMode === 'function' &&
          (typeof v.webkitSupportsPresentationMode !== 'function' ||
           v.webkitSupportsPresentationMode('picture-in-picture'))) {
        const cible = enPip(v) ? 'inline' : 'picture-in-picture';
        v.webkitSetPresentationMode(cible);
        tracer('webkitSetPresentationMode(' + cible + ')');
        setTimeout(() => tracer('webkitSetPresentationMode(' + cible + ') → mode = ' + v.webkitPresentationMode), 800);
      } else if (document.pictureInPictureElement) {
        document.exitPictureInPicture().then(() => tracer('exitPictureInPicture OK'), (e) => tracer('exitPictureInPicture ERREUR ' + e.message));
      } else if (typeof v.requestPictureInPicture === 'function') {
        tracer('requestPictureInPicture…');
        v.requestPictureInPicture().then(() => tracer('requestPictureInPicture OK'), (e) => tracer('requestPictureInPicture ERREUR ' + e.message));
      } else {
        tracer('PiP non disponible (webkitSupportsPresentationMode = ' +
          (typeof v.webkitSupportsPresentationMode === 'function' ? v.webkitSupportsPresentationMode('picture-in-picture') : 'absent') + ')');
      }
    } catch (e) {
      tracer('ERREUR ' + e.message);
      console.warn(LOG, e);
    }
  }

  // ---------------------------------------------------------------
  // 4. Bouton flottant « PiP »
  // ---------------------------------------------------------------
  let bouton = null;

  function creerBouton() {
    bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.id = 'yt-pip-bouton';
    bouton.textContent = '⧉ PiP';
    bouton.setAttribute('aria-label', 'Image dans l’image');
    bouton.style.cssText =
      'position:fixed;right:12px;bottom:140px;z-index:2147483647;display:none;margin:0;' +
      'background:rgba(20,20,20,.85);color:#fff;border:1px solid rgba(255,255,255,.25);' +
      'border-radius:20px;padding:8px 14px;font:600 14px -apple-system,system-ui,sans-serif;' +
      'box-shadow:0 2px 10px rgba(0,0,0,.4);cursor:pointer;' +
      '-webkit-tap-highlight-color:transparent;touch-action:manipulation';
    const stop = (e) => e.stopPropagation();
    bouton.addEventListener('touchstart', stop, { passive: true });
    bouton.addEventListener('pointerdown', stop);
    // iOS : on agit dès « touchend » (geste utilisateur valide), au cas où YouTube annulerait
    // le « click » synthétique ; le click qui suit éventuellement est ignoré.
    let dernierToucher = 0;
    bouton.addEventListener('touchend', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dernierToucher = Date.now();
      basculerPip();
    });
    bouton.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (Date.now() - dernierToucher < 800) return;
      basculerPip(); // appelé directement dans le geste utilisateur (exigé par iOS)
    });
  }

  function majBouton() {
    if (!document.documentElement) return;
    if (!bouton) creerBouton();
    if (!bouton.isConnected) document.documentElement.appendChild(bouton);
    const v = video();
    autoriserPip(v);
    const afficher = surPageVideo() && !!v;
    const display = afficher ? 'block' : 'none';
    if (bouton.style.display !== display) bouton.style.display = display;
  }

  let attente = null;
  function majBoutonBientot() {
    if (attente) return;
    attente = setTimeout(() => { attente = null; majBouton(); }, 150);
  }

  for (const evt of ['yt-navigate-finish', 'popstate', 'DOMContentLoaded']) {
    window.addEventListener(evt, majBouton);
    document.addEventListener(evt, majBouton);
  }
  setInterval(majBouton, 700);
  majBouton();
})();
