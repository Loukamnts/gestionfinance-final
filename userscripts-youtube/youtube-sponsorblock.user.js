// ==UserScript==
// @name         YouTube SponsorBlock (manuel)
// @namespace    yt-sponsorblock
// @version      2.0
// @description  Signale les segments SponsorBlock (sponsor, intro, rappels d'abonnement…) et propose un bouton « Passer ». Rien n'est sauté automatiquement. Les pubs restent gérées par uBlock Origin Lite.
// @match        *://*.youtube.com/*
// @exclude      *://music.youtube.com/*
// @run-at       document-start
// @grant        GM.xmlHttpRequest
// @connect      sponsor.ajay.app
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // ================== RÉGLAGES ==================
  // Catégories SponsorBlock signalées (retire celles qui ne t'intéressent pas)
  const CATEGORIES = [
    'sponsor',        // Sponsor
    'selfpromo',      // Autopromo / merch
    'interaction',    // « Abonne-toi, like… »
    'intro',          // Intro / animation
    'outro',          // Générique de fin
    'preview',        // Aperçu / récap
    'music_offtopic', // Passage non musical dans un clip
    'filler',         // Hors-sujet
  ];
  const SOUS_TITRE_PLEIN_ECRAN = true;  // sous-titre en plein écran natif / PiP
  const TELECOMMANDE = true;            // ⏩ / ⏭ (Media Session) passent le segment en cours
  // ==============================================

  const API = 'https://sponsor.ajay.app/api/skipSegments/';
  const NOMS = {
    sponsor: 'Sponsor', selfpromo: 'Autopromo', interaction: 'Rappel abonnement',
    intro: 'Intro', outro: 'Générique de fin', preview: 'Aperçu',
    music_offtopic: 'Passage non musical', filler: 'Hors-sujet',
  };
  const MARGE_FIN = 0.3; // s : on considère le segment terminé un peu avant sa fin
  const LOG = '[SponsorBlock]';

  let idCourant = null;
  let segments = [];        // [{ debut, fin, cat, uuid }] triés
  let segmentActif = null;  // segment en cours de lecture (ou null)

  // ---------------------------------------------------------------
  // Utilitaires
  // ---------------------------------------------------------------
  function idVideo() {
    const u = new URL(location.href);
    if (u.pathname === '/watch') return u.searchParams.get('v');
    const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/);
    return m ? m[1] : null;
  }

  function lecteur() {
    return document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
  }

  function video() {
    return document.querySelector('#movie_player video, .html5-video-player video') ||
      document.querySelector('video');
  }

  function pubEnCours() {
    return !!document.querySelector('.ad-showing');
  }

  function nom(cat) {
    return NOMS[cat] || cat;
  }

  function duree(s) {
    return Math.max(1, Math.round(s.fin - s.debut));
  }

  async function sha256Hex(txt) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function viaFetch(url) {
    return fetch(url, { credentials: 'omit' })
      .then(async (r) => ({ status: r.status, text: await r.text() }));
  }

  function requete(url) {
    const gm = typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function';
    if (!gm) return viaFetch(url);
    return new Promise((resolve, reject) => {
      try {
        GM.xmlHttpRequest({
          method: 'GET',
          url,
          onload: (r) => resolve({ status: r.status, text: r.responseText != null ? r.responseText : r.response }),
          onerror: () => viaFetch(url).then(resolve, reject),
          ontimeout: () => viaFetch(url).then(resolve, reject),
        });
      } catch (e) {
        viaFetch(url).then(resolve, reject);
      }
    });
  }

  // ---------------------------------------------------------------
  // 1. Récupération des segments (mode confidentialité : préfixe de 4 caractères)
  // ---------------------------------------------------------------
  async function chargerSegments(id) {
    try {
      const prefixe = (await sha256Hex(id)).slice(0, 4);
      const url = API + prefixe +
        '?categories=' + encodeURIComponent(JSON.stringify(CATEGORIES)) +
        '&actionTypes=' + encodeURIComponent(JSON.stringify(['skip']));
      const r = await requete(url);
      if (id !== idCourant) return;        // l'utilisateur a changé de vidéo entre-temps
      if (r.status !== 200) return;        // 404 = aucun segment pour ce préfixe
      const data = JSON.parse(r.text);
      const entree = Array.isArray(data) && data.find((d) => d && d.videoID === id);
      if (!entree || !Array.isArray(entree.segments)) return;
      segments = entree.segments
        .filter((s) => Array.isArray(s.segment) && (!s.actionType || s.actionType === 'skip'))
        .filter((s) => CATEGORIES.includes(s.category))
        .map((s) => ({ debut: +s.segment[0], fin: +s.segment[1], cat: s.category, uuid: s.UUID }))
        .filter((s) => isFinite(s.debut) && isFinite(s.fin) && s.fin - s.debut > MARGE_FIN)
        .sort((a, b) => a.debut - b.debut);
      preparerSousTitres();
      verifier();
    } catch (e) {
      console.warn(LOG, e);
    }
  }

  function changerDeVideo() {
    const id = idVideo();
    if (id === idCourant) return;
    idCourant = id;
    segments = [];
    preparerSousTitres();
    verifier();
    if (id) chargerSegments(id);
  }

  // ---------------------------------------------------------------
  // 2. Bouton flottant « ⏭ Passer : … »
  // ---------------------------------------------------------------
  let bouton = null;

  function creerBouton() {
    bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.id = 'sb-passer';
    bouton.style.cssText =
      'position:fixed;z-index:2147483647;display:none;margin:0;' +
      'background:rgba(20,20,20,.9);color:#fff;border:1px solid rgba(255,255,255,.3);' +
      'border-radius:20px;padding:8px 14px;font:600 14px -apple-system,system-ui,sans-serif;' +
      'box-shadow:0 2px 10px rgba(0,0,0,.45);white-space:nowrap;cursor:pointer;' +
      '-webkit-tap-highlight-color:transparent;touch-action:manipulation';
    const stop = (e) => e.stopPropagation(); // évite que YouTube interprète le tap
    bouton.addEventListener('touchstart', stop, { passive: true });
    bouton.addEventListener('pointerdown', stop);
    bouton.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      passer();
    });
  }

  function placerBouton() {
    const p = lecteur();
    const r = p && p.getBoundingClientRect();
    if (r && r.height > 80 && r.bottom > 60 && r.top < window.innerHeight) {
      bouton.style.top = Math.min(r.bottom, window.innerHeight) - 52 + 'px';
      bouton.style.right = Math.max(8, window.innerWidth - r.right + 10) + 'px';
      bouton.style.bottom = 'auto';
    } else {
      bouton.style.top = 'auto';
      bouton.style.right = '12px';
      bouton.style.bottom = '90px';
    }
  }

  function afficherBouton(s) {
    if (!document.documentElement) return;
    if (!bouton) creerBouton();
    if (!bouton.isConnected) document.documentElement.appendChild(bouton);
    const texte = `⏭ Passer : ${nom(s.cat)} (${duree(s)} s)`;
    if (bouton.textContent !== texte) bouton.textContent = texte;
    placerBouton();
    bouton.style.display = 'block';
  }

  function masquerBouton() {
    if (bouton) bouton.style.display = 'none';
  }

  // ---------------------------------------------------------------
  // 3. Détection du segment en cours
  // ---------------------------------------------------------------
  function segmentA(t) {
    let choix = null;
    for (const s of segments) {
      if (t >= s.debut && t < s.fin - MARGE_FIN && (!choix || s.fin > choix.fin)) choix = s;
    }
    return choix;
  }

  function passer() {
    const v = video();
    const s = segmentActif;
    if (!v || !s || pubEnCours()) return false;
    v.currentTime = s.fin;
    segmentActif = null;
    masquerBouton();
    relacherTelecommande();
    return true;
  }

  function verifier() {
    const v = video();
    if (v && v.seeking) return; // position transitoire : on attend « seeked »
    const s = v && idCourant && segments.length && !pubEnCours() ? segmentA(v.currentTime) : null;
    segmentActif = s;
    majSousTitres(v);
    if (s) {
      afficherBouton(s);
      prendreTelecommande();
    } else {
      masquerBouton();
      relacherTelecommande();
    }
  }

  // ---------------------------------------------------------------
  // 4. Sous-titre en plein écran natif / PiP (addTextTrack + VTTCue)
  // ---------------------------------------------------------------
  const pistes = new WeakMap(); // video -> TextTrack
  let videoSuivie = null;

  function horsPage(v) {
    return !!v && (v.webkitDisplayingFullscreen === true ||
      (v.webkitPresentationMode && v.webkitPresentationMode !== 'inline') ||
      document.pictureInPictureElement === v);
  }

  function piste(v) {
    let t = pistes.get(v);
    if (!t && typeof v.addTextTrack === 'function') {
      t = v.addTextTrack('subtitles', 'SponsorBlock', 'fr');
      t.mode = 'hidden';
      pistes.set(v, t);
    }
    return t;
  }

  function preparerSousTitres() {
    const v = video();
    if (!v || !SOUS_TITRE_PLEIN_ECRAN || typeof VTTCue === 'undefined') return;
    const t = piste(v);
    if (!t) return;
    const ancienMode = t.mode;
    if (t.mode === 'disabled') t.mode = 'hidden'; // les cues ne sont lisibles que si la piste est active
    for (const c of Array.from(t.cues || [])) t.removeCue(c);
    for (const s of segments) {
      const cue = new VTTCue(s.debut, s.fin,
        `⏭ ${nom(s.cat)} (${duree(s)} s) — appuie sur ⏩ pour passer`);
      cue.line = 1; // en haut de l'image, pour ne pas gêner les vrais sous-titres
      t.addCue(cue);
    }
    t.mode = ancienMode === 'disabled' ? 'hidden' : ancienMode;
  }

  function majSousTitres(v) {
    if (!v || !SOUS_TITRE_PLEIN_ECRAN) return;
    if (v !== videoSuivie) {
      videoSuivie = v;
      preparerSousTitres();
      for (const evt of ['webkitpresentationmodechanged', 'webkitbeginfullscreen',
        'webkitendfullscreen', 'enterpictureinpicture', 'leavepictureinpicture']) {
        v.addEventListener(evt, () => setTimeout(verifier, 0));
      }
    }
    const t = pistes.get(v);
    if (!t) return;
    // Visible seulement hors de la page (plein écran natif ou PiP) et jamais pendant une pub
    const mode = horsPage(v) && !pubEnCours() ? 'showing' : 'hidden';
    if (t.mode !== mode) t.mode = mode;
  }

  // ---------------------------------------------------------------
  // 5. Media Session : ⏩ (seekforward) et ⏭ (nexttrack) passent le segment
  // ---------------------------------------------------------------
  const ACTIONS = ['seekforward', 'nexttrack'];
  const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
  const handlersYT = Object.create(null); // gestionnaires posés par YouTube (si visibles)
  let setActionHandlerOrig = null;
  let telecommandePrise = false;

  function gestionnaire(action) {
    return function (details) {
      if (segmentActif && passer()) return;
      const h = handlersYT[action];
      if (typeof h === 'function') return h.call(this, details);
      if (action === 'seekforward') { // comportement normal : avancer de quelques secondes
        const v = video();
        if (!v) return;
        const pas = (details && details.seekOffset) || 10;
        v.currentTime = Math.min(isFinite(v.duration) ? v.duration : Infinity, v.currentTime + pas);
      }
    };
  }
  const wrappers = { seekforward: gestionnaire('seekforward'), nexttrack: gestionnaire('nexttrack') };

  function poser(action, h) {
    try { setActionHandlerOrig.call(ms, action, h); } catch (e) { /* action non gérée */ }
  }

  if (ms && TELECOMMANDE) {
    try {
      const proto = Object.getPrototypeOf(ms);
      setActionHandlerOrig = proto.setActionHandler;
      // Si le script tourne dans le contexte de la page, on intercepte les gestionnaires
      // de YouTube pour les appeler hors segment (comportement normal conservé).
      proto.setActionHandler = function (action, handler) {
        if (this === ms && ACTIONS.includes(action)) {
          handlersYT[action] = handler || null;
          const effectif = handler || telecommandePrise ? wrappers[action] : null;
          return setActionHandlerOrig.call(this, action, effectif);
        }
        return setActionHandlerOrig.apply(this, arguments);
      };
    } catch (e) {
      setActionHandlerOrig = setActionHandlerOrig || ms.setActionHandler;
    }
  }

  function prendreTelecommande() {
    if (!ms || !TELECOMMANDE || !setActionHandlerOrig) return;
    // Réaffirmé à chaque vérification : YouTube peut reposer ses gestionnaires
    for (const a of ACTIONS) poser(a, wrappers[a]);
    telecommandePrise = true;
  }

  function relacherTelecommande() {
    if (!telecommandePrise) return;
    telecommandePrise = false;
    for (const a of ACTIONS) {
      if (a in handlersYT) poser(a, handlersYT[a]);       // on rend la main à YouTube
      else poser(a, a === 'seekforward' ? wrappers[a] : null); // avance normale / rien
    }
  }

  // ---------------------------------------------------------------
  // 6. Boucle : navigation SPA + suivi de la lecture
  // ---------------------------------------------------------------
  for (const evt of ['yt-navigate-finish', 'yt-page-data-updated', 'popstate', 'pageshow']) {
    window.addEventListener(evt, changerDeVideo);
    document.addEventListener(evt, changerDeVideo);
  }
  for (const evt of ['timeupdate', 'seeking', 'seeked', 'play', 'pause', 'loadedmetadata', 'emptied']) {
    document.addEventListener(evt, (e) => {
      if (e.target instanceof HTMLMediaElement) verifier();
    }, true);
  }
  window.addEventListener('resize', () => { if (segmentActif) placerBouton(); });
  setInterval(() => {
    changerDeVideo();
    verifier();
  }, 250);
  changerDeVideo();
})();
