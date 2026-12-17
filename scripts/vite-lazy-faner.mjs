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
        // Samtalen var ikke lazy (lazy gav coachen 14 ekstra filer). ORDRE 4393: den ses kun på fanen Samtale, så den hentes
        // 5 s efter load eller ved første tryk; vite.config.js samler dens moduler i én chunk (delt-samtale), som coachen henter statisk.
        "const ConversationEntry = lazyDel(() => import('./entropi2/conversation/ConversationEntry.mjs'), 'Samtale', { vedTryk: true })",
        "const Entropi2Mobility = lazyDel(() => import('./entropi2/mobility/Mobility.mjs'), 'Mobilitet')",
        "const Entropi2Analysis = lazyDel(() => import('./entropi2/analysis/Analysis.mjs'), 'Analyse')",
      ].join(String.fromCharCode(10)),
    },
    {
      // Kun coachens forhåndsvisning kalder mountKost; monteringen venter på chunken og kan nå at blive afmeldt.
      fra: "import { mountKost } from './entropi2/Entropi2Kost.mjs'",
      til: "const mountKost = (host, props, latest, weight) => { let stop = false, cleanup; import('./entropi2/Entropi2Kost.mjs').then(m => { if (!stop) cleanup = m.mountKost(host, props, latest, weight) }); return () => { stop = true; cleanup?.() } }",
    },
    // ORDRE 4393: den gamle Hjem-fane (HjemTab med DagensPasCard) vises ikke på Entropi 2-Hjem, men kun på de andre faner.
    // Den hentes 5 s efter load eller ved første tryk (lazyDel), ikke før atletens Hjem. RO2-vejen kalder HjemTab som
    // funktion; den får samme indpakning som Enkel-Hjem (factory, der kalder modulet og ordner træet).
    {
      fra: "import HjemTab from './athlete/HjemTab.jsx'",
      til: [
        "const hjemTabFactory = () => import('./athlete/HjemTab.jsx')",
        "const HjemTab = lazyDel(hjemTabFactory, 'Hjem', { vedTryk: true })",
        "const ro2HjemFactory = () => hjemTabFactory().then(module => ({ default: homeProps => homeRo2Order(module.default(homeProps), !homeProps.onHoliday) }))",
      ].join(String.fromCharCode(10)),
    },
    // ORDRE 4393: profilsiden (Mig) og den gamle træningsskærm vises ikke ved start; topbarens Mig-knap hentes fra sin egen lille fil.
    {
      fra: "import { ProfileMenu, ProfilePage } from './entropi2/profile/ProfilePage.mjs'",
      til: [
        "import { ProfileMenu } from './entropi2/profile/ProfileMenu.mjs'",
        "const ProfilePage = lazyDel(() => import('./entropi2/profile/ProfilePage.mjs').then(m => ({ default: m.ProfilePage })), 'Profil', { vedTryk: true })",
      ].join(String.fromCharCode(10)),
    },
    // ORDRE 4401: samtalens controller (createConversation) bruges kun af coachPreviewConversation, som kaldes af den
    // dovne Conversation. Den hentes sammen med Conversation og er sat, før Conversation tegnes første gang.
    {
      fra: "import { createConversation } from './entropi2/conversation/conversationController.mjs'",
      til: [
        "let createConversation = () => { throw Error('Samtalen er ikke hentet endnu.') }",
        "const samtaleControllerKlar = () => import('./entropi2/conversation/conversationController.mjs').then(m => { createConversation = m.createConversation })",
      ].join(String.fromCharCode(10)),
    },
    {
      fra: "import Conversation from './entropi2/conversation/Conversation.mjs'",
      til: "const Conversation = lazyDel(() => samtaleControllerKlar().then(() => import('./entropi2/conversation/Conversation.mjs')), 'Samtale', { vedTryk: true })",
    },
    { navn: 'TrainingFullscreen', sti: './athlete/TrainingFullscreen.mjs', label: 'Træning', vedTryk: true },
    {
      fra: '  return homeRo2Order(HjemTab(props), !props.onHoliday)',
      til: "  return createElement(LazyBoundary, { factory: ro2HjemFactory, label: 'Hjem', componentProps: props })",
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
        // ORDRE 4398: samtalen ses kun i atletens profil (Beskeder); den hentes ved første tryk eller 5 s efter load.
        "const ConversationEntry = lazyDel(() => import('./entropi2/conversation/ConversationEntry.mjs'), 'Samtale', { reserve: 'Indlæser…', vedTryk: true })",
        "import { useEntropi2ReadContext, entropi2CalendarRead, entropi2ReadGate } from './entropi2/coachReadContext.mjs'",
        "import { entropi2MessageSummary, entropi2VideoQueueError } from './entropi2/coachMessageSummary.mjs'",
        "import { useEntropi2CoachNutrition } from './entropi2/coachNutritionRead.mjs'",
        "import { useEntropi2KostVaegt } from './entropi2/kostVaegtLaesning.mjs'",
        "import { useEntropi2Dag } from './entropi2/dayClock.mjs'",
        "import { COACH_NOTE_SIGNAL_ENABLED } from './coachNoteSignal.js'",
        "const CoachKostMaal = lazyDel(() => import('./entropi2/kostMaalKobling.mjs'), 'Kost & mål', { reserve: 'Indlæser…', vedTryk: true })",
      ].join(String.fromCharCode(10)),
    },
    // ORDRE 4398 (Marc 17. dec.: "appen er nogle gange lang tid om at loade"): coachens forside (Entropi 2) viser kun
    // CoachScreen, menuen og overlays. Atletens profil (hoved og faner), kalender, bibliotek, den gamle forside, video-
    // gennemgangen, kostgeneratoren (KostTab) og programbyggerens dialoger hentes først ved første tryk eller 5 s efter load.
    { navn: 'ProfilHoved', sti: './dashboard/ProfilHoved.jsx', label: 'Profil', vedTryk: true },
    { navn: 'HubTab', sti: './dashboard/HubTab.jsx', label: 'Hjem', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'OpvarmningTab', sti: './dashboard/OpvarmningTab.jsx', label: 'Opvarmning', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'KostTab', sti: './dashboard/KostTab.jsx', label: 'Kost', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'StaevneTab', sti: './dashboard/StaevneTab.jsx', label: 'Stævne', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'NoterTab', sti: './dashboard/NoterTab.jsx', label: 'Noter', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'BeskederTab', sti: './dashboard/BeskederTab.jsx', label: 'Beskeder', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'CoachFourWeeks', sti: './dashboard/CoachFourWeeks.jsx', label: 'Fire uger', vedTryk: true },
    { navn: 'KalenderView', sti: './dashboard/KalenderView.jsx', label: 'Kalender', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'BibliotekView', sti: './dashboard/BibliotekView.jsx', label: 'Bibliotek', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'ProgramOverblik', sti: './dashboard/ProgramOverblikView.mjs', label: 'Programoverblik', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'ForsideView', sti: './dashboard/ForsideView.jsx', label: 'Forside', reserve: 'Indlæser…', vedTryk: true },
    { navn: 'VideoReviewModal', sti: './dashboard/VideoReviewModal.jsx', label: 'Video', vedTryk: true },
    { navn: 'StaevneResultatModal', sti: './dashboard/StaevneResultatModal.jsx', label: 'Stævneresultat', vedTryk: true },
    { navn: 'NyAtletModal', sti: './dashboard/NyAtletModal.jsx', label: 'Ny atlet', vedTryk: true },
    { navn: 'ExFormRow', sti: './dashboard/ExFormRow.jsx', label: 'Øvelse', vedTryk: true },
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
