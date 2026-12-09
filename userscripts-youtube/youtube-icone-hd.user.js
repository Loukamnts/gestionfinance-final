// ==UserScript==
// @name         YouTube icône HD (écran d'accueil)
// @namespace    yt-icone-hd
// @version      4.0
// @description  Pour « Sur l'écran d'accueil » : prend la plus grande icône officielle de YouTube (manifest, de préférence « maskable ») et la pose sur un fond opaque, pour éviter le fond noir d'iOS. Le logo n'est ni recadré, ni redimensionné, ni redessiné.
// @match        *://*.youtube.com/*
// @exclude      *://music.youtube.com/*
// @run-at       document-start
// @grant        GM.xmlHttpRequest
// @connect      www.youtube.com
// @connect      m.youtube.com
// @connect      www.gstatic.com
// @noframes
// ==/UserScript==

(function () {
  'use strict';
  if (!/(^|\.)youtube\.com$/.test(location.hostname)) return;

  // ================== RÉGLAGES ==================
  // Toutes les icônes fournies par YouTube ont un fond transparent, qu'iOS remplit en NOIR.
  // On les pose donc sur un fond opaque : '' = couleur de fond du manifest de YouTube
  // (background_color, blanc), ou une couleur au choix, ex. '#000000'.
  const FOND = '';
  // true : plus grande icône « maskable » (logo centré avec marge, comme l'app officielle) ;
  // false : plus grande icône « any » (logo plus grand, presque bord à bord).
  const PREFERER_MASKABLE = true;
  // ==============================================

  const LOG = '[Icône HD]';
  // m.youtube.com ne déclare pas de manifest : on lit celui de www.youtube.com
  const MANIFESTS_CONNUS = ['https://www.youtube.com/manifest.webmanifest'];
  const SELECTEUR_ICONES = 'link[rel~="apple-touch-icon" i], link[rel~="apple-touch-icon-precomposed" i]';
  const FOND_DEFAUT = '#FFFFFF';

  let icone = null;          // { href, sizes } posée
  let observateur = null;
  const iconesYouTube = [];  // apple-touch-icon d'origine de la page (repli)

  // ---------------------------------------------------------------
  // Réseau : GM.xmlHttpRequest (ignore CORS), repli fetch
  // ---------------------------------------------------------------
  const gmDispo = () => typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function';

  function telecharger(url, type) { // type : 'text' | 'blob'
    const viaFetch = () => fetch(url, { credentials: 'omit' }).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return type === 'blob' ? r.blob() : r.text();
    });
    if (!gmDispo()) return viaFetch();
    return new Promise((resolve, reject) => {
      GM.xmlHttpRequest({
        method: 'GET',
        url,
        responseType: type === 'blob' ? 'blob' : undefined,
        onload: (r) => {
          if (r.status < 200 || r.status >= 300) return reject(new Error('HTTP ' + r.status + ' ' + url));
          if (type !== 'blob') return resolve(r.responseText != null ? r.responseText : r.response);
          const b = r.response;
          if (b instanceof Blob) return resolve(b);
          if (b instanceof ArrayBuffer) return resolve(new Blob([b], { type: 'image/png' }));
          reject(new Error('réponse inattendue'));
        },
        onerror: () => viaFetch().then(resolve, reject),
      });
    });
  }

  // ---------------------------------------------------------------
  // 1. Choix de l'icône dans le manifest
  // ---------------------------------------------------------------
  function taille(icon) { // plus grand carré déclaré dans « sizes »
    let max = 0;
    for (const s of String(icon.sizes || '').toLowerCase().split(/\s+/)) {
      const m = s.match(/^(\d+)x(\d+)$/);
      if (m) max = Math.max(max, Math.min(+m[1], +m[2]));
    }
    return max;
  }

  const buts = (icon) => String(icon.purpose || 'any').toLowerCase().split(/\s+/);
  const estMaskable = (icon) => buts(icon).includes('maskable');

  function utilisable(icon) {
    if (!icon || typeof icon.src !== 'string' || !icon.src) return false;
    // « monochrome » = silhouette blanche pour les notifications : jamais pour une icône d'app
    if (!buts(icon).some((p) => p === 'any' || p === 'maskable')) return false;
    // iOS n'accepte pas le SVG pour apple-touch-icon
    if (String(icon.type || '').toLowerCase().includes('svg') || /\.svg(\?|#|$)/i.test(icon.src)) return false;
    return taille(icon) > 0;
  }

  function choisirIcone(manifest, urlManifest) {
    const icons = (Array.isArray(manifest && manifest.icons) ? manifest.icons : []).filter(utilisable);
    if (!icons.length) return null;
    const maskables = icons.filter(estMaskable);
    const autres = icons.filter((i) => !estMaskable(i));
    const candidats = (PREFERER_MASKABLE ? maskables : autres).length ? (PREFERER_MASKABLE ? maskables : autres) : icons;
    candidats.sort((a, b) => taille(b) - taille(a));
    return new URL(candidats[0].src, urlManifest).href; // relatif au manifest
  }

  async function lireManifest() {
    const lien = document.querySelector('link[rel~="manifest" i][href]');
    // Sans GM, une autre origine est illisible (pas d'en-tête CORS) : inutile d'essayer
    const urls = (lien ? [lien.href] : []).concat(MANIFESTS_CONNUS)
      .filter((u) => gmDispo() || new URL(u).origin === location.origin);
    for (const url of urls) {
      try {
        const manifest = JSON.parse(await telecharger(url, 'text'));
        const src = choisirIcone(manifest, url);
        if (src) return { src, fond: manifest.background_color };
      } catch (e) {
        console.info(LOG, 'manifest indisponible :', url, e && e.message);
      }
    }
    return null;
  }

  // ---------------------------------------------------------------
  // 2. Fond opaque derrière le logo (pixels du logo inchangés, même taille)
  // ---------------------------------------------------------------
  function chargerImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image illisible'));
      img.src = src;
    });
  }

  async function iconeOpaque(blobOuUrl, fond) {
    const objet = blobOuUrl instanceof Blob ? URL.createObjectURL(blobOuUrl) : null;
    try {
      const img = await chargerImage(objet || blobOuUrl);
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = fond;
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0); // échelle 1:1, position 0,0 : ni recadrage, ni redimensionnement
      return { href: c.toDataURL('image/png'), sizes: `${w}x${h}` };
    } finally {
      if (objet) URL.revokeObjectURL(objet);
    }
  }

  function couleurValide(c) {
    return typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c.trim()) ? c.trim() : null;
  }

  // ---------------------------------------------------------------
  // 3. Pose de l'unique apple-touch-icon
  // ---------------------------------------------------------------
  function conforme() {
    const liens = document.querySelectorAll(SELECTEUR_ICONES);
    return liens.length === 1 && liens[0].dataset.ytIconeHd === '1' &&
      liens[0].getAttribute('href') === icone.href && liens[0].getAttribute('rel') === 'apple-touch-icon';
  }

  function memoriserIconesYouTube() {
    for (const l of document.querySelectorAll(SELECTEUR_ICONES)) {
      if (l.dataset.ytIconeHd === '1' || !l.href) continue;
      if (!iconesYouTube.some((i) => i.href === l.href)) {
        iconesYouTube.push({ href: l.href, taille: taille({ sizes: l.getAttribute('sizes') || '' }) });
      }
    }
  }

  function poser() {
    if (!icone || conforme()) return;
    const parent = document.head || document.documentElement;
    if (!parent) return;
    memoriserIconesYouTube();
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
  // 4. Démarrage
  // ---------------------------------------------------------------
  let lance = false;

  async function demarrer() {
    if (lance) return;
    lance = true;
    memoriserIconesYouTube();
    try {
      let resultat = null;
      const choix = await lireManifest();
      if (choix && (gmDispo() || new URL(choix.src).origin === location.origin)) {
        const fond = couleurValide(FOND) || couleurValide(choix.fond) || FOND_DEFAUT;
        resultat = await iconeOpaque(await telecharger(choix.src, 'blob'), fond).catch((e) => {
          console.info(LOG, 'icône du manifest illisible :', e && e.message);
          return null;
        });
      }
      if (!resultat) {
        // Repli : la plus grande apple-touch-icon d'origine de la page (même domaine)
        memoriserIconesYouTube();
        const meilleure = iconesYouTube.slice().sort((a, b) => b.taille - a.taille)[0];
        if (meilleure) {
          const blob = await telecharger(meilleure.href, 'blob').catch(() => null);
          resultat = await iconeOpaque(blob || meilleure.href, couleurValide(FOND) || FOND_DEFAUT);
        }
      }
      if (!resultat) {
        console.warn(LOG, 'aucune icône trouvée');
        return;
      }
      icone = resultat;
      poser();
      surveiller();
    } catch (e) {
      console.warn(LOG, e);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', demarrer, { once: true });
  } else {
    demarrer();
  }
})();
