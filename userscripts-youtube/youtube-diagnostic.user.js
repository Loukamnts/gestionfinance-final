// ==UserScript==
// @name         YouTube : diagnostic des userscripts
// @namespace    yt-diagnostic
// @version      1.0
// @description  Panneau temporaire : indique si les userscripts tournent, l'état de la vidéo, du PiP et des pubs. Bouton « Copier » pour envoyer le rapport. À supprimer une fois le problème réglé.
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

  const debut = Date.now();
  const histoPubs = []; // instantanés pris pendant les pubs (5 max)
  const RE_PUB = /(^|[\s_-])(ad|ads)([\s_-]|$)|ytp-ad|ad-slot|ad-showing|ad-interrupting|promoted|sponsor|companion/i;

  const heure = () => new Date().toLocaleTimeString('fr-FR');
  const court = (s, n = 70) => (s = String(s == null ? '' : s)).length > n ? s.slice(0, n) + '…' : s;

  // Une seule fois : dit si le gestionnaire peut évaluer du code ici (Trusted Types de YouTube)
  let resultatFunction = null;
  function testFunction() {
    if (resultatFunction === null) {
      try { resultatFunction = new Function('return 1')() === 1 ? 'OK' : '?'; } catch (e) { resultatFunction = 'BLOQUÉ (' + court(e.message, 50) + ')'; }
    }
    return resultatFunction;
  }

  function decrireElement(e) {
    const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
    return e.tagName.toLowerCase() + (cls ? '.' + cls : '') + (e.getClientRects().length ? '' : ' (caché)');
  }

  function elementsPub() {
    const vus = new Set();
    for (const e of document.querySelectorAll('body *')) {
      if (e.closest('#yt-diag')) continue;
      const cls = typeof e.className === 'string' ? e.className : '';
      if (RE_PUB.test(e.tagName.toLowerCase()) || RE_PUB.test(cls)) vus.add(decrireElement(e));
      if (vus.size >= 15) break;
    }
    return [...vus];
  }

  function rapport() {
    const html = document.documentElement;
    const lignes = [];
    const L = (k, v) => lignes.push(k + ' : ' + v);
    L('Diagnostic', 'v1.0 — ' + heure() + ' — script actif depuis ' + Math.round((Date.now() - debut) / 1000) + ' s');
    L('Page', location.pathname + location.search.slice(0, 30));
    L('Navigateur', court(navigator.userAgent.replace(/^Mozilla\/5\.0 /, ''), 90));
    L('Gestionnaire', typeof GM !== 'undefined' && GM && GM.info ? court((GM.info.scriptHandler || '?') + ' ' + (GM.info.version || '')) : 'GM absent');
    L('Contexte', typeof window.ytcfg === 'undefined' ? 'content (isolé)' : 'page');
    L('Trusted Types', window.trustedTypes ? 'présent' : 'absent');
    L('Function() ici', testFunction());

    const b = document.getElementById('yt-pip-bouton');
    L('Script PiP', b ? 'actif — bouton ' + (b.style.display === 'none' ? 'caché' : 'affiché') : 'NE TOURNE PAS (pas de bouton)');
    L('PiP partie page', html.dataset.ytPipPage === '1' ? 'injectée' : 'non injectée');
    L('PiP dernier tap', html.dataset.ytPipDernier || '—');
    const st = document.getElementById('yt-pubs-jeux-style');
    L('Script pubs/jeux', st ? 'actif — ' + (st.sheet ? st.sheet.cssRules.length + ' règles CSS' : 'CSS non lue') : 'NE TOURNE PAS');
    L('Pubs dernière action', html.dataset.ytPubsDernier || '—');
    const ic = document.querySelector('link[data-yt-icone-hd]');
    L('Script icône', ic ? 'actif — ' + ic.getAttribute('sizes') + ' ' + (ic.href.startsWith('data:') ? 'data:' : court(ic.href, 40)) : 'pas (encore) d’icône posée');

    const videos = document.querySelectorAll('video');
    const v = document.querySelector('#movie_player video, .html5-video-player video') || videos[0];
    L('Vidéos', videos.length);
    if (v) {
      L('Vidéo', `${v.paused ? 'pause' : 'lecture'}, ${v.currentTime.toFixed(1)}/${isFinite(v.duration) ? v.duration.toFixed(1) : v.duration} s, ` +
        `muet=${v.muted}, vitesse=${v.playbackRate}, readyState=${v.readyState}, src=${court(v.currentSrc, 20)}`);
      L('PiP possible', typeof v.webkitSupportsPresentationMode === 'function'
        ? String(v.webkitSupportsPresentationMode('picture-in-picture')) : 'API webkit absente');
      L('Mode présentation', (v.webkitPresentationMode || '?') + (v.hasAttribute('disablepictureinpicture') ? ' — attribut disablepictureinpicture PRÉSENT' : ''));
      L('Vidéo dans', [v.parentElement, v.parentElement && v.parentElement.parentElement].filter(Boolean).map(decrireElement).join(' < '));
    }
    const p = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
    L('Lecteur', p ? court(p.className, 160) : 'introuvable (#movie_player)');
    const pubs = elementsPub();
    L('Éléments « pub »', pubs.length ? '\n  - ' + pubs.join('\n  - ') : 'aucun');
    const enPub = p && /ad-showing|ad-interrupting/.test(p.className);
    if (enPub || pubs.some((x) => /ytp-ad|ad-showing/.test(x))) {
      const instant = heure() + ' | lecteur: ' + court(p && p.className, 120) + ' | ' + pubs.slice(0, 8).join(', ');
      if (!histoPubs.length || histoPubs[histoPubs.length - 1].slice(9) !== instant.slice(9)) {
        histoPubs.push(instant);
        if (histoPubs.length > 5) histoPubs.shift();
      }
    }
    L('Historique pubs', histoPubs.length ? '\n  - ' + histoPubs.join('\n  - ') : 'aucune pub vue');
    return lignes.join('\n');
  }

  // ---------------- Panneau ----------------
  let panneau = null;
  let texte = null;
  let replie = false;

  function bouton(libelle, action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = libelle;
    b.style.cssText = 'margin:0 6px 0 0;padding:4px 10px;border-radius:12px;border:1px solid #888;background:#333;color:#fff;font:600 12px -apple-system,sans-serif';
    b.addEventListener('click', (e) => { e.stopPropagation(); action(b); });
    return b;
  }

  function creer() {
    panneau = document.createElement('div');
    panneau.id = 'yt-diag';
    panneau.style.cssText = 'position:fixed;left:6px;right:6px;bottom:6px;z-index:2147483646;max-height:45vh;overflow:auto;' +
      'background:rgba(0,0,0,.88);color:#0f0;border:1px solid #0a0;border-radius:10px;padding:8px;' +
      'font:11px/1.35 ui-monospace,Menlo,monospace;-webkit-text-size-adjust:100%';
    const barre = document.createElement('div');
    barre.style.cssText = 'margin-bottom:6px';
    barre.append(
      bouton('Copier', async (b) => {
        const r = rapport();
        try { await navigator.clipboard.writeText(r); b.textContent = 'Copié ✓'; } catch (e) {
          const zone = document.createElement('textarea');
          zone.value = r; zone.style.cssText = 'width:100%;height:120px';
          panneau.append(zone); zone.focus(); zone.select();
          b.textContent = 'Sélectionné : copie manuelle';
        }
        setTimeout(() => { b.textContent = 'Copier'; }, 2500);
      }),
      bouton('Réduire', (b) => { replie = !replie; texte.style.display = replie ? 'none' : 'block'; b.textContent = replie ? 'Agrandir' : 'Réduire'; }),
      bouton('×', () => { panneau.remove(); clearInterval(minuteur); }),
    );
    texte = document.createElement('pre');
    texte.style.cssText = 'margin:0;white-space:pre-wrap;word-break:break-word;font:inherit';
    panneau.append(barre, texte);
  }

  function maj() {
    if (!document.body) return;
    if (!panneau) creer();
    if (!panneau.isConnected) document.documentElement.appendChild(panneau);
    if (!replie) texte.textContent = rapport();
  }

  const minuteur = setInterval(maj, 1000);
  document.addEventListener('DOMContentLoaded', maj);
})();
