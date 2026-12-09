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
const SCRIPT_PUBS = fs.readFileSync(path.join(DIR, 'youtube-pubs-jeux.user.js'), 'utf8');

const ID1 = 'dQw4w9WgXcQ';
const ID2 = 'jNQXAC9IVRw';
const ID3 = 'aqz-KE-bpKQ'; // réponse volontairement lente (test de course SPA)
const CATEGORIES = ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'music_offtopic', 'filler'];
const SONDE_TT = 'TrustedHTML';
// Les trois politiques CSP réellement envoyées par m.youtube.com (relevées le 09/12/2026)
const NONCE = 'n0nceSimuleYT';
const CSP_YOUTUBE = [
  "script-src 'unsafe-eval' 'self' 'unsafe-inline' https://*.youtube.com https://*.google.com https://*.gstatic.com",
  "require-trusted-types-for 'script'",
  `base-uri 'self';object-src 'self';script-src 'nonce-${NONCE}' 'unsafe-inline' 'strict-dynamic' https: http: 'unsafe-eval'`,
].join(', ');

// Injection fidèle à l'app Userscripts (src/ext/content-scripts/entry-userscripts.js) :
//  - « page » : <script> dont le textContent reçoit le code, dans un shadow root fermé ;
//  - « content » (défaut si @grant ≠ none, ou repli de « auto ») : exécuté directement.
//    (Playwright n'expose pas les mondes isolés : le code « content » tourne ici dans la page.)
function injectionUserscripts(source) {
  const m = source.match(/^\/\/\s*@inject-into\s+(\S+)/m);
  const mode = m ? m[1] : 'auto';
  if (mode !== 'page') return source;
  return `(() => {
    try {
      const div = document.createElement('div');
      const racine = div.attachShadow({ mode: 'closed' });
      const tag = document.createElement('script');
      tag.textContent = ${JSON.stringify(source)};
      racine.append(tag);
      (document.body || document.head || document.documentElement).append(div);
    } catch (e) {
      console.error('[Userscripts] injection « page » impossible : ' + e.message);
    }
  })();`;
}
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
// Manifest de www.youtube.com (même structure que le vrai, relevé le 09/12/2026).
// m.youtube.com, lui, ne déclare AUCUN <link rel="manifest"> et répond 404 sur /manifest.webmanifest.
const MANIFEST_WWW = {
  name: 'YouTube', short_name: 'YouTube', background_color: '#FFFFFF', display: 'minimal-ui',
  icons: [
    { src: 'https://www.gstatic.com/youtube/img/branding/favicon/favicon_144x144_v2.png', sizes: '144x144', type: 'image/png' },
    { src: 'https://www.gstatic.com/youtube/img/branding/favicon/favicon_192x192_v2.png', sizes: '192x192', type: 'image/png' },
    { src: 'https://www.gstatic.com/youtube/img/web/monochrome/logo_16x16.png', sizes: '16x16', type: 'image/png', purpose: 'monochrome' },
    { src: 'https://www.gstatic.com/youtube/img/web/monochrome/logo_512x512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
    { src: 'https://www.gstatic.com/youtube/img/web/maskable/logo_192x192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
    { src: 'https://www.gstatic.com/youtube/img/web/maskable/logo_512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  theme_color: '#FF0033',
};
// Variantes déclarées par un <link rel="manifest"> sur la page (au cas où YouTube en remettrait un)
const MANIFESTS = {
  // Aucune maskable, une monochrome plus grande : la plus grande « any » (384)
  sansMaskable: {
    background_color: '#000000',
    icons: [
      { src: '/img/a-96.png', sizes: '96x96' },
      { src: '/img/a-384.png', sizes: '384x384', type: 'image/png' },
      { src: '/img/mono-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'monochrome' },
      { src: '/img/a.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  },
  // Maskable plus petite qu'une icône « any » : préférence maskable
  maskablePlusPetite: {
    icons: [
      { src: 'https://m.youtube.com/img/b-1024.png', sizes: '1024x1024', type: 'image/png' },
      { src: 'https://m.youtube.com/img/b-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
    ],
  },
};

// PNG synthétique « façon YouTube » : fond TRANSPARENT, rectangle (rouge, ou blanc si monochrome)
// dont la largeur dépend du type (maskable = marge de sécurité), triangle blanc au centre.
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function pngSynthetique(taille, { maskable = false, mono = false } = {}) {
  const zlib = require('zlib');
  const w = taille, h = taille, raw = Buffer.alloc((w * 4 + 1) * h);
  const largeur = maskable ? 0.62 : 0.86, hauteur = largeur * 0.7;
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w - 0.5, v = (y + 0.5) / h - 0.5;
      let px = [0, 0, 0, 0];
      if (Math.abs(u) < largeur / 2 && Math.abs(v) < hauteur / 2) {
        px = mono ? [255, 255, 255, 255] : [255, 0, 51, 255];
        if (u > -0.08 && u < 0.1 && Math.abs(v) < (0.1 - u) * 0.55) px = mono ? [0, 0, 0, 0] : [255, 255, 255, 255];
      }
      // bord anti-crénelé semi-transparent, pour vérifier le mélange alpha
      if (Math.abs(Math.abs(u) - largeur / 2) < 0.6 / w && Math.abs(v) < hauteur / 2) px = mono ? [255, 255, 255, 128] : [255, 0, 51, 128];
      raw.set(px, y * (w * 4 + 1) + 1 + x * 4);
    }
  }
  const bloc = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', ihdr),
    bloc('IDAT', zlib.deflateSync(raw)), bloc('IEND', Buffer.alloc(0))]);
}
// Image servie pour une URL d'icône : taille et type déduits du nom de fichier
function pngPourUrl(pathname) {
  const nom = pathname.split('/').pop();
  const m = nom.match(/(\d+)(?:x\d+)?(?:-precomposed|_v2)?\.png$/) || nom.match(/(\d+)/);
  if (!m || !/\.png$/.test(nom)) return null;
  return pngSynthetique(+m[1], { maskable: /maskable/.test(pathname), mono: /mono/.test(pathname) });
}

function pageHtml(manifestHref) {
  return `<!DOCTYPE html>
<html lang="fr"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Simulation m.youtube.com</title>
<link rel="icon" href="https://m.youtube.com/static/favicon.ico" type="image/x-icon">
<link rel="apple-touch-icon-precomposed" href="https://m.youtube.com/static/apple-touch-icon-180x180-precomposed.png" sizes="180x180">
<link rel="apple-touch-icon-precomposed" href="https://m.youtube.com/static/apple-touch-icon-152x152-precomposed.png" sizes="152x152">
<link rel="apple-touch-icon-precomposed" href="https://m.youtube.com/static/apple-touch-icon-57x57-precomposed.png">
${manifestHref ? `<link rel="manifest" href="${manifestHref}">` : ''}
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
<script nonce="${NONCE}">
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
// Faux gestionnaire de userscripts exposant GM.xmlHttpRequest.
// Comme le vrai, il ignore CORS : la requête passe par Node (même serveur simulé que la page).
const FAUX_GM = `
  window.__gmAppels = [];
  window.GM = {
    xmlHttpRequest(o) {
      window.__gmAppels.push(o.url);
      window.__gmRequete(o.url).then((r) => {
        if (o.responseType === 'blob') {
          const bin = atob(r.base64), octets = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
          o.onload({ status: r.status, response: new Blob([octets], { type: r.type }) });
        } else {
          o.onload({ status: r.status, responseText: r.texte, response: r.texte });
        }
      }, (e) => o.onerror && o.onerror(e));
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

// Serveur simulé : renvoie { status, type, corps (Buffer|string), cors } ou null (hôte inconnu)
async function servir(urlTexte, manifestParDefaut, journal) {
  const url = new URL(urlTexte);
  const png = (corps) => ({ status: 200, type: 'image/png', corps });
  if (url.hostname === 'm.youtube.com') {
    if (url.pathname === '/watch' || url.pathname === '/' || url.pathname.startsWith('/shorts/') || url.pathname.startsWith('/playables')) {
      const m = url.searchParams.get('manifest') || manifestParDefaut;
      return { status: 200, type: 'text/html; charset=utf-8', html: true,
        corps: pageHtml(m ? '/static/manifest-' + m + '.webmanifest' : null) };
    }
    const mm = url.pathname.match(/^\/static\/manifest-(\w+)\.webmanifest$/);
    if (mm && MANIFESTS[mm[1]]) return { status: 200, type: 'application/manifest+json', corps: JSON.stringify(MANIFESTS[mm[1]]) };
    const img = pngPourUrl(url.pathname);
    if (img) return png(img);
    return { status: 404, type: 'text/html', corps: '<p>404' }; // dont /manifest.webmanifest, comme en vrai
  }
  if (url.hostname === 'www.youtube.com' && url.pathname === '/manifest.webmanifest') {
    return { status: 200, type: 'application/manifest+json', corps: JSON.stringify(MANIFEST_WWW) }; // sans CORS
  }
  if (url.hostname === 'www.gstatic.com') {
    const img = pngPourUrl(url.pathname);
    return img ? png(img) : { status: 404, type: 'text/plain', corps: '' }; // sans CORS
  }
  if (url.hostname === 'sponsor.ajay.app') {
    const pre = url.pathname.split('/').pop();
    journal.sb.push({ prefixe: pre, categories: url.searchParams.get('categories'), actionTypes: url.searchParams.get('actionTypes') });
    const corps = Object.keys(SEGMENTS).filter((id) => prefixe(id) === pre)
      .map((id) => ({ videoID: id, hash: crypto.createHash('sha256').update(id).digest('hex'), segments: SEGMENTS[id] }));
    // Leurre : une autre vidéo partageant le préfixe
    corps.push({ videoID: 'xxxxxxxxxxx', segments: [{ segment: [0, 30], category: 'sponsor', actionType: 'skip', UUID: 'leurre' }] });
    if (pre === prefixe(ID3)) await pause(1500);
    return { status: 200, type: 'application/json', corps: JSON.stringify(corps), cors: true };
  }
  return null;
}

async function nouveauContexte(browser, { gm = true, manifest = null, scripts = [SCRIPT_SB, SCRIPT_PIP, SCRIPT_ICONE, SCRIPT_PUBS] } = {}) {
  const context = await browser.newContext({ ...devices['iPhone 15'] });
  const journal = { sb: [], externes: [], erreurs: [], requetes: [], corsBloque: [] };
  await context.route('**/*', async (route) => {
    const u = route.request().url();
    if (/^(blob|data):/.test(u)) return route.continue(); // ressources locales
    journal.requetes.push(u);
    // Depuis la page m.youtube.com, www.youtube.com et www.gstatic.com n'envoient pas d'en-tête CORS :
    // le vrai Safari refuse de lire ces réponses. (WebKit n'applique pas CORS aux réponses simulées : on bloque ici.)
    const hote = new URL(u).hostname;
    if (hote === 'www.youtube.com' || hote === 'www.gstatic.com') { journal.corsBloque.push(u); return route.abort('accessdenied'); }
    const r = await servir(u, manifest, journal);
    if (!r) { journal.externes.push(u); return route.abort(); }
    const headers = {};
    if (r.cors) headers['Access-Control-Allow-Origin'] = '*';
    if (r.html) headers['Content-Security-Policy'] = CSP_YOUTUBE;
    return route.fulfill({ status: r.status, contentType: r.type, headers, body: r.corps });
  });
  await context.exposeFunction('__gmRequete', async (u) => {
    const r = await servir(u, manifest, journal);
    if (!r) { journal.externes.push(u); throw new Error('hôte inconnu ' + u); }
    const buf = Buffer.isBuffer(r.corps) ? r.corps : Buffer.from(r.corps);
    return { status: r.status, type: r.type, base64: buf.toString('base64'), texte: buf.toString('utf8') };
  });
  await context.addInitScript(ESPION);
  if (gm) await context.addInitScript(FAUX_GM);
  for (const s of scripts) await context.addInitScript(injectionUserscripts(s));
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
  // Sans le script pubs : sa fausse pub réutilise la même vidéo, qu'il enverrait à la fin
  const { context, page, journal } = await nouveauContexte(browser, { gm: true, scripts: [SCRIPT_SB, SCRIPT_PIP, SCRIPT_ICONE] });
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
  verifier((await page.evaluate(() => window.__gmAppels.filter((u) => u.includes('sponsor.ajay.app')).length)) === 1,
    'requête faite via GM.xmlHttpRequest');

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
  verifier((await page.evaluate(() => document.documentElement.dataset.ytPipPage)) === '1',
    'partie « page » injectée malgré la CSP stricte (nonce + Trusted Types)');
  verifier((await page.evaluate(() => window.__violations.length)) === 0, 'aucune violation CSP / Trusted Types',
    await page.evaluate(() => window.__violations));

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
  const SEL = 'link[rel~="apple-touch-icon" i], link[rel~="apple-touch-icon-precomposed" i]';
  const lire = (page) => page.evaluate((sel) => Array.from(document.querySelectorAll(sel),
    (l) => ({ rel: l.getAttribute('rel'), href: l.href.slice(0, 40), data: l.href.startsWith('data:image/png'), sizes: l.getAttribute('sizes') })), SEL);
  const attendreIcone = (page, sizes) => attendre(page, ({ sel, sizes }) => {
    const l = document.querySelectorAll(sel);
    return l.length === 1 && l[0].dataset.ytIconeHd === '1' && l[0].href.startsWith('data:image/png') && l[0].getAttribute('sizes') === sizes;
  }, { sel: SEL, sizes }, 4000);
  // Compare, pixel par pixel, l'icône posée avec « source posée sur le fond » (mélange alpha) :
  // prouve qu'il n'y a ni recadrage, ni redimensionnement, ni redessin du logo.
  const comparer = (page, source, fond) => page.evaluate(async ({ sel, b64, fond }) => {
    const charger = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
    const pixels = (img) => {
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data;
    };
    const res = await charger(document.querySelector(sel).href);
    const src = await charger('data:image/png;base64,' + b64);
    if (res.naturalWidth !== src.naturalWidth || res.naturalHeight !== src.naturalHeight) {
      return { ok: false, raison: 'taille', res: [res.naturalWidth, res.naturalHeight], src: [src.naturalWidth, src.naturalHeight] };
    }
    const a = pixels(res), b = pixels(src);
    let ecartMax = 0, opaques = true;
    for (let i = 0; i < a.length; i += 4) {
      const al = b[i + 3] / 255;
      for (let k = 0; k < 3; k++) ecartMax = Math.max(ecartMax, Math.abs(a[i + k] - (b[i + k] * al + fond[k] * (1 - al))));
      if (a[i + 3] !== 255) opaques = false;
    }
    return { ok: ecartMax <= 2 && opaques, ecartMax, opaques, coin: Array.from(a.slice(0, 4)) };
  }, { sel: SEL, b64: source.toString('base64'), fond });

  // 1. Cas réel : m.youtube.com sans manifest, GM disponible → manifest de www.youtube.com
  const { context, page, journal } = await nouveauContexte(browser, { scripts: [SCRIPT_ICONE] });
  await page.goto(`https://m.youtube.com/?ra=m`);
  verifier(await attendreIcone(page, '512x512'), 'une seule apple-touch-icon (PNG 512×512), toutes celles de YouTube retirées', await lire(page));
  const gm = await page.evaluate(() => window.__gmAppels);
  verifier(JSON.stringify(gm) === JSON.stringify(['https://www.youtube.com/manifest.webmanifest',
    'https://www.gstatic.com/youtube/img/web/maskable/logo_512x512.png']),
  'manifest de www.youtube.com lu, plus grande icône maskable téléchargée (pas la monochrome)', gm);
  const c1 = await comparer(page, pngPourUrl('/youtube/img/web/maskable/logo_512x512.png'), [255, 255, 255]);
  verifier(c1.ok, 'pixels identiques au logo YouTube posé sur fond blanc opaque (aucun recadrage/redimensionnement)', c1);
  verifier(JSON.stringify(c1.coin) === '[255,255,255,255]', 'coins blancs opaques (plus de fond noir sur iOS)', c1.coin);

  // YouTube rajoute une icône → retirée ; modifie la nôtre → restaurée
  await page.evaluate(() => {
    const l = document.createElement('link');
    l.rel = 'apple-touch-icon-precomposed'; l.href = '/static/apple-touch-icon-180x180-precomposed.png'; l.sizes = '180x180';
    document.head.appendChild(l);
  });
  verifier(await attendreIcone(page, '512x512'), 'icône rajoutée par YouTube supprimée', await lire(page));
  await page.evaluate((sel) => document.querySelector(sel).setAttribute('href', '/autre.png'), SEL);
  verifier(await attendreIcone(page, '512x512'), 'href modifié → restauré', await lire(page));
  await page.evaluate(() => { history.pushState({}, '', '/watch?v=zzzzzzzzzzz'); window.dispatchEvent(new Event('yt-navigate-finish')); });
  await pause(300);
  verifier((await lire(page)).length === 1, 'icône conservée après navigation SPA');
  const hotes = [...new Set(journal.requetes.concat(gm).map((u) => new URL(u).hostname))];
  verifier(journal.externes.length === 0 && hotes.every((h) => ['m.youtube.com', 'www.youtube.com', 'www.gstatic.com'].includes(h)),
    'uniquement des ressources YouTube (aucune image externe)', hotes);
  verifier(journal.erreurs.length === 0, 'aucune erreur console', journal.erreurs);
  await context.close();

  // 2. Sans GM : le manifest de www.youtube.com est bloqué par CORS → repli sur l'apple-touch-icon 180 de la page
  {
    const { context, page, journal } = await nouveauContexte(browser, { gm: false, scripts: [SCRIPT_ICONE] });
    await page.goto(`https://m.youtube.com/?ra=m`);
    verifier(await attendreIcone(page, '180x180'), 'sans GM : repli sur la plus grande apple-touch-icon de YouTube (180)', await lire(page));
    const c = await comparer(page, pngPourUrl('/static/apple-touch-icon-180x180-precomposed.png'), [255, 255, 255]);
    verifier(c.ok, 'sans GM : même logo, fond blanc opaque', c);
    verifier(journal.erreurs.length === 0, 'sans GM : aucune erreur console', journal.erreurs);
    await context.close();
  }

  // 3. Si la page déclare un manifest : la monochrome et le SVG sont ignorés, background_color respecté
  {
    const { context, page } = await nouveauContexte(browser, { scripts: [SCRIPT_ICONE] });
    await page.goto(`https://m.youtube.com/?manifest=sansMaskable`);
    verifier(await attendreIcone(page, '384x384'), 'manifest de la page : plus grande icône « any » (384), monochrome 1024 ignorée', await lire(page));
    const c = await comparer(page, pngPourUrl('/img/a-384.png'), [0, 0, 0]);
    verifier(c.ok, 'fond = background_color du manifest (#000000)', c);
    await page.goto(`https://m.youtube.com/?manifest=maskablePlusPetite`);
    verifier(await attendreIcone(page, '192x192'), 'PREFERER_MASKABLE : maskable préférée (192)', await lire(page));
    await context.close();
  }
}

async function testsPubsJeux(browser) {
  console.log('\n▶ Pubs restantes + jeux intégrés (avec les 4 scripts actifs)');
  const { context, page, journal } = await nouveauContexte(browser, {});
  await page.goto(`https://m.youtube.com/watch?v=${ID1}`);
  await attendre(page, () => document.querySelector('video').readyState >= 1, null, 8000);

  // Faux flux YouTube (construit sans innerHTML : la page impose Trusted Types)
  await page.evaluate(() => {
    const el = (tag, attrs = {}, ...enfants) => {
      const e = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      for (const c of enfants) e.append(c);
      return e;
    };
    document.querySelector('.contenu').append(
      el('ytm-rich-item-renderer', { id: 'video-normale' }, el('a', { href: '/watch?v=abcdefghijk' }, 'Une vidéo')),
      el('ytm-rich-item-renderer', { id: 'carte-jeu' }, el('mini-game-card-view-model', {}, el('a', { href: '/playables/UgkxABC' }, 'Un jeu'))),
      el('ytm-rich-section-renderer', { id: 'rayon-jeux' }, el('div', {}, el('h2', {}, 'Jeux intégrés'), el('mini-game-card-view-model', {}, 'jeu'))),
      el('ytm-rich-section-renderer', { id: 'rayon-normal' }, el('a', { href: '/watch?v=zzzzzzzzzzz' }, 'Rayon Shorts')),
      el('ytm-pivot-bar-item-renderer', { id: 'onglet-jeux' }, el('a', { href: '/playables' }, 'Jeux')),
      el('ytm-pivot-bar-item-renderer', { id: 'onglet-accueil' }, el('a', { href: '/' }, 'Accueil')),
      el('ytm-rich-item-renderer', { id: 'pub-flux' }, el('ad-slot-renderer', {}, 'Sponsorisé')),
      el('ytm-promoted-sparkles-web-renderer', { id: 'pub-sparkles' }, 'Sponsorisé'),
    );
  });
  await pause(200);
  const vis = await page.evaluate(() => Object.fromEntries(['video-normale', 'carte-jeu', 'rayon-jeux', 'rayon-normal', 'onglet-jeux',
    'onglet-accueil', 'pub-flux', 'pub-sparkles'].map((id) => [id, document.getElementById(id).getClientRects().length > 0])));
  verifier(!vis['carte-jeu'] && !vis['rayon-jeux'] && !vis['onglet-jeux'], 'cartes, rayons et onglet « Jeux intégrés » masqués', vis);
  verifier(!vis['pub-flux'] && !vis['pub-sparkles'], 'pubs du flux masquées', vis);
  verifier(vis['video-normale'] && vis['rayon-normal'] && vis['onglet-accueil'], 'contenu normal toujours visible', vis);

  // Pub vidéo dans le lecteur
  await page.evaluate(() => {
    const v = document.querySelector('video');
    v.muted = false; v.playbackRate = 1.25;
    window.__ignorer = 0;
    const b = document.createElement('button');
    b.className = 'ytp-ad-skip-button-modern'; b.textContent = 'Ignorer';
    b.addEventListener('click', () => window.__ignorer++);
    document.querySelector('#movie_player').append(b);
    document.querySelector('#movie_player').classList.add('ad-showing');
  });
  const sautee = await attendre(page, () => {
    const v = document.querySelector('video');
    return v.muted && v.playbackRate >= 4 && v.currentTime >= v.duration - 0.3 && window.__ignorer > 0;
  }, null, 2000);
  verifier(sautee, 'pub : coupée, accélérée, amenée à sa fin, bouton « Ignorer » touché',
    await page.evaluate(() => { const v = document.querySelector('video'); return { muted: v.muted, rate: v.playbackRate, t: v.currentTime, d: v.duration, ignorer: window.__ignorer }; }));
  verifier(!(await etatBouton(page, '#sb-passer')).visible, 'pas de bouton SponsorBlock pendant la pub');
  await page.evaluate(() => {
    document.querySelector('#movie_player').classList.remove('ad-showing');
    document.querySelector('.ytp-ad-skip-button-modern').remove();
  });
  verifier(await attendre(page, () => { const v = document.querySelector('video'); return !v.muted && v.playbackRate === 1.25; }, null, 2000),
    'après la pub : son et vitesse d’origine restaurés',
    await page.evaluate(() => { const v = document.querySelector('video'); return { muted: v.muted, rate: v.playbackRate }; }));
  verifier((await page.evaluate(() => window.__violations.filter((v) => !v.includes('sonde-tt')))).length === 0, 'aucune violation CSP / Trusted Types',
    await page.evaluate(() => window.__violations));
  verifier(journal.erreurs.length === 0, 'aucune erreur console', journal.erreurs);

  // Page « Jeux intégrés »
  await page.goto('https://m.youtube.com/playables');
  verifier(await attendre(page, () => location.pathname === '/', null, 3000), 'm.youtube.com/playables redirigé vers l’accueil', page.url());
  await page.evaluate(() => { history.pushState({}, '', '/playables/UgkxABC'); window.dispatchEvent(new Event('yt-navigate-finish')); });
  verifier(await attendre(page, () => location.pathname === '/', null, 3000), 'navigation SPA vers un jeu → accueil', page.url());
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
    await testsPubsJeux(browser);
  } finally {
    await browser.close();
  }
  console.log(`\n${ok} réussis, ${ko} échoués`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
