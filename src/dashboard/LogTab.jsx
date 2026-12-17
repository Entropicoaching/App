// u8d: lukkede prøve-loadere tillader ingen ny import; samme regel som danskTal.mjs.
const komma = value => String(value ?? '').replace(/(\d)\.(\d)/, '$1,$2')
import { visibleRpeNote } from '../rpeEvidence.mjs'
import { heavyPointEvidence } from '../dataEvidence.mjs'
import { bestHeavySetPerDay } from '../exerciseProgress.js'
import { dataEnoughEnabled, dataAllowed, dataMessage } from '../dataEnough.mjs'
import { exerciseSetView } from '../exerciseSetView.js'
import { erTungtSaet, erDeloadBlok, erAntagetSaet } from '../exerciseProgress.js'
// ORDRE 377: flyttet uændret fra src/Dashboard.jsx (se docs/DASHBOARD-KORT.md).
// Profilfanen Log: træningslog pr. uge og øvelsesfilter.
// Samme navne som props som i Dashboard; kun kroppen er flyttet.
import { parsePlannedRpe } from '../dashboardShared.js'
// ORDRE 456 (A8): dagen i dansk tid, ikke UTC (logged_at.slice(0, 10)).
import { danskDag, danskDatoTekst } from '../danskDato.js'
// 2918: tekstmarkering af saet med RPE over maal.
import { rpeOverMaal, RPE_OVER_MAAL_TEKST } from './rpeOverMaal.mjs'
// 4328: feedback på passet og læst-status.
import PasFeedback4328, { PasMaal4347 } from './PasFeedback4328.jsx'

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

export default function LogTab({
  coachTabCleanup = false, athleteId, athleteLogs, isMobile, logExerciseFilter, openLogWeeks, setLogExerciseFilter, setOpenLogWeeks,
}) {
  if (coachTabState(athleteLogs, athleteId, coachTabCleanup) !== 'ready') return <CoachReadStatus value={athleteLogs} athleteId={athleteId} enabled={coachTabCleanup} label="Træningslog" />
  // Telefon: saet og noter i Log skal kunne laeses uden at zoome (ordre 433).
  const chipSize = isMobile ? '0.72rem' : '0.7rem'
              function getTrend(exName, currentDate) {
                if (dataEnoughEnabled()) {
                  const ps = bestHeavySetPerDay(athleteLogs.filter(l => exerciseSetView(l.exercises?.name).key === exerciseSetView(exName).key && danskDag(l.logged_at) <= currentDate))
                  if (!dataAllowed('D22', { rows: ps.map(p => heavyPointEvidence(p, exerciseSetView(exName).name)) })) return { text: dataMessage('D22'), color: '#7a7770' }
                  const last = ps.at(-1), prev = ps.at(-2)
                  return { text: `Observeret e1RM-forskel ${prev.dag} til ${last.dag}: ${komma(Math.round((last.e1rm - prev.e1rm) * 10) / 10)} kg`, color: '#b8b4a8' }
                }
                // ORDRE 4326: samme top set som atletens linje i passet (topSetAendring, 4228): dagens tungeste tunge
                // sæt mod seneste tidligere dag, aldrig "Pas lavet" eller sprunget over. Før var det snittet af alle sæt.
                const top = topSetPerDag(exName)
                const curr = top.get(currentDate)
                const prevDag = [...top.keys()].filter(d => d < currentDate).sort().at(-1)
                if (!curr || !prevDag) return null
                const prev = top.get(prevDag)
                const diff = Math.round((curr.weight - prev.weight) * 10) / 10
                const e1rm = Math.round(e1rmAf(curr)) - Math.round(e1rmAf(prev))
                const fortegn = n => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${komma(Math.abs(n))}`
                return { text: `Top set ${komma(curr.weight)} kg × ${curr.reps}: ${fortegn(diff)} kg og e1RM ${fortegn(e1rm)} kg mod sidst`,
                  color: diff > 0 ? '#6cba6c' : diff < 0 ? '#e05555' : '#7a7770', topWeight: curr.weight }
              }
              const e1rmAf = s => s.weight * (1 + s.reps / 30)
              function topSetPerDag(exName) {
                const key = exerciseSetView(exName).key, dage = new Map()
                for (const log of athleteLogs) {
                  const navn = log.exercises?.name
                  if (exerciseSetView(navn).key !== key || log.skipped || erAntagetSaet(log)) continue
                  const weight = Number(log.weight), reps = Number(log.reps_completed)
                  if (!(weight > 0) || !Number.isSafeInteger(reps) || !(reps > 0) || !erTungtSaet(navn, reps)) continue
                  const dag = danskDag(log.logged_at), cur = dage.get(dag)
                  if (!cur || weight > cur.weight || (weight === cur.weight && reps > cur.reps)) dage.set(dag, { weight, reps })
                }
                return dage
              }

              // Group logs by date + session
              const grouped = {}
              for (const log of athleteLogs) {
                const ex = log.exercises
                const sess = ex?.sessions
                const date = danskDag(log.logged_at)
                const sessId = sess?.id || 'unknown'
                const key = `${date}|${sessId}`
                if (!grouped[key]) grouped[key] = { date, sessionTitle: sess?.title || '—', weekNum: sess?.weeks?.week_number, blok: sess?.weeks?.block_name, sessionRating: sess?.athlete_rating ?? null, sessionComment: sess?.athlete_comment ?? null, exerciseMap: {} }
                const exId = log.exercise_id
                if (!grouped[key].exerciseMap[exId]) {
                  grouped[key].exerciseMap[exId] = {
                    name: exerciseSetView(ex?.name).name || '—',
                    rawName: ex?.name,
                    plannedSets: ex?.sets || 0,
                    plannedReps: ex?.reps || '',
                    intensity: ex?.intensity || '',
                    sets: [],
                  }
                }
                grouped[key].exerciseMap[exId].sets.push({ n: log.set_number, weight: log.weight, reps: log.reps_completed, note: visibleRpeNote(log.note), rpe_actual: erAntagetSaet(log) ? null : log.rpe_actual, rpe_planned: parsePlannedRpe(log.exercises?.intensity), skipped: log.skipped, antaget: erAntagetSaet(log) })
              }
              const logSessions = Object.values(grouped).sort((a, b) => b.date.localeCompare(a.date))

              // Gruppér loggede træninger pr. uge (seneste uge øverst), sammenklappelige
              const wgMap = {}
              const weekGroups = []
              for (const sess of logSessions) {
                const key = sess.weekNum != null ? sess.weekNum : '—'
                if (!wgMap[key]) { wgMap[key] = { key, weekNum: sess.weekNum, sessions: [], latestDate: sess.date, totalSets: 0 }; weekGroups.push(wgMap[key]) }
                const g = wgMap[key]
                g.sessions.push(sess)
                if (sess.date > g.latestDate) g.latestDate = sess.date
                g.totalSets += Object.values(sess.exerciseMap).reduce((acc, ex) => acc + ex.sets.filter(s => !s.skipped).length, 0)
              }
              weekGroups.sort((a, b) => b.latestDate.localeCompare(a.latestDate))
              const latestKey = weekGroups[0]?.key
              const openSet = openLogWeeks ?? new Set(latestKey != null ? [latestKey] : [])
              const toggleWeek = key => setOpenLogWeeks(prev => {
                const base = prev ?? new Set(latestKey != null ? [latestKey] : [])
                const next = new Set(base)
                if (next.has(key)) next.delete(key); else next.add(key)
                return next
              })

              // Øvelses-filter: liste over loggede øvelser + progression for den valgte
              const exerciseNames = [...new Map(athleteLogs.map(l => exerciseSetView(l.exercises?.name)).filter(v => v.key).map(v => [v.key, v.name])).values()]
                .sort((a, b) => a.localeCompare(b, 'da'))
              const filterName = logExerciseFilter && (coachTabCleanup || exerciseNames.includes(logExerciseFilter)) ? logExerciseFilter : null
              const e1rmOf = s => (s.weight || 0) * (1 + (s.reps || 1) / 30)
              const progression = filterName ? logSessions.map(sess => {
                const entries = Object.values(sess.exerciseMap).filter(ex => exerciseSetView(ex.name).key === exerciseSetView(filterName).key)
                if (!entries.length) return null
                const sets = entries.flatMap(e => e.sets).filter(s => !s.skipped && (s.weight || 0) > 0)
                if (!sets.length) return null
                const sortedSets = [...sets].sort((a, b) => a.n - b.n)
                // Ordre 1429: e1RM kun fra tunge saet (som atletens Fremgang); lette saet vises, men taeller ikke.
                // Ordre 1451: en deload-uge giver intet e1RM (samme regel som Fremgang).
                const tunge = erDeloadBlok(sess.blok) ? [] : entries.flatMap(e => e.sets.filter(s => !s.skipped && !s.antaget && (s.weight || 0) > 0 && erTungtSaet(e.rawName, s.reps)))
                const best = tunge.reduce((m, s) => (e1rmOf(s) > m.v ? { v: e1rmOf(s), s } : m), { v: 0, s: null })
                const planText = [entries[0].plannedSets && `${entries[0].plannedSets} sæt`, entries[0].plannedReps && `× ${entries[0].plannedReps}`, entries[0].intensity].filter(Boolean).join(' · ')
                return { date: sess.date, weekNum: sess.weekNum, sortedSets, e1rm: Math.round(best.v * 10) / 10, planText }
              }).filter(Boolean) : []

              const renderSession = (sess, i) => {
                    const exercises = Object.values(sess.exerciseMap)
                    const totalPlanned = exercises.reduce((acc, ex) => acc + ex.plannedSets, 0)
                    // Et sprunget saet er logget, men ikke lavet: taelles for sig (ordre 433, C4).
                    const totalLogged = exercises.reduce((acc, ex) => acc + ex.sets.filter(s => !s.skipped).length, 0)
                    const totalSkipped = exercises.reduce((acc, ex) => acc + ex.sets.filter(s => s.skipped).length, 0)
                    const allWeights = exercises.flatMap(ex => ex.sets.map(s => s.weight || 0)).filter(w => w > 0)
                    const sessAvg = allWeights.length > 0 ? Math.round(allWeights.reduce((a, b) => a + b, 0) / allWeights.length * 10) / 10 : 0

                    return (
                      <div key={i} style={{ marginBottom: '1.75rem', paddingBottom: '1.75rem', borderBottom: '1px solid rgba(237,234,226,0.05)' }}>
                        {/* Session header */}
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1rem' }}>
                          <div>
                            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'baseline', marginBottom: '0.25rem' }}>
                              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#c8923a', letterSpacing: '0.1em', textTransform: 'uppercase' }}>{danskDatoTekst(sess.date)}</div>
                              {sess.weekNum && <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', textTransform: 'uppercase' }}>Uge {sess.weekNum}</div>}
                            </div>
                            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '1rem', color: '#edeae2' }}>{sess.sessionTitle}</div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: totalLogged >= totalPlanned && totalPlanned > 0 ? '#6cba6c' : '#7a7770', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                              {totalLogged}/{totalPlanned} sæt
                            </div>
                            {totalSkipped > 0 && (
                              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#c8923a', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: '0.15rem' }}>
                                {totalSkipped} sprunget over
                              </div>
                            )}
                            {sessAvg > 0 && (
                              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', textTransform: 'uppercase', marginTop: '0.15rem' }}>
                                Ø {komma(sessAvg)} kg
                              </div>
                            )}
                          </div>
                        </div>

                        {sess.sessionRating && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                            <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#c8923a', letterSpacing: '0.04em' }}>
                              {'★'.repeat(sess.sessionRating)}{'☆'.repeat(5 - sess.sessionRating)}
                            </div>
                            {sess.sessionComment && (
                              <div style={{ fontSize: '0.75rem', color: '#7a7770', fontStyle: 'italic' }}>{sess.sessionComment}</div>
                            )}
                          </div>
                        )}

                        {/* Ordre 4328: coachens feedback på passet med læst-status (kun Entropi 2). */}
                        {coachTabCleanup && athleteId && <PasFeedback4328 athleteId={athleteId} dato={sess.date} titel={sess.sessionTitle} />}

                        {/* Exercises */}
                        {exercises.map((ex, j) => {
                          const sortedSets = [...ex.sets].sort((a, b) => a.n - b.n)
                          const weights = sortedSets.map(s => s.weight || 0).filter(w => w > 0)
                          const exAvg = weights.length > 0 ? Math.round(weights.reduce((a, b) => a + b, 0) / weights.length * 10) / 10 : 0
                          const maxW = weights.length > 0 ? Math.max(...weights) : 0
                          const doneSets = ex.sets.filter(s => !s.skipped).length
                          const skippedSets = ex.sets.length - doneSets
                          const completion = ex.plannedSets > 0 ? Math.min(1, doneSets / ex.plannedSets) : 0
                          const trend = getTrend(ex.name, sess.date)
                          const planText = [ex.plannedSets && `${ex.plannedSets} sæt`, ex.plannedReps && `× ${ex.plannedReps}`, ex.intensity].filter(Boolean).join(' · ')
                          const borderColor = completion >= 1 ? '#6cba6c' : completion > 0 || skippedSets > 0 ? '#c8923a' : 'rgba(237,234,226,0.07)'

                          return (
                            <div key={j} style={{ marginBottom: '1rem', paddingLeft: '0.75rem', borderLeft: `2px solid ${borderColor}` }}>
                              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '0.15rem' }}>
                                <div style={{ fontSize: '0.85rem', color: '#b8b4a8' }}>{ex.name}</div>
                                {trend && <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: trend.color, letterSpacing: '0.06em', minWidth: 0, textAlign: 'right', marginLeft: '0.75rem' }}>{trend.text}</div>}
                              </div>
                              {(!coachTabCleanup || planText) && <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', marginBottom: '0.4rem' }}>
                                Plan: {planText}
                              </div>}
                              {ex.plannedSets > 0 && (
                                <div style={{ marginBottom: '0.45rem' }}>
                                  <div style={{ height: '3px', background: '#242420', borderRadius: '2px', marginBottom: '0.25rem' }}>
                                    <div style={{ height: '3px', width: `${completion * 100}%`, background: completion >= 1 ? '#6cba6c' : '#c8923a', borderRadius: '2px' }} />
                                  </div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: isMobile ? '0.7rem' : '0.7rem', color: isMobile ? '#7a7770' : '#4a4844' }}>{doneSets}/{ex.plannedSets} sæt{skippedSets > 0 && <span style={{ color: '#c8923a' }}>{doneSets === 0 ? ' · sprunget over' : ` · ${skippedSets} sprunget over`}</span>}</div>
                                    {exAvg > 0 && <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770' }}>Ø {komma(exAvg)}kg{maxW > exAvg && maxW !== trend?.topWeight ? ` · maks ${komma(maxW)}kg` : ''}</div>}
                                  </div>
                                </div>
                              )}
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                                {sortedSets.map(set => {
                                  if (set.skipped) return (
                                    <div key={set.n} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: chipSize, background: '#1c1c18', border: '1px solid rgba(237,234,226,0.06)', padding: '0.2rem 0.5rem', color: '#4a4844' }}>
                                      <span>S{set.n} </span><span>✕</span>
                                    </div>
                                  )
                                  const rpeColor = set.rpe_actual != null && set.rpe_planned != null
                                    ? (set.rpe_actual >= set.rpe_planned + 1 ? '#c8923a' : Math.abs(set.rpe_actual - set.rpe_planned) <= 0.5 ? '#6cba6c' : '#edeae2')
                                    : '#7a7770'
                                  return (
                                    <div key={set.n} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: chipSize, background: '#1c1c18', border: '1px solid rgba(237,234,226,0.08)', padding: '0.2rem 0.5rem', color: '#edeae2' }}>
                                      <span style={{ color: '#4a4844' }}>S{set.n} </span>
                                      <span style={{ color: '#c8923a' }}>{komma(set.weight)}kg</span>
                                      {set.reps && <span style={{ color: '#7a7770' }}> × {set.reps}</span>}
                                      {set.rpe_actual != null && (
                                        <span style={{ color: rpeColor, marginLeft: '0.3rem' }}>
                                          RPE {komma(set.rpe_actual)}{set.rpe_planned != null ? `/${komma(set.rpe_planned)}` : ''}
                                          {rpeOverMaal(set.rpe_actual, set.rpe_planned) && <span style={{ marginLeft: '0.3rem', fontWeight: 600 }}>{RPE_OVER_MAAL_TEKST}</span>}
                                        </span>
                                      )}
                                      {set.note && <span style={{ color: isMobile ? '#9a968c' : '#4a4844', marginLeft: '0.3rem', fontStyle: 'italic' }}>{set.note}</span>}
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                }

                return (
                  <div style={{ marginTop: '1.5rem' }}>
                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#c8923a', marginBottom: '1.25rem' }}>
                      Træningslog
                    </div>
                    {/* Ordre 4347: Indbakkens "Se ved passet" finder altid passet eller siger, at det ikke findes. */}
                    {coachTabCleanup && athleteId && <PasMaal4347 athleteId={athleteId} sessions={logSessions} ugeAf={sess => sess.weekNum != null ? sess.weekNum : '—'}
                      aabne={filterName ? null : openSet} aabnUge={setOpenLogWeeks && (key => setOpenLogWeeks(prev => new Set([...(prev ?? (latestKey != null ? [latestKey] : [])), key])))} />}
                    {logSessions.length === 0 ? (
                      <div style={{ color: '#4a4844', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                        Ingen loggede træninger endnu
                      </div>
                    ) : (
                      <>
                        {/* Øvelses-filter */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
                          <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#7a7770' }}>Øvelse</span>
                          <select
                            value={filterName || ''}
                            onChange={e => setLogExerciseFilter(e.target.value || null)}
                            style={{ background: '#1c1c18', color: '#edeae2', border: '1px solid rgba(237,234,226,0.15)', borderRadius: 4, padding: '0.4rem 0.6rem', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', cursor: 'pointer', maxWidth: '100%' }}
                          >
                            <option value="">Alle øvelser</option>
                            {exerciseNames.map(n => <option key={n} value={n}>{n}</option>)}
                          </select>
                        </div>

                        {filterName ? (
                          progression.length === 0 ? (
                            <div style={{ color: '#4a4844', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                              Ingen loggede sæt for {filterName} endnu
                              {coachTabCleanup && <button style={{ marginLeft: '0.75rem', minHeight: '44px' }} onClick={() => setLogExerciseFilter(null)}>Vis alle øvelser</button>}
                            </div>
                          ) : (
                            <div>
                              <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.1rem', color: '#edeae2', marginBottom: '1rem' }}>{filterName}</div>
                              {progression.map((row, idx) => {
                                const older = progression[idx + 1]
                                let delta = null
                                if (older && row.e1rm > 0 && older.e1rm > 0) {
                                  const d = Math.round((row.e1rm - older.e1rm) * 10) / 10
                                  delta = d > 0.4 ? { text: `↑ +${komma(d)}kg e1RM`, color: '#6cba6c' }
                                    : d < -0.4 ? { text: `↓ ${komma(Math.abs(d))}kg e1RM`, color: '#e05555' }
                                    : { text: '= samme', color: '#7a7770' }
                                }
                                return (
                                  <div key={row.date + idx} style={{ marginBottom: '1rem', paddingBottom: '1rem', borderBottom: '1px solid rgba(237,234,226,0.05)' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.75rem', marginBottom: '0.4rem' }}>
                                      <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'baseline', minWidth: 0 }}>
                                        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#c8923a', letterSpacing: '0.1em', textTransform: 'uppercase' }}>{danskDatoTekst(row.date)}</span>
                                        {row.weekNum != null && <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', textTransform: 'uppercase' }}>Uge {row.weekNum}</span>}
                                      </div>
                                      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'baseline', flexShrink: 0 }}>
                                        {row.e1rm > 0 && <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#b8b4a8' }}>e1RM {komma(row.e1rm)}kg</span>}
                                        {delta && <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: delta.color, letterSpacing: '0.06em' }}>{delta.text}</span>}
                                      </div>
                                    </div>
                                    {row.planText && <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#4a4844', marginBottom: '0.4rem' }}>Plan: {row.planText}</div>}
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                                      {row.sortedSets.map(set => (
                                        <div key={set.n} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: chipSize, background: '#1c1c18', border: '1px solid rgba(237,234,226,0.08)', padding: '0.2rem 0.5rem', color: '#edeae2' }}>
                                          <span style={{ color: '#4a4844' }}>S{set.n} </span>
                                          <span style={{ color: '#c8923a' }}>{komma(set.weight)}kg</span>
                                          {set.reps && <span style={{ color: '#7a7770' }}> × {set.reps}</span>}
                                          {set.rpe_actual != null && <span style={{ color: rpeOverMaal(set.rpe_actual, set.rpe_planned) ? '#c8923a' : '#7a7770', marginLeft: '0.3rem' }}>RPE {komma(set.rpe_actual)}{set.rpe_planned != null ? `/${komma(set.rpe_planned)}` : ''}{rpeOverMaal(set.rpe_actual, set.rpe_planned) && <span style={{ marginLeft: '0.3rem', fontWeight: 600 }}>{RPE_OVER_MAAL_TEKST}</span>}</span>}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          )
                        ) : weekGroups.map(g => {
                          const open = openSet.has(g.key)
                          return (
                            <div key={g.key} style={{ marginBottom: '0.5rem' }}>
                              <button onClick={() => toggleWeek(g.key)} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', background: '#1c1c18', border: '1px solid rgba(237,234,226,0.08)', borderRadius: 4, padding: '0.65rem 0.85rem', cursor: 'pointer', marginBottom: open ? '1rem' : 0 }}>
                                <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#edeae2' }}>
                                  {g.weekNum != null ? `Uge ${g.weekNum}` : 'Uden uge'}
                                </span>
                                <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexShrink: 0 }}>
                                  <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', color: '#7a7770' }}>{g.sessions.length} træning{g.sessions.length === 1 ? '' : 'er'} · {g.totalSets} sæt</span>
                                  <span style={{ color: '#c8923a', fontSize: '0.7rem' }}>{open ? '▾' : '▸'}</span>
                                </span>
                              </button>
                              {open && (
                                <div style={{ paddingLeft: '0.25rem' }}>
                                  {g.sessions.map((sess, i) => renderSession(sess, i))}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </>
                    )}
                  </div>
                )
}
