import { readSharedInboxVideos, rensDeltVideo } from '../indbakke2.mjs'
import { noteFocusVideos, noteSharedVideos } from '../entropi2/home/ulaestBesked.mjs'
import { rpeOrigin } from '../rpeEvidence.mjs'
import { volumeWeeks, suggestionEvidence, repZone, prescribedRepZone } from '../dataEvidence.mjs'
import { dataEnoughEnabled, dataAllowed } from '../dataEnough.mjs'
import { openReadinessSurface } from './readinessShortcut.mjs'
import { markFirstVisitAfterGuide } from '../entropi2/onboarding/firstVisitState.mjs'
import { parseInputNumber, optionalInput } from '../inputValues.js'

// Laesningerne (atlet, program, saet-logs, historik, parathed, PR, staevne,
// volumen, fremgang, forloeb, opvarmning, delte videoer), parathed-gem,
// vaegtforslag, navigation (openSession/openReadiness) og onboarding-guidens
// handlere — flyttet uaendret ud af AthleteView.jsx (ordre 373) som en fabrik,
// samme moenster som kostHandlinger.js.
import { smerteNoter } from '../coachFremgang.js'
import { laesningStarter, bekraeftetEfter } from './bekraeftedeSaet.mjs'
import { smerteStopFor, historikSomLogs } from '../saetSmerte.js'
import { supabase as database, withRetry, queueWrite } from '../supabase.js'
import { mergeAthleteSetInputs } from '../athleteTrainingInputs.js'
import { danskFejl } from '../danskFejl.js'
import { guideGennemfoert, huskGuide } from './guideHuskLokalt.mjs'
import { guideKontekstFraAtlet, isLastOnboardingGuideStep } from '../athleteOnboardingGuide.js'
import { runGuardedRead } from '../athleteReadGuard.js'
import { meldLaesefejl, ryddLaesefejl } from '../entropi2/analysis/laesefejl.mjs'
import { bagPort } from './laesPort.mjs'
import { clearReadinessDraft } from '../readinessDraft.js'
import { erDublet } from '../genforsoegsId.mjs'
import { rpeVaegt } from '../entropi2/session/naesteSaetForslag.mjs'
import { loadRestPause } from '../restPause.js'
import { estimatedOneRepMax, erTungtSaet, erDeloadLog, erAntagetSaet, HOVEDLOEFT_FAMILIER } from '../exerciseProgress.js'
import { fremgangLogsQuery, fremgangLogsKronologisk, rekordRaekkerQuery, hentAlleSider } from '../fremgangLogs.js'
import { today } from '../athleteShared.js'
import { computeActiveWeekIdx, weekFullyLogged, parsePlannedRpe, logFrontendError } from './ugeHjaelp.js'
import { isUuid } from './videoCoachBro.js'
import { unikkeRekorder } from '../personalRecords.js'
import { loadOfflineSets, overlayQueuedSets, loadQueuedRatings, overlayQueuedRatings } from '../offlineSetQueue.js'
import { browserSaysOffline, seemsOffline } from '../offlineSession.js'
import { loadOfflineSnapshot, saveOfflineSnapshot, snapshotLogsForWeek } from './offlineSnapshot.js'
import { noterKostPakkeLaest } from './kostPakkeLive.mjs'
import { startHistorikDagsvagt } from './historikDagsskift.mjs'

// Ordre 3208: een vagt ad gangen; hvert programkald overtager den (fabrikken laves paa ny ved hver visning).
let stopHistorikDagsvagt = () => {}

// Ordre 2172: PostgREST svarer PGRST204 (Postgres 42703), når en kolonne ikke findes; her kun kolonnen hunger.
export const manglerSultKolonne = error => (error?.code === 'PGRST204' || error?.code === '42703') && /hunger/.test(String(error?.message ?? ''))

// ORDRE 397: svarer serveren ikke inden da (browseren siger online, men
// kælderens net er dødt), vises øjebliksbilledet. Under AthleteView's 10 s-
// grænse for "Kunne ikke indlæse", og langt over et normalt svar.
const SNAPSHOT_AFTER_MS = 8000

// Ordre 1600: claim_athlete_profile_v3 RAISER (P0001) med disse beskeder, når
// serveren har svaret, men mailen ikke kobler en atletrække. Alt andet (netfejl,
// andre koder, tomt svar) er en ægte fejl og viser stadig fejlbeskeden.
const CLAIM_UDEN_KOBLING = [
  'No unclaimed athlete profile matches this login',
  'Athlete profile match is ambiguous; coach linking required',
  'Matching athlete profile is already linked to another user',
]
export function claimUdenKobling(error) {
  return error?.code === 'P0001' && CLAIM_UDEN_KOBLING.includes(String(error.message || '').trim())
}

// Ordre 2034f (Marc 23. nov.: kost sælges som pakke med træning, "SKJULT for dem der ikke har").
// Atleten har pakken, når coachen har sendt en godkendt kostplan med start de sidste 42 dage
// eller senere. Resultatet lægges på atletrækken som `kostPakke` (kostValg.mjs skjuler Kost ved
// `false`). Læsefejl, ukendt klient eller manglende tabel giver intet felt, så Kost vises som før.
// Kun atletens egen visning kalder den; coachen ser altid alt.
export const KOST_PAKKE_DAGE = 42
export function kostPakkeFra(now = new Date()) {
  return new Date(now.getTime() - KOST_PAKKE_DAGE * 86400000).toISOString().slice(0, 10)
}
export async function laesKostPakke(client, athleteId, now = new Date()) {
  if (typeof athleteId !== 'string' || !athleteId) return undefined
  try {
    const { data, error } = await client.from('kostplan_v1_plans').select('id')
      .eq('athlete_id', athleteId).eq('status', 'godkendt').gte('valid_from', kostPakkeFra(now)).limit(1)
    if (error || !Array.isArray(data)) return undefined
    return data.length > 0
  } catch {
    return undefined
  }
}
// Feltet sættes på den hentede række i stedet for en kopi: AthleteView nøgler trænings-lease'en
// (createTrainingLifetime) på selve rækkens identitet, og rækken er frisk fra klienten her.
export async function medKostPakke(client, athlete, now) {
  // Ordre 3051: login-læsningen tæller med i grænsen for de levende læsninger (kostPakkeLive.mjs).
  noterKostPakkeLaest(athlete?.id)
  const kostPakke = await laesKostPakke(client, athlete?.id, now)
  if (kostPakke !== undefined && athlete != null && typeof athlete === 'object') athlete.kostPakke = kostPakke
  return athlete
}

// Ordre 3197: parathedsskrivninger i gang pr. atlet; fabrikken bygges hver render, så vagten ligger her.
const parathedSkrivninger = new Set()

const pastLogsVisning = new WeakMap()

export function lavLaesninger({
  indbakke2 = false,
  athlete, coachAthleteId, currentWeek, exerciseHistory, fetchAthleteMessages, fetchCustomFoods, fetchFrequentFoods, fetchHistoricalMealLogs,
  fetchLogs, fetchMealTemplates, fetchWeightLogs, guideStep, mountedRef, onReadError, readinessCardRef, readinessInput,
  role, session, sessionRefs, setAllWeeks, setAthlete, setCurrentWeek, setExerciseHistory, setExerciseLogs,
  setForloebLoading, setForloebLogs, setFremgangLoading, setFremgangLogs, setGuideOpen, setGuideStep, setHasMeetPlan, setLastLogByExerciseName,
  setLastReadiness, setLiftProgress, setLoadError, setLoading, setLogInputs, setMeetAttempts, setMeetPlanNotes, setMeetResults,
  setMeetType, setMereOpen, setReadinessOpen, setOnboardingDone, setOpenSharedVideoId, setPastLogs, setProgOpenSession, setProgramError, setPrs,
  setPrsError, setReadinessError, setReadinessHistory, setReadinessLog, setRestPause, setSavingReadiness, setSharedVideoAnalyses, setSharedVideoError,
  setSharedVideoLoading, setTab, setViewingWeekIdx, setVolumeLoading, setVolumeLogs, setVolumeError = () => {}, setWarmupTemplates, setWeeklyTonnage,
  setOfflineSnapshotAt, setUgensLogsHentet,
  setExerciseLogsStatus, exerciseLogsReadRef,
  guardWrite = client => client,
  guardSession = client => client,
  isSessionCurrent = () => true,
}) {
  const supabase = guardSession(database) ?? database
  const trainingDatabase = guardWrite(database)
  // ORDRE 397 (docs/OFFLINE-PAS.md): kun atletens egen visning, aldrig
  // coachens forhåndsvisning.
  const ownView = () => !coachAthleteId && !!session?.user?.id
  function rememberForOffline(patch) {
    if (ownView()) saveOfflineSnapshot(session.user.id, patch)
  }

  // Viser Dagens pas fra øjebliksbilledet, med køens ventende sæt ovenpå.
  // false = intet øjebliksbillede; så opfører appen sig som før.
  function showOfflineSnapshot() {
    if (!ownView()) return false
    const snap = loadOfflineSnapshot(session.user.id)
    if (!snap?.athlete?.id) return false
    const a = snap.athlete
    setOnboardingDone(guideGennemfoert(a, session?.user?.id))
    setAthlete(a)
    setRestPause(loadRestPause(a.id))
    if (snap.week) {
      const rows = snapshotLogsForWeek(snap)
      // ORDRE 456 (A3): vurderinger, der venter på net, står også efter en genåbning.
      const [week] = overlayQueuedRatings([snap.week], loadQueuedRatings(a.id))
      setAllWeeks([week])
      setViewingWeekIdx(0)
      setCurrentWeek(week)
      setExerciseLogs(overlayQueuedSets(rows, loadOfflineSets(a.id), a.id))
      setLogInputs(prev => mergeAthleteSetInputs(prev, rows))
    }
    // ORDRE 456 (A1): historikkens seneste sæt ("Sidste gang" og vægten, der
    // forudfyldes), så vægtfeltet ikke står tomt efter en genåbning uden net.
    if (snap.historik && typeof snap.historik === 'object') {
      setExerciseHistory(prev => (prev && Object.keys(prev).length ? prev : snap.historik))
    }
    setOfflineSnapshotAt(snap.savedAt || Date.now())
    setLoading(false)
    return true
  }

  async function fetchAthlete() {
    if (!coachAthleteId && role !== 'athlete') { setLoading(false); return }
    // ORDRE 397: uden net venter vi ikke på netværket (auth-refresh alene
    // prøver i ~25 s): øjebliksbilledet vises med det samme. Melder browseren
    // offline, stopper vi dér ('online'/'entropi:forbindelse' i AthleteView
    // henter det rigtige bagefter); er nettet bare dødt bag et "online", prøver
    // vi serveren i baggrunden, og et svar erstatter øjebliksbilledet.
    let usedSnapshot = seemsOffline() && showOfflineSnapshot()
    if (usedSnapshot && browserSaysOffline()) return
    const slowTimer = usedSnapshot ? null : setTimeout(() => { usedSnapshot = showOfflineSnapshot() }, SNAPSHOT_AFTER_MS)
    try {
      await fetchAthleteFromServer(() => usedSnapshot, () => { usedSnapshot = usedSnapshot || showOfflineSnapshot(); return usedSnapshot })
    } catch (error) {
      // Ordre 4103: vagten (guardTrainingClient) afviser kald, når sessionen er skiftet under et login (andet login i samme fane).
      // Den gamle visning er så udløbet, og den nye henter selv frisk; ellers vises den almindelige fejlskærm i stedet for en ufanget fejl.
      if (isSessionCurrent() === false) return
      logFrontendError('atleten kunne ikke hentes', error, coachAthleteId)
      setLoadError(true)
    } finally {
      if (slowTimer) clearTimeout(slowTimer)
    }
  }

  async function fetchAthleteFromServer(snapshotShown, fallBackToSnapshot) {
    let data
    let error
    if (coachAthleteId) {
      ({ data, error } = await withRetry(() =>
        supabase.from('athletes').select('*').eq('id', coachAthleteId).maybeSingle()
      ))
    } else {
      ({ data, error } = await withRetry(() =>
        supabase.from('athletes').select('*').eq('user_id', session.user.id).maybeSingle()
      ))
      if (isSessionCurrent() === false) return
      if (!error && !data) {
        const claim = await withRetry(() => supabase.rpc('claim_athlete_profile_v3'))
        if (claim.error || !isUuid(claim.data)) {
          // Ordre 1600: serveren svarede, men ingen atletrække passer til mailen.
          // Så vises IkkeKoblet med mailen i stedet for en generisk datafejl.
          if (claimUdenKobling(claim.error)) { setLoading(false); return }
          setLoadError(true)
          return
        }
        ({ data, error } = await withRetry(() =>
          supabase.from('athletes').select('*')
            .eq('user_id', session.user.id)
            .eq('id', claim.data)
            .maybeSingle()
        ))
        if (!error && !data) {
          setLoadError(true)
          return
        }
      }
    }
    if (isSessionCurrent() === false) return
    // Reel fejl: vis fejl/retry-skærmen i stedet for misvisende "ikke tilknyttet".
    // (Bliver i loading-tilstanden, som renderer loadError-grenen med "Prøv igen".)
    // ORDRE 397: medmindre et øjebliksbillede af Dagens pas kan vises.
    if (error) {
      if (snapshotShown() || fallBackToSnapshot()) return
      setLoadError(true)
      return
    }
    if (data) {
      // Ordre 3056: program og parathed startes samtidig med kostpakken, ikke efter den.
      // Svarene venter på porten, der åbnes, når atleten er sat, og aldrig, hvis sessionen skiftede imens.
      // Dagens kostlog bliver efter setAthlete: værtens effekt læser den også, og delKald deler kun kald i luften.
      let aabnPort
      const port = new Promise(resolve => { aabnPort = resolve })
      fetchProgram(data.id, port)
      fetchReadiness(data.id, port)
      try {
        // Ordre 3094: coachens mobilitetsvalg (ordre 2993) læses samtidig med kostpakken og programmet, ikke før dem.
        // Dynamisk import: importgrafen er uændret, og en fejl giver rækken uændret. Atleten sættes først med begge svar, så mobilitetskortet ikke blinker.
        const raekke = data
        const mobilitet = import('./coachMobility.mjs').then(module => module.withMobilityTable(supabase, raekke)).catch(() => raekke)
        // Ordre 2034f: kostpakken læses før første visning, så Kost-fanen ikke blinker.
        const kostPakke = coachAthleteId ? undefined : laesKostPakke(supabase, raekke.id)
        data = await mobilitet
        // Feltet sættes på den række, der sættes som atlet (se medKostPakke); mobilitetsrækken er en kopi.
        const pakke = await kostPakke
        if (isSessionCurrent() === false) return
        if (pakke !== undefined && data != null && typeof data === 'object') data.kostPakke = pakke
        setOfflineSnapshotAt(null)
        rememberForOffline({ athlete: data })
        if (!coachAthleteId) {
          // Ordre 3197 (F6): uden .then sendte PostgREST-kæden aldrig requesten, så coachens "sidst set" stod stille.
          // Kaldet venter ikke på svaret; en fejl går kun til frontend_errors, aldrig til atleten.
          supabase.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', session.user.id)
            .then(svar => { if (svar?.error) logFrontendError('last_seen blev ikke opdateret', svar.error, data.id) },
              fejl => logFrontendError('last_seen blev ikke opdateret', fejl, data.id))
          setOnboardingDone(guideGennemfoert(data, session?.user?.id))
        }
        setAthlete(data)
        aabnPort(true)
      } finally {
        // Retur eller fejl før setAthlete lukker porten; efter åbning gør kaldet intet.
        aabnPort(false)
      }
      // ORDRE 263 · commit 2: en igangværende pause overlever et lukket/
      // genåbnet vindue (persisteret i localStorage, se restPause.js) —
      // genindlæses her, ét kald, samme sted som resten af login-opstarten.
      setRestPause(loadRestPause(data.id))
      // Ordre 163 · del 4 (billig gevinst, ingen ny state-model): det der
      // faktisk vises først — "hjem" er standardfanen — hentes med det
      // samme. Resten (kost/beskeder/opvarmning/stævne, alt på faner
      // brugeren endnu ikke har åbnet) udskydes ét tick med setTimeout(0),
      // så disse kald ikke konkurrerer om de første forbindelser/båndbredde
      // med det der rent faktisk skal males på skærmen på en langsom profil.
      // Ordre 3056: program og parathed er allerede startet ovenfor.
      fetchLogs(data.id)
      setTimeout(() => {
        fetchCustomFoods(data.id)
        fetchMealTemplates(data.id)
        fetchHistoricalMealLogs(data.id)
        fetchFrequentFoods(data.id)
        fetchAthleteMessages(data.id)
        fetchWeightLogs(data.id)
        fetchPRs(data.id)
        fetchWarmupTemplates(data.id)
        fetchMeetPlan(data.id)
        fetchMeetResults(data.id)
      }, 0)
    }
    setLoading(false)
  }

  async function fetchSharedVideoAnalyses() {
    setSharedVideoLoading(true)
    setSharedVideoError(null)
    const { data, error } = indbakke2 ? await readSharedInboxVideos(supabase) : await supabase.rpc('get_my_shared_video_analyses_v3', {
      p_limit: 30,
      p_offset: 0,
    })
    if (error) {
      setSharedVideoError(danskFejl(error, 'Dine analyser kunne ikke hentes'))
      setSharedVideoLoading(false)
      return
    }
    // Ordre 2970: samme ordfilter og status fra kilden i begge grene (readSharedInboxVideos renser allerede).
    const fetched = Array.isArray(data) ? data.filter(item => item && item.id).map(rensDeltVideo) : []
    // Ordre 2804: ét kald henter 30; de seks nyeste vises og tælles som før, resten bruges kun til coachens fokus.
    const analyses = indbakke2 ? fetched : fetched.slice(0, 6)
    noteFocusVideos(athlete?.id, fetched)
    noteSharedVideos(athlete?.id, analyses)
    setSharedVideoAnalyses(analyses)
    setOpenSharedVideoId(analyses[0]?.id || null)
    setSharedVideoLoading(false)
  }

  // G3 (ordre 163 · del 3): "Personlige rekorder" var kaldet der fejlede ved
  // åbning. Det stoppede allerede ikke resten af siden (runGuardedRead), men
  // meldte fejlen med onReadError's app-brede røde toast for noget der kun
  // rører ét kort. Nu: fejlen markeres kun i selve "Dine rekorder"-kortet
  // (prsError, se render nedenfor), og der forsøges roligt igen i baggrunden
  // med stigende ventetid — uden at brugeren skal røre noget.
  async function fetchPRs(athleteId, attempt = 0) {
    const { data, ok } = await runGuardedRead(
      () => supabase
        .from('personal_records')
        .select('exercise_name, weight, reps, created_at')
        .eq('athlete_id', athleteId)
        .order('created_at', { ascending: false }),
      (error) => {
        logFrontendError('Personlige rekorder kunne ikke hentes', error, athleteId)
        if (mountedRef.current) setPrsError(true)
      },
    )
    if (!ok) {
      if (attempt < 3) {
        setTimeout(() => { if (mountedRef.current) fetchPRs(athleteId, attempt + 1) }, 1500 * (attempt + 1))
      }
      return
    }
    if (!mountedRef.current) return
    setPrsError(false)
    // ORDRE 456 (A5): dubletter fra før 456 vises kun én gang.
    setPrs(unikkeRekorder(data))
  }

  async function fetchMeetPlan(athleteId) {
    const { data, ok } = await runGuardedRead(
      () => supabase.from('meet_plans').select('*').eq('athlete_id', athleteId).maybeSingle(),
      onReadError('Stævneplanen', athleteId),
    )
    if (!ok) return
    setHasMeetPlan(!!data)
    if (data) {
      setMeetType(data.meet_type || 'sbd')
      setMeetPlanNotes(data.notes || '')
      setMeetAttempts({
        squat:    [{ w: data.squat1 ?? '', r: null }, { w: data.squat2 ?? '', r: null }, { w: data.squat3 ?? '', r: null }],
        bench:    [{ w: data.bench1 ?? '', r: null }, { w: data.bench2 ?? '', r: null }, { w: data.bench3 ?? '', r: null }],
        deadlift: [{ w: data.dead1  ?? '', r: null }, { w: data.dead2  ?? '', r: null }, { w: data.dead3  ?? '', r: null }],
      })
    }
  }

  // ORDRE 259 · commit 1: samme kilde (exercise_logs) som coachens
  // fetchAthleteLogs (Dashboard.jsx). ORDRE 259 · commit 2: udvidet fra
  // ~8 dage til ~5 uger — nok til VolumenTab.jsx's "seneste 4 uger"-trend
  // med en uges margin til ugegrænser, stadig uden coachens fulde
  // 2000-sæt-historik. Ingen rettelser (exercise_muscle_overrides) hentes
  // her — atleten har ikke læseadgang til dem, se docs/RAPPORT-259.md.
  async function fetchVolumeLogs(athleteId) {
    setVolumeLoading(true)
    setVolumeError(false)
    const since = new Date(Date.now() - 5 * 7 * 86400000).toISOString()
    try {
      const { data, ok } = await runGuardedRead(
        () => supabase
          .from('exercise_logs')
          .select('logged_at, skipped, exercises(name)')
          .eq('athlete_id', athleteId)
          .gte('logged_at', since)
          .order('logged_at', { ascending: false })
          .limit(2000),
        onReadError('Din volumen', athleteId),
      )
      setVolumeError(!ok)
      if (ok) setVolumeLogs(data || [])
    } catch (error) {
      setVolumeError(true)
      onReadError('Din volumen', athleteId)(error)
    } finally {
      setVolumeLoading(false)
    }
  }

  // ORDRE 284 · commit 1: al historik for Fremgang-fanen — ingen datogrænse
  // (til forskel fra fetchVolumeLogs's 5 uger), for fremgang på et løft skal
  // kunne ses over måneder, ikke kun de seneste uger. Kun gennemførte sæt
  // med en rigtig vægt (samme filtre som fetchExerciseHistory). ORDRE 293
  // (F2): hentes faldende og vendes, så en grænse aldrig koster de nyeste sæt
  // (se src/fremgangLogs.js).
  async function fetchFremgangLogs(athleteId) {
    setFremgangLoading(true)
    const { data, ok } = await runGuardedRead(
      // ORDRE 456 (A4): hele historikken (side for side), så Fremgangs
      // rekorder ikke regnes fra en afskåret historik.
      () => hentAlleSider((fra, til) => fremgangLogsQuery(supabase, athleteId, { fra, til })),
      onReadError('Fremgang', athleteId),
    )
    // Ordre 3627: fejlen og nyt forsøg når Udvikling uden om værten; meldes før loading slutter.
    if (ok) ryddLaesefejl('fremgang', athleteId)
    else meldLaesefejl('fremgang', athleteId, () => fetchFremgangLogs(athleteId))
    setFremgangLoading(false)
    if (!ok) return
    setFremgangLogs(fremgangLogsKronologisk(data))
  }

  // ORDRE 450: rækkerne til rekord-indekset (rekordIndeks.js), kun dem fra
  // `siden` og frem. Hentes i baggrunden, efter at Dagens pas er vist; en fejl
  // logges, men giver ingen rød linje (atleten har ikke bedt om noget, og
  // rekorderne venter bare til næste åbning). null = ikke hentet.
  async function fetchRekordRaekker(athleteId, siden) {
    const { data, ok } = await runGuardedRead(
      // ORDRE 456 (A4): alle sider; først da er indekset "bygget" og fejrer.
      () => hentAlleSider((fra, til) => rekordRaekkerQuery(supabase, athleteId, siden, { fra, til })),
      (error) => { if (!seemsOffline()) logFrontendError('Rekord-indekset kunne ikke hentes', error, athleteId) },
    )
    return ok ? (data || []) : null
  }

  // ORDRE 268 · commit 2: "hele forløbet" i UgensStatusKort — samme kilde
  // (exercise_logs) og samme grænse (2000, som coachens fetchAthleteLogs i
  // Dashboard.jsx) som resten af appen, ingen dato-afgrænsning (til forskel
  // fra fetchVolumeLogs's 5 uger) fordi "hele forløbet" pr. definition kan
  // strække sig længere tilbage end det. beregnForloebUger matcher kun på
  // logged_at, ikke exercise_id. ORDRE 276 · blok 2 genbruger SAMME logs til
  // "sidste uge ved siden af denne" (beregnUgeDage, som matcher på
  // exercise_id) — derfor er `exercise_id` med i select'en her, selvom
  // beregnForloebUger ikke selv bruger den.
  async function fetchForloebLogs(athleteId) {
    setForloebLoading(true)
    const { data, ok } = await runGuardedRead(
      () => supabase
        .from('exercise_logs')
        .select('exercise_id, weight, reps_completed, skipped, logged_at')
        .eq('athlete_id', athleteId)
        .order('logged_at', { ascending: true })
        .limit(2000),
      onReadError('Ugen som planlagt', athleteId),
    )
    setForloebLoading(false)
    if (!ok) return
    setForloebLogs(data || [])
  }

  async function fetchMeetResults(athleteId) {
    const { data, ok } = await runGuardedRead(
      () => supabase
        .from('meet_results')
        .select('*')
        .eq('athlete_id', athleteId)
        .order('meet_date', { ascending: false }),
      onReadError('Stævneresultater', athleteId),
    )
    // Ordre 3627: som fetchFremgangLogs; Stævner i Udvikling viser fejlen med nyt forsøg.
    if (!ok) return meldLaesefejl('staevner', athleteId, () => fetchMeetResults(athleteId))
    ryddLaesefejl('staevner', athleteId)
    setMeetResults(data || [])
  }

  async function fetchWarmupTemplates(athleteId) {
    const { data, ok } = await runGuardedRead(
      () => supabase
        .from('warmup_templates')
        .select('*')
        .eq('athlete_id', athleteId),
      onReadError('Opvarmningsskabeloner', athleteId),
    )
    if (!ok) return
    setWarmupTemplates(data || [])
  }

  // ORDRE 231 · commit 2: de tre opslag herunder er uafhængige af hinandens
  // DATA (samme tabel, tre forskellige datofiltre) men blev kørt i serie —
  // kaeden-tegn.mjs (commit 1) fandt 0-1ms gab mellem dem, en ren await-kæde,
  // ikke netværksstøj. Kørt samtidig via Promise.all i stedet; hver gren
  // beholder sin egen fejlmelding (onReadError) og opdaterer kun sin egen
  // state ved success, præcis som før.
  async function fetchReadiness(athleteId, port) {
    const [today_, prev_, hist_] = await Promise.all([
      runGuardedRead(
        bagPort(port, () => supabase
          .from('readiness_logs')
          .select('*')
          .eq('athlete_id', athleteId)
          .eq('logged_date', today())
          .maybeSingle()),
        onReadError('Dagens parathed', athleteId),
      ),
      runGuardedRead(
        bagPort(port, () => supabase
          .from('readiness_logs')
          .select('*')
          .eq('athlete_id', athleteId)
          .lt('logged_date', today())
          .order('logged_date', { ascending: false })
          .limit(1)
          .maybeSingle()),
        onReadError('Sidste parathed', athleteId),
      ),
      // ORDRE 100: op til 14 forudgående dage — grundlaget for "sat op mod
      // dit eget snit" og for den lille 14-dages-kurve. Ekskluderer i dag med
      // vilje, så dagens egen score ikke er med i det den sammenlignes mod.
      runGuardedRead(
        bagPort(port, () => supabase
          .from('readiness_logs')
          // ORDRE 267 · commit 2: sleep_hours/sore_zones tilføjet ud over de
          // to oprindelige kolonner — samme forespørgsel, kun flere felter —
          // så "hvad coachen ser"-kortet kan regne gns. søvn/hyppigste ømme
          // zone uden endnu et opslag (se summarizeReadinessForCoach).
          .select(dataEnoughEnabled() ? 'logged_date, readiness_score, sleep_hours, sore_zones, energy, motivation, stress, soreness_level' : 'logged_date, readiness_score, sleep_hours, sore_zones')
          .eq('athlete_id', athleteId)
          .lt('logged_date', today())
          .order('logged_date', { ascending: false })
          .limit(14)),
        onReadError('Parathedshistorik', athleteId),
      ),
    ])
    if (today_.ok) setReadinessLog(today_.data || null)
    if (prev_.ok) setLastReadiness(prev_.data || null)
    if (hist_.ok) setReadinessHistory(hist_.data || [])
  }

  function suggestNextWeight(exName, intensity, plannedReps) {
    const targetRpe = parsePlannedRpe(intensity)
    if (!targetRpe) return null
    // Ordre 1560 (V10 3A, V-SMERTE B): smerte i en saet-note standser forslaget paa de ramte loeft.
    const stop = smerteStopFor(smerteNoter(historikSomLogs(exerciseHistory)), exName)
    if (stop) return { stop: true, del: stop.del, dag: stop.dag }
    const hist = exerciseHistory[exName?.toLowerCase()] || []
    if (!dataAllowed('D11', { ...suggestionEvidence(hist, exName, targetRpe, plannedReps), today: today() })) return null
    if (!hist.length) return null
    const lastSession = hist[0]
    if (lastSession.date === today()) return null // currently logging this session
    const setsWithRpe = lastSession.sets.filter(s => s.rpe != null && s.weight > 0 && (!dataEnoughEnabled() || (s.rpe_source === 'athlete' && s.targetRpe === targetRpe && repZone(s.reps) === prescribedRepZone(plannedReps))))
    if (!setsWithRpe.length) return null
    const ref = setsWithRpe[setsWithRpe.length - 1]
    // Ordre 4209: samme regnemodel bruges til næste sæt i passet (naesteSaetForslag.mjs).
    const suggested = rpeVaegt(ref.weight, ref.rpe, targetRpe)
    if (suggested == null) return null
    return { weight: suggested, fromRpe: ref.rpe, baseWeight: ref.weight, ...(dataEnoughEnabled() ? { basisDates: [...new Set(suggestionEvidence(hist, exName, targetRpe, plannedReps).rows.filter(r => r.repZone === prescribedRepZone(plannedReps)).map(r => r.logged_at))] } : {}) }
  }

  function calcReadinessScore({ sleep, energy, motivation, stress, soreness }) {
    // Vægtet model: hvert element scores 0-100 og vægtes til samlet parathed.
    // Neutrale svar (3/5 + 7-9t søvn) → ~63; kun friske svar nærmer sig 100.
    const sub = [] // [delscore, vægt]
    const h = parseInputNumber(sleep) || 0
    if (h > 0) {
      let sleepScore
      if (h >= 7 && h <= 9) sleepScore = 100
      else if (h > 9 && h <= 10) sleepScore = 85
      else if (h >= 6 && h < 7) sleepScore = 80
      else if (h >= 5 && h < 6) sleepScore = 55
      else if (h > 10) sleepScore = 70
      else sleepScore = 30 // < 5t
      sub.push([sleepScore, 0.25])
    }
    const lin = v => ((v - 1) / 4) * 100 // 1→0, 3→50, 5→100 (højere = bedre)
    const inv = v => ((5 - v) / 4) * 100 // 1→100, 3→50, 5→0 (lavere = bedre)
    if (parseInputNumber(energy) >= 1 && parseInputNumber(energy) <= 5) sub.push([lin(parseInputNumber(energy)), 0.25])
    if (parseInputNumber(motivation) >= 1 && parseInputNumber(motivation) <= 5) sub.push([lin(parseInputNumber(motivation)), 0.15])
    if (parseInputNumber(stress) >= 1 && parseInputNumber(stress) <= 5) sub.push([inv(parseInputNumber(stress)), 0.15])
    if (parseInputNumber(soreness) >= 1 && parseInputNumber(soreness) <= 5) sub.push([inv(parseInputNumber(soreness)), 0.20])
    if (!sub.length) return null
    const totalW = sub.reduce((a, [, w]) => a + w, 0)
    const score = sub.reduce((a, [s, w]) => a + s * w, 0) / totalW
    return Math.max(0, Math.min(100, Math.round(score)))
  }

  async function saveReadiness() {
    if (!athlete) return
    // Ordre 2145 (Marc 24. nov.): kort Dagsform for en kostklient uden træning = søvn og energi; Hjem markerer det med kort.
    const kort = readinessInput.kort === true
    const missing = []
    if (!readinessInput.energy) missing.push('energi')
    if (!kort && !readinessInput.motivation) missing.push('motivation')
    if (!kort && !readinessInput.stress) missing.push('stress')
    if (!kort && !readinessInput.soreness) missing.push('ømhed')
    if (missing.length) { setReadinessError('Mangler: ' + missing.join(', ')); return }
    const sleep = parseInputNumber(readinessInput.sleep)
    if ((!optionalInput(readinessInput.sleep) && sleep === null) ||
        (kort ? ['energy'] : ['energy', 'motivation', 'stress', 'soreness']).some(k => {
          const n = parseInputNumber(readinessInput[k])
          return !Number.isInteger(n) || n < 1 || n > 5
        })) {
      setReadinessError(kort ? 'Skriv gyldig søvn og energi fra 1 til 5.' : 'Skriv gyldig søvn og hele svar fra 1 til 5.')
      return
    }
    // Ordre 2172: sult gemmes kun i den korte Dagsform og kun når den er valgt (valgfri, 1 til 5).
    const hunger = kort && !optionalInput(readinessInput.hunger) ? parseInputNumber(readinessInput.hunger) : null
    if (hunger !== null && !(Number.isInteger(hunger) && hunger >= 1 && hunger <= 5)) { setReadinessError('Vælg sult fra 1 til 5, eller lad den stå tom.'); return }
    // Ordre 3197 (F1, F28): Enter eller et andet tryk før gen-rendering gav to rækker samme dag, og en fejlet
    // læsning eller to enheder gjorde det samme. Vagten pr. atlet ligger uden for fabrikken, dagens række slås op
    // på serveren før gem og opdateres i stedet for en ny insert, og finally frigiver vagt og knap, også hvis kaldet kaster.
    if (parathedSkrivninger.has(athlete.id)) return
    parathedSkrivninger.add(athlete.id)
    setSavingReadiness(true)
    setReadinessError(null)
    try {
      const score = calcReadinessScore(kort ? { sleep: readinessInput.sleep, energy: readinessInput.energy } : readinessInput)
      const payload = {
        athlete_id: athlete.id,
        logged_date: today(),
        sleep_hours: sleep,
        energy: parseInputNumber(readinessInput.energy),
        motivation: kort ? null : parseInputNumber(readinessInput.motivation),
        stress: kort ? null : parseInputNumber(readinessInput.stress),
        soreness_level: kort ? null : parseInputNumber(readinessInput.soreness),
        sore_zones: !kort && readinessInput.soreZones?.length > 0 ? readinessInput.soreZones : null,
        readiness_score: score,
      }
      if (hunger !== null) payload.hunger = hunger
      const existing = await dagensParathedRaekke(athlete.id, payload.logged_date)
      // Ordre 3611 (3578 F2): rammer opdateringen ingen række (slettet imens, fx Fortryd på anden telefon), gemmes dagen som ny række.
      const skriv = async raekke => {
        if (!existing) return trainingDatabase.from('readiness_logs').insert(raekke)
        const svar = await trainingDatabase.from('readiness_logs').update(raekke).eq('id', existing.id).select('id')
        if (!svar.error && Array.isArray(svar.data) && svar.data.length === 0) return trainingDatabase.from('readiness_logs').insert(raekke)
        return svar
      }
      let sendt = payload
      let { error } = await skriv(sendt)
      // Før migrationen findes kolonnen hunger ikke. Så gemmes søvn og energi alligevel, og fejlen går til frontend_errors.
      // Dagens log her i appen beholder sulten, så Hjems bekræftelse matcher det, atleten valgte.
      if (error && 'hunger' in payload && manglerSultKolonne(error)) {
        logFrontendError('saveReadiness: kolonnen hunger mangler, gemt uden sult', error, athlete.id)
        sendt = { ...payload }
        delete sendt.hunger
        ;({ error } = await skriv(sendt))
      }
      if (error && erDublet(error)) {
        // Ordre 3380a (F1, readiness_logs_en_pr_dag i prod 8. dec.): en anden telefon eller et fejlet opslag gav insert
        // på en dag, der allerede har en række. Ordre 3578: atletens nye svar retter dagens række som ved et fundet
        // opslag; før blev de gamle tal vist som gemt og de nye smidt væk. Rettes ingen række, vises den almindelige fejl.
        const rettet = await trainingDatabase.from('readiness_logs').update(sendt)
          .eq('athlete_id', athlete.id).eq('logged_date', payload.logged_date).select('id')
        error = rettet?.error || (Array.isArray(rettet?.data) && rettet.data.length > 0 ? null : new Error('ingen række rettet efter 23505'))
      }
      if (error) {
        // Atleten skal ikke se en rå Supabase-fejlbesked — detaljen går til
        // frontend_errors, hvor den kan slås op, hvis mønsteret gentager sig.
        logFrontendError('saveReadiness fejlede', error, athlete.id)
        setReadinessError('Kunne ikke gemme parathed. Tjek din forbindelse og prøv igen.')
      } else {
        setReadinessLog({ ...payload })
        // G12: en gemt log gør udkastet forældet — ryd det, så en genåbning
        // ikke genindsætter data der allerede er logget.
        clearReadinessDraft(athlete.id, today())
      }
    } catch (fejl) {
      logFrontendError('saveReadiness kastede', fejl, athlete.id)
      setReadinessError('Kunne ikke gemme parathed. Tjek din forbindelse og prøv igen.')
    } finally {
      parathedSkrivninger.delete(athlete.id)
      setSavingReadiness(false)
    }
  }

  // Ordre 3197: dagens række på serveren; opslaget er kun en ekstra sikring, så fejl giver null og en almindelig insert.
  async function dagensParathedRaekke(athleteId, dato) {
    try {
      const { data, error } = await trainingDatabase.from('readiness_logs').select('id').eq('athlete_id', athleteId).eq('logged_date', dato).limit(1)
      if (error || !Array.isArray(data)) return null
      return data[0]?.id ? data[0] : null
    } catch {
      return null
    }
  }

  // Ordre 2380: Dagsform gemmes med det samme; Fortryd fjerner dagens række igen. Kun literal true betyder, at rækken er væk.
  async function undoReadiness() {
    if (!athlete) return false
    setSavingReadiness(true)
    setReadinessError(null)
    let error, count
    try {
      ({ error, count } = await trainingDatabase.from('readiness_logs').delete({ count: 'exact' })
        .eq('athlete_id', athlete.id).eq('logged_date', today()))
    } catch (e) { error = e } finally { setSavingReadiness(false) }
    if (error || count === 0) {
      logFrontendError('undoReadiness fejlede', error ?? new Error('ingen række fjernet'), athlete.id)
      setReadinessError('Kunne ikke fortryde dagsformen. Tjek din forbindelse og prøv igen.')
      return false
    }
    setReadinessLog(null)
    return true
  }

  // Ordre 2380: undo følger saveReadiness gennem værtens vagt (AthleteView er hash-låst); QuickLogs læser props.saveReadiness.undo.
  saveReadiness.undo = undoReadiness

  async function fetchProgram(athleteId, port) {
    const { data, ok } = await runGuardedRead(
      bagPort(port, () => supabase
        .from('weeks')
        .select('*, sessions(*, exercises(*))')
        .eq('athlete_id', athleteId)
        .order('week_number', { ascending: true })),
      onReadError('Dit program', athleteId),
    )
    // ORDRE 397: Dagens pas fra øjebliksbilledet hellere end et tomt kort.
    if (!ok && showOfflineSnapshot()) return
    if (!ok) { setProgramError(true); return }
    // Bekræftet svar (om end evt. tomt) — en tidligere fejlvisning er ikke
    // længere retvisende.
    setProgramError(false)
    if (!data || data.length === 0) return
    // ORDRE 456 (A3): vurderinger, der endnu ikke er sendt, lægges ovenpå.
    const weeks = overlayQueuedRatings(data.map(w => ({
      ...w,
      sessions: (w.sessions || [])
        .sort((a, b) => a.session_order - b.session_order)
        .map(s => ({ ...s, exercises: (s.exercises || []).sort((a, b) => a.exercise_order - b.exercise_order) }))
    })), coachAthleteId ? {} : loadQueuedRatings(athleteId))
    setAllWeeks(weeks)
    const dateIdx = computeActiveWeekIdx(weeks)
    // Lås næste uge op tidligt: er den dato-aktuelle uge fuldt logget, og findes
    // der en næste uge med indhold, så ryk den aktive uge frem — så atleten kan
    // se næste uges anbefalede vægte/opvarmning og logge i forvejen før mandag.
    // Sker KUN ved 100% færdiglogning; en glemt dag holder den aktuelle uge aktiv.
    let activeIdx = dateIdx
    const next = weeks[dateIdx + 1]
    const nextHasContent = (next?.sessions || []).some(s => (s.exercises || []).length > 0)
    if (nextHasContent) {
      const dateLogs = await fetchWeekLogs(athleteId, weeks[dateIdx])
      if (weekFullyLogged(weeks[dateIdx], dateLogs)) activeIdx = dateIdx + 1
    }
    setViewingWeekIdx(activeIdx)
    const activeWeek = weeks[activeIdx]
    setCurrentWeek(activeWeek)
    rememberForOffline({ week: activeWeek })
    // Ordre 3106: med port svarer ugerne straks efter setAthlete, før værtens exerciseLogsReadRef kender atleten;
    // uden ventetid afviser fetchExerciseLogs læsningen, og et klaret pas står som 0 af 3 efter genindlæsning.
    if (port && exerciseLogsReadRef) {
      for (let i = 0; i < 40 && mountedRef?.current !== false && exerciseLogsReadRef.current?.athleteId !== athleteId; i++) await new Promise(r => setTimeout(r, 25))
    }
    fetchExerciseLogs(athleteId, activeWeek, { program: true })
    fetchLastLogs(athleteId, activeWeek)
    fetchExerciseHistory(athleteId)
    fetchWeeklyTonnage(athleteId)
    stopHistorikDagsvagt()
    stopHistorikDagsvagt = startHistorikDagsvagt({
      aktiv: () => mountedRef?.current !== false,
      hent: () => {
        fetchLastLogs(athleteId, activeWeek)
        fetchExerciseHistory(athleteId)
        fetchWeeklyTonnage(athleteId)
        fetchPRs(athleteId)
      },
    })
  }

  // Ugentlig tonnage (sum af vægt × reps) + ugentligt bedste e1RM pr. hovedløft
  // til forsidens grafer. Grupperes på ugens mandag ud fra logged_at; ~12 ugers logs.
  async function fetchWeeklyTonnage(athleteId) {
    if (dataEnoughEnabled()) setWeeklyTonnage([])
    const since = new Date(Date.now() - 84 * 86400000).toISOString()
    const { data, ok } = await runGuardedRead(
      () => supabase
        .from('exercise_logs')
        .select(dataEnoughEnabled() ? 'weight, reps_completed, note, logged_at, exercises(name, session_id, sessions(weeks(block_name)))' : 'weight, reps_completed, note, logged_at, exercises(name, sessions(weeks(block_name)))')
        .eq('athlete_id', athleteId)
        .eq('skipped', false)
        .gt('weight', 0)
        .gte('logged_at', since)
        .order('logged_at', { ascending: true })
        .limit(4000),
      onReadError('Tonnage-grafen', athleteId),
    )
    if (!ok || !data) return
    // Kun stang-varianter tæller med i hovedløfts-e1RM — maskiner/håndvægte
    // (belt squat, hack squat, DB-pres ...) giver misvisende høje tal. Samme
    // familie-definition som ordre 284's øvelsesvælger (exerciseProgress.js),
    // så "Squat" her og i Fremgang-fanen aldrig kan komme til at betyde to
    // forskellige ting.
    const byWeek = {}
    const liftByWeek = HOVEDLOEFT_FAMILIER.map(() => ({}))
    for (const l of data) {
      const d = new Date(l.logged_at)
      d.setHours(12, 0, 0, 0)
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) // tilbage til mandag
      const key = d.toISOString().slice(0, 10)
      byWeek[key] = (byWeek[key] || 0) + (l.weight || 0) * (l.reps_completed || 0)
      const name = (l.exercises?.name || '').toLowerCase()
      const reps = l.reps_completed || 0
      // Ordre 1421: kun tunge saet i hovedloeft-kurven (samme regel som Fremgang).
      if (name && !erDeloadLog(l) && !erAntagetSaet(l) && erTungtSaet(name, reps)) {
        const e1rm = estimatedOneRepMax(l.weight, reps)
        HOVEDLOEFT_FAMILIER.forEach((lift, i) => {
          if (lift.match(name) && e1rm > (liftByWeek[i][key] || 0)) liftByWeek[i][key] = e1rm
        })
      }
    }
    const rows = Object.entries(byWeek)
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([weekStart, total]) => ({ weekStart, total: Math.round(total) }))
    setWeeklyTonnage(dataEnoughEnabled() ? volumeWeeks(data, today(), data.length < 4000).filter(w => w.start_date >= since.slice(0, 10)).slice(-10) : rows.slice(-10))
    setLiftProgress(HOVEDLOEFT_FAMILIER.map((lift, i) => ({
      label: lift.label,
      color: lift.color,
      points: Object.entries(liftByWeek[i])
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .map(([weekStart, val]) => ({ weekStart, val }))
        .slice(-10),
    })))
  }

  // Henter en uges logs (kun det nødvendige til færdig-tjek) og returnerer dem,
  // i modsætning til fetchExerciseLogs der sætter state.
  async function fetchWeekLogs(athleteId, week) {
    const exerciseIds = (week?.sessions || []).flatMap(s => (s.exercises || []).map(e => e.id))
    if (exerciseIds.length === 0) return []
    const { data, ok } = await runGuardedRead(
      () => supabase
        .from('exercise_logs')
        .select('exercise_id')
        .eq('athlete_id', athleteId)
        .in('exercise_id', exerciseIds),
      onReadError('Ugens log-status', athleteId),
    )
    if (!ok) return []
    return data || []
  }

  // Åbn/luk en session i programmet. Ved åbning scrolles dens header op i
  // toppen (efter accordion'en har foldet/foldet ud), så man altid lander ved
  // første øvelse — ikke midt/nederst i sessionen.
  function openSession(sessionId) {
    setProgOpenSession(sessionId)
    if (sessionId) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        sessionRefs.current[sessionId]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }))
    }
  }

  function openReadiness() {
    openReadinessSurface({
      setTab, setMereOpen, setReadinessOpen, readinessCardRef,
      requestFrame: requestAnimationFrame,
      matchMedia: query => window.matchMedia?.(query),
    })
  }

  // Gemmer serverside via RPC (queueWrite: overlever cold-start/midlertidige
  // netvaerksfejl uden at blokere UI'en) og opdaterer lokal tilstand med det
  // samme, saa guiden lukker uafhaengigt af skrivningens svar. Spring-over
  // kalder denne PRAECIS som "gennemfoert" gør, saa de to sætter samme tilstand.
  function completeOnboardingGuide() {
    // Ordre 2421: guiden er den ene rundvisning; Hjem-turen markeres set (se firstVisitState.mjs).
    markFirstVisitAfterGuide(athlete)
    if (ownView()) huskGuide(session.user.id)
    queueWrite(() => supabase.rpc('complete_athlete_onboarding_v1'))
    setOnboardingDone(true)
    setGuideOpen(false)
    setGuideStep(0)
  }

  function advanceOnboardingGuide() {
    if (isLastOnboardingGuideStep(guideStep)) {
      completeOnboardingGuide()
      // Ordre 2065: landingen er Hjem, når klienten har et pas at starte der, ellers Program.
      setTab(guideKontekstFraAtlet(athlete, currentWeek).landing || (currentWeek ? 'program' : 'hjem'))
      return
    }
    setGuideStep(i => i + 1)
  }

  // Det ene faste sted guiden kan genstartes fra: kontomenuen (se topbar).
  function restartOnboardingGuide() {
    setGuideStep(0)
    setGuideOpen(true)
  }

  async function fetchPastLogs(week, athleteId) {
    const exerciseIds = (week?.sessions || []).flatMap(s => (s.exercises || []).map(e => e.id))
    // Ordre 3507: kun den sidst valgte uge må skrive pastLogs. Tælleren hænger på React-setteren, fordi
    // fabrikken laves på ny ved hver gengivelse, mens setteren er den samme.
    const visning = typeof setPastLogs === 'function' ? (pastLogsVisning.get(setPastLogs) || 0) + 1 : null
    if (visning !== null) pastLogsVisning.set(setPastLogs, visning)
    if (exerciseIds.length === 0) { setPastLogs([]); return }
    const { data, ok } = await runGuardedRead(
      () => supabase
        .from('exercise_logs')
        .select('*')
        .eq('athlete_id', athleteId)
        .in('exercise_id', exerciseIds),
      onReadError('Tidligere logs', athleteId),
    )
    // Ordre 3507: et sent svar for en uge, atleten allerede har forladt, må ikke vises i den nye uge.
    if (!ok || (visning !== null && pastLogsVisning.get(setPastLogs) !== visning)) return
    setPastLogs(data || [])
  }

  async function fetchExerciseLogs(athleteId, week, { program = false } = {}) {
    // ORDRE 406 (O1 i docs/kritik-403): uden uge ved vi ikke, hvilke sæt der
    // hører til. Så lader vi listen stå i stedet for at tømme Dagens pas.
    if (!week) return exerciseLogsReadRef ? false : undefined
    const tracked = !!exerciseLogsReadRef
    if (tracked) {
      const scope = exerciseLogsReadRef.current
      if (mountedRef?.current === false || scope.enabled !== true || scope.athleteId !== athleteId ||
          (!program && scope.weekId !== week.id)) return false
      // fetchProgram just selected this week; React may not have rendered it yet.
      if (program) scope.weekId = week.id
    }
    const request = tracked ? ++exerciseLogsReadRef.current.request : null
    const current = () => !tracked || (mountedRef?.current !== false &&
      exerciseLogsReadRef.current.enabled === true && exerciseLogsReadRef.current.request === request &&
      exerciseLogsReadRef.current.athleteId === athleteId && exerciseLogsReadRef.current.weekId === week.id)
    const status = (loading, error) => setExerciseLogsStatus?.({ athleteId, weekId: week.id, loading, error })
    if (tracked) status(true, false)
    const exerciseIds = (week?.sessions || []).flatMap(s => (s.exercises || []).map(e => e.id))
    if (exerciseIds.length === 0) {
      if (!current()) return tracked ? false : undefined
      setExerciseLogs([])
      if (tracked) status(false, false)
      return tracked ? true : undefined
    }
    // Ordre 3222 (F19): sæt bekræftet efter dette ur beholder visningens række (bekraeftedeSaet.mjs).
    const startet = laesningStarter()
    try {
      const { data, ok } = await runGuardedRead(
        () => supabase
          .from('exercise_logs')
          .select('*')
          .eq('athlete_id', athleteId)
          .in('exercise_id', exerciseIds),
        error => { if (current()) onReadError('Sæt-loggen', athleteId)(error) },
      )
      if (!current()) return tracked ? false : undefined
      if (!ok) {
        if (tracked) status(false, true)
        return tracked ? false : undefined
      }
      const rows = data || []
      if (week?.id) rememberForOffline({ logs: rows, logsWeekId: week.id })
      // ORDRE 397: sæt der venter i den lokale kø er nyere end serverens rækker
      // (og findes måske slet ikke der endnu); de lægges ovenpå, så et sæt logget
      // uden net aldrig ser ulogget ud efter en genhentning.
      const nyere = bekraeftetEfter(athleteId, startet)
      const holdt = l => nyere.has(`${l.exercise_id}_${l.set_number}`)
      const merged = overlayQueuedSets(rows, loadOfflineSets(athleteId), athleteId).filter(r => !holdt(r))
      setExerciseLogs(prev => {
        // Behold endnu-ikke-bekræftede optimistiske rækker (baggrundsskrivning stadig
        // i kø), så et flueben ikke blinker væk mens en anden skrivning er undervejs.
        // Ordre 3222: det samme for sæt, serveren bekræftede, efter læsningen startede.
        const pending = prev.filter(l => holdt(l) || (l._optimistic &&
          !merged.some(r => r.exercise_id === l.exercise_id && r.set_number === l.set_number)))
        return [...merged, ...pending]
      })
      setLogInputs(prev => mergeAthleteSetInputs(prev, rows.filter(r => !holdt(r))))
      // ORDRE 450: nu er Dagens pas brugbart; først derefter hentes rekord-rækkerne.
      setUgensLogsHentet?.(week.id)
      if (tracked) status(false, false)
      return tracked ? true : undefined
    } catch (error) {
      if (!tracked) throw error
      if (current()) {
        status(false, true)
        onReadError('Sæt-loggen', athleteId)(error)
      }
      return false
    }
  }

  async function fetchLastLogs(athleteId, week) {
    const exerciseNames = [...new Set((week?.sessions || []).flatMap(s => (s.exercises || []).map(e => e.name)))]
    if (exerciseNames.length === 0) return
    const { data, ok } = await runGuardedRead(
      () => supabase
        .from('exercise_logs')
        .select('weight, reps_completed, logged_at, exercises(name)')
        .eq('athlete_id', athleteId)
        .order('logged_at', { ascending: false })
        .limit(500),
      onReadError('Seneste vægte', athleteId),
    )
    if (!ok || !data) return
    const map = {}
    for (const log of data) {
      const name = log.exercises?.name
      if (name && !map[name.toLowerCase()] && (log.weight > 0 || log.reps_completed > 0)) {
        map[name.toLowerCase()] = { weight: log.weight, reps_completed: log.reps_completed }
      }
    }
    setLastLogByExerciseName(map)
  }

  async function fetchExerciseHistory(athleteId) {
    const { data, ok } = await runGuardedRead(
      () => supabase
        .from('exercise_logs')
        .select(dataEnoughEnabled() ? 'id, weight, reps_completed, rpe_actual, rpe_planned, logged_at, set_number, note, exercise_id, exercises(name, session_id)' : 'weight, reps_completed, rpe_actual, logged_at, set_number, note, exercises(name)')
        .eq('athlete_id', athleteId)
        .eq('skipped', false)
        .gt('weight', 0)
        .order('logged_at', { ascending: false })
        .limit(1500),
      onReadError('Øvelseshistorik', athleteId),
    )
    if (!ok || !data) return
    const byName = {}
    for (const log of data) {
      const name = log.exercises?.name?.toLowerCase()
      if (!name) continue
      const date = log.logged_at.slice(0, 10)
      if (!byName[name]) byName[name] = {}
      if (!byName[name][date]) byName[name][date] = []
      byName[name][date].push({ weight: log.weight, reps: log.reps_completed, rpe: erAntagetSaet(log) ? null : log.rpe_actual, set: log.set_number, ...(dataEnoughEnabled() ? { id: log.id, exercise_id: log.exercise_id, rpe_source: rpeOrigin(log), session_id: log.exercises?.session_id, targetRpe: log.rpe_planned } : {}), ...(log.note ? { note: log.note } : {}) })
    }
    const history = {}
    for (const [name, dateMap] of Object.entries(byName)) {
      const dates = Object.keys(dateMap).sort().reverse().slice(0, dataEnoughEnabled() ? 28 : 3)
      history[name] = dates.map(date => ({ date, sets: dateMap[date].sort((a, b) => a.set - b.set) }))
    }
    setExerciseHistory(history)
    rememberForOffline({ historik: history })
  }

  // ORDRE 4401: blokkens logstatus vises kun på fanen Program (ProgramTab, hentet dovent); modulet hentes ved første
  // læsning, ikke ved atletens start. Kaldet var allerede asynkront, så svaret er det samme.
  async function fetchProgramBlockLogs(athleteId, weeks) {
    const { readProgramBlockLogs } = await import('./programBlockOverview.mjs')
    return readProgramBlockLogs(weeks, (ids, from, to) => runGuardedRead(
      () => supabase.from('exercise_logs').select('exercise_id, set_number, skipped')
        .eq('athlete_id', athleteId).in('exercise_id', ids).order('id', { ascending: true }).range(from, to),
      onReadError('Blokkens logstatus', athleteId),
    ))
  }

  return {
    fetchProgramBlockLogs, fetchAthlete, fetchSharedVideoAnalyses, fetchMeetPlan, fetchVolumeLogs, fetchFremgangLogs, fetchRekordRaekker, fetchForloebLogs, fetchMeetResults, suggestNextWeight,
    saveReadiness, fetchProgram, openSession, openReadiness, completeOnboardingGuide, advanceOnboardingGuide, restartOnboardingGuide, fetchPastLogs,
    fetchExerciseLogs, fetchExerciseHistory,
  }
}
