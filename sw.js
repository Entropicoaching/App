// Entropi service worker.
//  1) "Del til VideoCoach" (Android share target) — modtager delt video via POST.
//  2) Navigationer = network-first med no-store, så en ny deploy faktisk når
//     klienten (fikser forældet app-shell/bundle-cache på iOS + hjemmeskærms-PWA).
//     Cachet HTML bruges kun som offline-fallback.
//  3) ORDRE 397 (docs/OFFLINE-PAS.md): hashede JS/CSS-assets (/assets/*) er
//     cache-first. Et hashet filnavn ændrer sig aldrig, så en gemt kopi er
//     altid rigtig; det er det der gør at appen kan åbne uden net (før kom
//     HTML'en, men bundtet kunne ikke hentes). Supabase-kald (andet domæne),
//     version.json og alt andet røres ikke.
//  4) U8 (ordre 78): push-notifikationer og klik på dem, nederst i filen.
//  5) ORDRE 4200: alle byggets hashede filer gemmes ved install (også fanernes
//     chunks, der først hentes ved et tryk), så Program og Kost åbner uden net.
const APP_SHELL_CACHE = 'entropi-app-shell-v1';
const ASSET_CACHE = 'entropi-assets-v1';
// Nok til flere deploys' chunks; ældste smides ud først.
const ASSET_CACHE_MAX = 120;
// ORDRE 4200: byggets /assets/-filer. Bygget skriver listen ind her; i dev er den tom.
const FILER_I_BYGGET = ["/assets/ActivePlan-pqCFBsSe.js","/assets/AnalyseTab-CfP9IDGB.js","/assets/AnalyseUgeevaluering-C5vRyfoA.js","/assets/Analysis-3wtUoC6Z.js","/assets/AthleteMeetDay-CTdoZzRa.js","/assets/AthleteView-Deh6sXma.js","/assets/BeskederTab-C5mK48Rq.js","/assets/BeskederTab-CkTsOQ10.js","/assets/BibliotekView-toX0cr9R.js","/assets/BlokFremgang-WneddZQK.js","/assets/CoachAtletUgeStatus2626-CKzejZ3f.js","/assets/CoachFourWeeks-qF8i1cyP.js","/assets/CoachMonthlyExport-xugdAhN4.js","/assets/CoachPainHistory-BGLu5-DN.js","/assets/CoachPushKort-Dt2RmsuN.js","/assets/CoachQuickReplies-ofXtlAz_.js","/assets/CoachRestitution-BUJIErOb.js","/assets/CoachSleep-eaalElbD.js","/assets/CountdownRing-CBOc3_Fd.js","/assets/Dashboard-DkyO45BQ.js","/assets/EnkelCheckinPaamindelse-CSQ57gH3.js","/assets/EnkelFremgangTab-BHsjq5Je.js","/assets/EnkelHjemTab-B1jTS0C6.js","/assets/EnkelKost-DBrbXqzV.js","/assets/EnkelUge-i8WTJF80.js","/assets/Entropi2Kost-_76IRAN5.js","/assets/ExFormRow-BjpjRFoB.js","/assets/ForsideGrafer-Cg9KztOK.css","/assets/ForsideGrafer-FmF8uOCo.js","/assets/ForsideView-CrpkkkdD.js","/assets/FremgangTab-DKhm25eE.js","/assets/HjemTab-B5HWkZc6.js","/assets/HomeCheckinAabner-D9971m8g.js","/assets/HubTab-B6QyVXSr.js","/assets/Indbakke2Tab-B1TnFe0Y.js","/assets/Indbakke2View-FMl8d0BS.js","/assets/IndbakkeView-RE6DuXEJ.js","/assets/KalenderView-DnNyTFdh.js","/assets/KostPraeferencer-CL2oJDRh.js","/assets/KostTab-B3y4TlBC.js","/assets/KostTab-Dx9CPUnw.js","/assets/LogTab-tZLGZuNj.js","/assets/MobiliseringTab-1QMgkkVQ.js","/assets/Mobility-D3kk0loR.js","/assets/NoterTab-BK2KO-7y.js","/assets/NyAtletModal-DNh6OvTS.js","/assets/OpvarmningTab-BxqSfYUD.js","/assets/OversigtTab-JeHAwiX-.js","/assets/ProfilHoved-Bccbwk_w.js","/assets/ProfilePage-BveP4TyU.js","/assets/ProgramEnkel-IolxCDy7.js","/assets/ProgramOverblikView-IN35sex_.js","/assets/ProgramTab-C6KVEClb.js","/assets/ProgramTab-nHti3w0J.js","/assets/RapportVisning-DRL6ZAPG.js","/assets/RestDays-oa3yOG5l.js","/assets/RestitutionOverview-BPkLvJVS.js","/assets/SleepOverview-Da7RVu9G.js","/assets/StaevneResultatModal-B22OMXkJ.js","/assets/StaevneTab-CK2BNRw1.js","/assets/StaevnedagTab-C_Sda7Ko.js","/assets/TrainingFullscreen-DnMEw6YO.js","/assets/UgeOpskrifter-Cq90PH-K.js","/assets/UgeOverblik-C2KF4E-d.js","/assets/VideoReviewModal-Cyu3tzSm.js","/assets/VolumenGraf-CY205V-0.js","/assets/VolumenKort-D4VIlTQH.js","/assets/VolumenTab-czStjYka.js","/assets/athleteMeetModel-D2SQ5law.js","/assets/athleteMeetSend-D6_LBWE-.js","/assets/atletRo-BwPjEApR.css","/assets/atletVideoTrackerMount-Dxjsrnhi.js","/assets/blokslutModel-CzYpSMQS.js","/assets/claudeValg4444-BNDNaQUr.js","/assets/coachAccessibility-ceFAqIhy.js","/assets/delt-atlet-DhT0FwGD.js","/assets/delt-coach-DLS3566k.js","/assets/delt-samtale-Dyqt3iw5.js","/assets/delt-senere-B5-SeC8X.js","/assets/delt-start-DZxzEg3_.js","/assets/dist-BJCHVKZN.js","/assets/entropi2-F_5A8apb.css","/assets/forslag-ocwQmeGq.js","/assets/fremgangFokus-DVctFW8O.js","/assets/frida55-DTby3SGf.js","/assets/frida55Extended-CRY20RYg.js","/assets/frida55ExtendedLoader-rKa7O-DG.js","/assets/fridaLogFoods-LyV3LN6H.js","/assets/hubSektioner-lOw1E0Jy.js","/assets/index-1JYwdc5K.css","/assets/index-BNgwRisi.js","/assets/ingredients-CLAhxrYC.js","/assets/invitationTekst-BfeMpMa6.js","/assets/klient-BHMhz9kL.js","/assets/kostMaalKobling-DJwfwu8o.js","/assets/meetModel-Bz_ojK2t.js","/assets/mobilityBeforeSession-DQkfNwlT.js","/assets/mobilityLibrary-B-bTgmqY.js","/assets/module-DIPTneK_.js","/assets/nutrition-FP4UScfv.css","/assets/nutritionReport-Dfr5LMmd.js","/assets/opskriftUge-D3guS_FJ.js","/assets/opskrifter-Dnq-g4gm.js","/assets/overview-D4YTTeeF.js","/assets/painRead-KaE-sJuN.js","/assets/pasKlaret4011-Dcmv5gOV.js","/assets/planAdapter-DlEmYcfC.js","/assets/portioner-CCsaQIM9.js","/assets/print-BA8SBy7D.js","/assets/priser-BAEjRy0v.js","/assets/prognoseModel-BDj0Xg50.js","/assets/programBlockOverview-Dio1OprY.js","/assets/programBlokslut-CAeOVGCW.js","/assets/react-BNmTiJ-I.js","/assets/reactMount-CR8gVHbQ.js","/assets/readLetterNutrition-jlcL9gXg.js","/assets/readWeeklyLetter-CI5rkac6.js","/assets/repRecords-Bbe4RG4j.js","/assets/rolldown-runtime-hePW80VL.js","/assets/samtale-coach-TaYDZ8qF.js","/assets/sessionView-C0sS-KdU.js","/assets/spistPrDag-j96-kow7.js","/assets/sqlSnapshot-Bl-JU6mS.js","/assets/ugeOverblikModel-Cn4TVIyG.js","/assets/variation4425-D5bsbCAQ.js","/assets/videoCoachBaselineProgress-DvYcxNqN.js","/assets/videoCoachvideoOverlay-C_-CG-Tz.js","/assets/videoCompression2-BndjgxT1.js","/assets/videoOptag2Upload-lHulLPzH.js","/assets/videoTalesvarOverlay-DYzh2fjW.js"] // bygget 20261219T185043
const I_BYGGET = new Set(FILER_I_BYGGET);

// Kost uden net (ordre 3961): forsiden gemmes allerede ved install, så også det
// første besøg kan genindlæses uden net. En fejlet hentning vælter ikke install.
async function precacheShell() {
  try {
    const cache = await caches.open(APP_SHELL_CACHE);
    await cache.add(new Request('/', { cache: 'reload' }));
    // Siden hentede sine hashede filer før denne service worker styrede den, så de
    // er ikke i asset-cachen endnu. Gem dem, som forsiden peger på (fejl ignoreres).
    const html = await (await cache.match('/')).text();
    const urls = [...new Set([...html.matchAll(/["'(](\/assets\/[^"'()\s]+)/g)].map(m => m[1]))];
    const assets = await caches.open(ASSET_CACHE);
    await Promise.all(urls.map(u => assets.add(u).catch(() => {})));
  } catch { /* uden net ved install: næste navigation gemmer forsiden */ }
  await precacheBuild();
}

// ORDRE 4200: resten af byggets filer (fanernes chunks). Filer, der allerede ligger
// i cachen fra en tidligere udgave, hentes ikke igen (samme navn = samme indhold).
async function precacheBuild() {
  if (!FILER_I_BYGGET.length) return;
  try {
    const assets = await caches.open(ASSET_CACHE);
    await Promise.all(FILER_I_BYGGET.map(async u => {
      try { if (!(await assets.match(u))) await assets.add(u); } catch { /* en fejlet fil vælter ikke install */ }
    }));
  } catch { /* uden cache: fanerne hentes fra nettet som før */ }
}

// ORDRE 4200: en ny udgave rydder den gamle udgaves filer, så cachen ikke vokser og
// intet gammelt hænger fast. Uden liste (dev) røres intet.
async function dropOldAssets() {
  if (!FILER_I_BYGGET.length) return;
  try {
    const assets = await caches.open(ASSET_CACHE);
    for (const req of await assets.keys()) {
      if (!I_BYGGET.has(new URL(req.url).pathname)) await assets.delete(req);
    }
  } catch { /* oprydning må ikke vælte aktiveringen */ }
}

self.addEventListener('install', e => {
  e.waitUntil(precacheShell());
  self.skipWaiting();
});
self.addEventListener('activate', e => e.waitUntil(dropOldAssets().then(() => self.clients.claim())));

async function trimAssetCache(cache) {
  // Byggets egne filer smides aldrig ud her (ORDRE 4200); kun andre, ældste først.
  const keys = (await cache.keys()).filter(k => !I_BYGGET.has(new URL(k.url).pathname));
  const over = keys.length + I_BYGGET.size - ASSET_CACHE_MAX;
  for (let i = 0; i < Math.min(over, keys.length); i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', e => {
  const { request } = e;
  const url = new URL(request.url);

  // Android share target — uændret adfærd.
  if (request.method === 'POST' && url.pathname === '/share-video') {
    e.respondWith((async () => {
      try {
        const form = await request.formData();
        const file = form.get('video');
        if (file) {
          const cache = await caches.open('shared-video');
          await cache.put('/shared-video-file', new Response(file, {
            headers: {
              'Content-Type': file.type || 'video/mp4',
              'X-File-Name': encodeURIComponent(file.name || 'video.mp4'),
            },
          }));
        }
      } catch { /* modtagelse fejlede -> VideoCoach viser besked */ }
      return Response.redirect('/videocoach.html?shared=1', 303);
    })());
    return;
  }

  // Navigationer (app-shell + videocoach.html): hent altid friskt fra nettet,
  // uden om HTTP-cachen, så en ny app-version indlæses. Falder tilbage til den
  // sidst gemte kopi hvis der ikke er netværk.
  if (request.method === 'GET' && request.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const fresh = await fetch(request, { cache: 'no-store' });
        try {
          const cache = await caches.open(APP_SHELL_CACHE);
          await cache.put(request, fresh.clone());
        } catch { /* cache-put må ikke vælte svaret */ }
        return fresh;
      } catch (err) {
        const cached = await caches.match(request);
        if (cached) return cached;
        // ORDRE 397: appen er én side; uden net er den cachede forside bedre
        // end browserens fejlside (fx åbnet med ?parametre eller en anden sti).
        if (url.origin === self.location.origin && !url.pathname.endsWith('.html')) {
          const shell = await caches.match('/', { ignoreSearch: true });
          if (shell) return shell;
        }
        throw err;
      }
    })());
    return;
  }

  // ORDRE 397: hashede assets, cache-first (se 3 øverst).
  if (request.method === 'GET' && url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    e.respondWith((async () => {
      const cache = await caches.open(ASSET_CACHE);
      const cached = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
      if (cached) return cached;
      const fresh = await fetch(request);
      if (fresh.ok && fresh.type === 'basic') {
        e.waitUntil(cache.put(request, fresh.clone()).then(() => trimAssetCache(cache)).catch(() => {}));
      }
      return fresh;
    })());
    return;
  }

  // Alt andet: rør det ikke (normal netværksadfærd).
});

// U8 (ordre 78): push fra edge-funktionen u8-push. Kommer kun, når atleten selv har slået
// påmindelser til (push-kortet bag DEFAULT_U8_PUSH); ellers fyrer disse aldrig.
// Beskeden er {title, body, url, tag}. Klik åbner den rigtige side i appen.
const pushText = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
// Kun egne sider: en sti der starter med én skråstreg. Alt andet åbner forsiden.
const pushUrl = value => typeof value === 'string' && /^\/(?![/\\])[^\s]*$/.test(value) ? value : '/';

self.addEventListener('push', e => {
  let data;
  try { data = e.data ? e.data.json() : {}; } catch { data = {}; }
  if (!data || typeof data !== 'object') data = {};
  const title = pushText(data.title, 80) || 'Entropi';
  const shown = self.registration.showNotification(title, {
    body: pushText(data.body, 200),
    tag: pushText(data.tag, 60) || 'entropi',
    icon: '/icon.svg?v=8',
    data: { url: pushUrl(data.url) },
  });
  // Ordre 4190: coachens samlede push bærer et tal (badge) til appens ikon. Uden Badging API eller tal: intet.
  const badge = Number.isInteger(data.badge) && data.badge >= 0 && data.badge <= 999 ? data.badge : null;
  const nav = self.navigator;
  const kanBadge = badge !== null && nav && typeof nav.setAppBadge === 'function' && typeof nav.clearAppBadge === 'function';
  const badged = !kanBadge ? Promise.resolve()
    : new Promise(resolve => resolve(badge > 0 ? nav.setAppBadge(badge) : nav.clearAppBadge())).catch(() => {});
  e.waitUntil(Promise.all([shown, badged]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = pushUrl(e.notification.data && e.notification.data.url);
  e.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Et åbent appvindue genbruges; VideoCoach-siden forlades aldrig midt i en upload.
    const own = windows.find(c => {
      try { const u = new URL(c.url); return u.origin === self.location.origin && !u.pathname.endsWith('.html'); }
      catch { return false; }
    });
    if (own) {
      try {
        const focused = await own.focus();
        if (await (focused || own).navigate(url)) return;
      } catch { /* åbn et nyt vindue nedenfor */ }
    }
    await self.clients.openWindow(url);
  })());
});
