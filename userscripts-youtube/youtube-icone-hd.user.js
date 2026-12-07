// ==UserScript==
// @name         YouTube icône HD (écran d'accueil)
// @namespace    yt-icone-hd
// @version      3.0
// @description  Pour « Sur l'écran d'accueil » : utilise la plus grande icône du manifest officiel de YouTube (de préférence « maskable ») comme unique apple-touch-icon. Aucune image externe, aucun redessin.
// @match        *://*.youtube.com/*
// @exclude      *://music.youtube.com/*
// @run-at       document-start
// @grant        GM.xmlHttpRequest
// @connect      youtube.com
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // ================== RÉGLAGES ==================
  // true : prendre la plus grande icône « maskable » (pleine surface, sans coins
  //        transparents : rendu le plus propre sur iOS) s'il y en a une ;
  // false : prendre la plus grande icône, quel que soit son type.
  const PREFERER_MASKABLE = true;
  // ==============================================

  const LOG = '[Icône HD]';
  const SELECTEUR_ICONES = 'link[rel~="apple-touch-icon" i], link[rel~="apple-touch-icon-precomposed" i]';
  let icone = null;        // { href, sizes } retenue
  let observateur = null;

  // ---------------------------------------------------------------
  // 1. Lecture du manifest
  // ---------------------------------------------------------------
  function lireTexte(url) {
    const viaFetch = () => fetch(url, { credentials: 'include' }).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    });
    const gm = typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function';
    return viaFetch().catch((e) => {
      if (!gm) throw e;
      return new Promise((resolve, reject) => {
        GM.xmlHttpRequest({
          method: 'GET',
          url,
          onload: (r) => (r.status >= 200 && r.status < 300
            ? resolve(r.responseText != null ? r.responseText : r.response)
            : reject(new Error('HTTP ' + r.status))),
          onerror: reject,
        });
      });
    });
  }

  // Taille d'une icône = plus grand côté déclaré dans « sizes » (« 512x512 192x192 » → 512)
  function taille(icon) {
    let max = 0;
    for (const s of String(icon.sizes || '').toLowerCase().split(/\s+/)) {
      const m = s.match(/^(\d+)x(\d+)$/);
      if (m) max = Math.max(max, Math.min(+m[1], +m[2]));
    }
    return max;
  }

  function estMaskable(icon) {
    return String(icon.purpose || '').toLowerCase().split(/\s+/).includes('maskable');
  }

  // iOS n'accepte pas le SVG pour apple-touch-icon : on garde les images matricielles
  function utilisable(icon) {
    if (!icon || typeof icon.src !== 'string' || !icon.src) return false;
    const type = String(icon.type || '').toLowerCase();
    if (type.includes('svg') || /\.svg(\?|#|$)/i.test(icon.src)) return false;
    return taille(icon) > 0;
  }

  function choisirIcone(manifest, urlManifest) {
    const icons = (Array.isArray(manifest && manifest.icons) ? manifest.icons : []).filter(utilisable);
    if (!icons.length) return null;
    const maskables = icons.filter(estMaskable);
    const candidats = PREFERER_MASKABLE && maskables.length ? maskables : icons;
    // Plus grande d'abord ; à taille égale, la « maskable » gagne
    candidats.sort((a, b) => taille(b) - taille(a) || estMaskable(b) - estMaskable(a));
    const meilleure = candidats[0];
    const t = taille(meilleure);
    return {
      href: new URL(meilleure.src, urlManifest).href, // relatif au manifest, pas à la page
      sizes: `${t}x${t}`,
    };
  }

  // ---------------------------------------------------------------
  // 2. Pose de l'unique apple-touch-icon
  // ---------------------------------------------------------------
  function conforme() {
    const liens = document.querySelectorAll(SELECTEUR_ICONES);
    return liens.length === 1 && liens[0].dataset.ytIconeHd === '1' &&
      liens[0].getAttribute('href') === icone.href && liens[0].getAttribute('rel') === 'apple-touch-icon';
  }

  function poser() {
    if (!icone || conforme()) return;
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let notre = null;
    for (const l of document.querySelectorAll(SELECTEUR_ICONES)) {
      if (l.dataset.ytIconeHd === '1' && !notre) notre = l;
      else l.remove();
    }
    if (!notre) {
      notre = document.createElement('link');
      notre.dataset.ytIconeHd = '1';
    }
    if (notre.getAttribute('rel') !== 'apple-touch-icon') notre.setAttribute('rel', 'apple-touch-icon');
    if (notre.getAttribute('sizes') !== icone.sizes) notre.setAttribute('sizes', icone.sizes);
    if (notre.getAttribute('href') !== icone.href) notre.setAttribute('href', icone.href);
    if (notre.parentNode !== parent) parent.appendChild(notre);
  }

  function surveiller() {
    if (observateur) return;
    // Si YouTube rajoute ou modifie une apple-touch-icon, on la retire et on remet la nôtre
    observateur = new MutationObserver(() => poser());
    observateur.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['rel', 'href', 'sizes'],
    });
  }

  // ---------------------------------------------------------------
  // 3. Démarrage : attendre le <link rel="manifest">
  // ---------------------------------------------------------------
  let enCours = false;
  const essais = new Set(); // un seul essai par URL de manifest

  async function demarrer() {
    if (enCours || icone) return;
    const lien = document.querySelector('link[rel~="manifest" i][href]');
    if (!lien) return;
    const url = lien.href; // URL absolue
    if (essais.has(url)) return;
    essais.add(url);
    enCours = true;
    try {
      const manifest = JSON.parse(await lireTexte(url));
      icone = choisirIcone(manifest, url);
      if (!icone) {
        console.warn(LOG, 'aucune icône exploitable dans le manifest');
        return;
      }
      poser();
      surveiller();
    } catch (e) {
      console.warn(LOG, e);
    } finally {
      enCours = false;
    }
  }

  const attenteManifest = new MutationObserver(() => {
    if (icone) attenteManifest.disconnect();
    else demarrer();
  });
  if (document.documentElement) {
    attenteManifest.observe(document.documentElement, { subtree: true, childList: true });
  }
  document.addEventListener('DOMContentLoaded', demarrer);
  demarrer();
})();
