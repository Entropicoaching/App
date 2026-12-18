// u8d: lukkede prøve-loadere tillader ingen ny import; samme regel som danskTal.mjs.
const komma = value => String(value ?? '').replace(/(\d)\.(\d)/, '$1,$2')
import { dataEnoughEnabled, dataAllowed, dataMessage } from '../dataEnough.mjs'
// Program-fanen (ugeplan, sessioner, øvelsesformular) — udskilt fra
// Dashboard.jsx (ordre 130 · commit 2) som sin egen lazy-loadede chunk, så
// atletlisten og check-in-gennemgangen ikke skal hente program-redigeringen
// for at boote. Ren udflytning af JSX'en fra "activeTab === 'program'"-
// blokken - ingen logikændring, kun frie variable gjort eksplicitte som props.
import { supabase } from '../supabase.js'
import { isWarmupExercise, toggleWarmupName } from '../entropi2/session/opvarmning/opvarmningBlok.mjs'
import { draftExerciseForForecast, FORECAST_FIELD_LABELS } from '../progressionDraft.js'
import { blockPurpose, withBlockPurposes } from '../periodizationAssistant.js'
import { targetPrescriptionForExercise } from '../../supabase/functions/_shared/progressionState.js'
import { BLOCK_NAMES, BLOCK_PRESETS, blockColor, computePhases, currentWeekNo, WEEKDAYS_LONG, s } from '../dashboardShared.js'
import { nextWeekStartDate } from '../weekDates.js'
import { justeringTekst, laesUdkastFejl, udkastDage, udkastTilAfsendelse } from './naesteUgeUdkast.js'
import { useEffect, useRef, useState } from 'react'
import ProgramCopyOptions from './ProgramCopyOptions.jsx'
import { DEFAULT_PROGRAM_COPY } from './programCopy.js'
import CoachPlanCopy from './CoachPlanCopy.jsx'
import { DEFAULT_COACH_PLAN_COPY } from './coachPlanCopy.mjs'
import { activateOnKey, cancelRecommended, restoreRecommendedFocus } from './coachAccessibility.mjs'
import UgeFeedbackKort from './UgeFeedbackKort.jsx'
import VideoCoachNote from './VideoCoachNote.jsx'
import CoachProgramTools from '../entropi2/coach/blokplan/CoachProgramTools.mjs'
import CoachAtletUgeStatus from '../entropi2/coach/CoachAtletUgeStatus2626.mjs'
import * as Entropi2 from '../entropi2/flag.mjs'
import { vaelgAutoAabning, danskUgedag } from './programAutoAabning3005.mjs'
import { findKopieretUge } from './programKopiFokus3069.mjs'
import { naesteTraeningsugeValg } from './naesteTraeningsuge.js'
import { UgeReviewNaesteOpsummering, UgeReviewForslag4406 } from '../entropi2/coach/ugeReviewNaeste4406.mjs'

function coachTabState(value, athleteId, enabled) {
  if (enabled !== true) return 'ready'
  const read = value?.coachRead
  if (!read || (athleteId != null && read.athleteId !== athleteId) || read.current?.() === false) return 'loading'
  return read.state
}

// Kept local so the existing closed test/import graphs and the OFF path stay intact.
function CoachReadStatus({ value, athleteId, enabled, label }) {
  const state = coachTabState(value, athleteId, enabled)
  if (state === 'ready') return null
  const failed = state === 'error' || state === 'incomplete'
  const message = state === 'incomplete' ? `${label} er kun delvist hentet.`
    : failed ? `${label} kunne ikke hentes.` : `Henter ${label.toLocaleLowerCase('da-DK')}…`
  return <div role={failed ? 'alert' : 'status'} style={{ padding: '1rem 0', color: failed ? '#e0a555' : '#7a7770' }}>
    {message}{failed && <button type="button" onClick={() => value.coachRead.retry()} style={{ marginLeft: '0.75rem', minHeight: '44px' }}>Prøv igen</button>}
  </div>
}

// Ordre 1547: logget-procenten fra den tidligere ugerække står nu på ugens kort i listen.
function loggetProcent(week, logs) {
  const total = (week.sessions || []).flatMap(x => x.exercises || []).reduce((acc, e) => acc + (e.sets || 0), 0)
  const logged = (logs || []).filter(log => !log.skipped && log.exercises?.sessions?.weeks?.week_number === week.week_number).length
  return total > 0 && logged > 0 ? `${Math.round(logged / total * 100)} % logget` : ''
}

// Ordre 2921: sidste ikke sprungne log (København-dag) som "Sidste log: 3. dec.". Samme regel som sidsteLog i entropi2/coach/hvemTraenede2921.mjs;
// de lukkede prøve-loadere tillader ingen ny import her. null, før logs er hentet.
const LOG_MAANEDER = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
function sidsteLogTekst(logs, klar) {
  if (!klar || !Array.isArray(logs)) return null
  const dag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' })
  let nyeste = null
  for (const log of logs) {
    if (!log || log.skipped === true || typeof log.logged_at !== 'string' || !Number.isFinite(Date.parse(log.logged_at))) continue
    const d = dag.format(new Date(log.logged_at))
    if (!nyeste || d > nyeste) nyeste = d
  }
  return nyeste ? { dag: nyeste, tekst: `Sidste log: ${Number(nyeste.slice(8, 10))}. ${LOG_MAANEDER[Number(nyeste.slice(5, 7)) - 1]}` } : { dag: null, tekst: 'Intet logget endnu' }
}

// Ordre 4270 (Marc 12. dec.: coach- og feedbacksiden udvikles): atletens vurdering og note under passet med datoen for passets
// seneste log, så coachen ikke skal lede under Mere og Log. Lokal, fordi de lukkede prøve-loadere ikke tillader ny import.
// pasNoteLinje:start
function pasNoteLinje(session, athleteLogs) {
  const note = String(session?.athlete_comment ?? '').trim()
  const tal = Number(session?.athlete_rating)
  const vurdering = Number.isInteger(tal) && tal >= 1 && tal <= 5 ? `${tal} af 5` : ''
  if (!note && !vurdering) return null
  const tider = (Array.isArray(athleteLogs) ? athleteLogs : []).filter(l => l?.exercises?.session_id === session.id && l.logged_at)
    .map(l => Date.parse(l.logged_at)).filter(Number.isFinite)
  const dato = tider.length ? new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'Europe/Copenhagen' }).format(new Date(Math.max(...tider))) : ''
  return `Atleten${dato ? ` ${dato}` : ''}: ${[vurdering, note].filter(Boolean).join(' · ')}`
}
// pasNoteLinje:slut

// 2904: sæt- og rep-tallet i øvelsesrækken rettes direkte: tryk, skriv, Enter eller blur gemmer, Escape fortryder.
function TalFelt({ ex, felt, onGem, mobil }) {
  const [aaben, setAaben] = useState(false)
  const [vaerdi, setVaerdi] = useState('')
  const ref = useRef({ faerdig: false, gemmer: false })
  const erSaet = felt === 'sets'
  const tekst = erSaet ? `${ex.sets} sæt` : ` × ${ex.reps}`
  const knap = { background: 'none', border: 'none', padding: 0, margin: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', borderBottom: '1px dotted #7a7770', display: 'inline-flex', alignItems: 'center', ...(mobil ? { minHeight: 44, minWidth: 44 } : {}) }
  if (!aaben) return (
    <button type="button" aria-label={erSaet ? `Ret sæt for ${ex.name}` : `Ret reps for ${ex.name}`} style={knap}
      onClick={() => { ref.current = { faerdig: false, gemmer: false }; setVaerdi(String(erSaet ? ex.sets : ex.reps)); setAaben(true) }}>{tekst}</button>
  )
  const afslut = async gem => {
    if (ref.current.faerdig) return
    ref.current.faerdig = true
    const ny = vaerdi.trim()
    // 3476: tomt felt (og sæt der ikke er et helt tal over 0) gemmes ikke som null; forrige værdi står.
    if (!gem || ny === String(erSaet ? ex.sets : ex.reps) || !ny || (erSaet && !(/^\d+$/.test(ny) && Number(ny) > 0))) { setAaben(false); return }
    ref.current.gemmer = true
    const ok = await onGem(erSaet ? { sets: ny } : { reps: ny })
    ref.current.gemmer = false
    if (ok) setAaben(false); else ref.current.faerdig = false
  }
  return (
    <input aria-label={erSaet ? `Sæt for ${ex.name}` : `Reps for ${ex.name}`} value={vaerdi} autoFocus inputMode={erSaet ? 'numeric' : 'text'}
      style={{ ...s.fieldInput, width: '4.5rem', fontSize: '16px', padding: '0.2rem 0.4rem', ...(mobil ? { minHeight: 44, boxSizing: 'border-box' } : {}) }}
      onChange={e => setVaerdi(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); afslut(true) } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); afslut(false) } }}
      onBlur={() => { if (!ref.current.gemmer) afslut(true) }} />
  )
}

export default function ProgramTab({
  coachTabCleanup = false, addExercise, addingExercise, addingSession, addingWeek, addSession, addWeek,
  applyPeriodizationSuggestion, applyWeekDateFill,
  approveDraftProgressionState, approvingProgression, assignEdits, athleteLogs, bestLog,
  blockPlan, copyExerciseToSession, copyingExercise, copyingSession, copySessionToWeek, copyWeek, copyBlock, copyingWeek, pendingWeekDeletes = [],
  deleteExercise, deleteSession, deleteWeek, editDraftForecast, editingExercise, editingRecommended,
  editingSession, editingWeek, exFormRow, fetchWeeks, generateWeeksFromPlan, gotoWeek, isMobile,
  openSessionId, openWeekId, parseIntensity, planAssistantFocus, planStartDate, previewWeekDateFill, programActiveStart,
  programBlockStart, programShownWeeks, recommendedInput, renameValue, renamingBlock, reorderExercise, reorderSession,
  saveRecommendedWeight, selectedAthlete, sendingDraft, sessionForm, sessionLogStatus, setAddingExercise,
  setAddingSession, setAddingWeek, setAssignEdits, setBlockPlan, setCopyingExercise,
  setCopyingSession, setDraftForecastOverrideReason, setEditingExercise, setEditingRecommended,
  setEditingSession, setEditingWeek, setExerciseForm, setOpenSessionId, setOpenWeekId,
  setPlanAssistantFocus, setPlanStartDate, setProgramBlockStart, setRecommendedInput,
  setRenameValue, setRenamingBlock, setSendingDraft, setSessionForm, setShowBlockPlanner,
  setWeekDateFill, setWeekDraft, setWeekForm, showBlockPlanner, showFlash, updateExercise, updateSession,
  updateWeek, weekdayPicker, weekDateFill, weekDraft, weekForm, weeks: allWeeks,
  videoCoachNotes = [],
  coachPlanCopyEnabled = DEFAULT_COACH_PLAN_COPY,
  programCopyEnabled = DEFAULT_PROGRAM_COPY,
  coachProgramToolsEnabled = Entropi2.DEFAULT_ENTROPI2,
}) {
  const kraeverGodkendelse = weekDraft?.data?.progression?.status === 'approval_required' && !!weekDraft.data.progression.proposal
  const recommendedReturn = useRef(null)
  // 3476: uge-, trænings- og øvelsesformularen deler state fra Dashboard. Kun én af hver slags er åben ad gangen,
  // og et gem kører én gang, også ved to hurtige tryk; næste tryk virker, når det første er færdigt.
  const iGang = useRef(new Set())
  const enGang = async (noegle, gem) => {
    if (iGang.current.has(noegle)) return false
    iGang.current.add(noegle)
    try { return await gem() } finally { iGang.current.delete(noegle) }
  }
  const copyAthleteRef = useRef(null)
  copyAthleteRef.current = selectedAthlete?.id
  const [copyRequest, setCopyRequest] = useState(null)
  const copyFormAthleteRef = useRef(selectedAthlete?.id)
  if (copyFormAthleteRef.current !== selectedAthlete?.id) {
    copyFormAthleteRef.current = selectedAthlete?.id
    setCopyRequest(null)
  }
  const [blockToCopy, setBlockToCopy] = useState('')
  const [toolsRequested, setToolsRequested] = useState(false)
  // Ordre 2483 (Marc 28. nov.: forbedr coach view): åbner atletens aktuelle uge og dagens træning én gang pr. atlet,
  // så en rettelse koster 3 tryk i stedet for 5. Lukker coachen ugen, åbnes den ikke igen.
  const autoAabnet = useRef(null)
  useEffect(() => {
    const id = selectedAthlete?.id
    if (!id || autoAabnet.current === id || openWeekId || !Array.isArray(allWeeks) || !allWeeks.length) return
    if (allWeeks.some(w => w.athlete_id && w.athlete_id !== id)) return
    // Ordre 3005: er ugen slut (søndag eller alt logget), åbnes næste uge. Alt-logget kræver hentede logs.
    const iDag = danskUgedag()
    const logsKlar = coachTabState(athleteLogs, id, coachTabCleanup) === 'ready'
    if (!logsKlar && iDag !== 6 && coachTabState(athleteLogs, id, coachTabCleanup) === 'loading') return
    const valg = vaelgAutoAabning({ weeks: allWeeks, aktuelNr: currentWeekNo(allWeeks), iDag, erLogget: x => logsKlar && sessionLogStatus(x).kind === 'done' })
    autoAabnet.current = id
    if (!valg) return
    setOpenWeekId(valg.week.id)
    if (valg.session) setOpenSessionId(valg.session.id)
  }, [selectedAthlete?.id, allWeeks, openWeekId, athleteLogs])
  // Ordre 3069: efter "Kopiér seneste uge" åbnes den nye uge og dens første træning og rulles i syne.
  const kopiFokus = useRef(null)
  const [kopiRul, setKopiRul] = useState(null)
  useEffect(() => {
    const fokus = kopiFokus.current
    if (!fokus || fokus.athleteId !== selectedAthlete?.id || !Array.isArray(allWeeks)) return
    const valg = findKopieretUge({ foerIds: fokus.foerIds, weeks: allWeeks })
    if (!valg) return
    kopiFokus.current = null
    setOpenWeekId(valg.week.id)
    if (valg.session) { setOpenSessionId(valg.session.id); setKopiRul(valg.session.id) }
  }, [allWeeks, selectedAthlete?.id])
  useEffect(() => {
    if (!kopiRul) return
    const knap = document.querySelector(`[data-hav-vaegt="${kopiRul}"]`)
    if (!knap) return
    setKopiRul(null)
    knap.scrollIntoView?.({ block: 'center' })
  }, [kopiRul, openSessionId, allWeeks])
  const pendingIds = new Set((programCopyEnabled === true ? pendingWeekDeletes : []).map(entry => entry.weekId))
  const weeks = programCopyEnabled === true ? allWeeks.filter(w => !pendingIds.has(w.id)) : allWeeks
  const phases = computePhases(weeks)
  const copyPhase = phases.find(p => p.weeks[0].id === blockToCopy)
    || phases.find(p => p.weeks[0].week_number === programActiveStart()) || phases.at(-1)
  const copyDisabled = copyingWeek || (programCopyEnabled === true && pendingWeekDeletes.length > 0)
  const requestedWeeks = copyRequest?.kind === 'block'
    ? phases.find(p => p.weeks[0].id === copyRequest.weeks[0].id)?.weeks
    : weeks.filter(w => w.id === copyRequest?.weeks[0].id)
  const request = programCopyEnabled === true && copyFormAthleteRef.current === copyRequest?.athleteId && copyRequest?.athleteId === selectedAthlete?.id && requestedWeeks?.length
    ? { ...copyRequest, weeks: requestedWeeks } : null
  const requestCopy = (kind, sourceWeeks) => setCopyRequest({ kind, weeks: sourceWeeks, athleteId: selectedAthlete.id })
  const logsReady = coachTabState(athleteLogs, selectedAthlete?.id, coachTabCleanup) === 'ready'
  // Ordre 2921: sidste log fra de logs, fanen allerede har hentet; intet vises, før læsningen er klar.
  const sidsteLogLinje = sidsteLogTekst(athleteLogs, logsReady)
  const naesteUge = selectedAthlete?.id && weeks.every(w => !w.athlete_id || w.athlete_id === selectedAthlete.id)
    ? naesteTraeningsugeValg(weeks, new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())) : null
  if (coachTabState(allWeeks, selectedAthlete?.id, coachTabCleanup) !== 'ready') return <CoachReadStatus value={allWeeks} athleteId={selectedAthlete?.id} enabled={coachTabCleanup} label="Program" />
  return (
              <div>
                {/* Ordre 2626: Mangler ny uge og Sendt er foldet på forsiden (2566m); atletens side siger det selv. */}
                {/* Ordre 4406: fra ugereviewet; lille opsummering, forslag og vejen til næste atlet. */}
                <UgeReviewNaesteOpsummering athleteId={selectedAthlete?.id} weeks={weeks} openWeekId={openWeekId} setOpenWeekId={setOpenWeekId} copyWeek={programCopyEnabled === true && pendingWeekDeletes.length > 0 ? undefined : copyWeek} copyingWeek={copyingWeek} />
                <CoachAtletUgeStatus weeks={weeks} day={new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())} />
                {/* Ordre 4384: næste træningsuge fra mandagen efter i dag med ét tryk; samme kopi som Kopiér seneste uge, den nye uge åbnes. */}
                {naesteUge && <section aria-label="Næste træningsuge" data-naeste-traeningsuge={naesteUge.start} style={{ border: '1px solid rgba(200,146,58,0.35)', padding: '0.75rem 1rem', margin: '0 0 1rem' }}>
                  <div role="heading" aria-level={3} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#c8923a' }}>Næste træningsuge</div>
                  <p style={{ margin: '0.4rem 0 0.6rem', color: '#edeae2', fontSize: '0.9rem' }}>{naesteUge.tekst} Alt kan rettes bagefter, og uge {naesteUge.kilde.week_number} ændres ikke.</p>
                  <button type="button" style={{ ...s.btnPrimary, minHeight: 44, opacity: copyDisabled ? 0.5 : 1 }} disabled={!!copyDisabled} aria-busy={!!copyingWeek} onClick={async () => {
                    kopiFokus.current = { foerIds: new Set(allWeeks.map(w => w.id)), athleteId: selectedAthlete?.id }
                    if ((await copyWeek(naesteUge.kilde.id, 'none', { startDate: naesteUge.start })) === false) kopiFokus.current = null
                  }}>{copyingWeek ? 'Laver ugen …' : naesteUge.knap}</button>
                </section>}
                {sidsteLogLinje && <div data-sidste-log={sidsteLogLinje.dag || 'ingen'} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#b8b4a8', margin: '-0.5rem 0 1rem' }}>{sidsteLogLinje.tekst}</div>}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.5rem' }}>
                  <div role="heading" aria-level={2} aria-label={weeks.length ? `Program: ${weeks.length} uger` : 'Program: ingen uger endnu'} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#7a7770' }}>
                    {weeks.length ? `${weeks.length} uge${weeks.length !== 1 ? 'r' : ''}` : (!addingWeek && 'Ingen uger endnu')}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    {weeks.length > 0 && <button aria-expanded={showBlockPlanner} style={{ ...s.btnGhost, color: showBlockPlanner ? '#c8923a' : '#7a7770', borderColor: showBlockPlanner ? 'rgba(200,146,58,0.4)' : undefined }} onClick={() => {
                      if (!showBlockPlanner) {
                        setPlanStartDate(nextWeekStartDate(allWeeks))
                        setAssignEdits(Object.fromEntries(weeks.map(w => [w.id, w.block_name || ''])))
                      }
                      setShowBlockPlanner(p => !p)
                    }}>
                      Periodiseringsplan
                    </button>}
                    {(programCopyEnabled === true || coachPlanCopyEnabled !== true) && weeks.length > 0 && (
                      <button style={{ ...s.btnGhost, opacity: copyDisabled ? 0.5 : 1 }} disabled={!!copyDisabled} aria-busy={!!copyingWeek} onClick={async () => { kopiFokus.current = { foerIds: new Set(allWeeks.map(w => w.id)), athleteId: selectedAthlete?.id }; if ((await copyWeek(weeks[weeks.length - 1].id)) === false) kopiFokus.current = null }}>
                        {programCopyEnabled === true ? (copyingWeek ? 'Kopierer...' : 'Kopiér seneste uge') : (copyingWeek ? 'Kopierer ugen …' : 'Kopiér seneste uge →')}
                      </button>
                    )}
                    {weeks.some(w => !w.start_date) && (
                      <button style={s.btnGhost} onClick={previewWeekDateFill}>
                        Sæt datoer
                      </button>
                    )}
                    {weeks.length > 0 && (
                      <button
                        style={{ ...s.btnGhost, color: weekDraft ? '#c8923a' : '#7a7770', borderColor: weekDraft ? 'rgba(200,146,58,0.4)' : undefined }}
                        aria-busy={!!weekDraft?.loading} aria-expanded={!!weekDraft} disabled={weekDraft?.loading}
                        onClick={async () => {
                          if (weekDraft) { setWeekDraft(null); return }
                          setWeekDraft({ loading: true })
                          if (coachTabCleanup) {
                            const athleteId = selectedAthlete.id
                            try {
                              const { data, error } = await supabase.functions.invoke('draft-next-week', { body: { mode: 'preview', athlete_id: athleteId } })
                              if (copyAthleteRef.current !== athleteId) return
                              const fejl = error || data?.error || !data?.draft ? await laesUdkastFejl({ data, error }) : null
                              if (copyAthleteRef.current !== athleteId) return
                              setWeekDraft(fejl ? { error: fejl } : { data })
                            } catch {
                              if (copyAthleteRef.current === athleteId) setWeekDraft({ error: 'Udkastet kunne ikke dannes. Prøv igen.' })
                            }
                            return
                          }
                          const { data, error } = await supabase.functions.invoke('draft-next-week', {
                            body: { mode: 'preview', athlete_id: selectedAthlete.id },
                          })
                          if (error || data?.error) {
                            let msg = data?.error || error?.message || 'Ukendt fejl'
                            try { const body = await error?.context?.json(); if (body?.error) msg = body.error } catch { /* behold msg */ }
                            setWeekDraft({ error: msg })
                          } else setWeekDraft({ data })
                        }}
                      >
                        {weekDraft?.loading ? 'Genererer…' : '⚡ Generér næste uge'}
                      </button>
                    )}
                    {!(addingWeek && !weeks.length) && <button style={s.btnPrimary} onClick={() => {
                      setAddingWeek(true)
                      setEditingWeek(null)
                      setWeekForm({ week_number: '', block_name: '', coach_note: '', block_description: '', start_date: nextWeekStartDate(weeks) })
                    }}>
                      + Ny uge
                    </button>}
                  </div>
                </div>

                <CoachPlanCopy key={selectedAthlete?.id || 'none'} enabled={programCopyEnabled === true ? false : coachPlanCopyEnabled}
                  weeks={weeks} athleteId={selectedAthlete?.id} openWeekId={openWeekId}
                  onSent={id => { if (copyAthleteRef.current !== selectedAthlete?.id) return; fetchWeeks(selectedAthlete.id); setOpenWeekId(id); showFlash('Ugen er sendt til atleten', 'success') }} />

                {request && <ProgramCopyOptions
                  key={`${request.athleteId}-${request.kind}-${request.weeks[0].id}`}
                  request={request} weeks={allWeeks} busy={!!copyingWeek}
                  onCopy={request.kind === 'block' ? copyBlock : copyWeek}
                  onCancel={() => setCopyRequest(null)}
                />}

                {/* Sæt datoer-panel: preview af udfyldte start_date'er før gem, rører ingen daterede uger */}
                {weekDateFill && (
                  <div style={{ background: '#1c1c18', border: '1px solid rgba(200,146,58,0.3)', padding: '1.25rem', marginBottom: '1.5rem' }}>
                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#c8923a', marginBottom: '0.75rem' }}>
                      Sæt datoer · {weekDateFill.rows.length} uge{weekDateFill.rows.length !== 1 ? 'r' : ''} mangler en dato
                    </div>
                    {weekDateFill.rows.length === 0 ? (
                      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', marginBottom: '0.85rem' }}>
                        Ingen uger mangler en dato.
                      </div>
                    ) : (
                      <div style={{ marginBottom: '0.85rem' }}>
                        {weekDateFill.rows.map(row => (
                          <div key={row.id} style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#edeae2', lineHeight: 1.9, borderBottom: '1px solid rgba(237,234,226,0.06)', padding: '0.15rem 0' }}>
                            <span>Uge {row.week_number}</span>
                            <span style={{ color: '#c8923a' }}>{new Date(row.start_date + 'T12:00:00').toLocaleDateString('da-DK', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button style={s.btnGhost} disabled={weekDateFill.saving} onClick={() => setWeekDateFill(null)}>Annuller</button>
                      <button style={s.btnPrimary} disabled={weekDateFill.saving || weekDateFill.rows.length === 0} onClick={applyWeekDateFill}>
                        {weekDateFill.saving ? 'Gemmer…' : `Gem ${weekDateFill.rows.length} dato${weekDateFill.rows.length !== 1 ? 'er' : ''}`}
                      </button>
                    </div>
                  </div>
                )}

                {/* Auto-udkast panel (draft-next-week edge function) */}
                {weekDraft && !weekDraft.loading && (
                  <div style={{ background: '#1c1c18', border: '1px solid rgba(200,146,58,0.3)', padding: '1.25rem', marginBottom: '1.5rem' }}>
                    {weekDraft.error ? (
                      <>
                        <div role="alert" style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#e05555', lineHeight: 1.6, marginBottom: '0.75rem' }}>{weekDraft.error}</div>
                        <button style={s.btnGhost} onClick={() => setWeekDraft(null)}>Luk</button>
                      </>
                    ) : (
                      <>
                        <div role="status" aria-live="polite" style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#c8923a', marginBottom: '0.75rem' }}>
                          Udkast: uge {weekDraft.data.draft.p_payload.week} · start {weekDraft.data.draft.start_date}
                        </div>
                        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', marginBottom: '0.85rem' }}>
                          Kopieret fra uge {weekDraft.data.source_week.week_number} ({weekDraft.data.source_week.block_name || 'uden blok'})
                          {' · '}{weekDraft.data.draft.p_payload.sessions.length} sessioner
                        </div>
                        {/* Ordre 4197: næste uges dage, øvelser, sæt og kg; intet er sendt, før coachen vælger */}
                        <div data-udkast-dage="4197" style={{ marginBottom: '0.85rem' }}>
                          {udkastDage(weekDraft.data.draft.p_payload).map(dag => (
                            <div key={dag.key} style={{ padding: '0.45rem 0', borderTop: '1px solid rgba(237,234,226,0.08)' }}>
                              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#c8923a', lineHeight: 1.6 }}>{dag.dag} · {dag.pas}</div>
                              {dag.oevelser.map((linje, i) => (
                                <div key={i} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#edeae2', lineHeight: 1.6 }}>{linje}</div>
                              ))}
                            </div>
                          ))}
                          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', lineHeight: 1.5, marginTop: '0.35rem' }}>Udkastet er ikke sendt. Atleten ser det først, når du sender det til atleten.</div>
                        </div>
                        {weekDraft.data.planned_target && (
                          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#6cba6c', lineHeight: 1.5, marginTop: '-0.45rem', marginBottom: '0.85rem' }}>
                            Planlagt måluge · {weekDraft.data.planned_target.block_name || 'uden blok'}
                            {weekDraft.data.planned_target.block_description ? ` — ${weekDraft.data.planned_target.block_description}` : ''}
                          </div>
                        )}
                        {weekDraft.data.progression && (() => {
                          const progression = weekDraft.data.progression
                          const proposal = progression.proposal
                          const forecastState = progression.display_state || proposal
                          const rawForecast = forecastState?.expected_progression?.exercises || []
                          if (coachTabCleanup && (!rawForecast.length || !['approval_required', 'approved_for_draft'].includes(progression.status))) return null
                          const forecast = dataAllowed('D69', { rows: rawForecast }) ? rawForecast : []
                          const statusLabel = progression.status === 'approved_for_draft'
                            ? 'Godkendt for dette udkast'
                            : progression.status === 'approval_required'
                              ? 'Kræver godkendelse'
                              : 'Mangler kontekst'
                           const decisionLabel = {
                             increase: 'stigning', decrease: 'reduktion', repeat: 'gentag', hold: 'hold', manual_load: 'manuel vægt',
                           }
                           return (
                             <div style={{ marginBottom: '0.85rem', padding: '0.75rem', border: '1px solid rgba(200,146,58,0.28)', background: 'rgba(200,146,58,0.06)' }}>
                               <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.42rem' }}>
                                 <div style={{ ...s.fieldLabel, color: '#c8923a' }}>{dataAllowed('D69', { rows: rawForecast }) ? 'Forventet progression' : dataMessage('D69')}</div>
                                 <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: progression.can_commit ? '#6cba6c' : '#c8923a' }}>{statusLabel}</div>
                               </div>
                               <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', lineHeight: 1.45, marginBottom: '0.6rem' }}>
                                 Ret kladden her. En manuel ændring kræver begrundelse. Godkend og send godkender og sender i ét tryk.
                               </div>
                               {progression.reasons?.filter(reason => !(progression.status === 'approval_required' && /^Ingen godkendt progressionstilstand findes endnu/.test(reason))).map((reason, index) => (
                                 <div key={index} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#c8923a', lineHeight: 1.55, marginBottom: '0.28rem' }}>⚠ {reason}</div>
                               ))}
                               {progression.approval_error && (
                                 <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#e05555', lineHeight: 1.55, marginBottom: '0.28rem' }}>{progression.approval_error}</div>
                               )}
                               {forecast.map(item => {
                                 const draftExercise = draftExerciseForForecast(weekDraft.data.draft.p_payload, item.key)
                                 if (!draftExercise) return null
                                 const prescription = item.expected?.prescription || targetPrescriptionForExercise(draftExercise)
                                 const override = item.override
                                 const missingReason = override && !String(override.reason || '').trim()
                                 return (
                                   <div key={item.key} style={{ padding: '0.65rem 0', borderTop: '1px solid rgba(237,234,226,0.08)' }}>
                                     <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#d8d4ca', lineHeight: 1.55, marginBottom: '0.45rem' }}>
                                       {item.session_label}: {item.exercise_name} · {decisionLabel[item.expected?.decision] || 'review'}
                                     </div>
                                     <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(88px, 1fr))', gap: '0.45rem' }}>
                                       <label style={{ ...s.fieldLabel, color: '#7a7770' }}>Sæt
                                         <input style={{ ...s.fieldInput, marginTop: '0.2rem', padding: '0.35rem 0.45rem' }} type="number" min="1" step="1" value={prescription.set_count} disabled={approvingProgression} onChange={e => editDraftForecast(item.key, 'sets', e.target.value)} />
                                       </label>
                                       <label style={{ ...s.fieldLabel, color: '#7a7770' }}>Reps
                                         <input style={{ ...s.fieldInput, marginTop: '0.2rem', padding: '0.35rem 0.45rem' }} value={prescription.reps || ''} disabled={approvingProgression} onChange={e => editDraftForecast(item.key, 'reps', e.target.value)} />
                                       </label>
                                       <label style={{ ...s.fieldLabel, color: '#7a7770' }}>Vægt (kg)
                                         <input style={{ ...s.fieldInput, marginTop: '0.2rem', padding: '0.35rem 0.45rem' }} type="number" min="0" step="0.5" value={prescription.load_kg ?? ''} disabled={approvingProgression} onChange={e => editDraftForecast(item.key, 'load_kg', e.target.value)} />
                                       </label>
                                       <label style={{ ...s.fieldLabel, color: '#7a7770' }}>RPE
                                         <input style={{ ...s.fieldInput, marginTop: '0.2rem', padding: '0.35rem 0.45rem' }} type="number" min="0" max="10" step="0.5" value={prescription.rpe_target ?? ''} disabled={approvingProgression} onChange={e => editDraftForecast(item.key, 'rpe_target', e.target.value)} />
                                       </label>
                                     </div>
                                     {override && (
                                       <div style={{ marginTop: '0.5rem' }}>
                                         <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#c8923a', marginBottom: '0.2rem' }}>
                                           Manuel ændring: {override.fields.map(field => FORECAST_FIELD_LABELS[field]).join(', ')}
                                         </div>
                                         <input
                                           style={{ ...s.fieldInput, borderColor: missingReason ? 'rgba(224,85,85,0.72)' : undefined, padding: '0.4rem 0.5rem' }}
                                           aria-label={`Begrundelse for ændringen: ${item.exercise_name}`}
                                           aria-required="true"
                                           aria-invalid={missingReason}
                                           placeholder="Begrundelse for ændringen"
                                           value={override.reason || ''}
                                           disabled={approvingProgression}
                                           onChange={e => setDraftForecastOverrideReason(item.key, e.target.value)}
                                         />
                                         {missingReason && <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#e05555', marginTop: '0.2rem' }}>Begrundelse kræves før godkendelse.</div>}
                                       </div>
                                     )}
                                   </div>
                                 )
                               })}
                              {!progression.can_commit && !(progression.status === 'approval_required' && proposal) && (
                                <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', marginTop: '0.5rem', lineHeight: 1.45 }}>Ugen kan ikke sendes, før forventningen er komplet og godkendt.</div>
                              )}
                            </div>
                          )
                        })()}
                        {weekDraft.data.changes.length > 0 ? (
                          <div style={{ marginBottom: '0.85rem' }}>
                            <div style={{ ...s.fieldLabel, marginBottom: '0.4rem' }}>Automatiske justeringer</div>
                            {weekDraft.data.changes.map((c, i) => (
                              <div key={i} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#edeae2', lineHeight: 1.7 }}>• {justeringTekst(c)}</div>
                            ))}
                          </div>
                        ) : (coachTabCleanup ? null : (
                          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', marginBottom: '0.85rem' }}>Ingen automatiske justeringer — ren kopi af kildeugen.</div>
                        ))}
                        {weekDraft.data.warnings.length > 0 && (
                          <div style={{ marginBottom: '0.85rem' }}>
                            {weekDraft.data.warnings.map((w, i) => (
                              <div key={i} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#c8923a', lineHeight: 1.7 }}>⚠ {w}</div>
                            ))}
                          </div>
                        )}
                        {coachTabCleanup && weekDraft.saveError && <div role="alert">{weekDraft.saveError}</div>}
                        {/* Ordre 4284: på telefonen står knaprækken fast over bundmenuen, mens udkastet er åbent, så Godkend og send ses uden rulning
                            efter en kg-ændring (sticky virker ikke, fordi en forælder har overflow). Pladsholderen holder de sidste linjer fri. */}
                        {isMobile && <div aria-hidden="true" style={{ height: 64 }} />}
                        <div data-udkast-knapper="4284" style={{ display: 'flex', gap: '0.5rem', ...(isMobile ? { position: 'fixed', left: 0, right: 0, bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))', zIndex: 140, background: '#1c1c18', borderTop: '1px solid rgba(237,234,226,0.12)', padding: '0.5rem 1rem' } : {}) }}>
                          <button style={s.btnPrimary} disabled={sendingDraft || approvingProgression || !(weekDraft.data.progression?.can_commit === true || kraeverGodkendelse)} onClick={async () => {
                            let draft = weekDraft.data.draft
                            if (weekDraft.data.progression?.can_commit !== true) {
                              // Ordre 4277: efter en kg-ændring godkender samme tryk først og sender så den godkendte kladde.
                              if (!kraeverGodkendelse) return
                              setSendingDraft(true)
                              draft = await approveDraftProgressionState()
                              if (!draft) { setSendingDraft(false); return }
                            } else setSendingDraft(true)
                            if (coachTabCleanup) {
                              const athleteId = selectedAthlete.id
                              try {
                                const { data, error } = await supabase.functions.invoke('draft-next-week', { body: { mode: 'commit', athlete_id: athleteId, payload: udkastTilAfsendelse(draft) } })
                                if (copyAthleteRef.current !== athleteId) return
                                if (error || data?.error || !data) throw Error('save failed')
                                const advarsel = typeof data.warning === 'string' ? data.warning.trim() : ''
                                if (advarsel) showFlash(`Ugen er gemt til atleten, men: ${advarsel}`, 'warning')
                                else showFlash('Ugen er gemt til atleten', 'success')
                                setWeekDraft(null)
                                fetchWeeks(athleteId)
                                // Ordre 4284: Forsiden genlæser ugerne, så "Programmet slutter" forsvinder uden genindlæsning.
                                window.dispatchEvent(new CustomEvent('entropi2:uge-gemt', { detail: { athleteId } }))
                              } catch {
                                if (copyAthleteRef.current === athleteId) setWeekDraft(current => ({ ...current, saveError: 'Ugen blev ikke gemt. Prøv igen.' }))
                              } finally { setSendingDraft(false) }
                              return
                            }
                            const { data, error } = await supabase.functions.invoke('draft-next-week', {
                              body: { mode: 'commit', athlete_id: selectedAthlete.id, payload: udkastTilAfsendelse(draft) },
                            })
                            setSendingDraft(false)
                            if (error || data?.error) {
                              let msg = data?.error || error?.message || 'Ukendt fejl'
                              try { const body = await error?.context?.json(); if (body?.error) msg = body.error } catch { /* behold msg */ }
                              setWeekDraft({ error: msg })
                              return
                            }
                            if (data?.progression_warning) showFlash(data.progression_warning, 'warning')
                            else if (data?.planned_week) showFlash(`Planlagt uge ${data.week_number} er udfyldt`, 'success')
                            else showFlash(`Uge ${data?.week_number || ''} er oprettet`, 'success')
                            setWeekDraft(null)
                            fetchWeeks(selectedAthlete.id)
                            window.dispatchEvent(new CustomEvent('entropi2:uge-gemt', { detail: { athleteId: selectedAthlete.id } }))
                          }}>
                            {sendingDraft ? 'Sender…' : weekDraft.data.draft.target_week_id ? 'Udfyld planlagt uge' : kraeverGodkendelse ? 'Godkend og send' : 'Send til atleten'}
                          </button>
                          <button style={s.btnGhost} disabled={sendingDraft} onClick={() => setWeekDraft(null)}>Annuller</button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Periodiseringsplan panel */}
                {showBlockPlanner && (() => {
                  const totalWeeks = blockPlan.reduce((s, b) => s + (b.weeks || 0), 0)
                  const endDate = totalWeeks > 0 && planStartDate
                    ? new Date(new Date(planStartDate + 'T12:00:00').getTime() + totalWeeks * 7 * 24 * 3600 * 1000 - 24 * 3600 * 1000)
                    : null
                  const compDate = selectedAthlete?.competition_date
                  const compDateObj = compDate ? new Date(compDate + 'T12:00:00') : null
                  const diffDays = endDate && compDateObj ? Math.round((compDateObj - endDate) / (24 * 3600 * 1000)) : null
                  const fmtD = d => d.toLocaleDateString('da-DK', { day: 'numeric', month: 'short', year: 'numeric' })
                  const fmtShort = d => d.toLocaleDateString('da-DK', { day: 'numeric', month: 'short' })
                  return (
                    <div style={{ background: '#1c1c18', border: '1px solid rgba(200,146,58,0.3)', padding: '1.25rem', marginBottom: '1.5rem' }}>
                      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#c8923a', marginBottom: '1rem' }}>Periodiseringsplan</div>

                      {/* Planassistent: udfylder kun det lokale blokudkast. Oprettelse sker altid separat nederst. */}
                      <div style={{ marginBottom: '1.25rem', padding: '0.85rem', border: '1px solid rgba(200,146,58,0.24)', background: 'rgba(200,146,58,0.055)' }}>
                        <div style={{ ...s.fieldLabel, marginBottom: '0.3rem', color: '#c8923a' }}>Planassistent — udkast</div>
                        <div style={{ fontSize: '0.7rem', color: '#98948a', lineHeight: 1.45, marginBottom: '0.65rem' }}>Laver kun et redigerbart blokudkast. Uger oprettes først nederst, når du vælger det.</div>
                        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <select aria-label="Planassistentens fokus" value={planAssistantFocus} onChange={e => setPlanAssistantFocus(e.target.value)} style={{ ...s.fieldSelect, minWidth: '142px', padding: '0.4rem 0.55rem', fontSize: '0.7rem' }}>
                            <option value="competition">Mod stævne</option>
                            <option value="strength">Grundstyrke</option>
                            <option value="offseason">Off-season</option>
                          </select>
                          <button style={{ ...s.btnGhost, fontSize: '0.7rem', padding: '0.4rem 0.7rem' }} onClick={applyPeriodizationSuggestion}>Lav forslag</button>
                          {planAssistantFocus === 'competition' && <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: compDate ? '#7a7770' : '#b36a58' }}>{compDate ? `Stævne: ${new Date(compDate + 'T12:00:00').toLocaleDateString('da-DK', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'Mangler stævnedato'}</span>}
                        </div>
                      </div>

                      {/* Skabeloner — hurtig-start, form videre efter behov */}
                      <div style={{ marginBottom: '1.25rem', paddingBottom: '1.25rem', borderBottom: '1px solid rgba(237,234,226,0.07)' }}>
                        <div style={{ ...s.fieldLabel, marginBottom: '0.5rem' }}>Skabelon — hurtig-start</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                          {BLOCK_PRESETS.map(preset => (
                            <button
                              key={preset.label}
                              onClick={() => setBlockPlan(withBlockPurposes(preset.blocks).map((b, i) => ({ id: Date.now() + i, ...b })))}
                              style={{ ...s.btnGhost, fontSize: '0.7rem', padding: '0.4rem 0.7rem', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.1rem', lineHeight: 1.2 }}
                            >
                              <span style={{ color: '#b8b4a8' }}>{preset.label}</span>
                              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', letterSpacing: '0.04em' }}>{preset.desc}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Eksisterende uger — tilknyt blokke */}
                      {weeks.length > 0 && (
                        <div style={{ marginBottom: '1.25rem', paddingBottom: '1.25rem', borderBottom: '1px solid rgba(237,234,226,0.07)' }}>
                          <div style={{ ...s.fieldLabel, marginBottom: '0.6rem' }}>Tilknyt blok til eksisterende uger</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '0.75rem' }}>
                            {weeks.map(w => (
                              <div key={w.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', minWidth: '52px' }}>Uge {w.week_number}</span>
                                {w.start_date && <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', minWidth: '80px' }}>{new Date(w.start_date + 'T12:00:00').toLocaleDateString('da-DK', { day: 'numeric', month: 'short' })}</span>}
                                <select
                                  aria-label={`Blok for uge ${w.week_number}`}
                                  value={assignEdits[w.id] ?? w.block_name ?? ''}
                                  onChange={e => setAssignEdits(p => ({ ...p, [w.id]: e.target.value }))}
                                  style={{ ...s.fieldSelect, padding: '0.25rem 0.5rem', fontSize: '0.7rem', flex: 1, maxWidth: '180px' }}
                                >
                                  <option value="">— ingen blok —</option>
                                  {BLOCK_NAMES.map(n => <option key={n} value={n}>{n}</option>)}
                                </select>
                              </div>
                            ))}
                          </div>
                          <button style={{ ...s.btnGhost, fontSize: '0.7rem', padding: '0.3rem 0.75rem' }} onClick={async () => {
                            const results = await Promise.all(weeks.map(w => {
                              const newName = assignEdits[w.id] !== undefined ? (assignEdits[w.id] || null) : (w.block_name || null)
                              if (newName === (w.block_name || null)) return Promise.resolve()
                              return supabase.from('weeks').update({ block_name: newName }).eq('id', w.id)
                            }))
                            const failed = results.find(r => r?.error)
                            if (failed) showFlash(`Kunne ikke gemme tilknytningerne: ${failed.error.message}`, 'error')
                            fetchWeeks(selectedAthlete.id)
                          }}>Gem tilknytninger</button>
                        </div>
                      )}

                      <div style={{ marginBottom: '1rem' }}>
                        <div style={s.fieldLabel}>Nye uger — startdato{weeks.length > 0 && <span style={{ color: '#4a4844', fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}> (fortsætter fra uge {Math.max(...weeks.map(w => w.week_number)) + 1})</span>}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                          <input aria-label="Nye uger, startdato" style={{ ...s.fieldInput, maxWidth: '180px' }} type="date" value={planStartDate} onChange={e => setPlanStartDate(e.target.value)} />
                          {/* Regn baglæns: sæt startdato så planen slutter ugen før stævnet.
                              Snap til mandag, så uge 1 starter på en normal træningsuge. */}
                          {compDate && totalWeeks > 0 && (
                            <button
                              style={{ ...s.btnGhost, fontSize: '0.7rem', padding: '0.4rem 0.75rem' }}
                              onClick={() => {
                                const comp = new Date(compDate + 'T12:00:00')
                                const start = new Date(comp.getTime() - totalWeeks * 7 * 24 * 3600 * 1000)
                                const dow = (start.getDay() + 6) % 7 // 0=mandag
                                start.setDate(start.getDate() - dow) // snap tilbage til mandag
                                setPlanStartDate(start.toISOString().slice(0, 10))
                              }}
                            >← Regn baglæns fra stævne</button>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
                        {blockPlan.map((block, i) => (
                          <div key={block.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <div style={{ width: '10px', height: '10px', borderRadius: '2px', background: blockColor(block.name), flexShrink: 0 }} />
                            <select
                              aria-label={`Blok ${i + 1}: navn`}
                              value={block.name}
                              onChange={e => setBlockPlan(p => p.map((b, j) => j === i ? { ...b, name: e.target.value, description: blockPurpose(e.target.value) } : b))}
                              style={{ ...s.fieldSelect, width: '160px', padding: '0.35rem 0.6rem', fontSize: '0.72rem' }}
                            >
                              {BLOCK_NAMES.map(n => <option key={n} value={n}>{n}</option>)}
                            </select>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <input
                                type="number" min="1" max="20"
                                aria-label={`Blok ${i + 1}: antal uger`}
                                value={block.weeks}
                                onChange={e => setBlockPlan(p => p.map((b, j) => j === i ? { ...b, weeks: Math.max(1, parseInt(e.target.value) || 1) } : b))}
                                style={{ ...s.fieldInput, width: '52px', padding: '0.35rem 0.5rem', fontSize: '0.72rem', textAlign: 'center' }}
                              />
                              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770' }}>uge{block.weeks !== 1 ? 'r' : ''}</span>
                            </div>
                            <button aria-label={`Fjern blok ${i + 1}`} onClick={() => setBlockPlan(p => p.filter((_, j) => j !== i))} style={{ background: 'none', border: 'none', color: '#4a4844', cursor: 'pointer', fontSize: '0.7rem', padding: '0.1rem 0.3rem' }}>✕</button>
                          </div>
                        ))}
                        <button
                          onClick={() => setBlockPlan(p => [...p, { id: Date.now(), name: BLOCK_NAMES[0], weeks: 2, description: blockPurpose(BLOCK_NAMES[0]) }])}
                          style={{ ...s.btnGhost, fontSize: '0.7rem', padding: '0.3rem 0.7rem', alignSelf: 'flex-start', marginTop: '0.25rem' }}
                        >+ Tilføj blok</button>
                      </div>

                      {/* Tidslinje */}
                      {totalWeeks > 0 && planStartDate && (
                        <div style={{ marginBottom: '1rem' }}>
                          <div style={{ display: 'flex', width: '100%', height: '32px', borderRadius: '2px', overflow: 'hidden', marginBottom: '0.5rem' }}>
                            {blockPlan.map((block) => {
                              const pct = (block.weeks / totalWeeks) * 100
                              return (
                                <div key={block.id} title={`${block.name}: ${block.weeks} uge${block.weeks !== 1 ? 'r' : ''}`}
                                  style={{ width: `${pct}%`, flexShrink: 0, background: blockColor(block.name), display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                                  {block.weeks >= 2 && <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#141410', fontWeight: 600, letterSpacing: '0.06em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '0 6px' }}>{block.name}</span>}
                                </div>
                              )
                            })}
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770' }}>{fmtShort(new Date(planStartDate + 'T12:00:00'))}</span>
                            {endDate && <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770' }}>slutter {fmtShort(endDate)}</span>}
                          </div>
                        </div>
                      )}

                      {/* Status */}
                      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', marginBottom: '1rem' }}>
                        <span style={{ color: '#7a7770' }}>Total: {totalWeeks} uger</span>
                        {endDate && <span style={{ color: '#7a7770' }}> · slutter {fmtD(endDate)}</span>}
                        {diffDays != null && (
                          <span style={{ marginLeft: '0.75rem', color: diffDays >= 0 ? '#6cba6c' : '#e05555', fontWeight: 600 }}>
                            {diffDays >= 0 ? `✓ ${diffDays} dage før stævne` : `⚠ ${Math.abs(diffDays)} dage efter stævne`}
                          </span>
                        )}
                        {!compDate && <span style={{ color: '#4a4844', marginLeft: '0.75rem' }}>— sæt stævnedato i Oversigt for tjek</span>}
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button style={s.btnGhost} onClick={() => setShowBlockPlanner(false)}>Luk</button>
                        <button style={s.btnPrimary} onClick={() => generateWeeksFromPlan()} disabled={!planStartDate || totalWeeks === 0}>
                          Opret {totalWeeks} uger
                        </button>
                      </div>
                    </div>
                  )
                })()}

                {/* Block overview grid */}
                {weeks.length > 0 && (() => {
                  const compDate = selectedAthlete?.competition_date
                  // Kalenderdage som calendarDate.weeksToCompetition (lukkede prøve-loadere tillader ingen ny import her).
                  const weeksToComp = compDate ? (() => { const dag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date()); const d = Math.round((Date.parse(compDate + 'T00:00:00Z') - Date.parse(dag + 'T00:00:00Z')) / 86400000); return Number.isNaN(d) ? null : d === 0 ? 1 : Math.ceil(d / 7) })() : null

                  const complianceByWeekNum = {}
                  for (const log of athleteLogs) {
                    const wn = log.exercises?.sessions?.weeks?.week_number
                    if (wn == null || log.skipped) continue
                    complianceByWeekNum[wn] = (complianceByWeekNum[wn] || 0) + 1
                  }

                  // Højeste ugenummer atleten faktisk har logget i = den uge de
                  // træner nu. Driver blok-fremdrift uafhængigt af start_date/sets
                  // (som ofte mangler), hvor den gamle rene dato-logik fejlede.
                  const loggedWeekNums = weeks.map(w => w.week_number).filter(wn => (complianceByWeekNum[wn] || 0) > 0)
                  const maxLoggedWk = loggedWeekNums.length ? Math.max(...loggedWeekNums) : null
                  // Foretræk daterede uger (samme "nu" som kalender + atlet); ellers logget fremdrift.
                  const currentWk = currentWeekNo(weeks, maxLoggedWk)

                  const phases = computePhases(weeks)

                  return (
                    <div style={{ marginBottom: '1.5rem' }}>
                      {compDate && weeksToComp != null && (
                        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: weeksToComp > 0 ? '#c8923a' : '#6cba6c', letterSpacing: '0.1em', marginBottom: '0.75rem' }}>
                          {weeksToComp > 0 ? `${weeksToComp} uger til stævne` : 'Stævne passeret'} · {new Date(compDate + 'T12:00:00').toLocaleDateString('da-DK', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </div>
                      )}

                      {/* Blok-tidslinje (overblik) */}
                      {phases.some(p => p.name) && (() => {
                        const today = new Date(); today.setHours(12, 0, 0, 0)
                        const fmt = ds => new Date(ds + 'T12:00:00').toLocaleDateString('da-DK', { day: 'numeric', month: 'short' })
                        return (
                          <div style={{ marginBottom: '1.25rem' }}>
                          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#4a4844', marginBottom: '0.6rem' }}>
                            Periodisering · klik ✎ for at omdøbe blok
                          </div>
                          <div style={{ display: 'flex', gap: '0.5rem', overflowX: 'auto', paddingBottom: '0.5rem' }}>
                            {phases.map((phase, pi) => {
                              const color = phase.name ? blockColor(phase.name) : '#7a7770'
                              const first = phase.weeks[0]
                              const last = phase.weeks[phase.weeks.length - 1]
                              const range = first.week_number === last.week_number
                                ? `uge ${first.week_number}`
                                : `uge ${first.week_number}–${last.week_number}`
                              const fd = first.start_date, ld = last.start_date
                              // Ordre 1653: ved én uge står de samme datoer i ugekortet lige under.
                              const dates = fd && ld && phase.weeks.length > 1
                                ? `${fmt(fd)} – ${fmt(new Date(new Date(ld + 'T12:00:00').getTime() + 6 * 86400000).toISOString().slice(0, 10))}`
                                : null
                              let isDone = false, isActive = false
                              if (currentWk != null) {
                                // Nuværende uge (dato-foretrukket, ellers logget fremdrift).
                                // Forbi blokken = fuldført; uge i blokken = aktiv.
                                isDone = last.week_number < currentWk
                                isActive = first.week_number <= currentWk && currentWk <= last.week_number
                              } else if (fd && ld) {
                                // Ingen logs endnu → fald tilbage til datoer hvis sat.
                                const blockStart = new Date(fd + 'T12:00:00')
                                const blockEnd = new Date(new Date(ld + 'T12:00:00').getTime() + 7 * 86400000)
                                isDone = today >= blockEnd
                                isActive = today >= blockStart && today < blockEnd
                              }
                              return (
                                <div
                                  key={pi}
                                  onClick={() => gotoWeek(first)}
                                  style={{
                                    minWidth: '128px', flexShrink: 0, cursor: 'pointer',
                                    background: isActive ? color + '1f' : '#1c1c18',
                                    border: `1px solid ${isActive ? color : isDone ? color + '55' : 'rgba(237,234,226,0.08)'}`,
                                    borderLeft: `3px solid ${phase.name ? color : 'rgba(237,234,226,0.15)'}`,
                                    padding: '0.7rem 0.8rem',
                                    opacity: !phase.name || (!isActive && !isDone) ? 0.78 : 1,
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
                                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: color, flexShrink: 0 }} />
                                    {renamingBlock === first.id ? (
                                      <input
 aria-label="Bloknavn"                                        autoFocus
                                        value={renameValue}
                                        onClick={e => e.stopPropagation()}
                                        onChange={e => setRenameValue(e.target.value)}
                                        onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setRenamingBlock(null) }}
                                        onBlur={async () => {
                                          const name = renameValue.trim() || null
                                          if (name !== (phase.name || null)) {
                                            const { error } = await supabase.from('weeks').update({ block_name: name }).in('id', phase.weeks.map(w => w.id))
                                            if (error) { showFlash(`Kunne ikke omdøbe blokken: ${error.message}`, 'error'); return }
                                            setRenamingBlock(null)
                                            fetchWeeks(selectedAthlete.id)
                                          } else setRenamingBlock(null)
                                        }}
                                        style={{ flex: 1, minWidth: 0, background: '#141410', border: `1px solid ${color}`, color: '#edeae2', fontSize: '0.78rem', padding: '2px 5px' }}
                                      />
                                    ) : (
                                      <>
                                        <span role="button" tabIndex={0} aria-label={`Gå til ${range}`} onKeyDown={activateOnKey} onClick={e => { e.stopPropagation(); gotoWeek(first) }} style={{ fontSize: '0.82rem', color: '#edeae2', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{phase.name || 'Uden blok'}</span>
                                        {isDone && <span style={{ color, fontSize: '0.7rem', lineHeight: 1 }}>✓</span>}
                                        {isActive && (
                                          <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: color === '#c8923a' ? '#e0ae5c' : color, border: `1px solid ${color}`, padding: '1px 4px', borderRadius: '2px' }}>nu</span>
                                        )}
                                        <button
                                          onClick={e => { e.stopPropagation(); setRenameValue(phase.name || ''); setRenamingBlock(first.id) }}
                                          aria-label={`Omdøb blok ${phase.name || range}`}
                                          title="Omdøb blok"
                                          style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#7a7770', cursor: 'pointer', fontSize: '0.7rem', padding: '0 2px', flexShrink: 0, ...(isMobile ? { minWidth: 44, minHeight: 32 } : {}) }}
                                        >✎</button>
                                      </>
                                    )}
                                  </div>
                                  {/* Ordre 2036: ved én uge står ugenummeret i ugekortet lige under. */}
                                  {phase.weeks.length > 1 && (
                                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.06em', textTransform: 'uppercase', color: '#7a7770' }}>
                                      {range} · {phase.weeks.length}u
                                    </div>
                                  )}
                                  {dates && (
                                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', marginTop: '0.18rem' }}>{dates}</div>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                          </div>
                        )
                      })()}

                      {/* Periodiserings-graf: volumen (søjler) + intensitet (linje) */}
                      {weeks.length >= 2 && (() => {
                        const today = new Date(); today.setHours(12, 0, 0, 0)
                        const weekData = weeks.map(w => {
                          const exs = (w.sessions || []).flatMap(s => s.exercises || [])
                          const sets = exs.reduce((a, e) => a + (e.sets || 0), 0)
                          let rpeSum = 0, rpeSets = 0
                          for (const e of exs) {
                            const txt = /rpe/i.test(e.intensity || '') ? e.intensity : ''
                            const m = /([0-9]+(?:[.,][0-9]+)?)/.exec(txt || '')
                            if (m && e.sets) { rpeSum += parseFloat(m[1].replace(',', '.')) * e.sets; rpeSets += e.sets }
                          }
                          let active = false
                          if (w.start_date) {
                            const ws = new Date(w.start_date + 'T12:00:00')
                            active = today >= ws && today < new Date(ws.getTime() + 7 * 86400000)
                          }
                          return { w, sets, avgRpe: rpeSets ? rpeSum / rpeSets : null, color: w.block_name ? blockColor(w.block_name) : '#7a7770', active }
                        })
                        const n = weekData.length
                        const hasRpe = weekData.some(d => d.avgRpe != null)
                        const maxSets = Math.max(1, ...weekData.map(d => d.sets))
                        const PAD_L = 8, PAD_R = 8, PAD_T = 12, PAD_B = 18
                        const colW = 40, H = 150
                        const W = PAD_L + PAD_R + n * colW
                        const chartH = H - PAD_T - PAD_B
                        const rpeMin = 5, rpeMax = 10
                        const cx = i => PAD_L + i * colW + colW / 2
                        const barW = Math.min(22, colW * 0.5)
                        const yVol = v => PAD_T + chartH * (1 - v / maxSets)
                        const yRpe = r => PAD_T + chartH * (1 - (Math.min(rpeMax, Math.max(rpeMin, r)) - rpeMin) / (rpeMax - rpeMin))
                        const rpePts = weekData.map((d, i) => d.avgRpe != null ? `${cx(i)},${yRpe(d.avgRpe)}` : null).filter(Boolean).join(' ')

                        return (
                          <div style={{ marginBottom: '1.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#4a4844' }}>Volumen &amp; intensitet</span>
                              <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770' }}>
                                <span style={{ width: '8px', height: '8px', background: 'rgba(237,234,226,0.3)' }} /> sæt/uge
                              </span>
                              {hasRpe && (
                                <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770' }}>
                                  <span style={{ width: '12px', height: '2px', background: '#c8923a' }} /> ø RPE
                                </span>
                              )}
                            </div>
                            <div style={{ overflowX: 'auto', paddingBottom: '0.25rem' }}>
                              <svg viewBox={`0 0 ${W} ${H}`} width={n > 8 ? W : '100%'} height={H} preserveAspectRatio="xMinYMid meet" style={{ display: 'block', maxWidth: '100%' }}>
                                {/* baseline */}
                                <line x1={PAD_L} y1={PAD_T + chartH} x2={W - PAD_R} y2={PAD_T + chartH} stroke="rgba(237,234,226,0.12)" strokeWidth="1" />
                                {/* volume bars */}
                                {weekData.map((d, i) => {
                                  const h = chartH * d.sets / maxSets
                                  return (
                                    <g key={d.w.id}>
                                      <rect
                                        x={cx(i) - barW / 2} y={yVol(d.sets)} width={barW} height={h}
                                        fill={d.color + (d.active ? 'dd' : '66')}
                                        stroke={d.active ? d.color : 'none'} strokeWidth={d.active ? 1.5 : 0}
                                        rx="2"
                                      />
                                      <text x={cx(i)} y={PAD_T + chartH + 14} textAnchor="middle" fontSize="11" fill={d.active ? '#c8923a' : '#7a7770'} fontFamily="'IBM Plex Mono', monospace">{d.w.week_number}</text>
                                    </g>
                                  )
                                })}
                                {/* intensity line */}
                                {hasRpe && rpePts && (
                                  <polyline points={rpePts} fill="none" stroke="#c8923a" strokeWidth="1.5" strokeLinejoin="round" />
                                )}
                                {hasRpe && weekData.map((d, i) => d.avgRpe != null && (
                                  <circle key={'c' + d.w.id} cx={cx(i)} cy={yRpe(d.avgRpe)} r={d.active ? 3 : 2.2} fill="#1c1c18" stroke="#c8923a" strokeWidth="1.5" />
                                ))}
                              </svg>
                            </div>
                          </div>
                        )
                      })()}
                      {/* Ordre 1547: ugekortet står én gang, i listen nedenfor (med logget-procenten); rækken her gentog det. */}
                    </div>
                  )
                })()}

                {/* Add week form */}
                {addingWeek && (
                  <div style={{ background: '#1c1c18', border: '1px solid rgba(200,146,58,0.3)', padding: '1.25rem', marginBottom: '1rem' }}>
                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#c8923a', marginBottom: '0.75rem' }}>Ny uge</div>
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '0.5fr 1fr 1fr 1.5fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
                      <div>
                        <div style={s.fieldLabel}>Uge nr.</div>
                        <input aria-label="Uge nr." style={s.fieldInput} type="number" placeholder="Auto" value={weekForm.week_number} onChange={e => setWeekForm(p => ({ ...p, week_number: e.target.value }))} />
                      </div>
                      <div>
                        <div style={s.fieldLabel}>Startdato</div>
                        <input aria-label="Startdato" style={s.fieldInput} type="date" value={weekForm.start_date} onChange={e => setWeekForm(p => ({ ...p, start_date: e.target.value }))} />
                      </div>
                      <div>
                        <div style={s.fieldLabel}>Blok</div>
                        <input aria-label="Blok" style={s.fieldInput} list="block-names-list" placeholder="Vælg blok…" value={weekForm.block_name} onChange={e => setWeekForm(p => ({ ...p, block_name: e.target.value }))} />
                        <datalist id="block-names-list">{BLOCK_NAMES.map(n => <option key={n} value={n} />)}</datalist>
                      </div>
                      <div>
                        <div style={s.fieldLabel}>Coach-note</div>
                        <input aria-label="Coach-note" style={s.fieldInput} type="text" placeholder="Note…" value={weekForm.coach_note} onChange={e => setWeekForm(p => ({ ...p, coach_note: e.target.value }))} />
                      </div>
                    </div>
                    <div style={{ marginBottom: '0.75rem' }}>
                      <div style={s.fieldLabel}>Blok-beskrivelse</div>
                      <textarea aria-label="Blok-beskrivelse" style={{ ...s.fieldInput, minHeight: '72px', resize: 'vertical', lineHeight: 1.5 }} placeholder="Forklar formålet med denne blok…" value={weekForm.block_description} onChange={e => setWeekForm(p => ({ ...p, block_description: e.target.value }))} />
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button style={s.btnGhost} onClick={() => setAddingWeek(false)}>Annuller</button>
                      <button style={s.btnPrimary} onClick={() => enGang('uge', addWeek)}>Tilføj uge</button>
                    </div>
                  </div>
                )}

                {/* Blok-faner: vis kun én bloks uger ad gangen, så listen ikke bliver uoverskuelig */}
                {weeks.length > 0 && (() => {
                  const phases = computePhases(weeks)
                  if (phases.length <= 1 && programBlockStart !== 'all') return null // kun én blok → ingen grund til faner
                  const active = programActiveStart()
                  const chip = (key, label, isActive, color) => (
                    <button key={key} onClick={() => { setProgramBlockStart(key); setOpenWeekId(null) }}
                      style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.04em', padding: '0.4rem 0.7rem', cursor: 'pointer',
                        background: isActive ? (color ? color + '22' : 'rgba(200,146,58,0.15)') : 'transparent',
                        border: `1px solid ${isActive ? (color ? color + '88' : 'rgba(200,146,58,0.5)') : 'rgba(237,234,226,0.12)'}`,
                        color: isActive ? (color || '#c8923a') : '#7a7770' }}>{label}</button>
                  )
                  return (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '1rem' }}>
                      {phases.map((phase) => {
                        const start = phase.weeks[0].week_number
                        const end = phase.weeks[phase.weeks.length - 1].week_number
                        const range = start === end ? `uge ${start}` : `uge ${start}–${end}`
                        return chip(start, `${phase.name || 'Uden blok'} · ${range}`, active === start, phase.name ? blockColor(phase.name) : null)
                      })}
                      {chip('all', `Alle (${weeks.length})`, programBlockStart === 'all', null)}
                    </div>
                  )
                })()}

                {programCopyEnabled === true && copyPhase && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                    <label style={{ color: '#b8b4a8', fontSize: '0.8rem' }}>
                      Blok til kopi
                      <select aria-label="Blok til kopi" style={{ ...s.fieldInput, width: 'auto', marginLeft: '0.5rem' }}
                        value={copyPhase.weeks[0].id} disabled={!!copyDisabled} onChange={e => setBlockToCopy(e.target.value)}>
                        {phases.map(p => <option key={p.weeks[0].id} value={p.weeks[0].id}>
                          {p.name || 'Uden blok'} · uge {p.weeks[0].week_number} til {p.weeks.at(-1).week_number}
                        </option>)}
                      </select>
                    </label>
                    <button style={s.btnGhost} disabled={!!copyDisabled} onClick={() => requestCopy('block', copyPhase.weeks)}>Kopiér blok</button>
                  </div>
                )}

                {programShownWeeks().filter(w => !pendingIds.has(w.id)).map(week => (
                  <div key={week.id} id={`week-row-${week.id}`} style={{ marginBottom: '0.75rem' }}>
                    {/* Week header */}
                    {editingWeek === week.id ? (
                      <div style={{ background: '#1c1c18', border: '1px solid rgba(200,146,58,0.3)', padding: '1.25rem', marginBottom: '0.5rem' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '0.5fr 1fr 1fr 1.5fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
                          <div>
                            <div style={s.fieldLabel}>Uge nr.</div>
                            <input aria-label="Uge nr." style={s.fieldInput} type="number" value={weekForm.week_number} onChange={e => setWeekForm(p => ({ ...p, week_number: e.target.value }))} />
                          </div>
                          <div>
                            <div style={s.fieldLabel}>Startdato</div>
                            <input aria-label="Startdato" style={s.fieldInput} type="date" value={weekForm.start_date} onChange={e => setWeekForm(p => ({ ...p, start_date: e.target.value }))} />
                          </div>
                          <div>
                            <div style={s.fieldLabel}>Blok</div>
                            <input aria-label="Blok" style={s.fieldInput} list="block-names-list" value={weekForm.block_name} onChange={e => setWeekForm(p => ({ ...p, block_name: e.target.value }))} />
                          </div>
                          <div>
                            <div style={s.fieldLabel}>Coach-note</div>
                            <input aria-label="Coach-note" style={s.fieldInput} type="text" value={weekForm.coach_note} onChange={e => setWeekForm(p => ({ ...p, coach_note: e.target.value }))} />
                          </div>
                        </div>
                        <div style={{ marginBottom: '0.75rem' }}>
                          <div style={s.fieldLabel}>Blok-beskrivelse</div>
                          <textarea aria-label="Blok-beskrivelse" style={{ ...s.fieldInput, minHeight: '72px', resize: 'vertical', lineHeight: 1.5 }} placeholder="Forklar formålet med denne blok…" value={weekForm.block_description} onChange={e => setWeekForm(p => ({ ...p, block_description: e.target.value }))} />
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <button style={s.btnGhost} onClick={() => setEditingWeek(null)}>Annuller</button>
                          <button style={s.btnPrimary} onClick={() => enGang('uge', () => updateWeek(week.id))}>Gem</button>
                        </div>
                      </div>
                    ) : (
                      <div
                        style={{ background: '#1c1c18', border: '1px solid rgba(237,234,226,0.07)', borderLeft: openWeekId === week.id ? '3px solid #c8923a' : '3px solid transparent', padding: '1rem 1.25rem', cursor: 'pointer', display: 'flex', alignItems: isMobile ? 'flex-start' : 'center', justifyContent: 'space-between', gap: '0.5rem', ...(programCopyEnabled === true || isMobile ? { flexWrap: 'wrap' } : {}) }}
                        onClick={() => setOpenWeekId(openWeekId === week.id ? null : week.id)}
                      >
                        <div>
                          <div role="heading" aria-level={3} style={{ display: 'flex', alignItems: 'baseline', gap: '0.75rem', flexWrap: 'wrap' }}>
                            <span role="button" tabIndex={0} aria-expanded={openWeekId === week.id} onKeyDown={activateOnKey} onClick={e => { e.stopPropagation(); setOpenWeekId(openWeekId === week.id ? null : week.id) }} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#c8923a' }}>Uge {week.week_number}</span>
                            {week.start_date && <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>{new Date(week.start_date + 'T12:00:00').toLocaleDateString('da-DK', { day: 'numeric', month: 'short' })} – {new Date(new Date(week.start_date + 'T12:00:00').getTime() + 6 * 24 * 3600 * 1000).toLocaleDateString('da-DK', { day: 'numeric', month: 'short' })}</span>}
                            {/* Ordre 2036: bloknavnet står i blokkortet; ugekortet gentager det kun, når flere blokke vises samlet. */}
                            {week.block_name && programBlockStart === 'all' && computePhases(weeks).length > 1 && <span style={{ fontFamily: "'Playfair Display', serif", fontSize: '1rem', color: '#edeae2' }}>{week.block_name}</span>}
                          </div>
                          {logsReady && loggetProcent(week, athleteLogs) && <div data-uge-logget={week.week_number} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', marginTop: '0.2rem' }}>{loggetProcent(week, athleteLogs)}</div>}
                          {week.coach_note && <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', marginTop: '0.2rem' }}>{week.coach_note}</div>}
                          {week.block_description && <div style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontSize: '0.78rem', color: '#4a4844', fontStyle: 'italic', marginTop: '0.2rem' }}>{week.block_description}</div>}
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexShrink: programCopyEnabled === true ? 1 : 0, ...(programCopyEnabled === true ? { maxWidth: '100%' } : {}), flexWrap: 'wrap', justifyContent: programCopyEnabled === true && isMobile ? 'flex-start' : 'flex-end' }}>
                          <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', textTransform: 'uppercase' }}>{week.sessions?.length || 0} træninger</span>
                          <button style={s.btnEdit} onClick={e => { e.stopPropagation(); setAddingWeek(false); setEditingWeek(week.id); setWeekForm({ week_number: week.week_number, block_name: week.block_name || '', coach_note: week.coach_note || '', block_description: week.block_description || '', start_date: week.start_date || '' }) }}>Rediger</button>
                          {programCopyEnabled === true && <button style={s.btnEdit} disabled={!!copyDisabled} onClick={e => { e.stopPropagation(); copyWeek(week.id) }}>Kopiér uge</button>}
                          {programCopyEnabled === true && <button style={s.btnEdit} disabled={!!copyDisabled} onClick={e => { e.stopPropagation(); requestCopy('week', [week]) }}>Kopiér med progression</button>}
                          <button aria-label={programCopyEnabled === true ? `Slet uge ${week.week_number}` : undefined} style={s.btnDanger} onClick={e => { e.stopPropagation(); deleteWeek(week.id) }}>Slet</button>
                          <span style={{ color: '#4a4844', fontSize: '0.7rem', marginLeft: '0.25rem' }}>{openWeekId === week.id ? '▲' : '▼'}</span>
                        </div>
                      </div>
                    )}

                    {/* Sessions (expanded week) */}
                    {openWeekId === week.id && (
                      <div style={{ marginLeft: isMobile ? '0.5rem' : '1.5rem', borderLeft: '2px solid rgba(200,146,58,0.15)', paddingLeft: isMobile ? '0.5rem' : '1rem', paddingTop: '0.5rem', paddingBottom: '0.5rem' }}>
                        {logsReady ? <UgeFeedbackKort week={week} athleteLogs={athleteLogs} /> : <CoachReadStatus value={athleteLogs} athleteId={selectedAthlete?.id} enabled={coachTabCleanup} label="Logs" />}
                        {(week.sessions || []).map((session, sessionIdx, sessionsArr) => (
                          <div key={session.id} style={{ marginBottom: '0.5rem' }}>
                            {/* Session header */}
                            {editingSession === session.id ? (
                              <div style={{ background: '#141410', border: '1px solid rgba(200,146,58,0.2)', padding: '0.75rem', marginBottom: '0.4rem' }}>
                                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', marginBottom: '0.5rem' }}>
                                  <div style={{ flex: 1 }}>
                                    <div style={s.fieldLabel}>Titel</div>
                                    <input aria-label="Titel" style={s.fieldInput} type="text" value={sessionForm.title} onChange={e => setSessionForm(p => ({ ...p, title: e.target.value }))} />
                                  </div>
                                </div>
                                {weekdayPicker}
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                  <button style={s.btnGhost} onClick={() => setEditingSession(null)}>Annuller</button>
                                  <button style={s.btnPrimary} onClick={() => enGang('traening', () => updateSession(session.id))}>Gem</button>
                                </div>
                              </div>
                            ) : (
                              <div
                                style={{ background: '#181816', border: '1px solid rgba(237,234,226,0.06)', borderLeft: `3px solid ${sessionLogStatus(session).color}`, padding: '0.75rem 1rem', cursor: 'pointer', display: 'flex', alignItems: isMobile ? 'flex-start' : 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: isMobile ? 'wrap' : 'nowrap' }}
                                onClick={() => setOpenSessionId(openSessionId === session.id ? null : session.id)}
                              >
                                {/* Telefon: titlen faar hele bredden og knapperne en linje under (ordre 433). */}
                                <div style={{ flex: isMobile ? '1 1 100%' : 1, minWidth: 0 }}>
                                  <div role="heading" aria-level={4} style={{ fontSize: '0.88rem', color: '#edeae2', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <span role="button" tabIndex={0} aria-expanded={openSessionId === session.id} onKeyDown={activateOnKey} onClick={e => { e.stopPropagation(); setOpenSessionId(openSessionId === session.id ? null : session.id) }}>{session.title}</span>
                                    {session.weekday != null && WEEKDAYS_LONG[session.weekday] && (
                                      <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.06em', textTransform: 'uppercase', color: '#c8923a', border: '1px solid rgba(200,146,58,0.4)', padding: '0.12rem 0.4rem' }}>{WEEKDAYS_LONG[session.weekday]}</span>
                                    )}
                                    {(() => {
                                      const st = sessionLogStatus(session)
                                      if (st.total === 0 && st.logged === 0) return null
                                      const label = st.kind === 'done' ? '✓ Logget' : st.kind === 'partial' ? `${st.logged}/${st.total} sæt` : 'Ikke logget'
                                      return <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.06em', textTransform: 'uppercase', color: st.kind === 'none' ? '#8f8b82' : st.color, border: `1px solid ${st.color}66`, padding: '0.12rem 0.4rem' }}>{label}</span>
                                    })()}
                                  </div>
                                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: '0.15rem' }}>
                                    {session.exercises?.length || 0} øvelser
                                  </div>
                                  {/* 4270: atletens vurdering og note med dato under passet, så coachen ikke skal lede under Mere og Log. */}
                                  {(() => { const linje = pasNoteLinje(session, athleteLogs); return linje && <div data-pas-note-4270="" style={{ fontSize: '0.8rem', color: '#b5b0a5', marginTop: '0.3rem', overflowWrap: 'anywhere' }}>{linje}</div> })()}
                                </div>
                                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexShrink: 0, flexWrap: 'wrap' }}>
                                  <button aria-label={`Flyt ${session.title} op`} style={{ ...s.btnEdit, ...(isMobile ? { minWidth: 44 } : {}), opacity: sessionIdx === 0 ? 0.25 : 1 }} onClick={e => { e.stopPropagation(); reorderSession(week.id, session.id, 'up') }} disabled={sessionIdx === 0}>↑</button>
                                  <button aria-label={`Flyt ${session.title} ned`} style={{ ...s.btnEdit, ...(isMobile ? { minWidth: 44 } : {}), opacity: sessionIdx === sessionsArr.length - 1 ? 0.25 : 1 }} onClick={e => { e.stopPropagation(); reorderSession(week.id, session.id, 'down') }} disabled={sessionIdx === sessionsArr.length - 1}>↓</button>
                                  {copyingSession === session.id ? (
                                    <>
                                      <select
                                        aria-label={`Kopiér ${session.title} til uge`}
                                        style={{ ...s.fieldInput, fontSize: '0.7rem', padding: '0.2rem 0.4rem', width: 'auto', cursor: 'pointer' }}
                                        value=""
                                        onChange={e => { if (e.target.value) copySessionToWeek(session, e.target.value) }}
                                        onClick={e => e.stopPropagation()}
                                      >
                                        <option value="" disabled>Kopiér til uge...</option>
                                        {weeks.filter(w => w.id !== week.id).map(w => (
                                          <option key={w.id} value={w.id}>Uge {w.week_number}{w.block_name ? ` — ${w.block_name}` : ''}</option>
                                        ))}
                                      </select>
                                      <button aria-label="Annuller kopiering af træning" style={{ ...s.btnGhost, fontSize: '0.7rem', padding: '0.2rem 0.4rem' }} onClick={e => { e.stopPropagation(); setCopyingSession(null) }}>✕</button>
                                    </>
                                  ) : (
                                    <button style={s.btnEdit} onClick={e => { e.stopPropagation(); setCopyingSession(session.id) }}>Kopiér</button>
                                  )}
                                  <button style={s.btnEdit} onClick={e => { e.stopPropagation(); setAddingSession(null); setEditingSession(session.id); setSessionForm({ title: session.title, weekday: session.weekday ?? null }) }}>Rediger</button>
                                  <button style={s.btnDanger} onClick={e => { e.stopPropagation(); deleteSession(session.id) }}>Slet</button>
                                  <span style={{ color: '#4a4844', fontSize: '0.7rem', marginLeft: '0.2rem' }}>{openSessionId === session.id ? '▲' : '▼'}</span>
                                </div>
                              </div>
                            )}

                            {/* Exercises (expanded session) */}
                            {openSessionId === session.id && (
                              <div style={{ background: '#141410', border: '1px solid rgba(237,234,226,0.06)', borderTop: 'none', padding: '0.75rem' }}>
                                <VideoCoachNote notes={videoCoachNotes} athleteId={selectedAthlete?.id} sessionId={session.id} />
                                {(session.exercises || []).map((ex, exIdx, exArr) => (
                                  <div key={ex.id}>
                                    {editingExercise === ex.id ? (
                                      <div style={{ padding: '0.5rem 0', borderBottom: '1px solid rgba(237,234,226,0.06)', marginBottom: '0.5rem' }}>
                                        {exFormRow}
                                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                                          <button style={s.btnGhost} onClick={() => setEditingExercise(null)}>Annuller</button>
                                          <button style={s.btnPrimary} onClick={() => enGang('oevelse', () => updateExercise(ex.id))}>Gem</button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', alignItems: isMobile ? 'stretch' : 'flex-start', justifyContent: 'space-between', padding: '0.45rem 0', borderBottom: '1px solid rgba(237,234,226,0.04)', gap: isMobile ? '0.4rem' : 0 }}>
                                        <div style={{ flex: 1 }}>
                                          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'baseline' }}>
                                            <div style={{ fontSize: '0.85rem', color: '#b8b4a8', minWidth: '120px' }}>{ex.name}</div>
                                            <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770' }}>
                                              {ex.sets && <TalFelt ex={ex} felt="sets" mobil={isMobile} onGem={d => updateExercise(ex.id, d)} />}{ex.reps && <TalFelt ex={ex} felt="reps" mobil={isMobile} onGem={d => updateExercise(ex.id, d)} />}{ex.intensity && ` · ${ex.intensity}`}
                                            </div>
                                            {ex.note && <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', fontStyle: 'italic' }}>{ex.note}</div>}
                                          </div>
                                          {editingRecommended === ex.id ? (
                                            <div style={{ display: 'flex', gap: '0.25rem', marginTop: '0.3rem', alignItems: 'center' }}>
                                              <input
 aria-label="Anbefalet vægt (kg)"                                                style={{ ...s.fieldInput, fontSize: '0.72rem', padding: '0.2rem 0.4rem', width: '80px' }}
                                                type="number"
                                                placeholder="kg"
                                                value={recommendedInput}
                                                onChange={e => setRecommendedInput(e.target.value)}
                                                onKeyDown={e => { if (e.key === 'Enter') saveRecommendedWeight(ex.id); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelRecommended(setEditingRecommended, recommendedReturn, ex.id) } }}
                                                autoFocus
                                              />
                                              <button style={{ ...s.btnPrimary, fontSize: '0.7rem', padding: '0.2rem 0.5rem' }} onClick={() => saveRecommendedWeight(ex.id)}>Gem</button>
                                              <button style={{ ...s.btnGhost, fontSize: '0.7rem', padding: '0.2rem 0.5rem' }} onClick={() => cancelRecommended(setEditingRecommended, recommendedReturn, ex.id)}>Annuller</button>
                                            </div>
                                          ) : (
                                            (() => {
                                              const last = bestLog(ex.name, ex.reps)
                                              const kg = Number(ex.recommended_weight)
                                              if (ex.recommended_weight != null) return (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                                <div ref={node => restoreRecommendedFocus(node, recommendedReturn, ex.id)} role="button" tabIndex={0} aria-label={`Rediger anbefalet vægt for ${ex.name}`} onKeyDown={activateOnKey} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#c8923a', marginTop: '0.25rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }} onClick={() => { setEditingRecommended(ex.id); setRecommendedInput(ex.recommended_weight.toString()) }}>
                                                  Anbefalet: {komma(ex.recommended_weight)}kg <span style={{ opacity: 0.6 }}>✎</span>
                                                </div>
                                                {/* ORDRE 2506: hæv vægten med ét tryk; kun ved en vægt i kg. */}
                                                {Number.isFinite(kg) && kg > 0 && (
                                                  <button type="button" data-hav-vaegt={session.id} aria-label={`Hæv anbefalet vægt for ${ex.name} med 2,5 kg`} style={{ ...s.btnSm, marginTop: '0.25rem', fontSize: '0.7rem', minHeight: isMobile ? '32px' : undefined }} onClick={() => saveRecommendedWeight(ex.id, Math.round((kg + 2.5) * 100) / 100)}>
                                                    +2,5 kg
                                                  </button>
                                                )}
                                                </div>
                                              )
                                              if (last) return (
                                                <div ref={node => restoreRecommendedFocus(node, recommendedReturn, ex.id)} role="button" tabIndex={0} aria-label={`Rediger anbefalet vægt for ${ex.name}`} onKeyDown={activateOnKey} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770', marginTop: '0.25rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }} onClick={() => { setEditingRecommended(ex.id); setRecommendedInput('') }}>
                                                  Sidst logget: {komma(last.weight)}kg × {last.reps_completed} reps{last.rpe_actual ? ` @${komma(last.rpe_actual)}` : ''} <span style={{ opacity: 0.6 }}>✎</span>
                                                </div>
                                              )
                                              return (
                                                <button ref={node => restoreRecommendedFocus(node, recommendedReturn, ex.id)} style={{ ...s.btnSm, marginTop: '0.25rem', fontSize: '0.7rem' }} onClick={() => { setEditingRecommended(ex.id); setRecommendedInput('') }}>
                                                  + Anbefalet vægt
                                                </button>
                                              )
                                            })()
                                          )}
                                          <UgeReviewForslag4406 ex={ex} week={week} athleteId={selectedAthlete?.id} saveRecommendedWeight={saveRecommendedWeight} />
                                        </div>
                                        <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0, marginLeft: isMobile ? 0 : '0.5rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                                          {/* ORDRE 4162: ét tryk markerer øvelsen som opvarmning ("Opvarmning: " foran navnet); atleten ser den i passets opvarmningsblok. */}
                                          <button type="button" data-opvarmning-marker={ex.id} aria-pressed={isWarmupExercise(ex)} aria-label={isWarmupExercise(ex) ? `Fjern opvarmning fra ${ex.name}` : `Markér ${ex.name} som opvarmning`}
                                            style={{ ...s.btnSm, fontSize: '0.7rem', minHeight: isMobile ? '32px' : undefined, ...(isWarmupExercise(ex) ? { color: '#c8923a', borderColor: '#c8923a' } : {}) }}
                                            onClick={() => enGang('oevelse', () => updateExercise(ex.id, { name: toggleWarmupName(ex.name) }))}>
                                            {isWarmupExercise(ex) ? 'Opvarmning ✓' : 'Opvarmning'}
                                          </button>
                                          {copyingExercise === ex.id ? (
                                            <>
                                              <select
                                                aria-label={`Kopiér ${ex.name} til træning`}
                                                style={{ ...s.fieldInput, fontSize: '0.7rem', padding: '0.2rem 0.4rem', width: 'auto', cursor: 'pointer' }}
                                                defaultValue=""
                                                onChange={e => { if (e.target.value) copyExerciseToSession(ex, e.target.value) }}
                                              >
                                                <option value="" disabled>Kopiér til...</option>
                                                {weeks.map(w => {
                                                  const otherSessions = (w.sessions || []).filter(s => s.id !== session.id)
                                                  if (!otherSessions.length) return null
                                                  return (
                                                    <optgroup key={w.id} label={`Uge ${w.week_number}${w.block_name ? ` — ${w.block_name}` : ''}`}>
                                                      {otherSessions.map(s => (
                                                        <option key={s.id} value={s.id}>{s.title}</option>
                                                      ))}
                                                    </optgroup>
                                                  )
                                                })}
                                              </select>
                                              <button aria-label="Annuller kopiering af øvelse" style={{ ...s.btnGhost, fontSize: '0.7rem', padding: '0.2rem 0.4rem' }} onClick={() => setCopyingExercise(null)}>✕</button>
                                            </>
                                          ) : (
                                            <button style={s.btnEdit} onClick={() => setCopyingExercise(ex.id)}>Kopiér</button>
                                          )}
                                          <button aria-label={`Flyt ${ex.name} op`} style={{ ...s.btnEdit, ...(isMobile ? { minWidth: 44 } : {}), opacity: exIdx === 0 ? 0.25 : 1 }} disabled={exIdx === 0} onClick={() => reorderExercise(session.id, ex.id, 'up')}>↑</button>
                                          <button aria-label={`Flyt ${ex.name} ned`} style={{ ...s.btnEdit, ...(isMobile ? { minWidth: 44 } : {}), opacity: exIdx === exArr.length - 1 ? 0.25 : 1 }} disabled={exIdx === exArr.length - 1} onClick={() => reorderExercise(session.id, ex.id, 'down')}>↓</button>
                                          <button aria-label={`Rediger ${ex.name}`} style={{ ...s.btnEdit, ...(isMobile ? { minWidth: 44 } : {}) }} onClick={() => { setAddingExercise(null); setEditingExercise(ex.id); const { intensityPrefix, intensity } = parseIntensity(ex.intensity); setExerciseForm({ name: ex.name, sets: ex.sets || '', reps: ex.reps || '', intensity, intensityPrefix, note: ex.note || '' }) }}>✎</button>
                                          <button aria-label={`Slet ${ex.name}`} style={{ ...s.btnDanger, ...(isMobile ? { minWidth: 44 } : {}) }} onClick={() => deleteExercise(ex.id)}>✕</button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                ))}

                                {/* Add exercise */}
                                {addingExercise === session.id ? (
                                  <div data-add-exercise={session.id} style={{ paddingTop: '0.75rem' }}>
                                    {exFormRow}
                                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                                      <button style={s.btnGhost} onClick={() => setAddingExercise(null)}>Annuller</button>
                                      <button style={s.btnPrimary} onClick={() => enGang('oevelse', () => addExercise(session.id))}>Tilføj</button>
                                      <button style={s.btnPrimary} onClick={async () => {
                                        if (!(await enGang('oevelse', () => addExercise(session.id, { next: true })))) return
                                        setTimeout(() => globalThis.document?.querySelector?.(`[data-add-exercise="${session.id}"] input[aria-label="Navn"]`)?.focus?.(), 0)
                                      }}>Tilføj og næste</button>
                                    </div>
                                  </div>
                                ) : (
                                  <button style={{ ...s.btnSm, marginTop: '0.5rem' }} onClick={() => { setEditingExercise(null); setAddingExercise(session.id); setExerciseForm({ name: '', sets: '', reps: '', intensity: '', intensityPrefix: 'RPE', note: '' }) }}>
                                    + Tilføj øvelse
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        ))}

                        {/* Add session */}
                        {addingSession === week.id ? (
                          <div style={{ background: '#141410', border: '1px solid rgba(200,146,58,0.2)', padding: '0.75rem', marginTop: '0.5rem' }}>
                            <div style={{ marginBottom: '0.5rem' }}>
                              <div style={s.fieldLabel}>Titel</div>
                              <input aria-label="Titel" style={s.fieldInput} type="text" placeholder="f.eks. Træning A" value={sessionForm.title} onChange={e => setSessionForm(p => ({ ...p, title: e.target.value }))} />
                            </div>
                            {weekdayPicker}
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                              <button style={s.btnGhost} onClick={() => setAddingSession(null)}>Annuller</button>
                              <button style={s.btnPrimary} onClick={() => enGang('traening', () => addSession(week.id))}>Tilføj</button>
                            </div>
                          </div>
                        ) : (
                          <button style={{ ...s.btnGhost, marginTop: '0.5rem', fontSize: '0.7rem' }} onClick={() => { setEditingSession(null); setAddingSession(week.id); setSessionForm({ title: '', weekday: null }) }}>
                            + Tilføj træning
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {coachTabCleanup && weeks.length > 0 && !weeks.some(w => w.sessions?.length > 0) && toolsRequested !== selectedAthlete?.id && <button style={s.btnGhost} onClick={() => setToolsRequested(selectedAthlete?.id)}>Åbn programværktøjer</button>}
                {(!coachTabCleanup || weeks.some(w => w.sessions?.length > 0) || toolsRequested === selectedAthlete?.id) && <CoachProgramTools enabled={coachProgramToolsEnabled} athleteId={selectedAthlete?.id}
                  weeks={weeks} client={supabase} />}
              </div>)
}
