import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { varmTemaPlugin } from './src/tema/varmTema.mjs'
import { lazyFanerPlugin, laesKildeMedLazyFaner } from './scripts/vite-lazy-faner.mjs'
import { swFilerPlugin } from './scripts/vite-sw-filer.mjs'
import { writeFileSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

// Unik id pr. build. Bages ind i bundlen (__BUILD_ID__) og skrives til
// dist/version.json, så klientens versions-tjek kan opdage en ny deploy.
const buildId = new Date().toISOString().replace(/[^\dT]/g, '').slice(0, 15)

// ORDRE 233 · commit 1 — hovedbundtet (index.js) og skærmens egen chunk
// (Dashboard/AthleteView) hentes i dag i SERIE: chunken venter på at hoved-
// bundtets modulgraf er kørt, fordi den først opdages via App.jsx's lazy
// import(). Se docs/RAPPORT-231.md punkt 2. Med 201's rollehukommelse
// (src/roleCache.js) ved browseren allerede ved første byte hvilken rolle
// der sandsynligvis logger ind — dette plugin lægger et <link
// rel="modulepreload"> for netop den rolles chunk ind i index.html, FØR
// hovedbundtet kører, så de to hentes side om side i stedet for i kø.
//
// Chunk-filnavnene (med deres byggetids-hash) kendes først når Rollup har
// renderet chunks — derfor sker dette i transformIndexHtml med order:
// 'post' (ctx.bundle er kun sat her, under build, ikke under `vite dev`).
// Selve udvælgelseslogikken (guessRoleFromStorage/preloadHrefForRole)
// hentes fra src/roleCache.js og bages ind ORD FOR ORD (kun 'export '
// fjernet) — samme kode som roleCache.test.js enhedstester, ingen separat
// kopi der kan gå i utakt. Forkert gæt eller intet gæt: ingen fejl, ingen
// preload — adfærd som i dag (se roleCache.js's kommentarer for detaljen).
function roleGuessPreloadPlugin() {
  let supabaseEnv = { url: '', key: '' }
  return {
    name: 'entropi-role-guess-preload',
    apply: 'build',
    configResolved(config) {
      supabaseEnv = { url: config.env.VITE_SUPABASE_URL || '', key: config.env.VITE_SUPABASE_KEY || '' }
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html
        const chunks = Object.values(ctx.bundle).filter((c) => c.type === 'chunk')
        const dashboardChunk = chunks.find((c) => c.name === 'Dashboard')
        const athleteChunk = chunks.find((c) => c.name === 'AthleteView')
        // Uventet buildform (fx en fremtidig omdøbning af skærmene) — spring
        // forudindlæsningen over frem for at gætte forkert filnavn.
        if (!dashboardChunk || !athleteChunk) return html

        const chunkHrefs = {
          coach: `/${dashboardChunk.fileName}`,
          athlete: `/${athleteChunk.fileName}`,
        }
        // ORDRE 387: skærm-chunken har selv statiske imports (små delte chunks
        // som ugenoegle/videoCoachUpload). Uden preload opdages de først, når
        // hovedbundtet kører import(), altså én rundtur senere på langsomt net.
        // Samme rolle, samme gæt: læg dem side om side med skærm-chunken.
        // Hovedbundtet (entry) udelades, det hentes allerede.
        const entryFiles = new Set(chunks.filter((c) => c.isEntry).map((c) => c.fileName))
        // Transitivt (videoCoachUpload importerer selv exerciseNames).
        const depHrefs = (chunk) => {
          const seen = new Set()
          const walk = (c) => {
            for (const f of c.imports) {
              if (entryFiles.has(f) || seen.has(f)) continue
              seen.add(f)
              if (ctx.bundle[f]) walk(ctx.bundle[f])
            }
          }
          walk(chunk)
          return [...seen].map((f) => `/${f}`)
        }
        const chunkDeps = { coach: depHrefs(dashboardChunk), athlete: depHrefs(athleteChunk) }
        // ORDRE 4401: Entropi 2's tre CSS-filer (src/entropi2/styles.mjs, loadEntropi2Styles) hentes ellers først,
        // når skærmen kører (efter al JS), så forsiden står et øjeblik uden dem. rel=preload henter dem side om side
        // med JS uden at anvende dem; styles.mjs lægger stylesheet-linket som før og får filen fra forhåndshentningen.
        // Findes en af dem ikke i bygget, forhåndshentes ingen (adfærd som før).
        const tidligCssKilder = ['src/entropi2/nutrition/nutrition.css', 'src/entropi2/entropi2.css', 'src/entropi2/atletRo.css']
        const cssAssets = Object.values(ctx.bundle).filter((a) => a.type === 'asset' && a.fileName.endsWith('.css'))
        const tidligCss = tidligCssKilder.map((kilde) => cssAssets.find((a) => (a.originalFileNames || []).some((n) => n.split('\\').join('/').endsWith(kilde))))
        const cssListe = tidligCss.every(Boolean) ? tidligCss.map((a) => `/${a.fileName}`) : []
        const chunkCss = { coach: cssListe, athlete: cssListe }
        // Kommentar-linjerne strippes af to grunde: (1) det holder scriptet
        // det er, "lille" og hurtigt at parse FØR hovedbundtet, (2) de er
        // danske (æ/ø/å, multi-byte UTF-8) — dumpet råt ville skubbe
        // <meta charset> ud over HTML5's 1024-byte grænse for hvor tidligt
        // den skal findes, se nedenfor.
        const roleCacheSource = readFileSync(join(__dirname, 'src/roleCache.js'), 'utf-8')
          .replace(/^export /gm, '')
          .split('\n')
          .filter((line) => !/^\s*\/\//.test(line))
          .join('\n')

        // ORDRE 2566r3: tidlig start af de første datakald (src/tidligStart.js,
        // samme kilde ord for ord, uden import og kommentarer).
        const tidligSource = readFileSync(join(__dirname, 'src/tidligStart.js'), 'utf-8')
          .replace(/^import .*$/gm, '')
          .replace(/^export /gm, '')
          .split('\n')
          .filter((line) => !/^\s*\/\//.test(line))
          .join('\n')

        // Pakket i en IIFE, så roleCache.js's navne (roleCacheKey m.fl.) ikke
        // lækker til det globale scope — dette er et almindeligt, ikke-module
        // inline script, og skal derfor selv rydde op efter sig.
        const inlineScript =
          `(function(){\n${roleCacheSource}\n${tidligSource}\n` +
          `try {\n` +
          `  var __role = guessRoleFromStorage(window.localStorage);\n` +
          `  var __href = preloadHrefForRole(__role, ${JSON.stringify(chunkHrefs)});\n` +
          `  if (__href) {\n` +
          `    var __link = document.createElement('link');\n` +
          `    __link.rel = 'modulepreload';\n` +
          `    __link.href = __href;\n` +
          `    document.head.appendChild(__link);\n` +
          `    var __deps = ${JSON.stringify(chunkDeps)}[__role] || [];\n` +
          `    for (var __i = 0; __i < __deps.length; __i++) {\n` +
          `      var __d = document.createElement('link');\n` +
          `      __d.rel = 'modulepreload';\n` +
          `      __d.href = __deps[__i];\n` +
          `      document.head.appendChild(__d);\n` +
          `    }\n` +
          `    var __css = ${JSON.stringify(chunkCss)}[__role] || [];\n` +
          `    for (var __j = 0; __j < __css.length; __j++) {\n` +
          `      var __c = document.createElement('link');\n` +
          `      __c.rel = 'preload';\n` +
          `      __c.as = 'style';\n` +
          `      __c.crossOrigin = '';\n` +
          `      __c.href = __css[__j];\n` +
          `      document.head.appendChild(__c);\n` +
          `    }\n` +
          `  }\n` +
          `  startTidligeKald(window, window.fetch.bind(window), ${JSON.stringify(supabaseEnv.url)}, ${JSON.stringify(supabaseEnv.key)}, __role, Date.now());\n` +
          // ORDRE 4398: for coachen sendes rolleopslaget og mobilitetsvalgene også tidligt (src/tidligStart.js).
          `  startTidligeEkstraKald(window, window.fetch.bind(window), ${JSON.stringify(supabaseEnv.url)}, ${JSON.stringify(supabaseEnv.key)}, __role, Date.now());\n` +
          // ORDRE 4401: for atleten sendes rolleopslaget med det samme og program, mobilitetsvalg og kostpakke, så snart det tidlige atletkald har givet atlet-id'et.
          `  startTidligAtletKaede(window, window.fetch.bind(window), ${JSON.stringify(supabaseEnv.url)}, ${JSON.stringify(supabaseEnv.key)}, __role, Date.now());\n` +
          `} catch (e) { /* ingen forudindlæsning ved fejl, adfærd som i dag */ }\n` +
          `})();`

        // Indsat lige EFTER <meta charset>, ikke via injectTo 'head-prepend'
        // (som ville lægge scriptet FØR charset-deklarationen — se ovenfor)
        // og heller ikke i slutningen af <head> (for sent: skal ligge før
        // hovedbundtets <script type="module">, som Vite selv placerer i
        // <head>, for at forudindlæsningen reelt konkurrerer parallelt med
        // den, ikke bagefter).
        const charsetTag = '<meta charset="UTF-8" />'
        if (!html.includes(charsetTag)) return html
        const patchedHtml = html.replace(charsetTag, `${charsetTag}\n    <script>${inlineScript}</script>`)
        return patchedHtml
      },
    },
  }
}

// ORDRE 2566r3 — de små delte filer ved start. Dashboard og AthleteView deler
// ca. 60 små moduler (hver under få kB), som Rolldown lægger i hver sin lille
// fil; hver fil er en anmodning og et modul at afvikle under 4x CPU. Her
// findes (kun ud fra statiske importer, aldrig import()) de moduler, som begge
// skærme trækker ind, og de samles i én chunk; moduler kun den ene skærm
// bruger, men som også deles med en doven chunk, samles i én chunk pr. skærm.
// Faner, dialoger og andet der hentes ved et tryk (import()) røres ikke, så
// de kommer ikke med i første chunk. Fejler gennemgangen, bygger Vite som før.
function statiskeModuler(rod) {
  const set = new Set()
  const kandidater = (fra) => [fra, fra + '.js', fra + '.jsx', fra + '.mjs', join(fra, 'index.js'), join(fra, 'index.jsx')]
  const visit = (fil) => {
    if (set.has(fil)) return
    set.add(fil)
    if (!/\.(jsx?|mjs)$/.test(fil)) return
    const kilde = laesKildeMedLazyFaner(fil, readFileSync(fil, 'utf-8'))
    const re = /(?:^|[\n;])\s*(?:import|export)\s[^'"`;]*?from\s*['"](\.[^'"]+)['"]|(?:^|[\n;])\s*import\s*['"](\.[^'"]+)['"]/g
    let m
    while ((m = re.exec(kilde))) {
      const maal = resolve(dirname(fil), m[1] || m[2])
      const fundet = kandidater(maal).find((k) => existsSync(k) && statSync(k).isFile())
      if (fundet) visit(fundet)
    }
  }
  visit(rod)
  return set
}

function smaaDeltGrupper() {
  try {
    const norm = (p) => p.split('\\').join('/')
    const coach = new Set([...statiskeModuler(join(__dirname, 'src/Dashboard.jsx'))].map(norm))
    const atlet = new Set([...statiskeModuler(join(__dirname, 'src/AthleteView.jsx'))].map(norm))
    // ORDRE 3057: indgangens egne moduler (fx athleteOnboarding.js) går i delt-start; ellers trækker
    // rolldown dem ind i delt-coach, og atletens start henter hele coachens chunk.
    const start = new Set([...statiskeModuler(join(__dirname, 'src/main.jsx'))].map(norm))
    // ORDRE 4393: atletens Samtale er lazy (vite-lazy-faner.mjs); dens moduler samles i én chunk, som coachen henter statisk
    // og atleten først ved Samtale. Ellers lå de i delt-coach, og atletens Samtale hentede hele coachens chunk.
    const samtale = new Set([...statiskeModuler(join(__dirname, 'src/entropi2/conversation/ConversationEntry.mjs'))].map(norm))
    // ORDRE 4393: det samme for atletens andre dele, der nu hentes senere (gammel Hjem-fane, Mig, gammel træningsskærm):
    // deres moduler, som coachen også bruger, samles i delt-senere i stedet for delt-coach. Prioritet 2.5: før delt-coach, ellers
    // trækker delt-coach dem med som afhængigheder (rolldown tager afhængigheder med i gruppen).
    const senere = new Set(['src/athlete/HjemTab.jsx', 'src/entropi2/profile/ProfilePage.mjs', 'src/athlete/TrainingFullscreen.mjs']
      .flatMap((f) => [...statiskeModuler(join(__dirname, f))].map(norm)))
    // ORDRE 4398: coachens læsninger henter coachMobility.mjs med import() ved start. Efter at coachens Noter-fane er lazy,
    // bruger kun atletens start den statisk; uden dette lå den i delt-atlet, og coachens forside hentede hele delt-atlet.
    const mobilitet = new Set([...statiskeModuler(join(__dirname, 'src/athlete/coachMobility.mjs'))].map(norm))
    const skaerme = (id) => /\/src\/(Dashboard|AthleteView)\.jsx$/.test(id)
    const rent = (id) => norm(id).split('?')[0]
    return [
      // React og react-dom i egen chunk som før; ellers trækkes de ind i en skærmgruppe (og den anden skærm henter så den).
      { name: 'react', priority: 5, test: /node_modules\/(react|react-dom|scheduler)\// },
      // ORDRE 4398: coachMobility.mjs (atletens start statisk, coachens læsninger med import() ved start) bliver i delt-start, som før.
      { name: 'delt-start', minShareCount: 2, priority: 3, test: (id) => { const i = rent(id); return !skaerme(i) && (start.has(i) || (coach.has(i) && atlet.has(i)) || (mobilitet.has(i) && atlet.has(i))) } },
      { name: 'delt-senere', priority: 2.5, test: (id) => { const i = rent(id); return !skaerme(i) && !start.has(i) && !atlet.has(i) && !samtale.has(i) && coach.has(i) && senere.has(i) } },
      // ORDRE 4398: coachens samtale er nu også lazy (vite-lazy-faner.mjs). De få samtalemoduler, coachens forside selv bruger
      // (fx gemOgNaeste, ulaesteTal, coachSaveNext), ligger i en lille chunk for sig; ellers hentede coachens start hele delt-samtale
      // og gennem den delt-atlet. Prioritet 2.6: før delt-coach og delt-senere.
      { name: 'samtale-coach', priority: 2.6, test: (id) => { const i = rent(id); return !skaerme(i) && !start.has(i) && !atlet.has(i) && samtale.has(i) && coach.has(i) } },
      { name: 'delt-samtale', priority: 1, test: (id) => { const i = rent(id); return !skaerme(i) && !start.has(i) && !atlet.has(i) && samtale.has(i) } },
      { name: 'delt-coach', minShareCount: 2, priority: 2, test: (id) => { const i = rent(id); return !skaerme(i) && !start.has(i) && coach.has(i) && !atlet.has(i) && !samtale.has(i) && !senere.has(i) } },
      { name: 'delt-atlet', minShareCount: 2, priority: 2, test: (id) => { const i = rent(id); return !skaerme(i) && !start.has(i) && atlet.has(i) && !coach.has(i) } },
    ]
  } catch {
    return []
  }
}

export default defineConfig({
  plugins: [
    // Ordre 1541: lyst varmt tema; faste farver bliver til CSS-variabler ved bygning.
    varmTemaPlugin(),
    lazyFanerPlugin(),
    react(),
    roleGuessPreloadPlugin(),
    {
      name: 'entropi-build-version',
      apply: 'build',
      writeBundle(options) {
        const dir = options.dir || 'dist'
        writeFileSync(join(dir, 'version.json'), JSON.stringify({ buildId }))
      },
    },
    // ORDRE 4200: byggets filer skrives ind i dist/sw.js, så fanerne virker uden net.
    swFilerPlugin(buildId),
  ],
  define: {
    __BUILD_ID__: JSON.stringify(buildId),
    // Ordre 1598: appens live adresse staar i public/CNAME og bruges i coachens invitationstekst.
    __APP_ADRESSE__: JSON.stringify('https://' + readFileSync(join(__dirname, 'public', 'CNAME'), 'utf8').trim()),
  },
  base: '/',
  build: { rolldownOptions: { output: { codeSplitting: { groups: smaaDeltGrupper() } } } },
})
