// ORDRE 263 · commit 1 — "Dagens pas" skal vise præcis det næste sæt, ikke
// hele planlægningen. Rene funktioner (ingen React/DOM), samme mønster som
// restTimer.js/warmupOverride.js, så de enhedstestes uden en rigtig browser.
// Session/øvelse-rækkefølgen antages allerede sorteret efter
// session_order/exercise_order (se fetchProgram i AthleteView.jsx).

export function sessionSetTotal(session) {
  return (session?.exercises || []).reduce((acc, ex) => acc + (ex.sets || 0), 0)
}

export function sessionLoggedCount(session, logs) {
  let count = 0
  for (const ex of session?.exercises || []) {
    for (let setNumber = 1; setNumber <= (ex.sets || 0); setNumber++) {
      if ((logs || []).some(l => l.exercise_id === ex.id && l.set_number === setNumber)) count++
    }
  }
  return count
}

// Samme regel som ProgramTab.jsx's isDone: alle sæt skal have en log-række
// (logget ELLER sprunget over) — ikke bare "øvelsen er rørt".
export function isSessionDone(session, logs) {
  const total = sessionSetTotal(session)
  return total > 0 && sessionLoggedCount(session, logs) >= total
}

// Første øvelse (i rækkefølge) med et sæt der endnu ikke har en log-række,
// og det sæts nummer. Null hvis alle sæt i sessionen er logget/sprunget over.
export function nextSetInSession(session, logs) {
  for (const ex of session?.exercises || []) {
    const total = ex.sets || 0
    for (let setNumber = 1; setNumber <= total; setNumber++) {
      const logged = (logs || []).find(l => l.exercise_id === ex.id && l.set_number === setNumber)
      if (!logged) return { exercise: ex, setNumber, totalSets: total }
    }
  }
  return null
}

function firstSessionWithContent(week) {
  return (week?.sessions || []).find(sess => (sess.exercises || []).length > 0) || null
}

// Leder fremad gennem ugerne (fra fromIdx) efter den første session med
// øvelser i — "hvad der er næste dag" når der intet er tilbage i denne uge.
function findUpcoming(allWeeks, fromIdx) {
  const weeks = allWeeks || []
  for (let i = Math.max(fromIdx, 0); i < weeks.length; i++) {
    const session = firstSessionWithContent(weeks[i])
    if (session) return { week: weeks[i], session }
  }
  return null
}

// Dagens pas (ordre 2827). Samme tekst står i athlete/programNaesteUge.mjs; de lukkede
// prøve-loadere tillader ingen fælles import, og dagensPasUgedag2827.test.mjs holder de to ens.
// Ugedag 0-6 (mandag = 0) i Europe/Copenhagen, så Dagens pas og Program
// regner dagen ens uanset enhedens eller serverens tidszone.
const KBH_UGEDAG = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
export function ugedagKbh(now = new Date()) {
  const navn = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Copenhagen' }).format(now)
  return KBH_UGEDAG[navn]
}

const harUgedag = sess => Number.isInteger(sess?.weekday) && sess.weekday >= 0 && sess.weekday <= 6

// Fælles vælger for Dagens pas og Program: passet med dagens ugedag. Findes
// intet pas i dag (hviledag), er det næste kommende pas i ugen. Pas uden
// ugedag følger den gamle rækkefølge. isOpen afgør, om et pas stadig mangler sæt;
// et pas fra en tidligere dag vælges aldrig (det vises som egen linje).
export function vaelgDagensPas(week, isOpen, now = new Date()) {
  const sessions = week?.sessions || []
  const idag = ugedagKbh(now)
  const iDag = sessions.filter(sess => sess.weekday === idag && (sess.exercises || []).length)
  if (iDag.length) return iDag.find(isOpen)
  return sessions.find(sess => !harUgedag(sess) && isOpen(sess)) || kommendePas(sessions, isOpen, idag)
}

function kommendePas(sessions, isOpen, idag) {
  return sessions.filter(sess => harUgedag(sess) && sess.weekday > idag && isOpen(sess))
    .sort((a, b) => a.weekday - b.weekday)[0]
}

// Program-knappen "Næste pas": dagens pas, og er det klaret, det næste åbne pas senere i ugen,
// ellers et ufærdigt pas fra en tidligere dag.
export function vaelgNaestePas(week, isOpen, now = new Date()) {
  const sessions = week?.sessions || []
  return vaelgDagensPas(week, isOpen, now) || sessions.find(sess => !harUgedag(sess) && isOpen(sess))
    || kommendePas(sessions, isOpen, ugedagKbh(now)) || sessions.find(isOpen)
}

// Ufærdige pas fra tidligere dage i ugen: ugedag og antal manglende sæt (uden
// sprunget-over-rækker, de tæller som lukkede).
export function ufaerdigeTidligerePas(week, exerciseLogs, now = new Date()) {
  const idag = ugedagKbh(now)
  const rows = exerciseLogs || []
  const out = []
  for (const sess of week?.sessions || []) {
    if (!Number.isInteger(sess?.weekday) || sess.weekday < 0 || sess.weekday > 6 || sess.weekday >= idag || !(sess.exercises || []).length) continue
    let mangler = 0, logget = 0
    for (const ex of sess.exercises) {
      for (let n = 1; n <= (ex.sets || 0); n++) {
        if (rows.some(l => l.exercise_id === ex.id && l.set_number === n)) logget++
        else mangler++
      }
    }
    if (mangler > 0 && logget > 0) out.push({ session: sess, weekday: sess.weekday, mangler })
  }
  return out.sort((a, b) => a.weekday - b.weekday)
}

// "Dagens pas": den første ikke-færdige session i den aktive uge og dens
// næste sæt (status 'open'). Er alle sessioner i ugen færdige eller tomme,
// afgøres om noget rent faktisk blev gennemført ('done' — fejres) eller om
// ugen bare ikke havde noget i dag ('empty' — neutralt), og der ledes
// fremad efter en forhåndsvisning af det næste (upcoming).
export function findDagensPas(allWeeks, currentWeek, exerciseLogs, now) {
  if (!currentWeek) return null
  const weeks = allWeeks || []
  const weekIdx = weeks.findIndex(w => w.id === currentWeek.id)
  // APP-PERF2: del opslag mellem sessionerne i dette kald. Ingen cache paa tvaers af visninger.
  const loggedSets = new Map()
  const rows = exerciseLogs || []
  let scanned = 0
  let sparseRows = false
  const hasLog = (exerciseId, setNumber) => {
    if (exerciseId === exerciseId && loggedSets.get(exerciseId)?.has(setNumber)) return true
    // Udvid kun indekset indtil det efterspurgte saet er fundet.
    while (scanned < rows.length) {
      const index = scanned++
      if (!(index in rows)) { sparseRows = true; continue }
      const log = rows[index]
      // Map bruger SameValueZero; den oprindelige sammenligning bruger ===.
      if (log.exercise_id === log.exercise_id) {
        if (!loggedSets.has(log.exercise_id)) loggedSets.set(log.exercise_id, new Set())
        loggedSets.get(log.exercise_id).add(log.set_number)
      }
      if (log.exercise_id === exerciseId && log.set_number === setNumber) return true
    }
    return false
  }
  const loggedCount = session => {
    let count = 0
    for (const ex of session?.exercises || []) {
      for (let n = 1; n <= (ex.sets || 0); n++) {
        if (hasLog(ex.id, n)) count++
      }
    }
    return count
  }
  const isOpenSession = sess => {
    if (!(sess.exercises || []).length) return false
    const total = sessionSetTotal(sess)
    return !(total > 0 && loggedCount(sess) >= total)
  }
  // Med now: dagens ugedag (Dagens pas på Hjem). Uden now: første åbne pas, som før.
  const openSession = now ? vaelgDagensPas(currentWeek, isOpenSession, now) : (currentWeek.sessions || []).find(isOpenSession)
  if (openSession) {
    // R1-APP-PERF2: bevar find og fejlraekkefoelgen naar totalen ikke er positiv.
    if (!(sessionSetTotal(openSession) > 0)) return { status: 'open', session: openSession, next: nextSetInSession(openSession, exerciseLogs) }
    let next = null
    for (const ex of openSession.exercises || []) {
      const total = ex.sets || 0
      for (let n = 1; n <= total; n++) {
        if (!hasLog(ex.id, n)) { next = { exercise: ex, setNumber: n, totalSets: total }; break }
      }
      if (next) break
    }
    // find besoeger ogsaa huller i arrays; bevar den oprindelige fejl der.
    return { status: 'open', session: openSession, next: sparseRows ? nextSetInSession(openSession, exerciseLogs) : next }
  }
  const hasAnyProgress = (currentWeek.sessions || []).some(sess => loggedCount(sess) > 0)
  const upcoming = findUpcoming(weeks, weekIdx + 1)
  return { status: hasAnyProgress ? 'done' : 'empty', upcoming }
}

// Det tungeste sæt (højeste vægt) fra sidste gang øvelsen blev trænet — ikke
// dags dato (excludeDate), så et allerede loggede sæt i den igangværende
// session ikke forveksles med "sidste gang". history[navn] kommer fra
// AthleteView.jsx's fetchExerciseHistory (nyeste dato først).
export function lastHeaviestSet(history, exerciseName, excludeDate) {
  const entries = history?.[exerciseName?.toLowerCase()]
  if (!entries || !entries.length) return null
  const entry = entries.find(e => e.date !== excludeDate)
  if (!entry || !entry.sets?.length) return null
  return entry.sets.reduce((best, set) => (set.weight > (best?.weight ?? -1) ? set : best), null)
}
