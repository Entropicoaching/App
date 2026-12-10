import { parseInputNumber, optionalInput } from '../inputValues.js'
import { addCalendarDays } from '../calendarDate.js'

// ORDRE 377: flyttet uændret fra src/Dashboard.jsx (se docs/DASHBOARD-KORT.md).
// Program og kalender: blok-accordion, log-status pr. session, uge-/session-/
// øvelsesskrivning (tilføj, ret, slet, flyt, kopiér), ugeudkast og
// progression, blokplan, kalender-uger og -datoer, udsæt, øvelsesbiblioteket
// og "Sæt datoer". Handler-fabrik: Dashboard kalder den i hvert render.
import { computePhases } from '../dashboardShared.js'
import { supabase } from '../supabase.js'
import { progressionOverrideErrors, updateDraftForecast, updateForecastOverrideReason } from '../progressionDraft.js'
import { blockPurpose, buildPeriodizationSuggestion } from '../periodizationAssistant.js'
import { nextWeekStartDate, fillMissingWeekDates } from '../weekDates.js'
import { exerciseDeletion } from './exerciseDeletion.js'
import { DEFAULT_PROGRAM_COPY, copyProgramWeeks, copyBlockName, skippedProgressions } from './programCopy.js'

// 3732: næste frie rækkefølge er højeste værdi + 1 (ikke antal rækker), så kopi og Tilføj ikke giver to ens værdier efter en sletning.
function naesteOrden(rows, field) {
  return (rows || []).reduce((max, r) => Math.max(max, r[field] ?? -1), -1) + 1
}

// ORDRE 456 (A6 i docs/kritik-446): "Kopiér seneste uge" kører ~8 s på en
// langsom telefon; et dobbelttryk gav to uger. Spærren står på modul-niveau
// (fabrikken kaldes i hvert render), og knappen viser "Kopierer ..." imens.
let kopiererUge = false
// 3592: pas fra en fejlet "Kopiér pas", som ikke kunne slettes igen; nøgle kildepas>måluge.
const halvtKopieretPas = new Map()
// 3700/3729: én fælles spærre for tilføj og kopiér i programeditoren. Nøglen er
// målets id (atlet for uger, uge for pas, pas for øvelser; uuid'er falder ikke
// sammen på tværs af tabeller); to tryk før svaret gav dobbelte rækker.
// Spærren slippes først efter genindlæsningen, så næste tryk regner ugenummer og
// orden ud fra de rækker, der faktisk står.
const igangvaerende = new Set()
async function enGangAdGangen(noegle, handling) {
  if (igangvaerende.has(noegle)) return false
  igangvaerende.add(noegle)
  try {
    return await handling()
  } finally {
    igangvaerende.delete(noegle)
  }
}

export function lavProgramHandlinger({
  coachTabCleanup = false, askConfirm, athleteLogs, athletes, blockPlan, calendarWeeks, exerciseForm,
  exerciseLibrary, fetchAthleteWeekSummaries, fetchCalendarWeeks, fetchExerciseLibrary, fetchWeeks, libraryAddForm,
  libraryEditForm, openSessionId, openWeekId, planAssistantFocus, planStartDate, programBlockStart,
  recommendedInput, selectedAthlete, session, sessionForm, setAddingExercise, setAddingLibraryEx,
  setAddingSession, setAddingWeek, setApprovingProgression, setBlockPlan, setCalBlockAthlete, setCopyingExercise,
  setCopyingSession, setEditingExercise, setEditingLibraryEx, setEditingRecommended, setEditingSession, setEditingWeek,
  setExerciseForm, setLibraryAddForm, setOpenSessionId, setOpenWeekId, setPlanStartDate, setProgramBlockStart,
  setSessionForm, setShowBlockPlanner, setSnoozedAthletes, setWeekDateFill, setWeekDraft, setWeekForm,
  showFlash, weekDateFill, weekDraft, weekForm, weeks, setCopyingWeek,
  weekDeletionQueue, setWeeks, currentProgramAthleteRef, programCopyEnabled = DEFAULT_PROGRAM_COPY,
}) {
  // --- Program-fane: blok-accordion (vis én blok ad gangen) ---
  function programActiveStart() {
    if (programBlockStart === 'all') return 'all'
    const phases = computePhases(weeks)
    if (programBlockStart != null && phases.some(p => p.weeks[0].week_number === programBlockStart)) return programBlockStart
    const openPhase = openWeekId ? phases.find(p => p.weeks.some(w => w.id === openWeekId)) : null
    return (openPhase || phases[phases.length - 1])?.weeks[0]?.week_number ?? null
  }
  function programShownWeeks() {
    if (programBlockStart === 'all') return weeks
    const phases = computePhases(weeks)
    const start = programActiveStart()
    const ph = phases.find(p => p.weeks[0].week_number === start)
    return ph ? ph.weeks : weeks
  }
  function gotoWeek(week) {
    const ph = computePhases(weeks).find(p => p.weeks.some(w => w.id === week.id))
    if (ph) setProgramBlockStart(ph.weeks[0].week_number)
    setOpenWeekId(week.id)
    setTimeout(() => document.getElementById(`week-row-${week.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60)
  }
  // Hvor meget har atleten logget i en session: grøn=fuldt, amber=i gang, grå=intet.
  function sessionLogStatus(session) {
    const total = (session.exercises || []).reduce((a, e) => a + (e.sets || 0), 0)
    const exerciseIds = new Set((session.exercises || []).map(e => e.id))
    let logged = 0
    for (const log of athleteLogs) {
      if (!log.skipped && log.exercises?.session_id === session.id && exerciseIds.has(log.exercise_id)) logged++
    }
    let kind
    if (total > 0) {
      logged = Math.min(logged, total)
      kind = logged === 0 ? 'none' : logged >= total ? 'done' : 'partial'
    } else {
      kind = logged > 0 ? 'done' : 'none' // øvelser uden sæt-mål: vis blot om der er logget
    }
    const color = kind === 'done' ? '#6cba6c' : kind === 'partial' ? '#c8923a' : '#3a3a36'
    return { kind, logged, total, color }
  }


  // Find hvilket ugenummer hver atlet sidst loggede træning i (= hvor de er nu).
  // Sætter en bloks startdato fra kalender-tidslinjen og cascader fortløbende
  // datoer ud på hver uge i blokken (uge N = startdato + 7×(N − førsteUgeNr)).
  // Giver hver uge en eksplicit start_date → tidslinje + phase bar/board firmer op.
  async function setBlockStartDate(athleteId, blockWeeks, isoDate) {
    if (!isoDate || !blockWeeks?.length) return
    const sorted = [...blockWeeks].sort((a, b) => a.week_number - b.week_number)
    if (!addCalendarDays(isoDate, 0)) return
    const firstNo = sorted[0].week_number
    const svar = await Promise.all(sorted.map(w => {
      const ds = addCalendarDays(isoDate, (w.week_number - firstNo) * 7)
      if (!ds) return null
      return w.start_date === ds ? null : supabase.from('weeks').update({ start_date: ds }).eq('id', w.id)
    }))
    const fejl = svar.find(r => r?.error)?.error
    if (fejl) visSkrivefejl('Datoerne', fejl)
    await fetchCalendarWeeks(athletes.map(a => a.id))
    if (selectedAthlete?.id === athleteId) fetchWeeks(athleteId)
  }


  // Udsæt opmærksomhed på en atlet til en dato (ISO yyyy-mm-dd). null = fjern udsættelse.
  // Persisteres i athletes.snooze_until så det følger med på tværs af enheder.
  async function snoozeAthlete(athId, untilDate) {
    let before = null
    setSnoozedAthletes(prev => {
      before = prev?.[athId] || null
      const next = { ...prev }
      if (untilDate) next[athId] = untilDate; else delete next[athId]
      return next
    })
    const { error } = await supabase.from('athletes').update({ snooze_until: untilDate || null }).eq('id', athId)
    if (error) {
      setSnoozedAthletes(prev => {
        const next = { ...prev }
        if (before) next[athId] = before; else delete next[athId]
        return next
      })
      visSkrivefejl('Udsættelsen', error)
    }
  }




  async function approveDraftProgressionState() {
    const draftData = weekDraft?.data
    const proposal = draftData?.progression?.proposal
    const draft = draftData?.draft
    if (!proposal || !draft || !selectedAthlete?.id) return
    const overrideErrors = progressionOverrideErrors(proposal)
    if (overrideErrors.length) {
      setWeekDraft(current => current?.data ? {
        ...current,
        data: {
          ...current.data,
          progression: { ...current.data.progression, approval_error: overrideErrors.join(' · ') },
        },
      } : current)
      return
    }
    setApprovingProgression(true)
    const approvalRequest = supabase.functions.invoke('draft-next-week', {
      body: {
        mode: 'approve_progression_state',
        athlete_id: selectedAthlete.id,
        payload: {
          state: proposal,
          source_week_id: draft.source_week_id,
          target_week_number: draft.target_week_number,
          target_week_id: draft.target_week_id,
          draft_payload: draft.p_payload,
        },
      },
    })
    const { data, error } = await (coachTabCleanup ? Promise.resolve(approvalRequest).catch(() => ({ error: true })) : approvalRequest)
    setApprovingProgression(false)
    if (coachTabCleanup && currentProgramAthleteRef && currentProgramAthleteRef.current !== selectedAthlete.id) return
    if (error || data?.error || !data?.progression?.state_id) {
      let msg = data?.error || error?.message || 'Progressionstilstanden kunne ikke godkendes'
      if (coachTabCleanup) msg = 'Progressionen blev ikke godkendt. Prøv igen.'
      else try { const body = await error?.context?.json(); if (body?.error) msg = body.error } catch { /* behold msg */ }
      setWeekDraft(current => current?.data ? {
        ...current,
        data: {
          ...current.data,
          progression: { ...current.data.progression, approval_error: msg },
        },
      } : current)
      return
    }
    setWeekDraft(current => {
      if (!current?.data?.draft || current.data.draft.source_week_id !== draft.source_week_id) return current
      return {
        data: {
          ...current.data,
          draft: { ...current.data.draft, progression_state_id: data.progression.state_id },
          progression: { ...current.data.progression, ...data.progression, display_state: proposal, approval_error: null },
        },
      }
    })
    showFlash('Progressionstilstanden er godkendt for dette ugeudkast', 'success')
  }

  function editDraftForecast(key, field, value) {
    setWeekDraft(current => {
      const draftData = current?.data
      const draftPayload = draftData?.draft?.p_payload
      const progression = draftData?.progression
      const forecastState = progression?.proposal || progression?.display_state
      if (!draftPayload || !forecastState) return current
      const changed = updateDraftForecast({
        draftPayload,
        forecastState,
        baselineState: progression.baseline_state || forecastState,
        key,
        field,
        value,
      })
      if (!changed) return current
      return {
        ...current,
        data: {
          ...draftData,
          draft: { ...draftData.draft, p_payload: changed.draftPayload, progression_state_id: null },
          progression: {
            ...progression,
            status: 'approval_required',
            can_commit: false,
            state_id: null,
            version: null,
            proposal: changed.forecastState,
            display_state: changed.forecastState,
            reasons: ['Kladden er ændret og skal godkendes igen.'],
            approval_error: null,
          },
        },
      }
    })
  }

  function setDraftForecastOverrideReason(key, reason) {
    setWeekDraft(current => {
      const draftData = current?.data
      const progression = draftData?.progression
      const forecastState = progression?.proposal || progression?.display_state
      if (!forecastState) return current
      const nextState = updateForecastOverrideReason(forecastState, key, reason)
      return {
        ...current,
        data: {
          ...draftData,
          progression: {
            ...progression,
            proposal: nextState,
            display_state: nextState,
            approval_error: null,
          },
        },
      }
    })
  }

  function visSkrivefejl(hvad, error) {
    showFlash(coachTabCleanup ? `${hvad} blev ikke gemt. Prøv igen.` : `Kunne ikke gemme ${hvad.toLowerCase()}: ${error.message}`, 'error')
  }

  // 3598: ugenummeret skal være et helt tal fra 1 og op, som ingen anden uge bruger (højst 2147483647).
  // Ellers gemmes intet, og coachen får én besked.
  function gyldigtUgenummer(raw, ownId = null) {
    const text = String(raw ?? '').trim()
    const num = /^\d+$/.test(text) ? Number(text) : NaN
    if (Number.isSafeInteger(num) && num >= 1 && num <= 2147483647 && !weeks.some(w => w.id !== ownId && Number(w.week_number) === num)) return num
    showFlash('Ugenummeret skal være et helt tal fra 1 til 2147483647, som ikke er brugt.', 'error')
    return null
  }

  function addWeek() {
    return enGangAdGangen(selectedAthlete.id, addWeekEnGang)
  }

  async function addWeekEnGang() {
    const nextNum = weeks.length > 0 ? Math.max(...weeks.map(w => w.week_number)) + 1 : 1
    const weekNumber = String(weekForm.week_number ?? '').trim() ? gyldigtUgenummer(weekForm.week_number) : nextNum
    if (weekNumber == null) return false
    const { data: ny, error } = await supabase.from('weeks').insert({
      athlete_id: selectedAthlete.id,
      week_number: weekNumber,
      block_name: weekForm.block_name || null,
      coach_note: weekForm.coach_note || null,
      block_description: weekForm.block_description || null,
      start_date: weekForm.start_date || null,
    }).select().single()
    if (error) { visSkrivefejl('Ugen', error); return }
    setAddingWeek(false)
    // 3097: den nye uge åbner selv, så coachen kan tilføje træning uden et ekstra tryk.
    if (ny?.id) setOpenWeekId(ny.id)
    setWeekForm({ week_number: '', block_name: '', coach_note: '', block_description: '', start_date: '' })
    await fetchWeeks(selectedAthlete.id)
  }

  async function updateWeek(weekId) {
    const weekNumber = gyldigtUgenummer(weekForm.week_number, weekId)
    if (weekNumber == null) return false
    const { error } = await supabase.from('weeks').update({
      week_number: weekNumber,
      block_name: weekForm.block_name || null,
      coach_note: weekForm.coach_note || null,
      block_description: weekForm.block_description || null,
      start_date: weekForm.start_date || null,
    }).eq('id', weekId)
    if (error) { visSkrivefejl('Ugen', error); return }
    setEditingWeek(null)
    fetchWeeks(selectedAthlete.id)
  }

  // Genererer tomme uger ud fra blockPlan for en atlet. Default = den valgte atlet
  // (Program-fanen), men kan kaldes med en athleteId fra kalenderen.
  function generateWeeksFromPlan(athleteId = selectedAthlete?.id) {
    if (!athleteId || !planStartDate || !blockPlan.length) return
    return enGangAdGangen(athleteId, () => generateWeeksFromPlanEnGang(athleteId))
  }

  async function generateWeeksFromPlanEnGang(athleteId) {
    // Find atletens eksisterende uger fra den rigtige kilde (Program-fane vs kalender).
    const existing = athleteId === selectedAthlete?.id ? weeks : (calendarWeeks[athleteId] || [])
    const nextNum = existing.length > 0 ? Math.max(...existing.map(w => w.week_number)) + 1 : 1
    const antalUger = blockPlan.reduce((sum, block) => sum + (Number(block.weeks) || 1), 0)
    if (!Number.isSafeInteger(nextNum) || !Number.isSafeInteger(antalUger) || nextNum + antalUger - 1 > 2147483647) {
      showFlash('Ugenummeret skal være et helt tal fra 1 til 2147483647. Der blev ikke oprettet uger.', 'error')
      return
    }
    const rows = []
    let weekNum = nextNum
    let currentDate = addCalendarDays(planStartDate, 0)
    if (!currentDate) return
    for (const block of blockPlan) {
      for (let i = 0; i < (block.weeks || 1); i++) {
        rows.push({
          athlete_id: athleteId,
          week_number: weekNum++,
          block_name: block.name || null,
          start_date: currentDate,
          coach_note: null,
          block_description: block.description || blockPurpose(block.name),
        })
        currentDate = addCalendarDays(currentDate, 7)
      }
    }
    const { error } = await supabase.from('weeks').insert(rows)
    if (error) { visSkrivefejl('Ugerne', error); return }
    setShowBlockPlanner(false)
    setCalBlockAthlete(null)
    if (athleteId === selectedAthlete?.id) await fetchWeeks(athleteId)
    await fetchCalendarWeeks(athletes.map(a => a.id))
    fetchAthleteWeekSummaries(athletes.map(a => a.id))
  }

  // Planassistenten har ingen skriveadgang: den erstatter kun det lokale, redigerbare udkast.
  function applyPeriodizationSuggestion() {
    const suggestion = buildPeriodizationSuggestion({
      focus: planAssistantFocus,
      startDate: planStartDate,
      competitionDate: selectedAthlete?.competition_date,
    })
    if (!suggestion.ok) {
      showFlash(suggestion.reason, 'error')
      return
    }
    setBlockPlan(suggestion.blocks.map((block, index) => ({ id: Date.now() + index, ...block })))
    showFlash(suggestion.reason, 'success')
  }

  // Opretter ÉN tom uge (ingen sessioner/øvelser) for en atlet med en eksplicit
  // startdato — bruges når coachen klikker på en tom celle i kalender-tidslinjen.
  // week_number udledes af kalderen (se onEmptyCellClick) så ugen lægger sig præcis
  // hvor der blev klikket og holder anker-modellen konsistent. Samme insert-form
  // som addWeek/generateWeeksFromPlan.
  async function createCalendarWeek(athleteId, weekNumber, isoDate) {
    const { error } = await supabase.from('weeks').insert({
      athlete_id: athleteId,
      week_number: weekNumber,
      block_name: null,
      coach_note: null,
      block_description: null,
      start_date: isoDate,
    })
    if (error) { visSkrivefejl('Ugen', error); return }
    await fetchCalendarWeeks(athletes.map(a => a.id))
    fetchAthleteWeekSummaries(athletes.map(a => a.id))
    if (selectedAthlete?.id === athleteId) fetchWeeks(athleteId)
    showFlash('Uge oprettet — åbn atleten for at lægge øvelser ind.')
  }

  // Åbn kalender-blok-byggeren for en atlet; seed startdato efter deres sidste daterede uge (ellers i dag).
  function openCalBlockBuilder(a) {
    const wks = calendarWeeks[a.id] || []
    setPlanStartDate(nextWeekStartDate(wks))
    setCalBlockAthlete({ id: a.id, name: a.name })
  }

  function deleteWeekLegacy(weekId) {
    askConfirm('Slet denne uge og alle dens træninger?', async () => {
      const { error } = await supabase.from('weeks').delete().eq('id', weekId)
      if (error) { showFlash(`Ugen blev ikke slettet: ${error.message}`, 'error'); return }
      if (openWeekId === weekId) setOpenWeekId(null)
      fetchWeeks(selectedAthlete.id)
    })
  }

  function deleteWeek(weekId) {
    if (programCopyEnabled !== true) return deleteWeekLegacy(weekId)
    const week = weeks.find(w => w.id === weekId)
    if (!week || !selectedAthlete) return
    askConfirm(`Slet uge ${week.week_number} med alle pas og øvelser? Du kan fortryde i 10 sekunder. Lukker du oversigten inden fristen, annulleres sletningen.`, () => {
      weekDeletionQueue.schedule({
        weekId, weekNumber: week.week_number, athleteName: selectedAthlete.name,
        remove: async () => {
          const { error } = await supabase.from('weeks').delete().eq('id', weekId)
          if (error) throw error
        },
        onDeleted: () => {
          setWeeks(current => current.coachRead ? Object.assign(current.filter(w => w.id !== weekId), { coachRead: current.coachRead, ...(current.readEvidence ? { readEvidence: current.readEvidence } : {}) }) : current.filter(w => w.id !== weekId))
          fetchCalendarWeeks(athletes.map(a => a.id))
          fetchAthleteWeekSummaries(athletes.map(a => a.id))
        },
        onError: () => showFlash(`Uge ${week.week_number} kunne ikke slettes. Prøv igen.`, 'error'),
      })
    })
  }

  function addSession(weekId) {
    return enGangAdGangen(weekId, () => addSessionEnGang(weekId))
  }

  async function addSessionEnGang(weekId) {
    const week = weeks.find(w => w.id === weekId)
    const nextOrder = naesteOrden(week?.sessions, 'session_order')
    const { data: ny, error } = await supabase.from('sessions').insert({
      week_id: weekId,
      title: sessionForm.title || 'Træning',
      session_order: nextOrder,
      weekday: sessionForm.weekday ?? null,
    }).select().single()
    if (error) { visSkrivefejl('Træningen', error); return }
    setAddingSession(null)
    // 3101: den nye træning åbner selv, så coachen kan tilføje øvelse uden et ekstra tryk.
    if (ny?.id) setOpenSessionId?.(ny.id)
    setSessionForm({ title: '', weekday: null })
    await fetchWeeks(selectedAthlete.id)
  }

  async function updateSession(sessionId) {
    // 3562: tom eller blank titel beholder passets gamle titel i stedet for at gemme et pas uden navn.
    const gammel = (weeks || []).flatMap(w => w.sessions || []).find(s => s.id === sessionId)
    const title = (sessionForm.title || '').trim() ? sessionForm.title : (gammel?.title || 'Træning')
    const { error } = await supabase.from('sessions').update({ title, weekday: sessionForm.weekday ?? null }).eq('id', sessionId)
    if (error) { visSkrivefejl('Træningen', error); return }
    setEditingSession(null)
    fetchWeeks(selectedAthlete.id)
  }

  function deleteSession(sessionId) {
    askConfirm('Slet denne træning?', async () => {
      const { error } = await supabase.from('sessions').delete().eq('id', sessionId)
      if (error) { showFlash(coachTabCleanup ? 'Træningen blev ikke slettet. Prøv igen.' : `Kunne ikke slette træningen: ${error.message}`, 'error'); return }
      if (openSessionId === sessionId) setOpenSessionId(null)
      fetchWeeks(selectedAthlete.id)
    })
  }

  async function reorderSession(weekId, sessionId, direction) {
    const week = weeks.find(w => w.id === weekId)
    const sorted = [...(week?.sessions || [])].sort((a, b) => (a.session_order - b.session_order) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    const idx = sorted.findIndex(s => s.id === sessionId)
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return
    ;[sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]]
    // Renummerér HELE ugen fortløbende (0,1,2,...). Robust selv når flere dage
    // delte samme session_order — en simpel ombytning af to ens værdier ville
    // ellers ikke ændre noget (årsag til at logget-importerede uger sad fast).
    const results = await Promise.all(sorted.map((sn, i) =>
      sn.session_order === i ? null : supabase.from('sessions').update({ session_order: i }).eq('id', sn.id)))
    const failed = results.find(r => r?.error)
    if (failed) showFlash(coachTabCleanup ? 'Rækkefølgen blev ikke gemt. Prøv igen.' : `Kunne ikke gemme rækkefølgen: ${failed.error.message}`, 'error')
    fetchWeeks(selectedAthlete.id)
  }

  async function reorderExercise(sessionId, exerciseId, direction) {
    const session = weeks.flatMap(w => w.sessions || []).find(s => s.id === sessionId)
    const sorted = [...(session?.exercises || [])].sort((a, b) => (a.exercise_order - b.exercise_order) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    const idx = sorted.findIndex(e => e.id === exerciseId)
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return
    ;[sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]]
    // Samme robuste renummerering som for dage (mod dublerede exercise_order).
    const results = await Promise.all(sorted.map((ex, i) =>
      ex.exercise_order === i ? null : supabase.from('exercises').update({ exercise_order: i }).eq('id', ex.id)))
    const failed = results.find(r => r?.error)
    if (failed) showFlash(coachTabCleanup ? 'Rækkefølgen blev ikke gemt. Prøv igen.' : `Kunne ikke gemme rækkefølgen: ${failed.error.message}`, 'error')
    fetchWeeks(selectedAthlete.id)
  }

  function copySessionToWeek(session, targetWeekId) {
    return enGangAdGangen(targetWeekId, () => copySessionToWeekEnGang(session, targetWeekId))
  }

  async function copySessionToWeekEnGang(session, targetWeekId) {
    // 3592: øvelserne skrives i én indsættelse (alt eller intet). Fejler den, slettes det nye pas igen.
    // Kan det ikke slettes, huskes det, og næste forsøg genbruger det i stedet for at lave et pas mere.
    const targetWeek = weeks.find(w => w.id === targetWeekId)
    const halvKey = `${session.id ?? session.title}>${targetWeekId}`
    const halvId = halvtKopieretPas.get(halvKey)
    const fyldt = (targetWeek?.sessions || []).some(s => s.id === halvId && (s.exercises || []).length)
    const genbrug = halvId && !fyldt ? { id: halvId } : null
    halvtKopieretPas.delete(halvKey)
    let newSession = genbrug
    if (!newSession) {
      const nextOrder = naesteOrden(targetWeek?.sessions, 'session_order')
      const { data, error: sessionError } = await supabase.from('sessions').insert({
        week_id: targetWeekId,
        title: session.title,
        session_order: nextOrder,
        weekday: session.weekday ?? null,
      }).select().single()
      if (sessionError || !data) { visSkrivefejl('Passet', sessionError || { message: 'ingen svar' }); return }
      newSession = data
    }
    const rows = (session.exercises || []).map(ex => ({
      session_id: newSession.id,
      name: ex.name,
      sets: ex.sets,
      reps: ex.reps,
      intensity: ex.intensity,
      note: ex.note,
      recommended_weight: ex.recommended_weight ?? null,
      exercise_order: ex.exercise_order,
    }))
    const { error } = rows.length ? await supabase.from('exercises').insert(rows) : { error: null }
    if (error) {
      // 3743: 0 slettede rækker (fx afvist af adgangsregler) tæller ikke som slettet.
      const { data: slettet, error: sletError } = await supabase.from('sessions').delete().eq('id', newSession.id).select('id')
      const sletFejl = sletError || (Array.isArray(slettet) && slettet.length === 0)
      if (sletFejl) halvtKopieretPas.set(halvKey, newSession.id)
      showFlash(sletFejl
        ? 'Passet blev kun oprettet uden øvelser. Prøv igen, så fyldes samme pas.'
        : 'Passet blev ikke kopieret. Prøv igen.', 'error')
      await fetchWeeks(selectedAthlete.id)
      return
    }
    setCopyingSession(null)
    await fetchWeeks(selectedAthlete.id)
  }

  function copyExerciseToSession(ex, targetSessionId) {
    return enGangAdGangen(targetSessionId, () => copyExerciseToSessionEnGang(ex, targetSessionId))
  }

  async function copyExerciseToSessionEnGang(ex, targetSessionId) {
    const targetSession = weeks.flatMap(w => w.sessions || []).find(s => s.id === targetSessionId)
    const nextOrder = naesteOrden(targetSession?.exercises, 'exercise_order')
    const { error } = await supabase.from('exercises').insert({
      session_id: targetSessionId,
      name: ex.name,
      sets: ex.sets,
      reps: ex.reps,
      intensity: ex.intensity,
      note: ex.note,
      recommended_weight: ex.recommended_weight ?? null,
      exercise_order: nextOrder,
    })
    if (error) { visSkrivefejl('Øvelsen', error); return }
    setCopyingExercise(null)
    await fetchWeeks(selectedAthlete.id)
  }


  async function addLibraryExercise() {
    if (!libraryAddForm.name.trim()) return
    await supabase.from('exercise_library').insert({
      coach_id: session.user.id,
      name: libraryAddForm.name.trim(),
      category: libraryAddForm.category || 'Accessory',
    })
    setAddingLibraryEx(false)
    setLibraryAddForm({ name: '', category: 'Accessory' })
    fetchExerciseLibrary()
  }

  async function updateLibraryExercise(id) {
    if (!libraryEditForm.name.trim()) return
    const oldName = exerciseLibrary.find(e => e.id === id)?.name
    const newName = libraryEditForm.name.trim()
    const libRes = await supabase.from('exercise_library').update({ name: newName, category: libraryEditForm.category }).eq('id', id)
    if (libRes.error) { visSkrivefejl('Navnet', libRes.error); return }
    if (oldName && oldName !== newName) {
      const exRes = await supabase.from('exercises').update({ name: newName }).eq('name', oldName)
      const prRes = await supabase.from('personal_records').update({ exercise_name: newName }).eq('exercise_name', oldName)
      const failed = exRes.error || prRes.error
      if (failed) {
        showFlash(`Navnet er ændret i biblioteket, men ikke overalt: ${failed.message}. Prøv at omdøbe igen.`, 'error')
        fetchExerciseLibrary()
        return
      }
    }
    setEditingLibraryEx(null)
    fetchExerciseLibrary()
  }

  function deleteLibraryExercise(id) {
    askConfirm('Slet øvelse fra biblioteket?', async () => {
      const { error } = await supabase.from('exercise_library').delete().eq('id', id)
      if (error) { showFlash(`Øvelsen blev ikke slettet fra biblioteket: ${error.message}`, 'error'); return }
      fetchExerciseLibrary()
    })
  }

  async function addToLibraryQuick(name) {
    const { error } = await supabase.from('exercise_library').insert({
      coach_id: session.user.id,
      name,
      category: 'Accessory',
    })
    if (error) { visSkrivefejl('Øvelsen i biblioteket', error); return }
    fetchExerciseLibrary()
  }

  function canonicalName(typed) {
    if (!typed.trim()) return ''
    const lower = typed.trim().toLowerCase()
    const match = exerciseLibrary.find(e => e.name.toLowerCase() === lower)
    return match ? match.name : typed.trim()
  }

  function buildIntensity() {
    const v = exerciseForm.intensity.trim()
    if (!v) return null
    if (exerciseForm.intensityPrefix === 'RPE') return `RPE ${v}`
    if (exerciseForm.intensityPrefix === '%') return `${v}%`
    // "Tid": coachen skriver bare et tal → gem som "N sek" (atlet-appens stopur
    // forstår det via parseDuration). Hvis coachen selv tilføjer enhed/tekst
    // (fx "30 pr side"), bevares det.
    if (exerciseForm.intensityPrefix === 'Tid') return /\d\s*(sek|sec|min|s)\b/i.test(v) ? v : `${v} sek`
    return v
  }

  function parseIntensity(stored) {
    if (!stored) return { intensityPrefix: 'RPE', intensity: '' }
    if (stored.startsWith('RPE ')) return { intensityPrefix: 'RPE', intensity: stored.slice(4) }
    if (stored.endsWith('%')) return { intensityPrefix: '%', intensity: stored.slice(0, -1) }
    // Ren "N sek" → vis igen som Tid med bare tallet
    const m = stored.match(/^(\d+)\s*sek$/i)
    if (m) return { intensityPrefix: 'Tid', intensity: m[1] }
    return { intensityPrefix: 'Fri tekst', intensity: stored }
  }

  function addExercise(sessionId, { next = false } = {}) {
    return enGangAdGangen(sessionId, () => addExerciseEnGang(sessionId, next))
  }

  async function addExerciseEnGang(sessionId, next) {
    const week = weeks.find(w => w.sessions?.some(s => s.id === sessionId))
    const session = week?.sessions?.find(s => s.id === sessionId)
    const nextOrder = naesteOrden(session?.exercises, 'exercise_order')
    const { error } = await supabase.from('exercises').insert({
      session_id: sessionId,
      name: canonicalName(exerciseForm.name) || 'Øvelse',
      sets: parseInt(exerciseForm.sets) || null,
      reps: exerciseForm.reps || null,
      intensity: buildIntensity(),
      note: exerciseForm.note || null,
      exercise_order: nextOrder,
    })
    if (error) { visSkrivefejl('Øvelsen', error); return false }
    // "Tilføj og næste" lader formularen stå åben i samme pas, tom.
    if (!next) setAddingExercise(null)
    setExerciseForm({ name: '', sets: '', reps: '', intensity: '', intensityPrefix: 'RPE', note: '' })
    await fetchWeeks(selectedAthlete.id)
    return true
  }

  // 3731: sætantal er tomt (null) eller et helt tal over 0; alt andet er ugyldigt og gemmes ikke.
  function saetantal(vaerdi) {
    const t = String(vaerdi ?? '').trim()
    if (!t) return null
    return /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : undefined
  }

  // 2904: et objekt som andet argument ({ sets } eller { reps }) gemmer det direkte fra øvelsesrækken
  // med samme fejl som formularen; formularen står uberørt.
  // 3731: kun det rettede felt sendes, så en ældre visning ikke skriver gamle værdier tilbage.
  async function updateExercise(exerciseId, direkte) {
    let felter
    if (direkte) {
      const ex = (weeks || []).flatMap(w => w.sessions || []).flatMap(x => x.exercises || []).find(e => e.id === exerciseId)
      if (!ex) return false
      felter = {}
      if ('sets' in direkte) felter.sets = saetantal(direkte.sets)
      if ('reps' in direkte) felter.reps = direkte.reps || null
    } else {
      // 3562: tomt eller blankt navn beholder øvelsens gamle navn.
      const gammel = (weeks || []).flatMap(w => w.sessions || []).flatMap(x => x.exercises || []).find(e => e.id === exerciseId)
      felter = {
        name: canonicalName(exerciseForm.name) || gammel?.name || 'Øvelse',
        sets: saetantal(exerciseForm.sets),
        reps: exerciseForm.reps || null,
        intensity: buildIntensity(),
        note: exerciseForm.note || null,
      }
    }
    if (felter.sets === undefined && 'sets' in felter) {
      showFlash('Sæt skal være et helt tal over 0. Intet er gemt.', 'error')
      return false
    }
    if (!Object.keys(felter).length) return false
    const { error } = await supabase.from('exercises').update(felter).eq('id', exerciseId)
    if (error) { visSkrivefejl('Øvelsen', error); return false }
    if (!direkte) setEditingExercise(null)
    fetchWeeks(selectedAthlete.id)
    return true
  }

  // 2509: sletningen udskydes 8 s; Fortryd stopper uret og henter ugerne igen (se exerciseDeletion.js).
  // Lukkes fanen inden da, er intet slettet, så ingen log eller øvelse kan tabes.
  function deleteExercise(exerciseId) {
    const ex = (weeks || []).flatMap(w => w.sessions || []).flatMap(x => x.exercises || []).find(e => e.id === exerciseId)
    const athleteId = selectedAthlete?.id
    const without = current => {
      const next = current.map(w => ({ ...w, sessions: (w.sessions || []).map(x => ({ ...x, exercises: (x.exercises || []).filter(e => e.id !== exerciseId) })) }))
      return current.coachRead ? Object.assign(next, { coachRead: current.coachRead, ...(current.readEvidence ? { readEvidence: current.readEvidence } : {}) }) : next
    }
    exerciseDeletion.schedule({
      id: exerciseId, name: ex?.name || '',
      remove: async () => {
        const { error } = await supabase.from('exercises').delete().eq('id', exerciseId)
        if (error) throw error
      },
      onDeleted: () => { if (athleteId) fetchWeeks(athleteId) },
      onUndone: () => { if (athleteId) fetchWeeks(athleteId) },
      onError: error => {
        showFlash(coachTabCleanup ? 'Øvelsen blev ikke slettet. Prøv igen.' : `Kunne ikke slette øvelsen: ${error?.message || 'Prøv igen.'}`, 'error')
        if (athleteId) fetchWeeks(athleteId)
      },
    })
    setWeeks?.(without)
  }

  // ORDRE 2506: et tal som andet argument gemmer det direkte ("+2,5 kg" ved
  // Anbefalet) ad samme vej og med samme fejl; et åbent vægtfelt bliver stående.
  async function saveRecommendedWeight(exerciseId, direkte) {
    const input = direkte === undefined ? recommendedInput : String(direkte)
    const val = parseInputNumber(input)
    if (val === null && !optionalInput(input)) { showFlash('Brug en gyldig vægt.', 'error'); return }
    const request = supabase.from('exercises').update({ recommended_weight: val }).eq('id', exerciseId)
    const { error } = await (coachTabCleanup ? Promise.resolve(request).catch(() => ({ error: true })) : request)
    if (error) { showFlash(coachTabCleanup ? 'Vægten blev ikke gemt. Prøv igen.' : `Kunne ikke gemme: ${error.message}`, 'error'); return }
    if (direkte === undefined) setEditingRecommended(null)
    fetchWeeks(selectedAthlete.id)
  }

  async function copyWeekLegacy(weekId) {
    if (kopiererUge) return false
    const week = weeks.find(w => w.id === weekId)
    if (!week) return false
    kopiererUge = true
    setCopyingWeek?.(true)
    try {
      return await kopierUge(week)
    } finally {
      kopiererUge = false
      setCopyingWeek?.(false)
    }
  }

  async function kopierUge(week) {
    const nextNum = Math.max(...weeks.map(w => w.week_number)) + 1
    const { data: newWeek, error: weekError } = await supabase.from('weeks').insert({
      athlete_id: selectedAthlete.id,
      week_number: nextNum,
      block_name: week.block_name,
      coach_note: week.coach_note,
      block_description: week.block_description,
      start_date: nextWeekStartDate(weeks),
    }).select().single()
    // Ordre 3725: afvist uge sagde intet; false nulstiller knappens kopifokus.
    if (weekError || !newWeek) { visSkrivefejl('Ugen', weekError || { message: 'ingen svar' }); return false }
    let kopiFejl = null
    let foersteNyePas = null // ordre 2500: første pas i den nye uge står åbent, så første ret er ét tryk kortere
    for (const session of (week.sessions || [])) {
      const { data: newSession, error: passFejl } = await supabase.from('sessions').insert({
        week_id: newWeek.id,
        title: session.title,
        session_order: session.session_order,
        // ORDRE 428 (C1): ugedagen følger med, ellers ved atletens
        // ugestrimmel ikke, hvornår passene ligger.
        weekday: session.weekday ?? null,
      }).select().single()
      if (passFejl || !newSession) { kopiFejl = kopiFejl || passFejl || { message: 'ingen svar' }; continue }
      {
        if (!foersteNyePas || (session.session_order ?? 0) < foersteNyePas.order) foersteNyePas = { id: newSession.id, order: session.session_order ?? 0 }
        for (const ex of (session.exercises || [])) {
          const { error: oevFejl } = await supabase.from('exercises').insert({
            session_id: newSession.id,
            name: ex.name,
            sets: ex.sets,
            reps: ex.reps,
            intensity: ex.intensity,
            note: ex.note,
            exercise_order: ex.exercise_order,
            // ORDRE 428 (C1): anbefalet vægt følger med, så coachen kun
            // retter det, der ændres (før: alle vægte skulle skrives igen).
            recommended_weight: ex.recommended_weight ?? null,
          })
          if (oevFejl) kopiFejl = kopiFejl || oevFejl
        }
      }
    }
    fetchWeeks(selectedAthlete.id)
    if (kopiFejl) {
      showFlash(`Ugen er kun delvist kopieret: ${kopiFejl.message}. Tjek ugen, før du går videre.`, 'error')
      return
    }
    setOpenWeekId(newWeek.id)
    if (foersteNyePas) setOpenSessionId?.(foersteNyePas.id)
    // Ordre 3725: et afvist pas eller en afvist øvelse gav før "Uge kopieret" over en halv uge.
    if (mangler) showFlash(coachTabCleanup ? 'Ugen er oprettet, men pas eller øvelser mangler. Tjek ugen og tilføj dem igen.' : `Ugen er oprettet, men pas eller øvelser mangler: ${mangler.message}. Tjek ugen og tilføj dem igen.`, 'error')
    else if (coachTabCleanup) showFlash('Uge kopieret. Du kan rette alt.', 'success')
    return true
  }

  async function copyWeek(weekId, progression = 'none') {
    if (programCopyEnabled !== true) return copyWeekLegacy(weekId)
    const week = weeks.find(w => w.id === weekId)
    if (!week) return false
    return copyWeeks([week], progression)
  }

  async function copyBlock(firstWeekId, progression = 'none') {
    if (programCopyEnabled !== true) return false
    const phase = computePhases([...weeks].sort((a, b) => a.week_number - b.week_number))
      .find(p => p.weeks[0].id === firstWeekId)
    if (!phase) return false
    return copyWeeks(phase.weeks, progression, copyBlockName(phase.name, weeks))
  }

  async function copyWeeks(sourceWeeks, progression, blockName) {
    if (kopiererUge || !selectedAthlete?.id) return false
    if (weekDeletionQueue?.hasPending()) {
      showFlash('Vent på sletning eller fortryd først.', 'error')
      return false
    }
    kopiererUge = true
    setCopyingWeek?.(true)
    const athleteId = selectedAthlete.id
    const isCurrent = () => !currentProgramAthleteRef || currentProgramAthleteRef.current === athleteId
    try {
      const created = await copyProgramWeeks({
        client: supabase, athleteId, existingWeeks: weeks, sourceWeeks, progression, blockName,
      })
      if (isCurrent()) {
        await fetchWeeks(athleteId)
        if (isCurrent()) {
          const lastPhase = computePhases(weeks).at(-1)
          const joinsLast = !blockName && lastPhase?.name === (sourceWeeks[0].block_name || null)
          setProgramBlockStart(joinsLast ? lastPhase.weeks[0].week_number : created[0].week_number)
          setOpenWeekId(created[0].id)
        }
      }
      fetchCalendarWeeks(athletes.map(a => a.id))
      fetchAthleteWeekSummaries(athletes.map(a => a.id))
      const skipped = skippedProgressions(sourceWeeks, progression).length
      showFlash(`${blockName ? 'Blok' : 'Uge'} kopieret.${skipped ? ` Ret selv ${skipped} hovedøvelser uden progression.` : ' Du kan rette alt.'}`, 'success')
      return true
    } catch (error) {
      if (isCurrent()) await fetchWeeks(athleteId)
      showFlash(coachTabCleanup ? 'Kopieringen fejlede. Prøv igen.' : error.message || 'Kopieringen fejlede. Prøv igen.', 'error')
      return false
    } finally {
      kopiererUge = false
      setCopyingWeek?.(false)
    }
  }

  // "Sæt datoer" (ordre 204, commit 2): forbereder previewet, rører ingen data endnu.
  function previewWeekDateFill() {
    setWeekDateFill({ rows: fillMissingWeekDates(weeks), saving: false })
  }

  // Gemmer previewet med samme skrive-kald som resten af uge-redigeringen
  // (supabase.from('weeks').update(...).eq('id', ...), jf. "Gem tilknytninger").
  async function applyWeekDateFill() {
    if (!weekDateFill?.rows?.length) { setWeekDateFill(null); return }
    setWeekDateFill(current => ({ ...current, saving: true }))
    const svar = await Promise.all(weekDateFill.rows.map(row =>
      supabase.from('weeks').update({ start_date: row.start_date }).eq('id', row.id)
    ))
    setWeekDateFill(null)
    fetchWeeks(selectedAthlete.id)
    // 3700: en afvist skrivning hed før "N uger fik en dato"; genindlæsningen viser, hvad der står.
    const fejl = svar.find(r => r?.error)?.error
    if (fejl) { visSkrivefejl('Datoerne', fejl); return }
    showFlash(`${weekDateFill.rows.length} uge${weekDateFill.rows.length !== 1 ? 'r' : ''} fik en dato`, 'success')
  }

  return {
    programActiveStart, programShownWeeks, gotoWeek, sessionLogStatus, setBlockStartDate, snoozeAthlete,
    approveDraftProgressionState, editDraftForecast, setDraftForecastOverrideReason, addWeek, updateWeek, generateWeeksFromPlan,
    applyPeriodizationSuggestion, createCalendarWeek, openCalBlockBuilder, deleteWeek, addSession, updateSession,
    deleteSession, reorderSession, reorderExercise, copySessionToWeek, copyExerciseToSession, addLibraryExercise,
    updateLibraryExercise, deleteLibraryExercise, addToLibraryQuick, canonicalName, buildIntensity, parseIntensity,
    addExercise, updateExercise, deleteExercise, saveRecommendedWeight, copyWeek, copyBlock, previewWeekDateFill,
    applyWeekDateFill,
  }
}
