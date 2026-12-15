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
const FILER_I_BYGGET = ["/assets/ActivePlan-DbUr6SOG.js","/assets/AnalyseTab-m4GBU7P5.js","/assets/AnalyseUgeevaluering-CsTQXusk.js","/assets/Analysis-DcfeOgKm.js","/assets/AthleteMeetDay-C2CPe_xO.js","/assets/AthleteView-DxraWIKp.js","/assets/BeskederTab-BLZukBnr.js","/assets/BlokFremgang-DPxZ9jRG.js","/assets/CoachAtletUgeStatus2626-Cv8Hi-1V.js","/assets/CoachMonthlyExport-qFdnlS0L.js","/assets/CoachPainHistory-Bx5-qGT0.js","/assets/CoachQuickReplies-aGqpxuvF.js","/assets/CoachRestitution-BOGQ95x3.js","/assets/CoachSleep-DlvsaqMe.js","/assets/Dashboard-BxjrSIk1.js","/assets/EnkelCheckinPaamindelse-B-YKKEWg.js","/assets/EnkelFremgangTab-CUrUr5m_.js","/assets/EnkelHjemTab-C1jsU1JU.js","/assets/EnkelKost-CzTYwNyW.js","/assets/EnkelUge-BZPg4EXR.js","/assets/Entropi2Kost-CFNEqJxT.js","/assets/FremgangTab-jQdRzRU_.js","/assets/HomeCheckinAabner-TCG52eWU.js","/assets/Indbakke2Tab-DJL8WS6S.js","/assets/Indbakke2View-hi671zNp.js","/assets/IndbakkeView-CAIahrJj.js","/assets/KostTab-C3Zu4Rqp.js","/assets/LogTab-BtsgK9if.js","/assets/MobiliseringTab-ynUV2vxm.js","/assets/Mobility-CIwqAvg5.js","/assets/OversigtTab-DAkzNI_d.js","/assets/ProgramEnkel-BWVzQ0wS.js","/assets/ProgramTab-7NCOhAQb.js","/assets/ProgramTab-bvV8TYzh.js","/assets/RestitutionOverview-BGt2Gmzg.js","/assets/SleepOverview-GJMf36-6.js","/assets/StaevnedagTab-1GTrqTlv.js","/assets/UgeOverblik-DY7zDS1g.js","/assets/VolumenGraf-D4Nicomo.js","/assets/VolumenKort-CvZUn5eW.js","/assets/VolumenTab-bEZzCxvW.js","/assets/athleteMeetModel-BWnweXma.js","/assets/athleteMeetSend-BlJFXtdL.js","/assets/atletRo-BwPjEApR.css","/assets/atletVideoTrackerMount-DjAzNDCX.js","/assets/blokslutModel-S0CE1i7O.js","/assets/delt-atlet-Cg9KztOK.css","/assets/delt-atlet-ftkeGDyv.js","/assets/delt-coach-CdtGLc_B.js","/assets/delt-start-DSlQYcSg.js","/assets/entropi2-F_5A8apb.css","/assets/fremgangFokus-B-hlL0wE.js","/assets/frida55-CXrqz2RJ.js","/assets/frida55Extended-BshgCbUT.js","/assets/frida55ExtendedLoader-BexzNUtv.js","/assets/fridaLogFoods-qkzxwgHX.js","/assets/index-1JYwdc5K.css","/assets/index-D5Y8DzF3.js","/assets/invitationTekst-B0bIxnO7.js","/assets/klient-BHMhz9kL.js","/assets/kostMaalKobling-B3nfwyy_.js","/assets/nutrition-FP4UScfv.css","/assets/nutritionReport-BoXgDZdc.js","/assets/overview-M_DW4-t1.js","/assets/painRead-DBqnx1SY.js","/assets/pasKlaret4011-CDKq9uGn.js","/assets/print-Ce65Znfn.js","/assets/programBlokslut-DhJedVbm.js","/assets/react-BNmTiJ-I.js","/assets/reactMount-Ck173V5s.js","/assets/readLetterNutrition-BcdA6YXC.js","/assets/readWeeklyLetter-DxI_5Ip_.js","/assets/repRecords-CSzjPrNH.js","/assets/rolldown-runtime-hePW80VL.js","/assets/sessionView-B8_Sdrqi.js","/assets/videoCoachvideoOverlay-C9Rsm9SK.js","/assets/videoCompression2-BndjgxT1.js","/assets/videoOptag2Upload-lHulLPzH.js","/assets/videoTalesvarOverlay-CapchLmy.js"] // bygget 20261215T134509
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
  e.waitUntil(self.registration.showNotification(title, {
    body: pushText(data.body, 200),
    tag: pushText(data.tag, 60) || 'entropi',
    icon: '/icon.svg?v=8',
    data: { url: pushUrl(data.url) },
  }));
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
