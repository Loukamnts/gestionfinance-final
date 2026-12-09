// Tests de youtube-anti-boucle.user.js dans Firefox (Playwright), bureau 1280×800.
// La page www.youtube.com est simulée localement (aucun accès réseau réel),
// avec la CSP Trusted Types de YouTube :
//   node tests/test-anti-boucle.js
'use strict';

const fs = require('fs');
const path = require('path');
const { firefox } = require('playwright');

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'youtube-anti-boucle.user.js'), 'utf8');
const NONCE = 'n0nceSimuleWWW';
const CSP = [
  "require-trusted-types-for 'script'",
  `script-src 'nonce-${NONCE}' 'unsafe-eval' 'strict-dynamic'`,
].join(', ');

let echecs = 0;
let total = 0;
function verifier(cond, msg, detail) {
  total++;
  if (cond) console.log('  ✔ ' + msg);
  else { echecs++; console.log('  ✘ ' + msg + (detail !== undefined ? '  → ' + JSON.stringify(detail) : '')); }
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const iso = (decalage) => {
  const d = new Date(Date.now() + decalage * 86400000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// --- Cartes vidéo ---------------------------------------------------------
// Ancienne mise en page (ytd-rich-grid-media) : lien de chaîne /@…
function carteAncienne(id, chaineHandle, chaineNom, { progression = null, menu = true } = {}) {
  const barre = progression === null ? '' :
    `<ytd-thumbnail-overlay-resume-playback-renderer><div id="progress" style="width: ${progression}%"></div></ytd-thumbnail-overlay-resume-playback-renderer>`;
  const m = menu ? `<ytd-menu-renderer><yt-icon-button id="button"><button aria-label="Menu d'actions">⋮</button></yt-icon-button></ytd-menu-renderer>` : '';
  return `<ytd-rich-item-renderer data-test="${id}"><ytd-rich-grid-media>
    <a id="thumbnail" href="/watch?v=${id}"><div class="vignette"></div>${barre}</a>
    <h3><a id="video-title-link" href="/watch?v=${id}">Vidéo ${id}</a></h3>
    <ytd-channel-name><div id="text"><a href="/@${chaineHandle}">${chaineNom}</a></div></ytd-channel-name>
    ${m}
  </ytd-rich-grid-media></ytd-rich-item-renderer>`;
}
// Nouvelle mise en page 2025-2026 (yt-lockup-view-model) : nom de chaîne en texte seul
function carteLockup(id, chaineNom, { progression = null } = {}) {
  const barre = progression === null ? '' :
    `<yt-thumbnail-overlay-progress-bar-view-model><div class="ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment" style="width:${progression}%"></div></yt-thumbnail-overlay-progress-bar-view-model>`;
  return `<ytd-rich-item-renderer data-test="${id}"><yt-lockup-view-model><div class="yt-lockup-view-model">
    <a class="yt-lockup-view-model__content-image" href="/watch?v=${id}"><div class="vignette"></div>${barre}</a>
    <h3><a class="yt-lockup-metadata-view-model__title" href="/watch?v=${id}">Vidéo ${id}</a></h3>
    <yt-content-metadata-view-model><div class="yt-content-metadata-view-model__metadata-row">
      <span class="yt-core-attributed-string yt-content-metadata-view-model__metadata-text">${chaineNom}</span>
    </div><div class="yt-content-metadata-view-model__metadata-row"><span class="yt-content-metadata-view-model__metadata-text">12 k vues</span></div></yt-content-metadata-view-model>
    <button-view-model><button aria-label="Plus d'actions">⋮</button></button-view-model>
  </div></yt-lockup-view-model></ytd-rich-item-renderer>`;
}
const cartePub = `<ytd-rich-item-renderer data-test="pub"><ytd-ad-slot-renderer><a href="/watch?v=PUBPUBPUB1">Pub</a></ytd-ad-slot-renderer></ytd-rich-item-renderer>`;

const ACCUEIL = [
  carteAncienne('AAAAAAAAAA1', 'chainea', 'Chaîne A'),
  carteAncienne('BBBBBBBBBB1', 'chaineb', 'Chaîne B', { progression: 40 }),
  carteAncienne('AAAAAAAAAA2', 'chainea', 'Chaîne A'),
  carteAncienne('CCCCCCCCCC1', 'chainec', 'Chaîne C'),
  carteLockup('DDDDDDDDDD1', 'Chaîne D'),
  carteLockup('DDDDDDDDDD2', 'Chaîne D'),
  carteLockup('EEEEEEEEEE1', 'Chaîne E', { progression: 0.5 }),
  carteLockup('GGGGGGGGGG1', 'Chaîne G', { progression: 75 }),
  carteAncienne('FFFFFFFFFF1', 'chainef', 'Chaîne F', { menu: false }),
  cartePub,
].join('\n');

// Menu ⋮ simulé : ancienne version (ytd-menu-service-item-renderer) et
// nouvelle (yt-list-item-view-model). Les avis reçus vont dans window.__avis.
const SIMU_MENU = `
  window.__avis = [];
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('ytd-menu-renderer button, button-view-model button');
    if (!b) return;
    const carte = b.closest('ytd-rich-item-renderer, ytd-compact-video-renderer');
    const lockup = !!b.closest('yt-lockup-view-model');
    const pop = document.querySelector('ytd-popup-container');
    while (pop.firstChild) pop.firstChild.remove();
    // YouTube ouvre le menu avec un léger délai
    setTimeout(() => {
      const liste = document.createElement(lockup ? 'yt-sheet-view-model' : 'tp-yt-iron-dropdown');
      for (const t of ['Ajouter à la file d\\'attente', 'Enregistrer dans une playlist', 'Pas intéressé', 'Ne pas recommander la chaîne', 'Signaler']) {
        const el = document.createElement(lockup ? 'yt-list-item-view-model' : 'ytd-menu-service-item-renderer');
        if (lockup) {
          const bt = document.createElement('button'); bt.textContent = t; el.append(bt);
        } else {
          const it = document.createElement('tp-yt-paper-item'); it.textContent = t; el.append(it);
        }
        el.addEventListener('click', () => {
          window.__avis.push({ id: carte.dataset.test, avis: t });
          while (pop.firstChild) pop.firstChild.remove();
          if (t === 'Pas intéressé' || t === 'Ne pas recommander la chaîne') {
            // Comme YouTube : la carte est remplacée par un message « Annuler ».
            while (carte.firstChild) carte.firstChild.remove();
            const msg = document.createElement('div'); msg.className = 'annule'; msg.textContent = 'Vidéo supprimée. Annuler';
            carte.append(msg);
          }
        });
        liste.append(el);
      }
      pop.append(liste);
    }, 150);
  });
`;

function pageAccueil() {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>YouTube</title>
  <style>
    body { margin: 0; font-family: sans-serif; }
    ytd-rich-grid-renderer #contents { display: grid; grid-template-columns: repeat(4, 280px); gap: 16px; padding: 16px; }
    ytd-rich-item-renderer, ytd-compact-video-renderer, yt-lockup-view-model, ytd-rich-grid-media,
    ytd-popup-container, tp-yt-iron-dropdown, yt-sheet-view-model, ytd-menu-service-item-renderer,
    yt-list-item-view-model, tp-yt-paper-item { display: block; }
    .vignette { width: 100%; height: 150px; background: #888; }
    ytd-popup-container { position: fixed; top: 100px; right: 100px; background: #fff; z-index: 3000; }
    ytd-menu-service-item-renderer, yt-list-item-view-model { padding: 6px; }
  </style>
  <script nonce="${NONCE}">${SIMU_MENU}</script>
  </head><body>
  <ytd-app><div id="content">
    <ytd-rich-grid-renderer><div id="contents">${ACCUEIL}</div></ytd-rich-grid-renderer>
  </div></ytd-app>
  <ytd-popup-container></ytd-popup-container>
  </body></html>`;
}

// Page /watch : propriétaire = Chaîne C ; colonne « À suivre ».
function pageVideo() {
  const cote = [
    ['AAAAAAAAAA1', 'chainea', 'Chaîne A'], ['HHHHHHHHHH1', 'chaineh', 'Chaîne H'],
    ['HHHHHHHHHH2', 'chaineh', 'Chaîne H'], ['IIIIIIIIII1', 'chainei', 'Chaîne I'],
  ].map(([id, h, n]) => `<ytd-compact-video-renderer data-test="${id}"><a id="thumbnail" href="/watch?v=${id}"><div class="vignette"></div></a>
      <a href="/watch?v=${id}">Vidéo ${id}</a><ytd-channel-name><div id="text"><a href="/@${h}">${n}</a></div></ytd-channel-name></ytd-compact-video-renderer>`).join('');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Vidéo</title>
  <style>ytd-compact-video-renderer { display: block; } .vignette { width: 160px; height: 90px; background: #888; }</style>
  </head><body><ytd-app>
    <ytd-watch-metadata><ytd-video-owner-renderer><ytd-channel-name><div id="text"><a href="/@chainec">Chaîne C</a></div></ytd-channel-name></ytd-video-owner-renderer></ytd-watch-metadata>
    <div id="related"><ytd-watch-next-secondary-results-renderer>${cote}</ytd-watch-next-secondary-results-renderer></div>
  </ytd-app></body></html>`;
}

async function nouveauContexte(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' });
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname !== 'www.youtube.com') return route.abort();
    const html = u.pathname === '/watch' ? pageVideo() : u.pathname === '/' ? pageAccueil() : '<!doctype html><title>autre</title><p>autre page';
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': CSP }, body: html });
  });
  // Violentmonkey / Tampermonkey avec @grant none et @run-at document-idle :
  // le script tourne dans la page, une fois le DOM prêt.
  await context.addInitScript(`(() => {
    const lancer = () => { ${SCRIPT}\n };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lancer, { once: true });
    else lancer();
  })();`);
  const page = await context.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') erreurs.push('console: ' + m.text()); });
  return { context, page, erreurs };
}

const etatCartes = (page) => page.evaluate(() => {
  const r = {};
  for (const c of document.querySelectorAll('[data-test]')) {
    r[c.dataset.test] = { raison: c.dataset.antiBoucle || null, visible: c.getBoundingClientRect().height > 0 };
  }
  return r;
});
const memoire = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ytAntiBoucle') || '{}'));

async function attendreTri(page) {
  await page.waitForSelector('#anti-boucle-pastille', { state: 'attached', timeout: 5000 });
  await pause(700); // tri (250 ms) + sauvegarde (300 ms)
}

async function main() {
  const browser = await firefox.launch();
  console.log(`Firefox ${browser.version()} — bureau 1280×800, fr-FR, CSP Trusted Types\n`);

  // ------------------------------------------------------------------
  console.log('1. Accueil, première visite');
  let { context, page, erreurs } = await nouveauContexte(browser);
  await page.goto('https://www.youtube.com/');
  await attendreTri(page);
  let c = await etatCartes(page);
  verifier(c.AAAAAAAAAA1.visible && !c.AAAAAAAAAA1.raison, 'Chaîne A : 1ʳᵉ vidéo gardée', c.AAAAAAAAAA1);
  verifier(c.AAAAAAAAAA2.raison === 'chaine' && !c.AAAAAAAAAA2.visible, 'Chaîne A : 2ᵉ vidéo masquée (1 par chaîne)', c.AAAAAAAAAA2);
  verifier(c.BBBBBBBBBB1.raison === 'vu' && !c.BBBBBBBBBB1.visible, 'Vidéo regardée à 40 % (ancienne mise en page) masquée', c.BBBBBBBBBB1);
  verifier(c.GGGGGGGGGG1.raison === 'vu' && !c.GGGGGGGGGG1.visible, 'Vidéo regardée à 75 % (nouvelle mise en page) masquée', c.GGGGGGGGGG1);
  verifier(!c.EEEEEEEEEE1.raison && c.EEEEEEEEEE1.visible, 'Vidéo à 0,5 % (sous le seuil de 1 %) gardée', c.EEEEEEEEEE1);
  verifier(!c.DDDDDDDDDD1.raison && c.DDDDDDDDDD2.raison === 'chaine', 'Nouvelle mise en page : chaîne lue par son nom, doublon masqué', [c.DDDDDDDDDD1, c.DDDDDDDDDD2]);
  verifier(!c.CCCCCCCCCC1.raison && !c.FFFFFFFFFF1.raison && c.pub.visible && !c.pub.raison, 'Autres vidéos et emplacement pub intacts', [c.CCCCCCCCCC1, c.FFFFFFFFFF1, c.pub]);
  const pastille = await page.evaluate(() => {
    const p = document.getElementById('anti-boucle-pastille');
    const s = p.querySelector('span');
    return { texte: s.textContent, detail: s.title, visible: p.getBoundingClientRect().height > 0 };
  });
  verifier(pastille.visible && pastille.texte === 'Anti-boucle : 4 masquées', 'Pastille : « Anti-boucle : 4 masquées »', pastille);
  verifier(/2 déjà vues/.test(pastille.detail) && /2 doublons de chaîne/.test(pastille.detail), 'Détail au survol de la pastille', pastille.detail);
  let mem = await memoire(page);
  verifier(mem.chaines && mem.chaines['/@chainea'] && mem.chaines['/@chainea'].jours.length === 1 && mem.chaines['nom:chaîne d'],
    'Mémoire : chaînes proposées notées (lien /@… et nom seul)', mem.chaines);
  verifier(mem.videos && mem.videos.AAAAAAAAAA1 && !mem.videos.AAAAAAAAAA2 && !mem.videos.BBBBBBBBBB1,
    'Mémoire : seules les vidéos réellement affichées sont notées', Object.keys(mem.videos || {}));

  const mutations = await page.evaluate(() => new Promise((r) => {
    let n = 0;
    const o = new MutationObserver((l) => { n += l.length; });
    o.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    setTimeout(() => { o.disconnect(); r(n); }, 1500);
  }));
  verifier(mutations === 0, 'Page au repos : le script ne tourne pas en boucle (0 modification en 1,5 s)', mutations);

  // Voir / re-masquer
  await page.click('#anti-boucle-pastille button:not(#anti-boucle-surprise)');
  await pause(100);
  c = await etatCartes(page);
  verifier(c.AAAAAAAAAA2.visible && c.BBBBBBBBBB1.visible, '« Voir » ré-affiche les vidéos masquées (grisées)', [c.AAAAAAAAAA2, c.BBBBBBBBBB1]);
  await page.click('#anti-boucle-pastille button:not(#anti-boucle-surprise)');
  await pause(100);
  c = await etatCartes(page);
  verifier(!c.AAAAAAAAAA2.visible && !c.BBBBBBBBBB1.visible, '« Re-masquer » les cache de nouveau', [c.AAAAAAAAAA2, c.BBBBBBBBBB1]);

  // Rechargement le même jour : pas de double comptage
  await page.reload();
  await attendreTri(page);
  mem = await memoire(page);
  verifier(mem.chaines['/@chainea'].jours.length === 1 && mem.videos.AAAAAAAAAA1.jours.length === 1, 'Rechargement le même jour : pas de double comptage', mem.chaines['/@chainea']);

  // ------------------------------------------------------------------
  console.log('\n2. Boucle sur plusieurs jours (mémoire préremplie)');
  await page.evaluate(([j1, j2, j3, j9]) => {
    localStorage.setItem('ytAntiBoucle', JSON.stringify({
      chaines: {
        '/@chainec': { nom: 'Chaîne C', jours: [j1, j2, j3] },                 // 3 jours sans être regardée → sourdine
        '/@chainea': { nom: 'Chaîne A', jours: [j1, j2, j3], vu: j2 },         // regardée récemment → jamais en sourdine
        '/@chainef': { nom: 'Chaîne F', jours: [j1, j2, j9] },                 // un jour trop ancien → pas en sourdine
      },
      videos: { EEEEEEEEEE1: { jours: [j1, j2, j3] } },                        // même vidéo 3 jours → masquée
      sourdine: { 'nom:chaîne x': { nom: 'Chaîne X', jusqua: j9 } },           // sourdine expirée → oubliée
      bloquees: {}, vues: {},
    }));
  }, [iso(-1), iso(-2), iso(-3), iso(-9)]);
  await page.reload();
  await attendreTri(page);
  c = await etatCartes(page);
  mem = await memoire(page);
  verifier(c.CCCCCCCCCC1.raison === 'sourdine' && !c.CCCCCCCCCC1.visible, 'Chaîne proposée 3 jours sans être regardée → en sourdine', c.CCCCCCCCCC1);
  verifier(mem.sourdine['/@chainec'] && mem.sourdine['/@chainec'].jusqua === iso(7), 'Sourdine enregistrée pour 7 jours', mem.sourdine['/@chainec']);
  verifier(!c.AAAAAAAAAA1.raison, 'Chaîne regardée récemment : jamais en sourdine', c.AAAAAAAAAA1);
  verifier(!c.FFFFFFFFFF1.raison, 'Proposée seulement 2 jours sur les 7 derniers : gardée', c.FFFFFFFFFF1);
  verifier(c.EEEEEEEEEE1.raison === 'usee', 'Même vidéo proposée 3 jours de suite → masquée', c.EEEEEEEEEE1);
  verifier(!mem.sourdine['nom:chaîne x'], 'Sourdine expirée : oubliée au ménage', mem.sourdine);

  // ------------------------------------------------------------------
  console.log('\n3. Boutons « Pas intéressé » / « Bloquer la chaîne » (avis envoyé à YouTube)');
  await page.hover('[data-test="AAAAAAAAAA1"]');
  const boutonsVisibles = await page.isVisible('[data-test="AAAAAAAAAA1"] .anti-boucle-boutons');
  verifier(boutonsVisibles, 'Boutons affichés au survol de la vidéo');
  await page.click('[data-test="AAAAAAAAAA1"] .anti-boucle-boutons button:nth-child(2)');
  await page.waitForFunction(() => window.__avis.length >= 1, null, { timeout: 4000 }).catch(() => {});
  let avis = await page.evaluate(() => window.__avis);
  verifier(avis.length === 1 && avis[0].id === 'AAAAAAAAAA1' && avis[0].avis === 'Ne pas recommander la chaîne',
    'Ancien menu : « Ne pas recommander la chaîne » cliqué dans le menu ⋮ de YouTube', avis);
  await pause(500);
  let bulle = await page.textContent('#anti-boucle-bulle').catch(() => '');
  verifier(/ne la recommandera plus/.test(bulle), 'Message : la chaîne ne sera plus recommandée (TV et téléphone compris)', bulle);
  mem = await memoire(page);
  verifier(mem.bloquees['/@chainea'] === 'Chaîne A', 'Chaîne A ajoutée aux chaînes bloquées', mem.bloquees);
  c = await etatCartes(page);
  verifier(c.AAAAAAAAAA2.raison === 'bloquee', 'Les autres vidéos de la chaîne bloquée sont masquées', c.AAAAAAAAAA2);

  await page.hover('[data-test="DDDDDDDDDD1"]');
  await page.click('[data-test="DDDDDDDDDD1"] .anti-boucle-boutons button:nth-child(1)');
  await page.waitForFunction(() => window.__avis.length >= 2, null, { timeout: 4000 }).catch(() => {});
  avis = await page.evaluate(() => window.__avis);
  verifier(avis[1] && avis[1].id === 'DDDDDDDDDD1' && avis[1].avis === 'Pas intéressé',
    'Nouveau menu (yt-list-item-view-model) : « Pas intéressé » cliqué', avis);
  await pause(500);
  mem = await memoire(page);
  verifier(mem.vues.DDDDDDDDDD1 === iso(0), 'Vidéo « pas intéressé » retenue pour ne plus la montrer', mem.vues);

  await page.hover('[data-test="FFFFFFFFFF1"]');
  await page.click('[data-test="FFFFFFFFFF1"] .anti-boucle-boutons button:nth-child(2)');
  await pause(2800);
  bulle = await page.textContent('#anti-boucle-bulle').catch(() => '');
  verifier(/introuvable/.test(bulle) && /Ne pas recommander la chaîne/.test(bulle), 'Sans menu ⋮ : masquée ici + explication pour le faire à la main', bulle);
  c = await etatCartes(page);
  verifier(c.FFFFFFFFFF1.raison === 'bloquee', 'Chaîne F masquée localement malgré tout', c.FFFFFFFFFF1);
  avis = await page.evaluate(() => window.__avis);
  verifier(avis.length === 2, 'Aucun clic parasite dans un menu', avis);

  // ------------------------------------------------------------------
  console.log('\n4. « Surprenez-moi »');
  await page.click('#anti-boucle-surprise');
  let surprise = await page.evaluate(() => {
    const p = document.getElementById('anti-boucle-panneau');
    const groupes = [...p.querySelectorAll('.anti-boucle-liens')].map((g) => [...g.querySelectorAll('a')].map((a) => a.getAttribute('href')));
    return { visible: p.getBoundingClientRect().height > 0, groupes };
  });
  verifier(surprise.visible, 'Panneau affiché');
  verifier(surprise.groupes[0].length === 8 && new Set(surprise.groupes[0]).size === 8 && surprise.groupes[0].every((h) => /^\/results\?search_query=[^&]+$/.test(h)),
    '8 sujets différents, en liens de recherche YouTube', surprise.groupes[0]);
  verifier(surprise.groupes[1].length === 6 && surprise.groupes[1].every((h) => /^\/results\?search_query=.+&sp=EgIQAg%253D%253D$/.test(h)),
    '6 chaînes, recherche filtrée sur « chaînes »', surprise.groupes[1]);
  const avant = surprise.groupes[0].join();
  let change = false;
  for (let i = 0; i < 3 && !change; i++) {
    await page.click('#anti-boucle-panneau button');
    const apres = await page.evaluate(() => [...document.querySelectorAll('#anti-boucle-panneau .anti-boucle-liens')[0].querySelectorAll('a')].map((a) => a.getAttribute('href')).join());
    change = apres !== avant;
  }
  verifier(change, '« Autre tirage » change les propositions');
  verifier(erreurs.length === 0, 'Aucune erreur (ni Trusted Types, ni JavaScript)', erreurs);
  await context.close();

  // ------------------------------------------------------------------
  console.log('\n5. Page vidéo : visionnage noté, colonne « À suivre » triée');
  ({ context, page, erreurs } = await nouveauContexte(browser));
  await page.goto('https://www.youtube.com/');
  await attendreTri(page);
  await page.evaluate(([j1, j2, j3]) => {
    const e = JSON.parse(localStorage.getItem('ytAntiBoucle'));
    e.chaines['/@chainec'] = { nom: 'Chaîne C', jours: [j1, j2, j3] };
    e.sourdine['/@chainec'] = { nom: 'Chaîne C', jusqua: '2999-01-01' };
    e.vues.AAAAAAAAAA1 = j1;
    localStorage.setItem('ytAntiBoucle', JSON.stringify(e));
  }, [iso(-1), iso(-2), iso(-3)]);
  await page.goto('https://www.youtube.com/watch?v=CCCCCCCCCC1');
  await attendreTri(page);
  mem = await memoire(page);
  verifier(mem.vues.CCCCCCCCCC1 === iso(0), 'Vidéo ouverte notée comme vue', mem.vues);
  verifier(!mem.sourdine['/@chainec'] && mem.chaines['/@chainec'].vu === iso(0), 'Regarder une chaîne lève sa sourdine', [mem.sourdine, mem.chaines['/@chainec']]);
  c = await etatCartes(page);
  verifier(c.AAAAAAAAAA1.raison === 'vu', 'À suivre : vidéo déjà vue masquée', c.AAAAAAAAAA1);
  verifier(!c.HHHHHHHHHH1.raison && !c.HHHHHHHHHH2.raison && !c.IIIIIIIIII1.raison, 'À suivre : pas de limite par chaîne (seulement sur l\'accueil)', c);
  const boutonsCote = await page.locator('ytd-compact-video-renderer .anti-boucle-boutons').count();
  verifier(boutonsCote === 4, 'À suivre : boutons d\'avis présents', boutonsCote);

  // Navigation interne (application à page unique) puis retour à l'accueil
  await page.evaluate(() => { history.pushState({}, '', '/feed/subscriptions'); window.dispatchEvent(new Event('yt-navigate-finish')); });
  await pause(500);
  const cachee = await page.evaluate(() => document.getElementById('anti-boucle-pastille').hidden);
  verifier(cachee, 'Pastille cachée hors accueil et page vidéo', cachee);
  await page.goto('https://www.youtube.com/');
  await attendreTri(page);
  c = await etatCartes(page);
  verifier(c.CCCCCCCCCC1.raison === 'vu', 'Accueil : la vidéo regardée n\'y revient plus', c.CCCCCCCCCC1);
  // Clic sur une vidéo de l'accueil = chaîne regardée
  await page.evaluate(() => document.querySelector('[data-test="EEEEEEEEEE1"] a#thumbnail, [data-test="EEEEEEEEEE1"] a').addEventListener('click', (e) => e.preventDefault()));
  await page.click('[data-test="EEEEEEEEEE1"] h3 a');
  await pause(500);
  mem = await memoire(page);
  verifier(mem.chaines['nom:chaîne e'] && mem.chaines['nom:chaîne e'].vu === iso(0), 'Clic sur une vidéo : sa chaîne est notée « regardée »', mem.chaines['nom:chaîne e']);
  verifier(erreurs.length === 0, 'Aucune erreur (ni Trusted Types, ni JavaScript)', erreurs);
  await context.close();

  // ------------------------------------------------------------------
  console.log('\n6. Trusted Types bien actifs dans la page simulée (contrôle du test)');
  ({ context, page, erreurs } = await nouveauContexte(browser));
  await page.goto('https://www.youtube.com/');
  const tt = await page.evaluate(() => { try { document.body.insertAdjacentHTML('beforeend', '<i>x</i>'); return 'accepté'; } catch (e) { return 'refusé : ' + e.name; } });
  verifier(/refusé/.test(tt), 'innerHTML brut refusé par la page (le script n\'en utilise aucun)', tt);
  await context.close();

  await browser.close();
  console.log(`\n${total - echecs}/${total} vérifications réussies`);
  process.exit(echecs ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
