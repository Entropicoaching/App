import { opvarmStigeEnabled } from './opvarmStige.mjs'
import { hviledageListeEnabled } from './hviledageListe.mjs'
import { rel1030Mobility } from './rel1030.mjs'
import { release3TestFlags } from './release3TestFlags.mjs'
import { fridayTestEnabled } from './e2eTestFlags.mjs'
import { useState, useEffect, useRef, useMemo } from 'react'
import { supabase, withRetry, isPasswordRecoveryUrl } from './supabase.js'
import Auth from './Auth.jsx'
import SetNewPassword from './SetNewPassword.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
import { purgeVideoCoachDraftQueues } from './videoCoachSubmission.js'
import LazyBoundary from './LazyBoundary.jsx'
import { readCachedRole, writeCachedRole } from './roleCache.js'
import { offlineAthleteSession, seemsOffline } from './offlineSession.js'
import { hjemoevKompaktEnabled } from './rel1030.mjs'
import { createCoachSelfContext, createTrainingLifetime, requestCoachSelfTraining } from './coachSelfTraining.mjs'

// Lazy-load de to store views, så atleter ikke downloader coach-dashboardet (og
// omvendt). Halverer det første bundt der skal hentes på mobil. Indlæses via
// LazyBoundary (ordre 163 · del 2): egen fejlgrænse pr. view, så en fejl i
// den ene ikke rammer den anden (og en stale chunk-reference efter en deploy
// prøver igen med back-off før den falder tilbage til ét helside-genload).
const dashboardFactory = () => import('./Dashboard.jsx')
const athleteViewFactory = () => import('./AthleteView.jsx')

// ORDRE 201 — kæden foran Dashboard/AthleteView var ren sekventiel:
// rolleopslaget (profiles?select=role) ventede på hoved-bundtet, og KUN
// DEREFTER startede den rigtige chunks download — se docs/RAPPORT-193.md's
// waterfall (fase 2→3, ~2,1s ekstra ventetid). Et forsøg på at hente BEGGE
// chunks spekulativt (parallelt med rolleopslaget) blev afprøvet og
// FRAVALGT — se docs/VALG-201.md: under den throttlede mobilprofils
// begrænsede båndbredde konkurrerer de to chunks om samme rør, og den
// FAKTISK nødvendige chunk bliver MÅLBART langsommere, ikke hurtigere.
// I stedet: husk rollen lokalt fra sidste succesfulde opslag for DENNE
// bruger, og render den gættede visning UDEN at vente på netværket — kun
// ét chunk-kald, ingen konkurrence. Det ægte opslag kører stadig i
// baggrunden og retter sig selv (setRole) hvis gættet var forkert (fx
// rollen blev ændret server-side siden sidst) — se resolveRole nedenfor.
// readCachedRole/writeCachedRole flyttet til ./roleCache.js i ordre 233
// (commit 1), uændret format — se dér for hvorfor (genbrugt af index.html's
// forudindlæsnings-script via vite.config.js).

// Ordre 163 · del 4 (billig gevinst): et skelet i stedet for ren mørk tekst.
// Appens tema er næsten sort (#141410) i alle indlæsningstilstande — ren
// tekst i lav kontrast på en flere sekunder lang koldstart (se Del 1's mål:
// 5,4s FCP på en langsom profil) læses let som "sort skærm", selvom appen
// reelt arbejder. Et pulserende skelet giver synlig struktur med det samme.
const skeletonBar = (width, height = '0.9rem') => (
  <div style={{ width, height, background: 'rgba(237,234,226,0.06)', animation: 'entropi-skel-pulse 1.4s ease-in-out infinite' }} />
)

const loaderScreen = (
  <div style={{
    minHeight: '100vh', background: '#141410', display: 'flex', flexDirection: 'column',
  }}>
    <style>{'@keyframes entropi-skel-pulse { 0%, 100% { opacity: 0.35 } 50% { opacity: 0.7 } }'}</style>
    <div style={{ height: 52, borderBottom: '1px solid rgba(237,234,226,0.07)', display: 'flex', alignItems: 'center', padding: '0 1.5rem' }}>
      {skeletonBar('90px', '1rem')}
    </div>
    <div style={{ maxWidth: 680, width: '100%', margin: '0 auto', padding: '1.5rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {skeletonBar('55%', '1.6rem')}
      <div style={{ height: '0.5rem' }} />
      {skeletonBar('100%', '4.5rem')}
      {skeletonBar('100%', '4.5rem')}
      {skeletonBar('70%', '4.5rem')}
    </div>
  </div>
)

const errorScreen = (onRetry) => (
  <div style={{
    minHeight: '100vh', background: '#141410', display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', gap: '1rem',
    fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.6rem',
    letterSpacing: '0.1em', textTransform: 'uppercase', color: '#7a7770',
  }}>
    <div>Kunne ikke indlæse.</div>
    <button onClick={onRetry} style={{
      background: 'transparent', border: '1px solid #4a4844', color: '#c8923a',
      fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.6rem', letterSpacing: '0.12em',
      textTransform: 'uppercase', padding: '0.6rem 1.2rem', cursor: 'pointer', borderRadius: 2,
    }}>Prøv igen</button>
  </div>
)

function App({ opvarmStige = false, hviledageListe = false, programNaesteUge = false, mobilitetCoach = false, mobilitetHjemme = false, mobilitetOpfoelgning = false, programBlokOversigt = false, mobilitetHjalp = false, forenklinger = false, mobilitetFokus = false, fremgangFokus = false, mobilitetFoerPas = false, blokStyrke = false, blokFremgang = false, ugeLogget = false , programIntensityHelp = false, hjemoevKompakt = false} = {}) {
  hjemoevKompakt = hjemoevKompaktEnabled(hjemoevKompakt, typeof window === 'undefined' ? '' : window.location.search)
  opvarmStige = opvarmStigeEnabled(opvarmStige, typeof window === 'undefined' ? '' : window.location.search)
  hviledageListe = hviledageListeEnabled(hviledageListe, typeof window === 'undefined' ? '' : window.location.search)
  ;({ mobilitetCoach, mobilitetHjemme, mobilitetHjalp, mobilitetFokus, mobilitetFoerPas } = rel1030Mobility(
    { mobilitetCoach, mobilitetHjemme, mobilitetHjalp, mobilitetFokus, mobilitetFoerPas },
    typeof window === 'undefined' ? '' : window.location.search))
  const fridayTest = fridayTestEnabled(import.meta.env.MODE, typeof window === 'undefined' ? '' : window.location.href)
  const rel3 = release3TestFlags(import.meta.env.MODE, typeof window === 'undefined' ? '' : window.location.href)
  const [session, setSession] = useState(null)
  const [role, setRole] = useState(null)
  const [loading, setLoading] = useState(true)
  const loadingRef = useRef(true)
  loadingRef.current = loading
  const [loadError, setLoadError] = useState(false)
  const [verifiedRoleOwner, setVerifiedRoleOwner] = useState(null)
  const [coachSelfTraining, setCoachSelfTraining] = useState(null)
  const [previewOwnerId, setPreviewOwnerId] = useState(null)
  const [previewMode, setPreviewMode] = useState(false)
  const [chooseOwnTraining, setChooseOwnTraining] = useState(false)
  const [claimOwnError, setClaimOwnError] = useState(null)
  const activeUserRef = useRef(null)
  const authGenerationRef = useRef(0)
  const selfContextRef = useRef(null)
  const [coachAthleteId, setCoachAthleteId] = useState(null)
  // The App owns this write lease for every athlete path, including equal-user.
  // Auth/navigation callbacks revoke it before React can commit the next view.
  const trainingAccess = useMemo(() => createTrainingLifetime({ ownerId: session?.user?.id, role, previewMode, coachAthleteId }),
    [session?.user?.id, role, previewMode, coachAthleteId])
  const trainingAccessRef = useRef(null)
  useEffect(() => {
    trainingAccess.activate()
    trainingAccessRef.current = trainingAccess
    return () => trainingAccess.dispose()
  }, [trainingAccess])
  const selfContext = useMemo(() => createCoachSelfContext(session?.user?.id, role, verifiedRoleOwner),
    [session?.user?.id, role, verifiedRoleOwner])
  useEffect(() => {
    selfContext.activate()
    selfContextRef.current = selfContext
    return () => selfContext.dispose()
  }, [selfContext])
  const [previewInitialTab, setPreviewInitialTab] = useState('hjem')
  // Sand fra åbning til atleten har sat en ny adgangskode via "glemt adgangskode"-
  // linket. Initieres synkront fra URL'en (se isPasswordRecoveryUrl), så vi aldrig
  // først når at vise den almindelige rolle-baserede visning et splitsekund.
  const [passwordRecovery, setPasswordRecovery] = useState(isPasswordRecoveryUrl)
  // Hvilken bruger-id vi allerede har slået rollen op for. Bruges til at undgå
  // gentagne opslag ved token-refresh (og dermed unødig flimmer/race).
  const resolvedFor = useRef(null)
  // Hvilken bruger-id der har et resolveRole-kald I GANG lige nu (til forskel
  // fra resolvedFor, som først sættes når kaldet er FÆRDIGT). Uden denne vagt
  // kalder både supabase.auth.getSession().then(...) nedenfor OG
  // onAuthStateChange's egen første (INITIAL_SESSION-)fyring resolveRole for
  // SAMME bruger-id samtidig ved hver koldstart — resolvedFor er på det
  // tidspunkt stadig null for begge, så ingen af de to eksisterende tjek
  // fanger racet. Resultatet, målt i ordre 173: profiles?select=role sendes
  // (med sin egen CORS-preflight) to gange for hver eneste app-åbning.
  const resolvingFor = useRef(null)
  // Holder den seneste resolveRole, så "Prøv igen"-knappen kan kalde den.
  const resolveRef = useRef(null)
  // ORDRE 397: bruger-id for en atlet der vises fra den gemte session, fordi
  // serveren ikke kunne nås (se offlineSession.js). Når auth-js senere får en
  // rigtig session for SAMME bruger, bekræftes rollen i baggrunden uden at
  // rive visningen ned (samme som rollegættet, hadGuess).
  const offlineUserRef = useRef(null)
  // Sand når auth-js har givet en rigtig session (til sikkerhedsnettet nedenfor).
  const gotSessionRef = useRef(false)

  useEffect(() => {
    let cancelled = false

    // Slår brugerens rolle op robust. Degraderer ALDRIG en coach til athlete på
    // en transient fejl, og efterlader aldrig appen hængende i "Indlæser...".
    // hadGuess: true når et cachet gæt (se readCachedRole ovenfor) allerede
    // viser en visning — en transient fejl her skal IKKE rive den fungerende,
    // gættede visning ned (kun genvist for en helt frisk bruger uden gæt,
    // hvor "Prøv igen"-skærmen er den eneste ærlige mulighed).
    async function resolveRole(userId, email, { hadGuess = false } = {}) {
      if (resolvingFor.current === userId) return
      const authGeneration = authGenerationRef.current
      resolvingFor.current = userId
      try {
        if (!hadGuess) setLoadError(false)
        // withRetry venter på at token er hæftet på klienten før kaldet → undgår
        // cold-start hvor RLS svarer som anonym (0 rækker uden fejl).
        const { data, error } = await withRetry(() =>
          supabase.from('profiles').select('role').eq('id', userId).maybeSingle()
        )
        if (cancelled || activeUserRef.current !== userId || authGenerationRef.current !== authGeneration) return
        if (error) {
          // Reel fejl efter retries: vis retry frem for at gætte rollen forkert —
          // MEDMINDRE et cachet gæt allerede viser en fungerende visning; den
          // skal ikke rives ned af en forbigående fejl i bekræftelsen.
          // ORDRE 4010: fejlede opslaget på net, og telefonen husker brugeren som
          // atlet, vises Dagens pas fra telefonen i stedet for fejlskærmen.
          // En coach (eller ukendt rolle) degraderes aldrig: showOfflineAthlete
          // kræver rollehukommelsen 'athlete' for netop denne bruger.
          if (!hadGuess && showOfflineAthlete(userId)) return
          if (!hadGuess) { setLoadError(true); setLoading(false) }
          return
        }
        if (data) {
          setVerifiedRoleOwner(userId)
          resolvedFor.current = userId
          writeCachedRole(userId, data.role || 'athlete')
          setRole(data.role || 'athlete')
          setLoading(false)
          return
        }
        // Ingen række OG ingen fejl → genuint ny bruger (DB-triggeren burde have
        // lavet profilen; vær defensiv). Opret som athlete uden at fejle på en
        // eksisterende række, og læs rollen igen frem for at antage 'athlete'.
        await supabase.from('profiles')
          .upsert({ id: userId, role: 'athlete', email }, { onConflict: 'id', ignoreDuplicates: true })
        const { data: after } = await withRetry(() =>
          supabase.from('profiles').select('role').eq('id', userId).maybeSingle()
        )
        if (cancelled || activeUserRef.current !== userId || authGenerationRef.current !== authGeneration) return
        setVerifiedRoleOwner(userId)
        resolvedFor.current = userId
        writeCachedRole(userId, after?.role || 'athlete')
        setRole(after?.role || 'athlete')
        setLoading(false)
      } finally {
        if (resolvingFor.current === userId && authGenerationRef.current === authGeneration) resolvingFor.current = null
      }
    }
    resolveRef.current = resolveRole

    // ORDRE 397 (docs/OFFLINE-PAS.md, "Login uden net"): kun når auth-js ikke
    // har en gyldig session, men den stadig ligger i storage (= serveren
    // kunne ikke nås), og rollehukommelsen siger atlet for netop den bruger.
    function showOfflineAthlete(onlyUserId = null) {
      if (cancelled) return false
      const stored = offlineAthleteSession()
      if (!stored) return false
      if (onlyUserId && stored.user.id !== onlyUserId) return false
      offlineUserRef.current = stored.user.id
      setSession(stored)
      setRole('athlete')
      setLoadError(false)
      setLoading(false)
      return true
    }
    // Uden net: vent ikke på auth-js' fornyelsesforsøg (~25 s). seemsOffline
    // er også sand, hvis auth-js' første forsøg allerede er fejlet på nettet
    // (det starter ved modul-load, før denne effekt).
    if (seemsOffline()) showOfflineAthlete()
    // Nettet er dødt bag et "online" (wifi uden internet): en fornyelse der
    // ikke er færdig efter 6 s, venter atleten ikke på. Normalt tager den
    // under et sekund; kun et udløbet token skal fornyes, før getSession svarer.
    const offlineGrace = setTimeout(() => { if (!gotSessionRef.current) showOfflineAthlete() }, 6000)
    // Fejler fornyelsen på selve nettet (kælder-wifi uden internet svarer ofte
    // med det samme), er der ingen grund til at vente de 6 s.
    const onForbindelse = (e) => { if (e.detail?.offline && !gotSessionRef.current) showOfflineAthlete() }
    window.addEventListener('entropi:forbindelse', onForbindelse)

    const initialAuthGeneration = authGenerationRef.current
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled || initialAuthGeneration !== authGenerationRef.current) return
      if (!session && showOfflineAthlete()) return
      if (session) gotSessionRef.current = true
      activeUserRef.current = session?.user?.id || null
      setSession(session)
      if (session) {
        // Vis det cachede gæt MED DET SAMME (ingen ventetid på netværket) —
        // ægte opslag kører stadig, se resolveRole's hadGuess-parameter.
        const cachedRole = readCachedRole(session.user.id)
        const hadGuess = !!cachedRole
        if (hadGuess) { setRole(cachedRole); setLoading(false) }
        resolveRole(session.user.id, session.user.email, { hadGuess })
      } else setLoading(false)
    })

    let rolleUr = null
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return
      // ORDRE 397: en fornyelse der fejlede på net (sessionen ligger stadig i
      // storage) er ikke et log ud. Et rigtigt log ud rydder storage først.
      if (!session && _event !== 'SIGNED_OUT' && showOfflineAthlete()) return
      if (session) gotSessionRef.current = true
      const previousUserId = activeUserRef.current
      if (!session || previousUserId !== session.user.id) {
        authGenerationRef.current++
        resolvedFor.current = null; resolvingFor.current = null
        trainingAccessRef.current?.dispose()
        selfContextRef.current?.dispose()
        setVerifiedRoleOwner(null)
        setPreviewMode(false); setCoachAthleteId(null); setCoachSelfTraining(null); setPreviewOwnerId(null); setChooseOwnTraining(false)
      }
      activeUserRef.current = session?.user?.id || null
      if (!session || (previousUserId && previousUserId !== session.user.id)) {
        purgeVideoCoachDraftQueues()
      }
      setSession(session)
      if (!session) { resolvedFor.current = null; setRole(null); setLoading(false); return }
      // Spring opslag over hvis vi allerede kender rollen for denne bruger
      // (fx ved token-refresh). Udskyd desuden DB-kaldet UD af callbacken med
      // setTimeout(0) — at await'e supabase inde i onAuthStateChange kan låse
      // klientens auth-mutex og give intermitterende stall.
      if (resolvedFor.current === session.user.id) return
      if (offlineUserRef.current === session.user.id) {
        offlineUserRef.current = null
        setTimeout(() => { if (!cancelled) resolveRole(session.user.id, session.user.email, { hadGuess: true }) }, 0)
        return
      }
      // ORDRE 4211: kender telefonen rollen for denne bruger, vises den gættede
      // visning med det samme, som i getSession ovenfor. Før satte den første
      // fyring (INITIAL_SESSION) loading igen oven på gættet, og uden net stod
      // skelettet, til sikkerhedsnettet efter 12 s. Rollen bekræftes i baggrunden.
      const cachedRole = readCachedRole(session.user.id)
      if (cachedRole) {
        setRole(cachedRole); setLoadError(false); setLoading(false)
        setTimeout(() => { if (!cancelled) resolveRole(session.user.id, session.user.email, { hadGuess: true }) }, 0)
        return
      }
      setLoading(true)
      // ORDRE 4157: login sker typisk efter at sikkerhedsnettet nedenfor er
      // brugt (atleten skriver mail og kode i mere end 12 s). Hvert opslag efter
      // login får derfor sit eget ur, og et kast i opslaget giver fejlskærmen
      // med Prøv igen i stedet for en evig spinner.
      const userId = session.user.id, generation = authGenerationRef.current
      const opslagFejlede = () => {
        if (cancelled || activeUserRef.current !== userId || authGenerationRef.current !== generation || !loadingRef.current) return
        resolvingFor.current = null
        setLoadError(true); setLoading(false)
      }
      clearTimeout(rolleUr)
      rolleUr = setTimeout(opslagFejlede, 15000)
      setTimeout(() => { if (!cancelled) resolveRole(userId, session.user.email).catch(opslagFejlede) }, 0)
    })

    // Sidste sikkerhedsnet: efterlad aldrig brugeren i "Indlæser..." for evigt.
    const safety = setTimeout(() => {
      if (cancelled) return
      // ORDRE 397: svagt net i kælderen: hellere Dagens pas fra telefonen end
      // "Kunne ikke indlæse".
      // ORDRE 4010: også når auth-js allerede har givet sessionen (og
      // onAuthStateChange har sat loading), men rolleopslaget aldrig svarede.
      if ((!gotSessionRef.current || loadingRef.current) && showOfflineAthlete()) return
      setLoading(prev => { if (prev) setLoadError(true); return false })
    }, 12000)

    return () => { cancelled = true; subscription.unsubscribe(); clearTimeout(safety); clearTimeout(offlineGrace); clearTimeout(rolleUr); window.removeEventListener('entropi:forbindelse', onForbindelse) }
  }, [])

  // Vises FØR loading/session-grenene nedenfor: recovery-sessionen etableres i
  // baggrunden af useEffect'en ovenfor (samme getSession/onAuthStateChange som
  // altid), "ready" er blot om den er landet endnu. Rolleopslag kører også i
  // baggrunden imens — når atleten er færdig, er appen typisk allerede klar.
  if (passwordRecovery) {
    return <SetNewPassword ready={!!session} onDone={() => {
      window.history.replaceState(null, '', window.location.pathname)
      setPasswordRecovery(false)
    }} />
  }

  if (loading) return loaderScreen

  // eslint-disable-next-line react-hooks/refs -- resolveRef læses kun inde i retry-callbacken (event handler), ikke under render
  if (loadError) return errorScreen(() => {
    setLoadError(false)
    setLoading(true)
    if (session) resolveRef.current?.(session.user.id, session.user.email)
    else window.location.reload()
  })

  if (!session) return <Auth />

  // Coachen bekræfter i forhåndsvisningen, at profilen er hans egen: samme eksplicitte valg som vælgeren.
  async function claimOwnTraining(athleteId) {
    const fail = () => setClaimOwnError('Din egen profil kunne ikke bekræftes. Tjek at du er logget ind som coach, og prøv igen.')
    if (activeUserRef.current !== session.user.id || selfContextRef.current !== selfContext) return fail()
    const { data: athlete } = await supabase.from('athletes').select('id, coach_id').eq('id', athleteId).maybeSingle()
    if (activeUserRef.current !== session.user.id || selfContextRef.current !== selfContext) return fail()
    const request = requestCoachSelfTraining({ session, athlete, explicit: true })
    const entry = request && selfContext.open(request, session)
    if (!entry) return fail()
    setClaimOwnError(null); setChooseOwnTraining(false); setCoachSelfTraining(entry); setPreviewInitialTab('hjem'); setCoachAthleteId(athleteId)
  }

  let viewEl
  if (role === 'coach') {
    viewEl = previewMode && previewOwnerId === session.user.id
      ? <>
          <div role="region" aria-label="Egen træning" style={{ padding: '0.75rem', background: '#141410', color: '#edeae2' }}>
            <p>Vælg eller ret din egen træningsprofil her. Andre profiler vises som forhåndsvisning.</p>
            <button type="button" onClick={() => {
              if (activeUserRef.current !== session.user.id || selfContextRef.current !== selfContext || !trainingAccess.isActive()) return
              trainingAccess.dispose(); selfContext.close(); setCoachSelfTraining(null)
              setCoachAthleteId(null); setPreviewMode(false); setChooseOwnTraining(true)
            }}>Vælg min egen træning</button>
            {!coachSelfTraining && coachAthleteId && <button type="button" onClick={() => claimOwnTraining(coachAthleteId)}>Det er min egen profil · log min træning</button>}
            {claimOwnError && <p role="alert">{claimOwnError}</p>}
          </div>
          <LazyBoundary factory={athleteViewFactory} key={`coach:${session.user.id}:${coachAthleteId}:${coachSelfTraining ? 'self' : 'preview'}`} label="Atletvisning" loading={loaderScreen}
          componentProps={{ ...rel3.athlete, hviledageListe, ugeLogget: ugeLogget === true, programNaesteUge: programNaesteUge === true, session, role, mobilitetCoach: mobilitetCoach === true, mobilitetHjemme: mobilitetHjemme === true, mobilitetOpfoelgning: mobilitetOpfoelgning === true, mobilitetHjalp: mobilitetHjalp === true, blokStyrke: blokStyrke === true, blokFremgang: blokFremgang === true, forenklinger: forenklinger === true, mobilitetFokus: mobilitetFokus === true || fridayTest, fremgangFokus: fremgangFokus === true || rel3.athlete.fremgangFokus === true, programBlokOversigt: programBlokOversigt === true, mobilitetFoerPas: mobilitetFoerPas === true, coachAthleteId, coachSelfTraining, trainingAccess, onExitPreview: () => { trainingAccess.dispose(); selfContext.close(); setPreviewMode(false); setCoachAthleteId(null); setCoachSelfTraining(null) } , opvarmStige, programIntensityHelp: programIntensityHelp === true, previewInitialTab, hjemoevKompakt}} />
        </>
      : <LazyBoundary factory={dashboardFactory} key={`coach:${session.user.id}`} label="Dashboard" loading={loaderScreen}
          componentProps={{ ...rel3.coach, session, chooseOwnTraining, onRetrySelfTrainingVerification: () => resolveRef.current?.(session.user.id, session.user.email, { hadGuess: true }), ...(verifiedRoleOwner === session.user.id ? { coachSelfContext: selfContext } : {}), mobilitetCoach: mobilitetCoach === true, mobilitetHjemme: mobilitetHjemme === true, mobilitetOpfoelgning: mobilitetOpfoelgning === true, mobilitetHjalp: mobilitetHjalp === true, blokFremgang: blokFremgang === true, coachPlanCopyEnabled: fridayTest, onPreviewAthlete: (athleteId, initialTab = 'hjem', request = null) => { trainingAccess.dispose(); setChooseOwnTraining(false); setCoachSelfTraining(selfContext.open(request, session)); setPreviewOwnerId(session.user.id); setPreviewInitialTab(initialTab); setCoachAthleteId(athleteId || null); setPreviewMode(true) } }} />
  } else {
    // Coach-rolle hentes fra profiles.role og caches pr. bruger-id (se
    // resolveRole/resolvedFor ovenfor) — ændres rollen server-side til 'coach'
    // mens en fane stadig har den gamle sesion åben, opdager appen det først
    // ved en fuld genindlæsning. onRecheckRole giver et sted i UI'en (uden
    // login/logout) hvor det kan tjekkes igen med det samme: den kalder den
    // samme resolveRole, som ved et 'coach'-svar automatisk skifter denne
    // gren over til Dashboard via almindelig React-genrendering.
    viewEl = <LazyBoundary factory={athleteViewFactory} key={`athlete:${session.user.id}`} label="Atletvisning" loading={loaderScreen}
      componentProps={{ ...rel3.athlete, hviledageListe, ugeLogget: ugeLogget === true, programNaesteUge: programNaesteUge === true, session, role, mobilitetCoach: mobilitetCoach === true, mobilitetHjemme: mobilitetHjemme === true, mobilitetOpfoelgning: mobilitetOpfoelgning === true, mobilitetHjalp: mobilitetHjalp === true, blokStyrke: blokStyrke === true, blokFremgang: blokFremgang === true, forenklinger: forenklinger === true, mobilitetFokus: mobilitetFokus === true || fridayTest, fremgangFokus: fremgangFokus === true || rel3.athlete.fremgangFokus === true, programBlokOversigt: programBlokOversigt === true, mobilitetFoerPas: mobilitetFoerPas === true, trainingAccess, onRecheckRole: () => resolveRef.current?.(session.user.id, session.user.email) , opvarmStige, programIntensityHelp: programIntensityHelp === true, hjemoevKompakt}} />
  }
  return <ErrorBoundary>{viewEl}</ErrorBoundary>
}

export default App
