import BlokFremgang from '../BlokFremgang.jsx'
import { dataEnoughEnabled, dataAllowed, dataMessage } from '../dataEnough.mjs'
import { calendarDay, calendarDaysBetween, weeksToCompetition } from '../calendarDate.js'

// ORDRE 377: flyttet uændret fra src/Dashboard.jsx (se docs/DASHBOARD-KORT.md).
// Profilfanen Oversigt: sidst aktiv, parathed, resultater, kostmål, stævne, volumenkort.
// Samme navne som props som i Dashboard; kun kroppen er flyttet.
import { s, readinessSignal } from '../dashboardShared.js'
import LazyBoundary from '../LazyBoundary.jsx'
import { entropi2Enabled } from '../entropi2/flag.mjs'
import { shouldShowPainHistory } from '../entropi2/tracking/smerte/painRead.mjs'
import { dayPainOn, dayNumbersOn } from '../entropi2/u7/coachDayPain.mjs'
import CoachWeeklyCheckin from '../entropi2/checkin/CoachWeeklyCheckin.mjs'
import NaesteUgeLinje from '../entropi2/checkin/NaesteUgeLinje.mjs'
import AtletMaalLinje from '../entropi2/coach/AtletMaalLinje4108.mjs'

// Dansk dato for seneste check-in: "i går" eller "fre. 14. nov." (dato uden klokkeslæt, regnet som kalenderdag).
function senesteCheckinDato(day, todayStr) {
  if (calendarDaysBetween(day, todayStr) === 1) return 'i går'
  const d = new Date(`${day}T12:00:00Z`)
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString('da-DK', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : day
}

const painHistoryFactory = () => import('../entropi2/tracking/smerte/CoachPainHistory.mjs')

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

const knownNumber = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
const registeredMax = value => knownNumber(value) && Number(value) > 0
function fullLiftTotal(athlete, prefix = '') {
  const values = ['squat', 'bench', 'deadlift'].map(key => athlete[prefix + key])
  return values.every(registeredMax) ? values.reduce((sum, value) => sum + Number(value), 0) : null
}
export default function OversigtTab({
  coachTabCleanup = false, a, athleteLogs, athleteReadiness, athleteWeightLogs, currentWeight, editData, editing,
  isMobile, openMeetResult, profilesLastSeen, saveEdit, saving, session,
  setActiveTab, setEditData, setEditing, startEdit, total, trainingTotal,
  volumenKortFactory, weeks, weightTrend, blokFremgang = false, openProfile, athletes,
}) {
  return (
              <div>
              <BlokFremgang enabled={blokFremgang === true} weeks={weeks} logs={athleteLogs} athleteId={a.id} />
              {(() => {
                const rawTs = profilesLastSeen[a.user_id]
                if (!rawTs) return null
                const d = new Date(rawTs)
                const exact = d.toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' }) + ' kl. ' + d.toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' })
                return (
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.52rem', letterSpacing: '0.08em', color: '#4a4844', marginBottom: '1rem' }}>
                    Sidst aktiv: {exact}
                  </div>
                )
              })()}
              {/* Ordre 2949: Parathed i dag og under den atletens seneste ugentlige check-in som tal (weekly_checkin_v1). */}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
              {(() => {
                if (coachTabState(athleteReadiness, a.id, coachTabCleanup) !== 'ready') return <CoachReadStatus value={athleteReadiness} athleteId={a.id} enabled={coachTabCleanup} label="Dagens check-in" />
                const todayStr = calendarDay()
                const todayR = athleteReadiness.find(r => r.logged_date === todayStr)
                const prevR = athleteReadiness.find(r => r.logged_date < todayStr)
                if (!todayR && !prevR) return (
                  <div style={{ ...s.card, marginBottom: '1.5rem', color: '#7a7770', fontSize: '0.78rem' }}>
                    Ingen dagsform i dag.
                  </div>
                )
                // Ingen række i dag: vis den seneste, dæmpet og med datoen. Ældre end 7 dage kun med datoen.
                const latestR = todayR || prevR
                const seneste = !todayR
                if (seneste && calendarDaysBetween(latestR.logged_date, todayStr) > 7) return (
                  <div style={{ ...s.card, marginBottom: '1.5rem', color: '#7a7770', fontSize: '0.78rem' }}>
                    {`Seneste check-in: ${senesteCheckinDato(latestR.logged_date, todayStr)}`}
                  </div>
                )
                const sig = readinessSignal(latestR.readiness_score)
                let trend = null
                if (todayR && prevR && todayR.readiness_score != null && prevR.readiness_score != null) {
                  const d = todayR.readiness_score - prevR.readiness_score
                  trend = d > 2 ? { text: `↑ +${d} vs. sidst`, color: '#6cba6c' }
                    : d < -2 ? { text: `↓ ${d} vs. sidst`, color: '#e05555' }
                    : { text: '= som sidst', color: '#7a7770' }
                }
                if (todayR && dataEnoughEnabled()) {
                  trend = dataAllowed('D04', { rows: [todayR, prevR].filter(Boolean) })
                    ? { text: `Forskel mellem ${prevR.logged_date} og ${todayR.logged_date}: ${todayR.readiness_score - prevR.readiness_score} point`, color: '#b8b4a8' }
                    : { text: dataMessage('D04'), color: '#7a7770' }
                }
                // Ordre 1683: dagstjekkets smerte samme dag står i stedet for ømheden (ét tal, ingen modsigelse).
                const dagssmerte = seneste ? null : dayPainOn(athleteReadiness.dayPain, a.id, latestR.logged_date)
                // Ordre 2965: søvnkvalitet, vand, kost færdig og sult samme dag som én linje (smerte står allerede i rækken).
                const dagstal = seneste ? null : dayNumbersOn(athleteReadiness.dayPain, latestR, a.id, latestR.logged_date)
                const params = [
                  latestR.sleep_hours != null && ['Søvn', `${latestR.sleep_hours}t`],
                  latestR.energy != null && ['Energi', `${latestR.energy}/5`],
                  latestR.motivation != null && ['Motivation', `${latestR.motivation}/5`],
                  latestR.stress != null && ['Stress', `${latestR.stress}/5`],
                  dagssmerte ? ['Smerte', `${dagssmerte.pain}/10`]
                    : latestR.soreness_level != null && ['Ømhed', `${latestR.soreness_level}/5`],
                ].filter(Boolean)
                return (
                  <div style={{ ...s.card, background: seneste ? 'transparent' : sig.bg, marginBottom: '1.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.9rem' }}>
                        <div>
                          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.52rem', fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#4a4844', marginBottom: '0.3rem' }}>{seneste ? `Seneste check-in: ${senesteCheckinDato(latestR.logged_date, todayStr)}` : 'Parathed i dag'}</div>
                          {!seneste && <div style={{ fontSize: '0.95rem', color: sig.color }}>{sig.text}</div>}
                          {trend && <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.5rem', color: trend.color, letterSpacing: '0.06em', marginTop: '0.25rem' }}>{trend.text}</div>}
                        </div>
                        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '1.6rem', fontWeight: 500, color: sig.color, letterSpacing: '-0.02em', lineHeight: 1 }}>
                          {latestR.readiness_score}<span style={{ fontSize: '0.55rem', color: '#4a4844', fontWeight: 400, marginLeft: '0.2rem' }}>/100</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '1.1rem', flexWrap: 'wrap' }}>
                        {params.map(([label, val]) => (
                          <div key={label} style={{ textAlign: 'center' }}>
                            <div style={s.fieldLabel}>{label}</div>
                            <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.8rem', color: '#edeae2' }}>{val}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                    {dagssmerte?.location && (
                      <div style={{ marginTop: '0.75rem', display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                        <div style={s.fieldLabel}>Smertested</div>
                        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.65rem', color: '#7a7770' }}>{dagssmerte.location}</div>
                      </div>
                    )}
                    {dagstal && (
                      <div style={{ marginTop: '0.75rem', display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                        <div style={s.fieldLabel}>Dagstal</div>
                        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.65rem', color: '#7a7770' }}>{dagstal}</div>
                      </div>
                    )}
                    {latestR.sore_zones?.length > 0 && (
                      <div style={{ marginTop: '0.75rem', display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                        <div style={s.fieldLabel}>Lokal ømhed</div>
                        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.65rem', color: '#7a7770' }}>{latestR.sore_zones.join(', ')}</div>
                      </div>
                    )}
                  </div>
                )
              })()}
              <CoachWeeklyCheckin key={a.id} athleteId={a.id} athletes={athletes} coachId={session?.user?.id} openProfile={openProfile} />
              {coachTabCleanup === true && <NaesteUgeLinje key={`naeste-${a.id}`} athleteId={a.id} weeks={weeks} setActiveTab={setActiveTab} />}
              </div>
              {entropi2Enabled() === true && shouldShowPainHistory({ enabled: true, athleteId: a.id,
                asOf: calendarDay(), readiness: athleteReadiness }) && <LazyBoundary
                factory={painHistoryFactory} label="Smertehistorik" loading={null}
                componentProps={{ enabled: true, athleteId: a.id, coachId: session.user.id, readiness: athleteReadiness,
                  onRetry: athleteReadiness?.coachRead?.retry }}
              />}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '1.5rem' }}>
                <div style={s.card}>
                  <div style={s.cardLabel}>
                    Resultater
                    <button style={s.btnEdit} onClick={() => startEdit('stats', { squat: a.squat, bench: a.bench, deadlift: a.deadlift, training_squat: a.training_squat, training_bench: a.training_bench, training_deadlift: a.training_deadlift, status: a.status, weight_class: a.weight_class, age: a.age, competition_date: a.competition_date || '', vacation_until: a.vacation_until || '' })}>Rediger</button>
                  </div>
                  {editing === 'stats' ? (
                    <div>
                      {[['Alder', 'age'], ['Vægtklasse (kg)', 'weight_class']].map(([label, key]) => (
                        <div key={key} style={{ marginBottom: '0.75rem' }}>
                          <div style={s.fieldLabel}>{label}</div>
                          <input style={s.fieldInput} type="number" value={editData[key] || ''} onChange={e => setEditData(prev => ({ ...prev, [key]: e.target.value }))} />
                        </div>
                      ))}
                      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.54rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#c8923a', margin: '1rem 0 0.5rem' }}>Konkurrencemaks</div>
                      {[['Squat (kg)', 'squat'], ['Bænkpres (kg)', 'bench'], ['Dødløft (kg)', 'deadlift']].map(([label, key]) => (
                        <div key={key} style={{ marginBottom: '0.75rem' }}>
                          <div style={s.fieldLabel}>{label}</div>
                          <input style={s.fieldInput} type="number" value={editData[key] || ''} onChange={e => setEditData(prev => ({ ...prev, [key]: e.target.value }))} />
                        </div>
                      ))}
                      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.54rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#7a7770', margin: '1rem 0 0.5rem' }}>Træningsmaks</div>
                      {[['Squat (kg)', 'training_squat'], ['Bænkpres (kg)', 'training_bench'], ['Dødløft (kg)', 'training_deadlift']].map(([label, key]) => (
                        <div key={key} style={{ marginBottom: '0.75rem' }}>
                          <div style={s.fieldLabel}>{label}</div>
                          <input style={s.fieldInput} type="number" value={editData[key] || ''} onChange={e => setEditData(prev => ({ ...prev, [key]: e.target.value }))} />
                        </div>
                      ))}
                      <div style={{ marginBottom: '0.75rem' }}>
                        <div style={s.fieldLabel}>Status</div>
                        <select style={s.fieldSelect} value={editData.status} onChange={e => setEditData(prev => ({ ...prev, status: e.target.value }))}>
                          <option value="active">Aktiv</option>
                          <option value="peaking">Peaking</option>
                          <option value="offseason">Off-season</option>
                          <option value="ferie">Ferie</option>
                        </select>
                      </div>
                      {editData.status === 'ferie' && (
                        <div style={{ marginBottom: '0.75rem' }}>
                          <div style={s.fieldLabel}>Tilbage d. <span style={{ textTransform: 'none', fontWeight: 400, color: '#4a4844' }}>(valgfrit — tom = indtil du ændrer status)</span></div>
                          <input style={s.fieldInput} type="date" value={editData.vacation_until || ''} onChange={e => setEditData(prev => ({ ...prev, vacation_until: e.target.value }))} />
                          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.5rem', color: '#4a4844', marginTop: '0.3rem', letterSpacing: '0.04em' }}>Atleten er ude af Prioritet under ferien og dukker op igen som "planlæg" når datoen er passeret.</div>
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
                        <button style={s.btnGhost} onClick={() => setEditing(null)}>Annuller</button>
                        <button style={s.btnPrimary} onClick={() => saveEdit()} disabled={saving}>{saving ? 'Gemmer...' : 'Gem'}</button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      {coachTabCleanup ? <>
                        <div style={{ display: 'flex', gap: '2rem', marginBottom: '1rem' }}>
                          {a.age > 0 && <div><div style={s.fieldLabel}>Alder</div><div>{a.age} år</div></div>}
                          {a.weight_class > 0 && <div><div style={s.fieldLabel}>Vægtklasse</div><div>{a.weight_class} kg</div></div>}
                        </div>
                        {['', 'training_'].map(prefix => {
                          const values = [['Squat', 'squat'], ['Bænk', 'bench'], ['Dødløft', 'deadlift']]
                            .filter(([, key]) => registeredMax(a[prefix + key]))
                          if (!values.length) return null
                          const sum = fullLiftTotal(a, prefix)
                          return <div key={prefix} style={{ marginBottom: '1rem' }}>
                            <div style={s.fieldLabel}>{prefix ? 'Træningsmaks' : 'Konkurrencemaks'}</div>
                            <div style={s.statRow}>{values.map(([label, key]) => <div key={key} style={s.statCell}>
                              <div style={s.statNum}>{a[prefix + key]}</div><div style={s.statLabel}>{label}</div>
                            </div>)}</div>
                            {sum != null && <div>{prefix ? 'Trænings total' : 'Comp total'}: {sum} kg</div>}
                          </div>
                        })}
                      </> : <>
                      <div style={{ display: 'flex', gap: '2rem', marginBottom: '1rem' }}>
                        <div><div style={s.fieldLabel}>Alder</div><div style={{ fontSize: '0.9rem', color: '#b8b4a8' }}>{a.age ? a.age + ' år' : 'Ikke angivet'}</div></div>
                        <div><div style={s.fieldLabel}>Vægtklasse</div><div style={{ fontSize: '0.9rem', color: '#b8b4a8' }}>{a.weight_class ? a.weight_class + ' kg' : 'Ikke angivet'}</div></div>
                      </div>
                      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.54rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#c8923a', marginBottom: '0.5rem' }}>Konkurrencemaks</div>
                      <div style={s.statRow}>
                        <div style={s.statCell}><div style={s.statNum}>{a.squat || 0}</div><div style={s.statLabel}>Squat</div></div>
                        <div style={s.statCell}><div style={s.statNum}>{a.bench || 0}</div><div style={s.statLabel}>Bænk</div></div>
                        <div style={s.statCell}><div style={s.statNum}>{a.deadlift || 0}</div><div style={s.statLabel}>Dødløft</div></div>
                      </div>
                      <div style={{ marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid rgba(237,234,226,0.07)' }}>
                        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.54rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#7a7770', marginBottom: '0.5rem' }}>Træningsmaks</div>
                        <div style={s.statRow}>
                          <div style={s.statCell}><div style={s.statNum}>{a.training_squat || 0}</div><div style={s.statLabel}>Squat</div></div>
                          <div style={s.statCell}><div style={s.statNum}>{a.training_bench || 0}</div><div style={s.statLabel}>Bænk</div></div>
                          <div style={s.statCell}><div style={s.statNum}>{a.training_deadlift || 0}</div><div style={s.statLabel}>Dødløft</div></div>
                        </div>
                      </div>
                      <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid rgba(237,234,226,0.07)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                        <div><div style={s.fieldLabel}>Comp total</div><div style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.4rem', color: '#edeae2' }}>{total} <span style={{ fontSize: '0.9rem', color: '#7a7770' }}>kg</span></div></div>
                        <div><div style={s.fieldLabel}>Trænings total</div><div style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.4rem', color: '#7a7770' }}>{trainingTotal} <span style={{ fontSize: '0.9rem', color: '#4a4844' }}>kg</span></div></div>
                      </div>
                      </>}
                      {athleteWeightLogs?.laesefejl && (
                        <div role="alert" style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid rgba(237,234,226,0.07)', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.6rem', letterSpacing: '0.08em', color: '#e07a5f', overflowWrap: 'anywhere' }}>Vægt kunne ikke hentes</div>
                      )}
                      {currentWeight !== null && (
                        <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid rgba(237,234,226,0.07)' }}>
                          <div style={s.fieldLabel}>Aktuel kropsvægt</div>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.75rem', flexWrap: 'wrap' }}>
                            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.4rem', color: '#edeae2' }}>
                              {String(currentWeight).replace('.', ',')} <span style={{ fontSize: '0.9rem', color: '#7a7770', fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 300 }}>kg</span>
                            </div>
                            {weightTrend !== null && (
                              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.58rem', color: weightTrend > 0 ? '#c8923a' : weightTrend < 0 ? '#6cba6c' : '#7a7770' }}>
                                {weightTrend > 0 ? '↑ +' : weightTrend < 0 ? '↓ ' : '→ '}{weightTrend}kg siden forrige uge
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div style={s.card}>
                  <div style={s.cardLabel}>Kostmål</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {(!coachTabCleanup || a.kcal_target > 0) && <div>
                      <div style={s.fieldLabel}>Dagligt kcal-mål</div>
                      <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.4rem', color: a.kcal_target ? '#edeae2' : '#4a4844' }}>{a.kcal_target || 'Ikke sat'} {a.kcal_target ? <span style={{ fontSize: '0.85rem', color: '#7a7770', fontFamily: 'sans-serif' }}>kcal</span> : ''}</div>
                    </div>}
                    {(!coachTabCleanup || a.protein_target > 0) && <div>
                      <div style={s.fieldLabel}>Dagligt proteinmål</div>
                      <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.4rem', color: a.protein_target ? '#edeae2' : '#4a4844' }}>{a.protein_target || 'Ikke sat'} {a.protein_target ? <span style={{ fontSize: '0.85rem', color: '#7a7770', fontFamily: 'sans-serif', fontWeight: 300 }}>g</span> : ''}</div>
                    </div>}
                    <button style={{ ...s.btnGhost, alignSelf: 'flex-start', marginTop: '0.5rem' }} onClick={() => { setActiveTab('kost'); setEditing('setup') }}>{coachTabCleanup && !(a.kcal_target > 0 || a.protein_target > 0) ? 'Sæt kostmål' : 'Rediger mål'}</button>
                  </div>
                </div>
              </div>

              {/* Ordre 4108: atletens egne mål og stævne fra appen, kun når tabellen og en række findes. */}
              <AtletMaalLinje key={`maal-${a.id}`} athleteId={a.id} />
              {/* Competition date card */}
              {coachTabCleanup && !a.competition_date && editing !== 'competition' ? <div style={{ marginTop: '1rem', display: 'flex', gap: '0.75rem' }}>
                <button style={s.btnGhost} onClick={() => startEdit('competition', { competition_date: '' })}>Tilføj stævnedato</button>
                <button style={s.btnGhost} onClick={() => openMeetResult()}>Registrér resultat</button>
              </div> : <div style={{ ...s.card, marginTop: '1.5rem' }}>
                <div style={s.cardLabel}>
                  Næste stævne
                  {editing !== 'competition' && (
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button style={s.btnEdit} onClick={() => openMeetResult()}>Registrér resultat</button>
                      <button style={s.btnEdit} onClick={() => startEdit('competition', { competition_date: a.competition_date || '' })}>
                        {a.competition_date ? 'Rediger' : 'Tilføj dato'}
                      </button>
                    </div>
                  )}
                </div>
                {editing === 'competition' ? (
                  <div>
                    <div style={{ marginBottom: '0.75rem' }}>
                      <div style={s.fieldLabel}>Stævnedato</div>
                      <input style={s.fieldInput} type="date" value={editData.competition_date || ''} onChange={e => setEditData(prev => ({ ...prev, competition_date: e.target.value || null }))} />
                    </div>
                    <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem' }}>
                      <button style={s.btnGhost} onClick={() => setEditing(null)}>Annuller</button>
                      <button style={s.btnPrimary} onClick={() => saveEdit()} disabled={saving}>{saving ? 'Gemmer...' : 'Gem'}</button>
                    </div>
                  </div>
                ) : a.competition_date ? (() => {
                  const weeksLeft = weeksToCompetition(a.competition_date) ?? 0
                  return (
                    <div>
                      <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.3rem', color: '#edeae2', marginBottom: '0.4rem' }}>
                        {new Date(a.competition_date + 'T12:00:00').toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' })}
                      </div>
                      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.75rem', color: weeksLeft > 0 ? '#c8923a' : '#6cba6c', letterSpacing: '0.06em' }}>
                        {weeksLeft > 0 ? `${weeksLeft} uger til stævne` : 'Stævne passeret'}
                      </div>
                    </div>
                  )
                })() : (
                  <div style={{ fontSize: '0.85rem', color: '#4a4844', fontStyle: 'italic' }}>Ingen stævnedato sat endnu.</div>
                )}
              </div>}

              {coachTabState(athleteLogs, a.id, coachTabCleanup) === 'ready' && coachTabState(weeks, a.id, coachTabCleanup) === 'ready' ? <LazyBoundary
                factory={volumenKortFactory} label="Volumenkort" loading={<div style={s.page}>Indlæser…</div>}
                componentProps={{ athleteLogs, weeks, coachId: session.user.id, coachTabCleanup }}
              /> : <><CoachReadStatus value={athleteLogs} athleteId={a.id} enabled={coachTabCleanup} label="Træningslog" /><CoachReadStatus value={weeks} athleteId={a.id} enabled={coachTabCleanup} label="Program" /></>}
              </div>
  )
}
