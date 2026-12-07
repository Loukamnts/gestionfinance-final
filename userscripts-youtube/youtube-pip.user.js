// ==UserScript==
// @name         YouTube PiP + lecture en arrière-plan
// @namespace    yt-pip
// @version      2.0
// @description  Ajoute un bouton « PiP » sur les vidéos YouTube et empêche la lecture de se mettre en pause quand tu quittes Safari.
// @match        *://*.youtube.com/*
// @exclude      *://music.youtube.com/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const LOG = '[PiP]';

  // ---------------------------------------------------------------
  // 1. La page reste « visible » pour YouTube
  //    (sinon il met la vidéo en pause quand tu changes d'app ou verrouilles l'écran)
  // ---------------------------------------------------------------
  const valeurs = {
    hidden: false,
    webkitHidden: false,
    visibilityState: 'visible',
    webkitVisibilityState: 'visible',
  };
  for (const [cle, valeur] of Object.entries(valeurs)) {
    for (const cible of [Document.prototype, document]) {
      try {
        Object.defineProperty(cible, cle, { get: () => valeur, configurable: true, enumerable: true });
      } catch (e) { /* propriété non redéfinissable : on continue */ }
    }
  }
  const bloquer = (e) => e.stopImmediatePropagation();
  for (const evt of ['visibilitychange', 'webkitvisibilitychange']) {
    // window en capture = premier écouteur atteint : YouTube ne voit jamais l'événement
    window.addEventListener(evt, bloquer, true);
    document.addEventListener(evt, bloquer, true);
  }

  // ---------------------------------------------------------------
  // 2. Autoriser le PiP sur la vidéo (retire disablePictureInPicture)
  // ---------------------------------------------------------------
  try {
    const desc = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'disablePictureInPicture');
    Object.defineProperty(HTMLVideoElement.prototype, 'disablePictureInPicture', {
      configurable: true,
      enumerable: desc ? desc.enumerable : true,
      get() { return false; },
      set() { if (desc && desc.set) desc.set.call(this, false); }, // toute tentative de l'activer est ignorée
    });
  } catch (e) { /* propriété non redéfinissable */ }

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

  async function basculerPip() {
    const v = video();
    if (!v) return;
    autoriserPip(v);
    try {
      if (typeof v.webkitSetPresentationMode === 'function' &&
          (typeof v.webkitSupportsPresentationMode !== 'function' ||
           v.webkitSupportsPresentationMode('picture-in-picture'))) {
        v.webkitSetPresentationMode(enPip(v) ? 'inline' : 'picture-in-picture');
      } else if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (typeof v.requestPictureInPicture === 'function') {
        await v.requestPictureInPicture();
      } else {
        console.warn(LOG, 'Picture-in-Picture non disponible');
      }
    } catch (e) {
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
    bouton.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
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
