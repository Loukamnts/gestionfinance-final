// Tests des 3 userscripts dans WebKit (Playwright), appareil émulé « iPhone 15 ».
// La page m.youtube.com est simulée localement (aucun accès réseau réel) :
//   node tests/run-tests.js
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { webkit, devices } = require('playwright');

const DIR = path.join(__dirname, '..');
const SCRIPT_SB = fs.readFileSync(path.join(DIR, 'youtube-sponsorblock.user.js'), 'utf8');
const SCRIPT_PIP = fs.readFileSync(path.join(DIR, 'youtube-pip.user.js'), 'utf8');
const SCRIPT_ICONE = fs.readFileSync(path.join(DIR, 'youtube-icone-hd.user.js'), 'utf8');

const ID1 = 'dQw4w9WgXcQ';
const ID2 = 'jNQXAC9IVRw';
const ID3 = 'aqz-KE-bpKQ'; // réponse volontairement lente (test de course SPA)
const CATEGORIES = ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'music_offtopic', 'filler'];
const SONDE_TT = 'TrustedHTML';
const prefixe = (id) => crypto.createHash('sha256').update(id).digest('hex').slice(0, 4);

const SEGMENTS = {
  [ID1]: [
    { segment: [1.0, 2.5], category: 'sponsor', actionType: 'skip', UUID: 'u-sponsor' },
    { segment: [4.0, 20.0], category: 'selfpromo', actionType: 'skip', UUID: 'u-selfpromo' },
    { segment: [25.0, 25.0], category: 'poi_highlight', actionType: 'poi', UUID: 'u-poi' },
    { segment: [30.0, 35.0], category: 'sponsor', actionType: 'mute', UUID: 'u-mute' },
  ],
  [ID2]: [{ segment: [3.0, 9.0], category: 'interaction', actionType: 'skip', UUID: 'u-inter' }],
  [ID3]: [{ segment: [3.0, 9.0], category: 'outro', actionType: 'skip', UUID: 'u-outro' }],
};

// --------------------------------------------------------------------------
// Faux m.youtube.com
// --------------------------------------------------------------------------
const MANIFESTS = {
  // Cas principal : la plus grande icône est maskable (512), plus des leurres
  principal: {
    name: 'YouTube',
    icons: [
      { src: 'icons/yt-48.png', sizes: '48x48', type: 'image/png' },
      { src: 'icons/yt-144.png', sizes: '144x144', type: 'image/png' },
      { src: 'icons/yt-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: 'icons/yt-256.png', sizes: '256x256', type: 'image/png', purpose: 'any' },
      { src: 'icons/yt-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: 'icons/yt.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  },
  // Aucune maskable : la plus grande tout court
  sansMaskable: {
    icons: [
      { src: '/img/a-96.png', sizes: '96x96' },
      { src: '/img/a-384.png', sizes: '384x384', type: 'image/png' },
      { src: '/img/a-192.png', sizes: '192x192', type: 'image/png' },
    ],
  },
  // Maskable plus petite qu'une icône « any » : préférence maskable
  maskablePlusPetite: {
    icons: [
      { src: 'https://m.youtube.com/img/b-1024.png', sizes: '1024x1024', type: 'image/png' },
      { src: 'https://m.youtube.com/img/b-192-m.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
    ],
  },
};

function pageHtml(manifestHref) {
  return `<!DOCTYPE html>
<html lang="fr"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Simulation m.youtube.com</title>
<link rel="apple-touch-icon" href="https://m.youtube.com/static/apple-touch-icon-180.png">
<link rel="apple-touch-icon-precomposed" sizes="76x76" href="https://m.youtube.com/static/old-76.png">
<link rel="manifest" href="${manifestHref}">
<style>
  body { margin: 0; font-family: sans-serif; background: #0f0f0f; color: #fff; }
  #player-container-id { position: sticky; top: 0; width: 100%; aspect-ratio: 16/9; background: #000; }
  #movie_player { position: relative; width: 100%; height: 100%; }
  video { width: 100%; height: 100%; }
  .contenu { height: 2000px; padding: 12px; }
</style>
</head><body>
<div id="player-container-id">
  <div id="movie_player" class="html5-video-player">
    <video class="html5-main-video" playsinline muted disablepictureinpicture></video>
  </div>
</div>
<div class="contenu">Titre de la vidéo simulée</div>
<script>
  // Fausse vidéo de 40 s (WAV silencieux généré localement)
  (function () {
    const freq = 8000, secondes = 40, n = freq * secondes;
    const buf = new ArrayBuffer(44 + n), d = new DataView(buf);
    const ecrire = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
    ecrire(0, 'RIFF'); d.setUint32(4, 36 + n, true); ecrire(8, 'WAVE'); ecrire(12, 'fmt ');
    d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
    d.setUint32(24, freq, true); d.setUint32(28, freq, true); d.setUint16(32, 1, true);
    d.setUint16(34, 8, true); ecrire(36, 'data'); d.setUint32(40, n, true);
    new Uint8Array(buf, 44).fill(128);
    document.querySelector('video').src = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  })();
</script>
</body></html>`;
}

// Espion Media Session, posé AVANT les userscripts : enregistre le gestionnaire réellement actif
const ESPION = `
  window.__ms = {};
  window.__violations = [];
  document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(e.violatedDirective + ' ' + e.blockedURI + ' ' + e.sample));
  if (navigator.mediaSession) {
    const proto = Object.getPrototypeOf(navigator.mediaSession);
    const orig = proto.setActionHandler;
    proto.setActionHandler = function (action, h) { window.__ms[action] = h; return orig.call(this, action, h); };
  }
`;
// Faux gestionnaire de userscripts exposant GM.xmlHttpRequest
const FAUX_GM = `
  window.__gmAppels = [];
  window.GM = {
    xmlHttpRequest(o) {
      window.__gmAppels.push(o.url);
      fetch(o.url).then(async (r) => o.onload({ status: r.status, responseText: await r.text() }), o.onerror);
    },
  };
`;

// --------------------------------------------------------------------------
// Mini framework de test
// --------------------------------------------------------------------------
let ok = 0;
let ko = 0;
function verifier(cond, msg, detail) {
  if (cond) { ok++; console.log('  ✅ ' + msg); } else { ko++; console.log('  ❌ ' + msg + (detail !== undefined ? '  →  ' + JSON.stringify(detail) : '')); }
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function attendre(page, fn, arg, timeout = 3000) {
  try { await page.waitForFunction(fn, arg, { timeout, polling: 25 }); return true; } catch { return false; }
}

async function nouveauContexte(browser, { gm = true, manifest = 'principal', scripts = [SCRIPT_SB, SCRIPT_PIP, SCRIPT_ICONE] } = {}) {
  const context = await browser.newContext({ ...devices['iPhone 15'] });
  const journal = { sb: [], externes: [], erreurs: [] };
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') return route.continue(); // ressources locales
    if (url.hostname === 'm.youtube.com') {
      if (url.pathname === '/watch' || url.pathname === '/' || url.pathname.startsWith('/shorts/')) {
        const m = url.searchParams.get('manifest') || manifest;
        return route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          headers: { 'Content-Security-Policy': "require-trusted-types-for 'script'" },
          body: pageHtml('/static/manifest-' + m + '.webmanifest'),
        });
      }
      const mm = url.pathname.match(/^\/static\/manifest-(\w+)\.webmanifest$/);
      if (mm && MANIFESTS[mm[1]]) {
        return route.fulfill({ status: 200, contentType: 'application/manifest+json', body: JSON.stringify(MANIFESTS[mm[1]]) });
      }
      return route.fulfill({ status: 404, body: '' }); // images d'icônes : non nécessaires
    }
    if (url.hostname === 'sponsor.ajay.app') {
      const pre = url.pathname.split('/').pop();
      journal.sb.push({ prefixe: pre, categories: url.searchParams.get('categories'), actionTypes: url.searchParams.get('actionTypes') });
      const corps = Object.keys(SEGMENTS).filter((id) => prefixe(id) === pre)
        .map((id) => ({ videoID: id, hash: crypto.createHash('sha256').update(id).digest('hex'), segments: SEGMENTS[id] }));
      // Leurre : une autre vidéo partageant le préfixe
      corps.push({ videoID: 'xxxxxxxxxxx', segments: [{ segment: [0, 30], category: 'sponsor', actionType: 'skip', UUID: 'leurre' }] });
      if (pre === prefixe(ID3)) await pause(1500);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify(corps),
      });
    }
    journal.externes.push(url.href);
    return route.abort();
  });
  await context.addInitScript(ESPION);
  if (gm) await context.addInitScript(FAUX_GM);
  for (const s of scripts) await context.addInitScript(s);
  const page = await context.newPage();
  page.on('pageerror', (e) => journal.erreurs.push(String(e)));
  page.on('console', (m) => {
    const t = m.text();
    if (/has active WebKit quirks/.test(t)) return; // message de diagnostic de WebKit lui-même
    if (t.includes(SONDE_TT)) return;                // provoqué volontairement par le test Trusted Types
    if (m.type() === 'error' || m.type() === 'warning') journal.erreurs.push(t);
  });
  return { context, page, journal };
}

const etatBouton = (page, sel) => page.evaluate((s) => {
  const b = document.querySelector(s);
  if (!b) return { visible: false, texte: null };
  const r = b.getBoundingClientRect();
  return { visible: getComputedStyle(b).display !== 'none' && r.width > 0, texte: b.textContent };
}, sel);
const temps = (page) => page.evaluate(() => document.querySelector('video').currentTime);
// Déplacement dans la vidéo, en attendant la fin du « seek » (comme un vrai glissement de la barre)
const allerA = (page, t) => page.evaluate((t) => new Promise((ok) => {
  const v = document.querySelector('video');
  v.addEventListener('seeked', () => ok(), { once: true });
  v.currentTime = t;
  setTimeout(ok, 1000);
}), t);

// --------------------------------------------------------------------------
// Tests
// --------------------------------------------------------------------------
async function testsSponsorBlock(browser) {
  console.log('\n▶ SponsorBlock (manuel)');
  const { context, page, journal } = await nouveauContexte(browser, { gm: true });
  await page.goto(`https://m.youtube.com/watch?v=${ID1}`);
  await attendre(page, () => document.querySelector('video').readyState >= 1, null, 8000);

  // Requête en mode confidentialité
  await attendre(page, () => true);
  await pause(300);
  const req = journal.sb[0] || {};
  verifier(journal.sb.length === 1, 'une seule requête à l’API pour la vidéo', journal.sb);
  verifier(req.prefixe === prefixe(ID1) && req.prefixe.length === 4, 'préfixe SHA-256 de 4 caractères', req.prefixe);
  verifier(req.categories === JSON.stringify(CATEGORIES), 'paramètre categories', req.categories);
  verifier(req.actionTypes === '["skip"]', 'paramètre actionTypes=["skip"]', req.actionTypes);
  verifier((await page.evaluate(() => window.__gmAppels.length)) === 1, 'requête faite via GM.xmlHttpRequest');

  // Preuve que Trusted Types est bien appliqué sur la page simulée
  const ttActif = await page.evaluate(() => {
    let bloque = false;
    try { document.createElement('div').innerHTML = '<b>sonde-tt</b>'; } catch { bloque = true; }
    return bloque;
  });
  verifier(ttActif, 'la page simulée impose Trusted Types (innerHTML bloqué)');

  verifier(!(await etatBouton(page, '#sb-passer')).visible, 'pas de bouton à t = 0');

  // Sous-titres VTT
  const piste = await page.evaluate(() => {
    const t = Array.from(document.querySelector('video').textTracks).find((x) => x.label === 'SponsorBlock');
    return t && { mode: t.mode, cues: Array.from(t.cues || [], (c) => [c.startTime, c.endTime, c.text]) };
  });
  verifier(piste && piste.cues.length === 2 && piste.cues[0][0] === 1 && piste.cues[0][1] === 2.5 &&
    piste.cues[1][0] === 4 && piste.cues[1][1] === 20, 'piste VTT « SponsorBlock » avec 2 cues (poi/mute ignorés)', piste);
  verifier(piste && piste.mode === 'hidden', 'sous-titre masqué en lecture intégrée', piste && piste.mode);

  // Lecture réelle : le bouton apparaît puis disparaît au bon moment, sans saut automatique
  await page.evaluate(() => {
    // Espion : toute écriture de currentTime ou tout « seeking » pendant la lecture = saut automatique
    window.__ecritures = [];
    window.__seeking = 0;
    const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      configurable: true,
      get() { return desc.get.call(this); },
      set(t) { window.__ecritures.push(t); desc.set.call(this, t); },
    });
    document.querySelector('video').addEventListener('seeking', () => window.__seeking++);
    window.__trace = [];
    const v = document.querySelector('video');
    let avant = null;
    (function boucle() {
      const b = document.querySelector('#sb-passer');
      const vis = !!b && b.style.display !== 'none';
      if (vis !== avant) { window.__trace.push({ vis, t: v.currentTime, texte: b && b.textContent }); avant = vis; }
      if (!window.__stop) requestAnimationFrame(boucle);
    })();
  });
  const lecture = await page.evaluate(() => document.querySelector('video').play().then(() => true, (e) => String(e)));
  verifier(lecture === true, 'la vidéo simulée se lit', lecture);
  const finie = await attendre(page, () => document.querySelector('video').currentTime >= 3.0, null, 10000);
  verifier(finie, 'lecture jusqu’à 3 s');
  await page.evaluate(() => { window.__stop = true; document.querySelector('video').pause(); });
  const trace = await page.evaluate(() => window.__trace);
  const app = trace.find((x) => x.vis);
  const disp = app && trace.find((x) => !x.vis && x.t > app.t);
  verifier(app && app.t >= 1.0 && app.t <= 1.35, 'bouton apparu au début du segment (≈ 1,0 s)', app);
  verifier(app && app.texte === '⏭ Passer : Sponsor (2 s)', 'libellé « ⏭ Passer : Sponsor (2 s) »', app && app.texte);
  verifier(disp && disp.t >= 2.15 && disp.t <= 2.6, 'bouton disparu à la fin du segment (≈ 2,5 s)', disp);
  verifier(trace.filter((x) => x.vis).length === 1, 'bouton affiché une seule fois sur 0–3 s', trace);
  const sauts = await page.evaluate(() => ({ ecritures: window.__ecritures, seeking: window.__seeking }));
  verifier(sauts.ecritures.length === 0 && sauts.seeking === 0, 'aucun saut automatique pendant la lecture (ni écriture de currentTime, ni seeking)', sauts);

  // Clic sur « Passer »
  await allerA(page, 5);
  verifier(await attendre(page, () => { const b = document.querySelector('#sb-passer'); return b && b.style.display !== 'none'; }),
    'bouton affiché après un déplacement dans le segment 4–20 s');
  verifier((await etatBouton(page, '#sb-passer')).texte === '⏭ Passer : Autopromo (16 s)', 'libellé « Autopromo (16 s) »',
    (await etatBouton(page, '#sb-passer')).texte);
  await page.tap('#sb-passer');
  await pause(100);
  verifier(Math.abs((await temps(page)) - 20) < 0.01, 'le tap saute exactement à la fin du segment (20 s)', await temps(page));
  verifier(!(await etatBouton(page, '#sb-passer')).visible, 'bouton masqué après le saut');

  // Pub en cours
  await allerA(page, 6);
  await attendre(page, () => document.querySelector('#sb-passer').style.display !== 'none');
  await page.evaluate(() => document.querySelector('#movie_player').classList.add('ad-showing'));
  verifier(await attendre(page, () => document.querySelector('#sb-passer').style.display === 'none', null, 1000),
    'bouton masqué pendant une pub (.ad-showing)');
  await allerA(page, 7);
  await pause(400);
  verifier(!(await etatBouton(page, '#sb-passer')).visible, 'toujours rien pendant la pub');
  await page.evaluate(() => document.querySelector('#movie_player').classList.remove('ad-showing'));
  verifier(await attendre(page, () => document.querySelector('#sb-passer').style.display !== 'none', null, 1000),
    'bouton de retour après la pub');

  // Plein écran natif simulé → sous-titre visible
  await page.evaluate(() => {
    const v = document.querySelector('video');
    Object.defineProperty(v, 'webkitDisplayingFullscreen', { configurable: true, get: () => true });
    v.dispatchEvent(new Event('webkitbeginfullscreen'));
  });
  verifier(await attendre(page, () => Array.from(document.querySelector('video').textTracks)
    .find((x) => x.label === 'SponsorBlock').mode === 'showing', null, 1000), 'sous-titre affiché en plein écran natif');
  await page.evaluate(() => {
    const v = document.querySelector('video');
    Object.defineProperty(v, 'webkitDisplayingFullscreen', { configurable: true, get: () => false });
    v.dispatchEvent(new Event('webkitendfullscreen'));
  });
  verifier(await attendre(page, () => Array.from(document.querySelector('video').textTracks)
    .find((x) => x.label === 'SponsorBlock').mode === 'hidden', null, 1000), 'sous-titre masqué en sortie de plein écran');

  // Media Session : YouTube pose ses gestionnaires, les nôtres passent le segment
  await page.evaluate(() => {
    window.__yt = [];
    navigator.mediaSession.setActionHandler('seekforward', (d) => window.__yt.push('seekforward'));
    navigator.mediaSession.setActionHandler('nexttrack', () => window.__yt.push('nexttrack'));
  });
  await allerA(page, 8);
  await pause(300);
  await page.evaluate(() => window.__ms.seekforward({ action: 'seekforward' }));
  verifier(Math.abs((await temps(page)) - 20) < 0.01 && (await page.evaluate(() => window.__yt.length)) === 0,
    'Media Session « seekforward » pendant le segment → fin du segment', await temps(page));
  await allerA(page, 10);
  await pause(300);
  await page.evaluate(() => window.__ms.nexttrack({ action: 'nexttrack' }));
  verifier(Math.abs((await temps(page)) - 20) < 0.01 && (await page.evaluate(() => window.__yt.length)) === 0,
    'Media Session « nexttrack » pendant le segment → fin du segment', await temps(page));
  await allerA(page, 22);
  await pause(300);
  await page.evaluate(() => { window.__ms.seekforward({ action: 'seekforward' }); window.__ms.nexttrack({ action: 'nexttrack' }); });
  verifier(JSON.stringify(await page.evaluate(() => window.__yt)) === '["seekforward","nexttrack"]' &&
    Math.abs((await temps(page)) - 22) < 0.01, 'hors segment : gestionnaires de YouTube appelés (comportement normal)',
  await page.evaluate(() => window.__yt));

  // Navigation SPA : vidéo 3 (réponse lente) puis tout de suite vidéo 2
  await page.evaluate((id) => { history.pushState({}, '', '/watch?v=' + id); window.dispatchEvent(new Event('yt-navigate-finish')); }, ID3);
  await pause(150);
  await page.evaluate((id) => { history.pushState({}, '', '/watch?v=' + id); window.dispatchEvent(new Event('yt-navigate-finish')); }, ID2);
  verifier(await attendre(page, () => !document.querySelector('#sb-passer') || document.querySelector('#sb-passer').style.display === 'none', null, 500),
    'SPA : bouton retiré au changement de vidéo');
  await pause(2000); // la réponse lente de la vidéo 3 arrive après celle de la vidéo 2
  verifier(journal.sb.some((r) => r.prefixe === prefixe(ID2)) && journal.sb.some((r) => r.prefixe === prefixe(ID3)),
    'SPA : nouvelles requêtes pour chaque vidéo', journal.sb.map((r) => r.prefixe));
  await allerA(page, 4);
  verifier(await attendre(page, () => document.querySelector('#sb-passer').style.display !== 'none', null, 1000),
    'SPA : segments de la nouvelle vidéo actifs');
  verifier((await etatBouton(page, '#sb-passer')).texte === '⏭ Passer : Rappel abonnement (6 s)',
    'SPA : la réponse tardive de l’ancienne vidéo est ignorée', (await etatBouton(page, '#sb-passer')).texte);
  const cues2 = await page.evaluate(() => Array.from(Array.from(document.querySelector('video').textTracks)
    .find((x) => x.label === 'SponsorBlock').cues, (c) => [c.startTime, c.endTime]));
  verifier(JSON.stringify(cues2) === '[[3,9]]', 'SPA : sous-titres remplacés', cues2);
  await page.tap('#sb-passer');
  await pause(100);
  verifier(Math.abs((await temps(page)) - 9) < 0.01, 'SPA : « Passer » saute à 9 s', await temps(page));

  // Page sans vidéo
  await page.evaluate(() => { history.pushState({}, '', '/'); window.dispatchEvent(new Event('yt-navigate-finish')); });
  await allerA(page, 5);
  await pause(400);
  verifier(!(await etatBouton(page, '#sb-passer')).visible, 'aucun bouton hors page vidéo');

  verifier((await page.evaluate(() => window.__violations.filter((v) => !v.includes('sonde-tt')))).length === 0, 'aucune violation CSP / Trusted Types',
    await page.evaluate(() => window.__violations));
  verifier(journal.erreurs.length === 0, 'aucune erreur ni avertissement console', journal.erreurs);
  verifier(journal.externes.length === 0, 'aucune requête vers un autre domaine', journal.externes);
  await context.close();
}

async function testsSponsorBlockSansGM(browser) {
  console.log('\n▶ SponsorBlock sans GM (repli fetch) et sans gestionnaire YouTube');
  const { context, page, journal } = await nouveauContexte(browser, { gm: false, scripts: [SCRIPT_SB] });
  await page.goto(`https://m.youtube.com/watch?v=${ID1}`);
  await attendre(page, () => document.querySelector('video').readyState >= 1, null, 8000);
  await allerA(page, 5);
  verifier(await attendre(page, () => { const b = document.querySelector('#sb-passer'); return b && b.style.display !== 'none'; }, null, 3000),
    'segments chargés via fetch');
  verifier(journal.sb.length === 1 && journal.sb[0].prefixe === prefixe(ID1), 'requête fetch avec le bon préfixe', journal.sb);
  verifier((await page.evaluate(() => typeof window.__ms.seekforward)) === 'function', 'gestionnaire ⏩ posé pendant le segment');
  await page.evaluate(() => window.__ms.seekforward({ action: 'seekforward' }));
  verifier(Math.abs((await temps(page)) - 20) < 0.01, '⏩ saute le segment', await temps(page));
  await pause(400);
  verifier((await page.evaluate(() => window.__ms.nexttrack)) === null, 'hors segment : ⏭ rendu (null)');
  await page.evaluate(() => window.__ms.seekforward({ action: 'seekforward', seekOffset: 5 }));
  verifier(Math.abs((await temps(page)) - 25) < 0.01, 'hors segment : ⏩ avance normalement de 5 s', await temps(page));
  verifier(journal.erreurs.length === 0, 'aucune erreur console', journal.erreurs);
  await context.close();
}

async function testsPip(browser) {
  console.log('\n▶ PiP + lecture en arrière-plan');
  const { context, page, journal } = await nouveauContexte(browser, { scripts: [SCRIPT_PIP] });
  // « YouTube » s'abonne à visibilitychange dès le départ
  await context.addInitScript(() => {
    window.__visEvents = 0;
    document.addEventListener('visibilitychange', () => window.__visEvents++);
    window.addEventListener('visibilitychange', () => window.__visEvents++);
  });
  await page.goto(`https://m.youtube.com/watch?v=${ID1}`);
  verifier(await attendre(page, () => { const b = document.querySelector('#yt-pip-bouton'); return b && b.style.display !== 'none'; }, null, 2000),
    'bouton « PiP » affiché sur la page vidéo');
  const b = await etatBouton(page, '#yt-pip-bouton');
  verifier(b.visible && b.texte.includes('PiP'), 'bouton visible avec le libellé PiP', b);

  const vis = await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    return { hidden: document.hidden, state: document.visibilityState, webkitHidden: document.webkitHidden, recus: window.__visEvents };
  });
  verifier(vis.hidden === false && vis.state === 'visible' && vis.webkitHidden === false, 'document.hidden = false / visibilityState = visible', vis);
  verifier(vis.recus === 0, 'visibilitychange bloqué avant d’atteindre YouTube', vis);

  verifier(await attendre(page, () => !document.querySelector('video').hasAttribute('disablepictureinpicture'), null, 1000),
    'attribut disablepictureinpicture retiré');
  await page.evaluate(() => { const v = document.querySelector('video'); v.disablePictureInPicture = true; v.setAttribute('disablepictureinpicture', ''); });
  verifier(await attendre(page, () => { const v = document.querySelector('video'); return !v.hasAttribute('disablepictureinpicture') && v.disablePictureInPicture === false; }, null, 1000),
    'disablePictureInPicture remis à false si YouTube le réactive');

  // Bouton → webkitSetPresentationMode
  await page.evaluate(() => {
    const v = document.querySelector('video');
    window.__modes = [];
    let mode = 'inline';
    Object.defineProperty(v, 'webkitPresentationMode', { configurable: true, get: () => mode });
    v.webkitSupportsPresentationMode = () => true;
    v.webkitSetPresentationMode = (m) => { window.__modes.push(m); mode = m; };
  });
  await page.tap('#yt-pip-bouton');
  await page.tap('#yt-pip-bouton');
  verifier(JSON.stringify(await page.evaluate(() => window.__modes)) === '["picture-in-picture","inline"]',
    'tap → webkitSetPresentationMode("picture-in-picture"), 2ᵉ tap → "inline"', await page.evaluate(() => window.__modes));

  // Repli requestPictureInPicture
  await page.evaluate(() => {
    const v = document.querySelector('video');
    delete v.webkitSetPresentationMode;
    Object.defineProperty(v, 'webkitSetPresentationMode', { configurable: true, value: undefined });
    window.__rpip = 0;
    v.requestPictureInPicture = () => { window.__rpip++; return Promise.resolve({}); };
  });
  await page.tap('#yt-pip-bouton');
  verifier((await page.evaluate(() => window.__rpip)) === 1, 'repli sur requestPictureInPicture');

  // Navigation SPA vers l'accueil → bouton masqué
  await page.evaluate(() => { history.pushState({}, '', '/'); window.dispatchEvent(new Event('yt-navigate-finish')); });
  verifier(await attendre(page, () => document.querySelector('#yt-pip-bouton').style.display === 'none', null, 1500),
    'bouton masqué hors page vidéo (SPA)');
  await page.evaluate(() => { history.pushState({}, '', '/shorts/' + 'abcdefghijk'); window.dispatchEvent(new Event('yt-navigate-finish')); });
  verifier(await attendre(page, () => document.querySelector('#yt-pip-bouton').style.display !== 'none', null, 1500),
    'bouton de retour sur un Short');
  verifier(journal.erreurs.length === 0, 'aucune erreur console', journal.erreurs);
  await context.close();
}

async function testsIcone(browser) {
  console.log('\n▶ Icône HD (apple-touch-icon)');
  const lire = (page) => page.evaluate(() => Array.from(
    document.querySelectorAll('link[rel~="apple-touch-icon" i], link[rel~="apple-touch-icon-precomposed" i]'),
    (l) => ({ rel: l.getAttribute('rel'), href: l.href, sizes: l.getAttribute('sizes') })));
  const attendreIcone = (page, href) => attendre(page, (h) => {
    const l = document.querySelectorAll('link[rel~="apple-touch-icon" i], link[rel~="apple-touch-icon-precomposed" i]');
    return l.length === 1 && l[0].href === h;
  }, href, 3000);

  const { context, page, journal } = await nouveauContexte(browser, { scripts: [SCRIPT_ICONE] });
  await page.goto(`https://m.youtube.com/watch?v=${ID1}`);
  const attendu = 'https://m.youtube.com/static/icons/yt-512-maskable.png';
  verifier(await attendreIcone(page, attendu), 'une seule apple-touch-icon → plus grande icône du manifest (512, maskable)', await lire(page));
  const liens = await lire(page);
  verifier(liens.length === 1 && liens[0].rel === 'apple-touch-icon' && liens[0].sizes === '512x512', 'rel et sizes corrects', liens);

  // YouTube rajoute une icône → retirée
  await page.evaluate(() => {
    const l = document.createElement('link');
    l.rel = 'apple-touch-icon'; l.href = '/static/nouvelle-180.png'; l.sizes = '180x180';
    document.head.appendChild(l);
  });
  verifier(await attendreIcone(page, attendu), 'icône rajoutée par YouTube supprimée', await lire(page));
  // YouTube modifie la nôtre → restaurée
  await page.evaluate(() => document.querySelector('link[rel="apple-touch-icon"]').setAttribute('href', '/autre.png'));
  verifier(await attendreIcone(page, attendu), 'href modifié → restauré', await lire(page));
  // Navigation SPA : rien ne change
  await page.evaluate(() => { history.pushState({}, '', '/watch?v=zzzzzzzzzzz'); window.dispatchEvent(new Event('yt-navigate-finish')); });
  await pause(300);
  verifier((await lire(page)).length === 1 && (await lire(page))[0].href === attendu, 'icône conservée après navigation SPA');
  verifier(journal.externes.length === 0, 'aucune image ni requête externe', journal.externes);
  verifier(journal.erreurs.length === 0, 'aucune erreur console', journal.erreurs);

  await page.goto(`https://m.youtube.com/watch?v=${ID1}&manifest=sansMaskable`);
  verifier(await attendreIcone(page, 'https://m.youtube.com/img/a-384.png'), 'sans maskable : plus grande icône (384)', await lire(page));
  await page.goto(`https://m.youtube.com/watch?v=${ID1}&manifest=maskablePlusPetite`);
  verifier(await attendreIcone(page, 'https://m.youtube.com/img/b-192-m.png'), 'PREFERER_MASKABLE : maskable préférée (192)', await lire(page));
  await context.close();
}

(async () => {
  const browser = await webkit.launch();
  console.log(`WebKit ${browser.version()} — appareil : iPhone 15 (${devices['iPhone 15'].viewport.width}×${devices['iPhone 15'].viewport.height})`);
  try {
    await testsSponsorBlock(browser);
    await testsSponsorBlockSansGM(browser);
    await testsPip(browser);
    await testsIcone(browser);
  } finally {
    await browser.close();
  }
  console.log(`\n${ok} réussis, ${ko} échoués`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
