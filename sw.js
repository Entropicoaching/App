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
const FILER_I_BYGGET = ["/assets/ActivePlan-OkJwmr-S.js","/assets/AnalyseTab-yIMsAE-s.js","/assets/AnalyseUgeevaluering-ZCEMwM33.js","/assets/Analysis-BB0nVivs.js","/assets/AthleteMeetDay-CTdoZzRa.js","/assets/AthleteView-C53jO3pd.js","/assets/BeskederTab-Dq6KC_Gp.js","/assets/BeskederTab-DsuHXfz9.js","/assets/BibliotekView-BVLZVLIL.js","/assets/BlokFremgang-C382A_5I.js","/assets/CoachAtletUgeStatus2626-CKzejZ3f.js","/assets/CoachFourWeeks-Cn9aa7en.js","/assets/CoachMonthlyExport-Bues6QA0.js","/assets/CoachPainHistory-HP1YuTAI.js","/assets/CoachPushKort-Da3KLzxD.js","/assets/CoachQuickReplies-TUxujmXj.js","/assets/CoachRestitution-D2CAuA86.js","/assets/CoachSleep-CdRYKmPA.js","/assets/CountdownRing-CBOc3_Fd.js","/assets/Dashboard-CB1GvD-S.js","/assets/EnkelCheckinPaamindelse-BWtLbD-B.js","/assets/EnkelFremgangTab-HtzN3bRa.js","/assets/EnkelHjemTab-QGuHt8n1.js","/assets/EnkelKost-UQyxR-Jq.js","/assets/EnkelUge-DMiFntnw.js","/assets/Entropi2Kost-DrsUMfB0.js","/assets/ExFormRow-WtHDsGlR.js","/assets/ForsideGrafer-Cg9KztOK.css","/assets/ForsideGrafer-HEL_CsMb.js","/assets/ForsideView-x_QOqND-.js","/assets/FremgangTab-CsjzRbzk.js","/assets/HjemTab-vRvtWC9Y.js","/assets/HomeCheckinAabner-Ce9C1iSa.js","/assets/HubTab-xRAGCfgK.js","/assets/Indbakke2Tab-COBf4VF5.js","/assets/Indbakke2View-2n8-i8Up.js","/assets/IndbakkeView-DaJ9B37r.js","/assets/KalenderView-guDZW8B2.js","/assets/KostTab-CJ7NyiHk.js","/assets/KostTab-CnPl2oyg.js","/assets/LogTab-C9i-XFOA.js","/assets/MobiliseringTab-CmVEUSE2.js","/assets/Mobility-fsk4IezW.js","/assets/NoterTab-oIU46c4Z.js","/assets/NyAtletModal-B31SRkBf.js","/assets/OpvarmningTab-CpaM2w4U.js","/assets/OversigtTab-CAjLprxs.js","/assets/ProfilHoved-CDKOU13H.js","/assets/ProfilePage-CBytX1SD.js","/assets/ProgramEnkel-DrEk3cDd.js","/assets/ProgramOverblikView-BTFjtH3n.js","/assets/ProgramTab-CcK9OPjy.js","/assets/ProgramTab-R-M8SGxd.js","/assets/RapportVisning-DI8o3d8j.js","/assets/RestDays-DGhJaeO8.js","/assets/RestitutionOverview-hjbg13S1.js","/assets/SleepOverview-CKAEKUs5.js","/assets/StaevneResultatModal-HxnljHut.js","/assets/StaevneTab-CMT16LqR.js","/assets/StaevnedagTab-CWuvKajC.js","/assets/TrainingFullscreen-gXLTkHRw.js","/assets/UgeOpskrifter-BjEd-HH7.js","/assets/UgeOverblik-CI2ZkoGt.js","/assets/VideoReviewModal-BkXood7f.js","/assets/VolumenGraf-BEd7FdkZ.js","/assets/VolumenKort-BYDyVYhM.js","/assets/VolumenTab-9r-8n-42.js","/assets/athleteMeetModel-D2SQ5law.js","/assets/athleteMeetSend-DQXZrI91.js","/assets/atletRo-BwPjEApR.css","/assets/atletVideoTrackerMount-vdBoNG4I.js","/assets/blokslutModel-BCfjskRa.js","/assets/coachAccessibility-ceFAqIhy.js","/assets/delt-atlet-EN4Ajg8F.js","/assets/delt-coach-KXRola-g.js","/assets/delt-samtale-Ctim2KnM.js","/assets/delt-senere-B5-SeC8X.js","/assets/delt-start-CimG5ZEN.js","/assets/dist-BJCHVKZN.js","/assets/entropi2-F_5A8apb.css","/assets/forslag-BwVhecHS.js","/assets/fremgangFokus-CZyW0IMx.js","/assets/frida55-BZ6A8Qaf.js","/assets/frida55Extended-BZ0kPNTk.js","/assets/frida55ExtendedLoader-DunQZvP5.js","/assets/fridaLogFoods-Cv1Yn6ml.js","/assets/hubSektioner-lOw1E0Jy.js","/assets/index-1JYwdc5K.css","/assets/index-BSB9BgaF.js","/assets/invitationTekst-C4ForuG1.js","/assets/klient-BHMhz9kL.js","/assets/kostMaalKobling-orfEkdnA.js","/assets/meetModel-Bz_ojK2t.js","/assets/mobilityBeforeSession-DfR8nU_4.js","/assets/mobilityLibrary-B-bTgmqY.js","/assets/module-Cyzra6eq.js","/assets/nutrition-FP4UScfv.css","/assets/nutritionReport-DstyY4_I.js","/assets/opskriftUge-CqJrr1T1.js","/assets/overview-yrjs1wGq.js","/assets/painRead-uiXp4Fa-.js","/assets/pasKlaret4011-DKk1hFji.js","/assets/planAdapter-BuRvPsn3.js","/assets/print-BtTWW_rz.js","/assets/priser-CEgqQiBA.js","/assets/prognoseModel-dedR40o-.js","/assets/programBlockOverview-MHzqyHYe.js","/assets/programBlokslut-DpsrOWdI.js","/assets/react-BNmTiJ-I.js","/assets/reactMount-ZwqKkidA.js","/assets/readLetterNutrition-BiO1pGJB.js","/assets/readWeeklyLetter-DHYkIbt8.js","/assets/repRecords-CbpuzW3k.js","/assets/rolldown-runtime-hePW80VL.js","/assets/samtale-coach-C2bVB3ub.js","/assets/sessionView-ZIoGux8R.js","/assets/spistPrDag-Ct_WyJL1.js","/assets/sqlSnapshot-zr7M9Lu2.js","/assets/videoCoachBaselineProgress-BXPwOKmg.js","/assets/videoCoachvideoOverlay-CWULZnC0.js","/assets/videoCompression2-BndjgxT1.js","/assets/videoOptag2Upload-lHulLPzH.js","/assets/videoTalesvarOverlay-Dk7Ms-xV.js"] // bygget 20261218T191713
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
