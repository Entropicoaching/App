import { CoachMobilityEditor } from '../athlete/CoachMobility.jsx'
import { MobilityHomeworkCoach } from '../mobilityHomework.mjs'
import { MobilityHelpedProfile } from '../mobilityHelped.mjs'
import { ProfileActions, CoachFold } from '../coachRyd.mjs'
// ORDRE 377: flyttet uændret fra src/Dashboard.jsx (se docs/DASHBOARD-KORT.md).
// Profilens hoved: tilbage/kø-kontekst, aktuel opgave, profilkort, sektions-navigation.
// Samme navne som props som i Dashboard; linjerne står i et fragment (ingen DOM-ændring).
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../supabase.js'
import { s, initials, formatLastSeen } from '../dashboardShared.js'
import { styrkeLinje, styrkeSmerteRegel } from '../coachFremgang.js'
import { calendarDay, addCalendarDays } from '../calendarDate.js'
import { statusLabels, holidayInfo, ferieBadgeLabel } from './coachKonstanter.js'
import { HUB_SECTIONS } from './hubSektioner.jsx'

const STYRKE_LOG_DAGE = 120 // 84 dage "før"-vindue + margen

const STYRKE_FEJL_TEKST = 'Styrke og smerte kunne ikke hentes'

// Ordre 1884: styrkelinje og smertesignal. En fejlet læsning må ikke ligne en atlet uden logs.
// Samme soegning som foer (ordre 1440); returnerer status i stedet for at sluge fejl.
async function hentStyrkeLogs(client, athleteId, fra) {
  try {
    const { data, error } = await client.from('exercise_logs')
      .select('athlete_id, exercise_id, note, weight, reps_completed, logged_at, skipped, exercises(name, sessions(id, athlete_comment, weeks(block_name)))')
      .eq('athlete_id', athleteId).gte('logged_at', fra)
      .order('logged_at', { ascending: false }).limit(2000)
    if (error || !Array.isArray(data)) return { status: 'error' }
    return { status: 'ok', rows: data }
  } catch {
    return { status: 'error' }
  }
}

// Ved fejl bevares tidligere hentede raekker for samme atlet; en anden atlets raekker bevares aldrig.
function naesteStyrkeTilstand(prev, athleteId, svar) {
  if (svar.status === 'ok') return { athleteId, status: 'ok', rows: svar.rows }
  return { athleteId, status: 'error', rows: prev.athleteId === athleteId ? prev.rows : [] }
}

export default function ProfilHoved({ mobilitetHjemme = false, mobilitetOpfoelgning = false, adherenceContent = null, mobilitetCoach = false, mobilityCoachId, onMobilitySaved, mobilitetHjalp = false, coachRyd = false,
  coachTabCleanup = false, enkelVisningCoach, a, activeTab, isMobile, navMenuOpen, nextPriorityItem, openCoachPriorityItem,
  priorityQueueContext, profilePriorityContext, profileReturnView, profilesLastSeen, setActiveTab, setEditing,
  setNavMenuOpen, setShowDeleteModal, setView, showFlash, unreadCounts,
}) {
  // Ordre 1440: linjen henter sin egen smalle logrække (kun de felter og de seneste
  // STYRKE_LOG_DAGE dage den bruger), så Hjem ikke trækker de op til 2000 fulde rækker
  // som Log-fanen. Rækker fra en tidligere profil vises aldrig (ignore-flag + athlete_id).
  // Ordre 1884: en fejlet laesning vises som en linje; tidligere raekker for samme atlet bevares.
  const [styrkeTilstand, setStyrkeTilstand] = useState({ athleteId: null, status: 'ok', rows: [] })
  const styrkeLogs = styrkeTilstand.rows
  const styrkeFejl = styrkeTilstand.status === 'error' && styrkeTilstand.athleteId === a.id
  const moreButton = useRef(null)
  // Ordre 4406: når næste uge er sendt fra ugereviewet, går profilen tilbage til forsiden, som åbner næste atlet.
  // Samme navn som TIL_ATLETER i ugeReviewNaeste4406.mjs; ingen import, så profilens importgraf er uændret.
  useEffect(() => {
    const TIL_ATLETER = 'entropi2:ugereview-til-atleter'
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function' || typeof setView !== 'function') return undefined
    const tilbage = () => setView('list')
    window.addEventListener(TIL_ATLETER, tilbage)
    return () => window.removeEventListener(TIL_ATLETER, tilbage)
  }, [setView])
  // Ordre 1598: invitationen bygges først ved tryk (dynamisk import), så profilens importgraf er uændret.
  const [invitationSvar, setInvitationSvar] = useState(null)
  // Ordre 3479: et svar for en anden atlet end den viste ignoreres, saa hurtigt skift ikke viser forrige atlets mail eller besked.
  const visAtlet = useRef(a.id)
  visAtlet.current = a.id
  // Ordre 3515: en atlet med et kald undervejs faar ikke et nyt kald, heller ikke efter skift til en anden atlet og tilbage.
  const undervejs = useRef(new Set())
  async function kopierInvitationTekst() {
    const atletId = a.id
    const noegle = 'invitation:' + atletId
    if (undervejs.current.has(noegle)) return
    undervejs.current.add(noegle)
    try {
      await kopierInvitationFor(atletId)
    } finally {
      undervejs.current.delete(noegle)
    }
  }
  async function kopierInvitationFor(atletId) {
    const { invitationTekst, kopierInvitation } = await import('./invitationTekst.mjs')
    const tekst = invitationTekst({ email: a.email, appAdresse: typeof __APP_ADRESSE__ === 'string' ? __APP_ADRESSE__ : '' })
    const svar = await kopierInvitation(tekst, globalThis.navigator?.clipboard)
    if (visAtlet.current === atletId) setInvitationSvar(svar)
  }
  // Ordre 3370b: coachen vælger enkel visning for atleten (athletes.enkel_visning: null = atletens eget valg).
  // Bag en prop; uden prop følger den Entropi 2-profilen (coachTabCleanup), så de gamle baselines er uændrede.
  const visEnkelKontakt = (enkelVisningCoach ?? coachTabCleanup) === true
  const [enkelSvar, setEnkelSvar] = useState(null)
  const [gemmerEnkel, setGemmerEnkel] = useState(false)
  const [enkelAtlet, setEnkelAtlet] = useState(a.id)
  if (enkelAtlet !== a.id) { setEnkelAtlet(a.id); setEnkelSvar(null) }
  const enkelValg = typeof a.enkel_visning === 'boolean' ? a.enkel_visning : null
  async function gemEnkelVisning(vaerdi) {
    if (gemmerEnkel || vaerdi === enkelValg) return
    setGemmerEnkel(true)
    setEnkelSvar(null)
    try {
      let q = supabase.from('athletes').update({ enkel_visning: vaerdi }).eq('id', a.id)
      if (typeof mobilityCoachId === 'string' && mobilityCoachId) q = q.eq('coach_id', mobilityCoachId)
      const { data, error } = await q.select().maybeSingle()
      if (error || !data) { setEnkelSvar({ ok: false, besked: 'Valget blev ikke gemt. Prøv igen.' }); return }
      setEnkelSvar({ ok: true, besked: 'Gemt. Atleten ser det næste gang appen åbnes.' })
      onMobilitySaved?.(data)
    } catch {
      setEnkelSvar({ ok: false, besked: 'Valget blev ikke gemt. Prøv igen.' })
    } finally {
      setGemmerEnkel(false)
    }
  }
  // Ordre 3491: "kopieret" vises kun, naar clipboard lykkes.
  async function kopierAtletId() {
    try {
      await globalThis.navigator.clipboard.writeText(a.id)
      showFlash('Atlet-ID kopieret')
    } catch {
      showFlash('Kunne ikke kopiere atlet-ID')
    }
  }
  // Ordre 1600: coachen retter login-mailen, så længe atleten ikke er koblet. Skrivningen
  // hentes ved tryk fra atletHandlinger.js (dynamisk import, uændret importgraf), og kortet
  // opdateres via onMobilitySaved, der lægger den gemte række i selectedAthlete og athletes.
  const [mailUdkast, setMailUdkast] = useState(a.email || '')
  const [mailSvar, setMailSvar] = useState(null)
  const [gemmerMail, setGemmerMail] = useState(false)
  const [mailAtlet, setMailAtlet] = useState(a.id)
  if (mailAtlet !== a.id) { setMailAtlet(a.id); setMailUdkast(a.email || ''); setMailSvar(null); setInvitationSvar(null); setGemmerMail(false) }
  async function gemAtletMail(event) {
    event?.preventDefault?.()
    if (gemmerMail) return
    const atletId = a.id
    const noegle = 'mail:' + atletId
    if (undervejs.current.has(noegle)) return
    undervejs.current.add(noegle)
    setGemmerMail(true)
    try {
      const { retAtletMail } = await import('./atletHandlinger.js')
      const svar = await retAtletMail({ athlete: a, email: mailUdkast, client: supabase })
      const stadigVist = visAtlet.current === atletId
      if (stadigVist) setMailSvar(svar)
      if (svar.ok && svar.athlete) {
        if (stadigVist) { setMailUdkast(svar.athlete.email || ''); setInvitationSvar(null) }
        onMobilitySaved?.(svar.athlete)
      }
    } catch {
      if (visAtlet.current === atletId) setMailSvar({ ok: false, besked: 'Mailen blev ikke gemt. Prøv igen.' })
    } finally {
      undervejs.current.delete(noegle)
      if (visAtlet.current === atletId) setGemmerMail(false)
    }
  }
  useEffect(() => {
    let ignore = false
    const fra = addCalendarDays(calendarDay(new Date(Date.now())), -STYRKE_LOG_DAGE)
    hentStyrkeLogs(supabase, a.id, fra).then(svar => { if (!ignore) setStyrkeTilstand(prev => naesteStyrkeTilstand(prev, a.id, svar)) })
    return () => { ignore = true }
  }, [a.id])
  const styrke = useMemo(() => {
    const egne = styrkeLogs.filter(l => l.athlete_id === a.id)
    return egne.length ? styrkeLinje(egne) : null
  }, [styrkeLogs, a.id])
  // Ordre 2486: login-mailen og invitationen (uaendret JSX). foldet=true skjuler den dobbelte besked, fordi den staar i overskriften.
  const loginBlok = foldet => (
    <>
            {a.user_id === null && (
              <form onSubmit={gemAtletMail} noValidate style={{ marginBottom: '0.75rem' }}>
                <label htmlFor="atlet-login-mail" style={{ ...s.fieldLabel, display: 'block', color: '#b8b4a8' }}>Atletens login-mail</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <input id="atlet-login-mail" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false}
                    value={mailUdkast} onChange={e => { setMailUdkast(e.target.value); setMailSvar(null) }}
                    style={{ ...s.fieldInput, flex: '1 1 12rem', width: 'auto', minWidth: 0, minHeight: 44, boxSizing: 'border-box' }} />
                  <button type="submit" disabled={gemmerMail} style={{ ...s.btnGhost, minHeight: 44, minWidth: 44 }}>{gemmerMail ? 'Gemmer' : 'Gem mail'}</button>
                </div>
                {mailSvar && <div role={mailSvar.ok ? 'status' : 'alert'} style={{ color: mailSvar.ok ? '#b8b4a8' : '#e0a555', fontSize: '0.75rem', lineHeight: 1.5, marginTop: '0.4rem' }}>{mailSvar.besked}</div>}
              </form>
            )}
            {a.user_id === null && (String(a.email || '').trim() ? (
              <div style={{ marginBottom: '1rem' }}>
                <button type="button" style={{ ...s.btnGhost, minHeight: 44, minWidth: 44 }} onClick={kopierInvitationTekst}>Kopiér invitation</button>
                {invitationSvar && !foldet && <div role={invitationSvar.ok ? 'status' : 'alert'} style={{ color: invitationSvar.ok ? '#b8b4a8' : '#e0a555', fontSize: '0.75rem', lineHeight: 1.5, marginTop: '0.4rem' }}>{invitationSvar.besked}</div>}
              </div>
            ) : <div style={{ color: '#7a7770', fontSize: '0.75rem', lineHeight: 1.5, marginBottom: '1rem' }}>Tilføj en mail til atleten for at få en invitation at kopiere.</div>)}

            {typeof a.user_id === 'string' && a.user_id !== '' && <div data-login-oprettet style={{ color: '#7a7770', fontSize: '0.7rem', lineHeight: 1.2, marginBottom: '0.25rem' }}>Login oprettet</div>}
    </>
  )
  return (
    <>
      {mobilitetOpfoelgning === true ? adherenceContent : null}
      <MobilityHomeworkCoach key={a.id} enabled={mobilitetHjemme} athleteId={a.id} />
      <CoachMobilityEditor enabled={mobilitetCoach} athlete={a} coachId={mobilityCoachId} client={supabase} onSaved={onMobilitySaved} />
      <MobilityHelpedProfile enabled={mobilitetHjalp} athleteId={a.id} />
      {coachRyd && <ProfileActions status={statusLabels[a.status]} athlete={a} activeTab={activeTab} task={profilePriorityContext ? null : undefined} go={key => { setActiveTab(key); setEditing(null); setNavMenuOpen(false) }} /> }
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1.75rem' }}>
              <button onClick={() => setView(profileReturnView)} style={{ background: 'none', border: 'none', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', fontWeight: 500, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#7a7770', cursor: 'pointer', padding: 0 }}>
                ← Tilbage til {profileReturnView === 'inbox' ? 'indbakken' : 'atleter'}
              </button>
              {/* Ordre 3151: køteksten kun når profilen er åbnet fra en opgave; check-in-linjen og "Næste check-in" har ingen. */}
              {priorityQueueContext && profilePriorityContext && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span style={{ color: priorityQueueContext.state === 'complete' ? '#6cba6c' : '#7a7770', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
                    {priorityQueueContext.state === 'complete'
                      ? 'Køen er ryddet ✓'
                      : priorityQueueContext.state === 'last'
                        ? 'Sidste opgave'
                        : `${priorityQueueContext.remainingCount} ${priorityQueueContext.remainingCount === 1 ? 'opgave' : 'opgaver'} tilbage${priorityQueueContext.currentOpen ? ' efter denne' : ''}`}
                  </span>
                  {nextPriorityItem && (
                    <button onClick={() => openCoachPriorityItem(nextPriorityItem, 'inbox')}
                      style={{ ...s.btnGhost, minHeight: 36, padding: '0.35rem 0.6rem', fontSize: '0.7rem', flexShrink: 0 }}>
                      Næste opgave →
                    </button>
                  )}
                </div>
              )}
            </div>

            {priorityQueueContext && profilePriorityContext && (
              <div style={{ ...s.card, marginBottom: '1rem', padding: '0.75rem 0.85rem', borderColor: `${profilePriorityContext.color}38`, background: `${profilePriorityContext.color}08` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', flexShrink: 0, background: profilePriorityContext.color, boxShadow: `0 0 0 3px ${profilePriorityContext.color}16` }} />
                  <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#7a7770' }}>Aktuel opgave</span>
                  <span style={{ color: profilePriorityContext.color, border: `1px solid ${profilePriorityContext.color}44`, padding: '0.08rem 0.3rem', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.05em', textTransform: 'uppercase' }}>{profilePriorityContext.label}</span>
                </div>
                <div style={{ color: '#d8d4ca', fontSize: '0.72rem', lineHeight: 1.45 }}>{profilePriorityContext.summary}</div>
                {profilePriorityContext.detail && <div style={{ color: '#7a7770', fontSize: '0.7rem', lineHeight: 1.45, marginTop: '0.22rem' }}>{profilePriorityContext.detail}</div>}
              </div>
            )}

            <CoachFold enabled={coachRyd} title="Profiloplysninger">
            {/* Ordre 1544 (Marc 11. og 16. nov.): et tryk paa en atlet skal vise programmet. Styrkekortet er nu en
                lukket underkategori, saa programmet ikke skubbes ned; smerte aabner det, saa intet advarende gemmes. */}
            {styrkeFejl && <div data-styrke-fejl role="alert" style={{ ...s.card, marginBottom: '1rem', padding: '0.7rem 0.85rem', color: '#e05555', fontSize: isMobile ? '0.78rem' : '0.74rem', lineHeight: 1.45, borderColor: '#e0555538' }}>{STYRKE_FEJL_TEKST}</div>}
            {styrke && (
              <details data-styrke-linje={styrke.dele.map(d => d.type).join(',')} open={styrke.dele.some(d => d.type === 'smerte')} style={{ ...s.card, marginBottom: '1rem', padding: '0.7rem 0.85rem', borderColor: styrke.dele[0].type === 'smerte' ? '#e0555538' : 'rgba(200,146,58,0.22)' }}>
                <summary style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#7a7770', cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}><span aria-hidden="true" style={{ marginRight: '0.5rem', color: '#c8923a' }}>▸</span>Hvad gør atleten stærkere nu</summary>
                <div style={{ color: '#d8d4ca', fontSize: isMobile ? '0.78rem' : '0.74rem', lineHeight: 1.45 }}>
                  {styrke.dele.map((d, i) => (
                    <div key={d.type} style={{ color: d.type === 'smerte' ? '#e05555' : (d.type === 'ok' || d.type === 'let-uge') ? '#7a7770' : '#d8d4ca', marginTop: i ? '0.2rem' : 0 }}>{d.type === 'smerte' && profilePriorityContext?.label === 'Smerte' ? styrkeSmerteRegel(d.tekst) : d.tekst}</div>
                  ))}
                </div>
                <div style={{ color: '#4a4844', fontSize: '0.7rem', marginTop: '0.3rem' }}>Kun tunge sæt (højst 8 reps, ikke backoff/teknik/volumen); sammenlignet med atletens egen historik.</div>
              </details>
            )}

<div style={{ ...s.card, display: isMobile ? 'flex' : 'grid', gridTemplateColumns: isMobile ? undefined : 'auto 1fr auto', alignItems: 'center', gap: isMobile ? '0.85rem' : '1.5rem', marginBottom: isMobile && coachTabCleanup ? '1rem' : '1.5rem', ...(isMobile ? { flexWrap: 'wrap', padding: '0.85rem 1rem' } : {}) }}>
              <div style={{ ...s.avatar, width: isMobile ? '44px' : '56px', height: isMobile ? '44px' : '56px', fontSize: isMobile ? '1rem' : '1.3rem', flexShrink: 0 }}>{initials(a.name)}</div>
              <div style={isMobile ? { flex: 1, minWidth: 0 } : undefined}>
                <div style={{ fontFamily: "'Playfair Display', serif", fontSize: isMobile ? '1.2rem' : '1.5rem', fontWeight: 400, color: '#edeae2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: isMobile ? 'nowrap' : 'normal' }}>{a.name}</div>
                {!isMobile && <div style={{ fontSize: '0.8rem', color: '#7a7770', marginTop: '0.2rem' }}>{a.email}{a.age ? ' · ' + a.age + ' år' : ''}</div>}
                {coachTabCleanup ? <details style={{ marginTop: '0.3rem', color: '#7a7770', fontSize: '0.75rem' }}>
                  <summary>Supportoplysninger</summary>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'nowrap' }}>
                    <button style={{ ...s.btnGhost, whiteSpace: 'nowrap', flexShrink: 0 }} onClick={kopierAtletId}>Kopiér atlet-ID</button>
                    <span data-atlet-id-kort title={a.id} style={{ fontFamily: "'IBM Plex Mono', monospace", whiteSpace: 'nowrap', flexShrink: 0 }}>{String(a.id).slice(0, 8)}…</span>
                  </div>
                </details> : <>
                {/* Det lange atlet-ID er skjult på mobil — det bruges kun til scripts på desktop */}
                {!isMobile && <div
                  onClick={kopierAtletId}
                  title="Klik for at kopiere — bruges som athleteId i cowork-scripts"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.04em', color: '#4a4844', marginTop: '0.3rem', cursor: 'pointer', wordBreak: 'break-all' }}
                >
                  <span>ID: {a.id}</span>
                  <span style={{ color: '#7a7770' }}>⧉</span>
                </div>}
                </>}
                {(() => {
                  const ls = formatLastSeen(profilesLastSeen[a.user_id])
                  if (!ls) return null
                  return (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.3rem' }}>
                      <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: ls.dotColor, flexShrink: 0 }} />
                      <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.07em', color: ls.dotColor }}>{ls.text}</span>
                    </div>
                  )
                })()}
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                <span style={s.badge(a.status)}>{holidayInfo(a)?.onHoliday ? ferieBadgeLabel(holidayInfo(a)) : statusLabels[a.status]}</span>
                {!coachRyd && <button style={s.btnDanger} onClick={() => setShowDeleteModal(true)}>Fjern</button>}
              </div>
            </div>
</CoachFold>
            {/* Ordre 2486: naar invitationen er kopieret, foldes login-mail og invitation til en linje (hovedet fylder mindre paa mobil). */}
            {a.user_id === null && invitationSvar?.ok === true && String(a.email || '').trim() !== ''
              ? <details data-invitation-kopieret style={{ marginBottom: '1rem', color: '#7a7770', fontSize: '0.75rem' }}><summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>{invitationSvar.besked}&nbsp;·&nbsp;Ret login-mail</summary>{loginBlok(true)}</details>
              : loginBlok(false)}

            {visEnkelKontakt && (
              <div role="group" aria-label="Enkel visning" data-coach-enkel-visning={enkelValg === null ? 'atlet' : enkelValg ? 'til' : 'fra'} style={{ marginBottom: '1rem' }}>
                <div style={{ ...s.fieldLabel, color: '#b8b4a8', marginBottom: '0.35rem' }}>Enkel visning</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {[[null, 'Atletens valg'], [true, 'Til'], [false, 'Fra']].map(([v, label]) => (
                    <button key={label} type="button" aria-pressed={enkelValg === v} disabled={gemmerEnkel} onClick={() => gemEnkelVisning(v)}
                      style={{ ...s.btnGhost, minHeight: 44, minWidth: 44, ...(enkelValg === v ? { borderColor: '#c8923a', color: '#edeae2' } : {}) }}>{label}</button>
                  ))}
                </div>
                <div style={{ color: '#7a7770', fontSize: '0.75rem', lineHeight: 1.5, marginTop: '0.4rem' }}>
                  {enkelValg === null ? 'Atleten vælger selv under Mig.' : enkelValg ? 'Atleten ser kun ugens pas og trykker "Pas lavet".' : 'Atleten ser den fulde visning.'}
                </div>
                {enkelSvar && <div role={enkelSvar.ok ? 'status' : 'alert'} style={{ color: enkelSvar.ok ? '#b8b4a8' : '#e0a555', fontSize: '0.75rem', lineHeight: 1.5, marginTop: '0.4rem' }}>{enkelSvar.besked}</div>}
              </div>
            )}

            {/* Sektions-navigation: de sektioner man bruger dagligt står som
                tydelige TEKST-faner; resten ligger i en "Mere"-menu. Erstatter den
                gamle ikon-kun-bar, hvor man ikke kunne se hvad hver knap var. */}
            {(() => {
              const navItems = [{ key: 'hub', label: 'Hjem' }, ...HUB_SECTIONS]
              const EMOJI = { hub: '🏠', oversigt: '📊', kost: '🍽️', program: '🏋️', log: '📓', analyse: '📈', opvarmning: '🔥', stævne: '🏆', noter: '🗒️', beskeder: '💬' }
              // Ordre 2019: Marcs uge (sende uge, svare, kost) står først; Oversigt (Dagsform) er fast fane (ordre 2485); Hjem, Log, Analyse m.fl. ligger under Mere.
              const PRIMARY = coachRyd ? ['program', 'log', 'beskeder'] : ['program', 'oversigt', 'beskeder', 'kost']
              const primary = (coachRyd ? [] : PRIMARY).map(k => navItems.find(n => n.key === k)).filter(Boolean)
              const more = navItems.filter(n => !PRIMARY.includes(n.key))
              const activeInMore = more.some(n => n.key === activeTab)
              const activeMoreLabel = more.find(n => n.key === activeTab)?.label
              const closeMenu = () => { setNavMenuOpen(false); moreButton.current?.focus() }
              const go = (key) => { setActiveTab(key); setEditing(null); setNavMenuOpen(false); if (coachTabCleanup && navMenuOpen) moreButton.current?.focus() }
              const tabBtn = (active) => ({
                position: 'relative', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem',
                fontWeight: 500, letterSpacing: '0.1em', textTransform: 'uppercase',
                padding: isMobile ? (coachTabCleanup ? '0.6rem 0.3rem' : '0.6rem 0.7rem') : '0.65rem 1.1rem', cursor: 'pointer',
                color: active ? '#c8923a' : '#7a7770', background: 'none', border: 'none',
                borderBottom: active ? '2px solid #c8923a' : '2px solid transparent',
                marginBottom: '-1px', whiteSpace: 'nowrap',
                ...(coachTabCleanup ? { fontSize: 14, minHeight: 44, textTransform: 'none', letterSpacing: 'normal', whiteSpace: 'normal', overflowWrap: 'anywhere' } : {}),
              })
              return (
                <div style={{ marginBottom: isMobile && coachTabCleanup ? '1rem' : '1.5rem', position: 'relative' }}
                  {...(coachTabCleanup ? { onKeyDown: event => {
                    if (event.key === 'Escape' && navMenuOpen) { event.preventDefault(); event.stopPropagation(); closeMenu() }
                  } } : {})}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: isMobile && coachTabCleanup ? 0 : '0.1rem', borderBottom: '1px solid rgba(237,234,226,0.07)' }}>
                    {primary.map(n => {
                      const active = activeTab === n.key
                      return (
                        <button
                          key={n.key}
                          {...(coachTabCleanup ? { type: 'button', 'aria-current': active ? 'page' : undefined } : {})}
                          onClick={() => go(n.key)}
                          style={tabBtn(active)}
                          onMouseEnter={e => { if (!active) e.currentTarget.style.color = '#b8b4a8' }}
                          onMouseLeave={e => { if (!active) e.currentTarget.style.color = '#7a7770' }}
                        >
                          {!(isMobile && coachTabCleanup) && <span style={{ marginRight: '0.35rem' }}>{EMOJI[n.key]}</span>}{n.label}
                          {n.key === 'beskeder' && unreadCounts[a.id] > 0 && (
                            <span style={{ position: 'absolute', top: '0.15rem', right: '0.05rem', background: '#c8923a', color: '#141410', borderRadius: '999px', fontSize: '0.7rem', minWidth: '0.85rem', height: '0.85rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, padding: '0 0.15rem' }}>{unreadCounts[a.id]}</span>
                          )}
                        </button>
                      )
                    })}
                    <button
                      {...(coachTabCleanup ? { type: 'button', ref: moreButton, 'aria-expanded': Boolean(navMenuOpen) } : {})}
                      onClick={() => setNavMenuOpen(o => !o)}
                      style={{ ...tabBtn(activeInMore), display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                      onMouseEnter={e => { if (!activeInMore) e.currentTarget.style.color = '#b8b4a8' }}
                      onMouseLeave={e => { if (!activeInMore) e.currentTarget.style.color = '#7a7770' }}
                    >
                      {coachRyd && !coachTabCleanup ? 'Mere' : activeInMore ? <><span style={{ marginRight: '0.35rem' }}>{EMOJI[activeTab]}</span>{activeMoreLabel}</> : 'Mere'}
                      <span style={{ fontSize: '0.7rem', transform: navMenuOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>▾</span>
                    </button>
                  </div>

                  {navMenuOpen && (
                    <>
                      {/* usynligt lag: klik udenfor lukker menuen */}
                      <div onClick={() => setNavMenuOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
                      <div style={{ position: 'absolute', right: 0, top: '100%', marginTop: '0.25rem', zIndex: 41, background: '#1c1c18', border: '1px solid rgba(237,234,226,0.13)', boxShadow: '0 10px 30px rgba(0,0,0,0.5)', minWidth: '11rem', padding: '0.3rem 0', ...(coachTabCleanup ? { minWidth: 0, width: 'max-content', maxWidth: 'min(100%, calc(100vw - 32px))', boxSizing: 'border-box' } : {}) }}>
                        {coachRyd && <button style={{ ...s.btnDanger, ...(coachTabCleanup ? { minHeight: 44, fontSize: 14 } : {}) }} onClick={() => setShowDeleteModal(true)}>Fjern</button>}
                        {more.map(n => {
                          const active = activeTab === n.key
                          return (
                            <button
                              key={n.key}
                              {...(coachTabCleanup ? { type: 'button', 'aria-current': active ? 'page' : undefined } : {})}
                              onClick={() => go(n.key)}
                              style={{ display: 'block', width: '100%', textAlign: 'left', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', fontWeight: 500, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '0.6rem 1rem', cursor: 'pointer', background: active ? 'rgba(200,146,58,0.1)' : 'none', border: 'none', borderLeft: active ? '2px solid #c8923a' : '2px solid transparent', color: active ? '#c8923a' : '#b8b4a8', ...(coachTabCleanup ? { fontSize: 14, minHeight: 44, textTransform: 'none', letterSpacing: 'normal', whiteSpace: 'normal', overflowWrap: 'anywhere' } : {}) }}
                              onMouseEnter={e => { e.currentTarget.style.color = '#edeae2' }}
                              onMouseLeave={e => { e.currentTarget.style.color = active ? '#c8923a' : '#b8b4a8' }}
                            >
                              <span style={{ display: 'inline-block', width: '1.5rem' }}>{EMOJI[n.key]}</span>{n.label}
                            </button>
                          )
                        })}
                      </div>
                    </>
                  )}
                </div>
              )
            })()}
    </>
  )
}
