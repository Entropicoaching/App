// ORDRE 2566r2/2595: gør atletens Kost, Analyse og Mobilitet til egne chunks (lazyDel.jsx), UDEN at ændre
// AthleteView.jsx. Filen har låste prøver, der læser kildeteksten og lukkede importlister; derfor sker omskrivningen
// først i bygget og i vite dev (aldrig i node-prøverne), og brugsstederne <Fane {...props} /> er uændrede.
// Passer en importlinje ikke længere (fx omdøbt eller flyttet), stopper bygget med en tydelig fejl i stedet for
// stille at give tungere kode.
const FANER = {
  // ORDRE 2566r2: atletens Kost, Analyse, Mobilitet og Samtale bag deres faner. AthleteView.jsx har låste prøver
  // (trainingFullscreen.test.js og coachOwnTraining.test.mjs), så filen er uændret; omskrivningen sker kun i bygget.
  'src/AthleteView.jsx': [
    { navn: 'ActivePlan', sti: './entropi2/kostplan/atlet/ActivePlan.mjs', label: 'Kostplan' },
    {
      fra: "import { entropi2Enabled, loadEntropi2Styles, HomeSession, Entropi2Kost, ConversationEntry, Entropi2Mobility, Entropi2Analysis, useEntropi2Dag, LOCAL_FOODS } from './entropi2/athleteEntry.mjs'",
      til: [
        "import { entropi2Enabled } from './entropi2/flag.mjs'",
        "import { loadEntropi2Styles } from './entropi2/styles.mjs'",
        "import HomeSession from './entropi2/home/HomeSession.mjs'",
        "import { useEntropi2Dag } from './entropi2/dayClock.mjs'",
        "import { LOCAL_FOODS } from './athlete/lokaleFoedevarer.js'",
        "const Entropi2Kost = lazyDel(() => import('./entropi2/Entropi2Kost.mjs'), 'Kost')",
        // Samtalen er ikke lazy: coachens Dashboard importerer den statisk, så den ligger allerede i en delt chunk. Lazy her gav coachen 14 ekstra filer og ca. 250 ms senere forside.
        "import ConversationEntry from './entropi2/conversation/ConversationEntry.mjs'",
        "const Entropi2Mobility = lazyDel(() => import('./entropi2/mobility/Mobility.mjs'), 'Mobilitet')",
        "const Entropi2Analysis = lazyDel(() => import('./entropi2/analysis/Analysis.mjs'), 'Analyse')",
      ].join(String.fromCharCode(10)),
    },
    {
      // Kun coachens forhåndsvisning kalder mountKost; monteringen venter på chunken og kan nå at blive afmeldt.
      fra: "import { mountKost } from './entropi2/Entropi2Kost.mjs'",
      til: "const mountKost = (host, props, latest, weight) => { let stop = false, cleanup; import('./entropi2/Entropi2Kost.mjs').then(m => { if (!stop) cleanup = m.mountKost(host, props, latest, weight) }); return () => { stop = true; cleanup?.() } }",
    },
  ],
  // ORDRE 2600: coachens tre tungeste faner (Oversigt, Log, Kost & mål) bag deres faner. Dashboard.jsx har låste
  // prøver, der læser kildeteksten, så filen er uændret; omskrivningen sker kun i bygget. Fanerne forhentes 5 s efter
  // load (lazyDel) og viser "Indlæser…", hvis de åbnes før. Vægtlæsningens hook kaldes ved hver visning og hentes
  // derfor fra sin egen lille fil (kostVaegtLaesning.mjs), ikke fra kostfanens modul.
  'src/Dashboard.jsx': [
    { navn: 'OversigtTab', sti: './dashboard/OversigtTab.jsx', label: 'Oversigt', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'LogTab', sti: './dashboard/LogTab.jsx', label: 'Log', reserve: 'Indlæser…', vedTryk: true },
    {
      fra: "import { entropi2Enabled, loadEntropi2Styles, CoachScreen, ConversationEntry, useEntropi2ReadContext, entropi2CalendarRead, entropi2ReadGate, entropi2MessageSummary, entropi2VideoQueueError, useEntropi2CoachNutrition, CoachKostMaal, useEntropi2KostVaegt, useEntropi2Dag, COACH_NOTE_SIGNAL_ENABLED } from './entropi2/coachEntry.mjs'",
      // Hver del hentes direkte (som coachEntry.mjs gør), så kostfanens modul ikke kommer med i coachens første chunk.
      til: [
        "import { entropi2Enabled } from './entropi2/flag.mjs'",
        "import { loadEntropi2Styles } from './entropi2/styles.mjs'",
        "import CoachScreen from './entropi2/coach/CoachScreen.mjs'",
        "import ConversationEntry from './entropi2/conversation/ConversationEntry.mjs'",
        "import { useEntropi2ReadContext, entropi2CalendarRead, entropi2ReadGate } from './entropi2/coachReadContext.mjs'",
        "import { entropi2MessageSummary, entropi2VideoQueueError } from './entropi2/coachMessageSummary.mjs'",
        "import { useEntropi2CoachNutrition } from './entropi2/coachNutritionRead.mjs'",
        "import { useEntropi2KostVaegt } from './entropi2/kostVaegtLaesning.mjs'",
        "import { useEntropi2Dag } from './entropi2/dayClock.mjs'",
        "import { COACH_NOTE_SIGNAL_ENABLED } from './coachNoteSignal.js'",
        "const CoachKostMaal = lazyDel(() => import('./entropi2/kostMaalKobling.mjs'), 'Kost & mål', { reserve: 'Indlæser…', vedTryk: true })",
      ].join(String.fromCharCode(10)),
    },
  ],
}

export function omskrivFaner(kode, liste, fil = 'fil') {
  let ud = kode
  for (const { navn, sti, label, forhent = true, reserve, vedTryk, fra, til } of liste) {
    const linje = fra ?? `import ${navn} from '${sti}'`
    const i = ud.indexOf(linje)
    const efter = ud.charCodeAt(i + linje.length)
    // Linjen skal stå alene (LF eller CRLF efter) og findes præcis én gang.
    if (i === -1 || ud.indexOf(linje, i + 1) !== -1 || (efter !== 10 && efter !== 13) || (i > 0 && ud.charCodeAt(i - 1) !== 10)) {
      throw new Error(`lazy-faner: importlinjen "${linje}" findes ikke præcis én gang i ${fil}. Ret scripts/vite-lazy-faner.mjs.`)
    }
    const valg = [forhent ? '' : 'forhent: false', reserve ? `reserve: ${JSON.stringify(reserve)}` : '', vedTryk ? 'vedTryk: true' : ''].filter(Boolean)
    const ny = til ?? `const ${navn} = lazyDel(() => import('${sti}'), ${JSON.stringify(label)}${valg.length ? `, { ${valg.join(', ')} }` : ''})`
    ud = ud.slice(0, i) + ny + ud.slice(i + linje.length)
  }
  return `import { lazyDel } from './lazyDel.jsx'\n${ud}`
}

// ORDRE 2595: vite.config.js' gennemgang af statiske importer (smaaDeltGrupper, ordre 2566r3) skal se samme kilde som
// bygget, ellers regnes de lazy faner som en del af skærmens første chunk. Andre filer returneres uændret.
export function laesKildeMedLazyFaner(fil, kode) {
  const norm = fil.split(String.fromCharCode(92)).join('/')
  const nøgle = Object.keys(FANER).find(k => norm.endsWith('/' + k))
  return nøgle ? omskrivFaner(kode, FANER[nøgle], nøgle) : kode
}

export function lazyFanerPlugin() {
  return {
    name: 'entropi-lazy-faner',
    enforce: 'pre',
    transform(kode, id) {
      const fil = id.split('?')[0].split(String.fromCharCode(92)).join('/')
      const nøgle = Object.keys(FANER).find(k => fil.endsWith('/' + k))
      if (!nøgle) return null
      return { code: omskrivFaner(kode, FANER[nøgle], nøgle), map: null }
    },
  }
}
