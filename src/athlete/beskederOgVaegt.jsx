// u8d: lukkede prøve-loadere tillader ingen ny import; samme regel som danskTal.mjs.
const komma = value => String(value ?? '').replace(/(\d)\.(\d)/, '$1,$2')
import AthleteAnalysisConclusion from './athleteAnalysisConclusion.mjs'
import { createMarkerReplySender } from '../videoMarkerReplies.mjs'
import { VideoFeedbackPlayback } from './VideoFeedbackPlayback.jsx'
import { videoFeedbackPlaybackEnabled } from './videoFeedbackPlayback.mjs'
import { formatMessageTime } from '../messageTime.js'
import { openVideoFeedbackFollowUp, videoKvitteringTekst, videoKvitteret } from './videoFeedbackFollowUp.mjs'

// Kropsvaegt (hent/log), beskeder (hent, marker laest, send, tidsformat) og
// coachens delte videofeedback som kort (renderSharedFeedbackCards, bruges paa
// forsiden og i Beskeder) — flyttet uaendret ud af AthleteView.jsx (ordre 373)
// som en fabrik, samme moenster som kostHandlinger.js.
import { supabase as database } from '../supabase'
import { runGuardedWrite } from '../athleteWriteGuard'
import { runGuardedRead } from '../athleteReadGuard'
import { recordSilentFail } from '../athleteSilentFailLog'
import { videoCoachPersonalBaselineAthleteText, videoCoachPersonalBaselineForAnalysis } from '../videoCoachPersonalFeedback'
import { VIDEOCOACH_LIFT_LABELS as ATHLETE_VIDEO_LIFTS, videoCoachVariationLabel as athleteVideoVariationLabel } from '../videoCoachLabels'
import { s, today } from '../athleteShared'
import { athleteVideoPathPreview } from './videoCoachBro'
import { logFrontendError } from './ugeHjaelp'
import { sendOnce, indsaetMedEgetId } from '../sendOnce.mjs'
import { ugeBesked } from './dinUge'
import { parseInputNumber } from './kostNumbers.mjs'

// Ordre 2769: hvilke videosvar atleten har kvitteret for, læst fra beskederne.
// Fabrikken bygges hver render, så listen ligger her og følger seneste hentning.
const kvitteredeBeskeder = new Map()
// Ordre 3181: vægtskrivninger i gang pr. atlet; fabrikken bygges hver render, så vagten ligger her.
const vaegtSkrivninger = new Set()
// Ordre 3573: dagensVaegtRaekke skelner mellem "ingen række" (null) og "opslaget fejlede".
const OPSLAG_FEJLET = Symbol('opslag-fejlet')

export function lavBeskederOgVaegt({
  athlete, messageInput, msgTrack, onReadError, openSharedVideoId, setMessageInput, setMessages, setOpenSharedVideoId,
  setSavingWeight, setSharedVideoAnalyses, setUnreadMsgCount, setWeightInput, setWeightLogs, sharedVideoAnalyses, showFlash, weightInput,
  weightLogs, setMsgTrack, setTab, setWeightStatus, weightReadRef,
  guardWrite = client => client,
}) {
  const supabase = guardWrite(database)
  async function fetchWeightLogs(athleteId) {
    // The ref belongs to AthleteView, so overlapping reads across renders share one sequence.
    // Without the optional E2 status capability, the legacy read/error contract is unchanged.
    const request = setWeightStatus && weightReadRef ? ++weightReadRef.current : undefined
    const current = () => request === undefined || weightReadRef.current === request
    setWeightStatus?.({ athleteId, state: 'loading' })
    let result
    try {
      result = await runGuardedRead(
        () => supabase
          .from('weight_logs')
          .select('*')
          .eq('athlete_id', athleteId)
          .order('logged_at', { ascending: false })
          .limit(30),
        error => { if (current()) onReadError('Vægtloggen', athleteId)(error) },
      )
    } catch (error) {
      if (!setWeightStatus) throw error
      if (!current()) return
      setWeightStatus({ athleteId, state: 'error' })
      onReadError('Vægtloggen', athleteId)(error)
      return
    }
    if (!current()) return
    if (!result.ok) {
      setWeightStatus?.({ athleteId, state: 'error' })
      return
    }
    setWeightLogs(result.data || [])
    setWeightStatus?.({ athleteId, state: 'ready' })
  }

  // G15 (ordre 131): var før et rent "fyr og glem" — feltet blev ryddet og
  // ingen fejl vist uanset om skrivningen lykkedes. En fejlet vægtlogning så
  // derfor ud som en gemt vægt; kun et efterfølgende (uændret) tal i grafen
  // afslørede det, og kun hvis atleten selv lagde mærke til det.
  // Ordre 3181: Enter-tasten og et andet tryk før gen-rendering gik uden om knappens disabled og gav to
  // rækker samme dag. Vagten ligger nu i funktionen (pr. atlet, på tværs af fabrikkens genbygninger), og
  // findes dagens række ikke i den hentede liste (hentning i gang eller fejlet), slås den op før insert.
  // Ordre 3573: genafsendelse (TodayCard sender en lokal vægt igen) må aldrig rette en række, der findes;
  // ved koldstart er weightLogs ikke hentet endnu, så dagens række slås op her, før noget skrives.
  async function logWeight(valg) {
    const genafsendelse = valg?.genafsendelse === true
    if (!athlete) return
    const weight = parseInputNumber(weightInput)
    if (weight === null || weight <= 0) { showFlash('Skriv et gyldigt tal', 'error'); return }
    // Ordre 3234 (F27): en tastefejl som 850 kg gemmes aldrig; værdien bliver i feltet, så atleten kan rette den.
    // Grænserne står her og ikke som import: lukkede prøve-loadere tillader ingen ny import (samme tal som src/vaegtGraense.mjs).
    if (weight < 30 || weight > 250) { showFlash('Tjek tallet. Vægten skal være mellem 30 og 250 kg.', 'error'); return }
    // 3572: afvisningen meldes tilbage, så Hjem ikke tolker det uryddede felt som en netfejl og gemmer vægten offline.
    if (vaegtSkrivninger.has(athlete.id)) return 'afvist'
    vaegtSkrivninger.add(athlete.id)
    setSavingWeight(true)
    try {
      // Ordre 3591: en genafsendelse kan bære sin egen dag (vejning fra i går i TodayCards kø). Kun ved
      // genafsendelse, aldrig en fremtidig eller ugyldig dag; så skrives intet, og kortet beholder vægten.
      const todayStr = today()
      const dagStr = genafsendelse && valg?.dag != null ? valg.dag : todayStr
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dagStr)) || dagStr > todayStr) return
      let existing = weightLogs.find(l => l.logged_at === dagStr)
      if (!existing) existing = await dagensVaegtRaekke(athlete.id, dagStr)
      // Ordre 3573: fejlet opslag gav før null og dermed en insert ved siden af dagens række. Nu venter vejningen.
      if (existing === OPSLAG_FEJLET) {
        logFrontendError('logWeight: opslag af dagens række fejlede', null, athlete.id)
        showFlash('Vægten blev ikke gemt. Tjek din forbindelse og prøv igen.', 'error')
        return // input bevares; TodayCard gemmer vægten lokalt og sender igen
      }
      if (existing && genafsendelse) { setWeightInput(''); fetchWeightLogs(athlete.id); return }
      const ok = await runGuardedWrite(
        () => existing
          ? vaegtRettelse(existing.id, weight)
          : supabase.from('weight_logs').insert({ athlete_id: athlete.id, weight, logged_at: dagStr }),
        error => {
          logFrontendError('logWeight fejlede', error, athlete.id)
          recordSilentFail(athlete.id, 'silent:weight-log-failed')
          showFlash('Vægten blev ikke gemt. Tjek din forbindelse og prøv igen.', 'error')
        },
      )
      if (!ok) return // input bevares bevidst, så atleten ikke skal taste tallet igen
      setWeightInput('')
      fetchWeightLogs(athlete.id)
    } finally {
      vaegtSkrivninger.delete(athlete.id)
      setSavingWeight(false)
    }
  }

  // Ordre 3183 (fund F17 i 3181): update uden select meldte "gemt" ved 0 rørte rækker (RLS, slettet række).
  // Nu hentes id på de rørte rækker, og et tomt svar behandles som fejl, så atleten ser "ikke gemt".
  async function vaegtRettelse(id, weight) {
    const svar = await supabase.from('weight_logs').update({ weight }).eq('id', id).select('id')
    if (!svar?.error && Array.isArray(svar?.data) && svar.data.length === 0) return { error: new Error('ingen vægtrække opdateret') }
    return svar
  }

  async function dagensVaegtRaekke(athleteId, todayStr) {
    try {
      const { data, error } = await supabase.from('weight_logs').select('id').eq('athlete_id', athleteId).eq('logged_at', todayStr).limit(1)
      if (error || !Array.isArray(data)) return OPSLAG_FEJLET
      return data[0]?.id ? data[0] : null
    } catch {
      return OPSLAG_FEJLET // ordre 3573: uden svar vides det ikke, om dagen har en række, så der skrives ikke
    }
  }

  async function fetchAthleteMessages(id) {
    const athleteId = id || athlete?.id
    if (!athleteId) return
    const { data, ok } = await runGuardedRead(
      () => supabase.from('messages').select('*').eq('athlete_id', athleteId).order('created_at'),
      onReadError('Beskederne', athleteId),
    )
    if (!ok) return
    const msgs = data || []
    kvitteredeBeskeder.set(athleteId, msgs)
    setMessages(msgs)
    const unread = msgs.filter(m => m.sender_role === 'coach' && !m.read_at).length
    setUnreadMsgCount(unread)
  }

  // Markér ét spor som set: coach-beskeder i sporet (read_at) og — for teknik —
  // også de delte målinger (athlete_seen_at), så coachen kan se at feedback er set.
  async function markTrackRead(track) {
    if (!athlete) return
    // Ordre 3234 (F27): en fejl her må ikke give atleten rå fejltekst; rækkerne står uden read_at og prøves igen næste gang sporet åbnes.
    try {
      const { error } = await supabase.from('messages')
        .update({ read_at: new Date().toISOString() })
        .eq('athlete_id', athlete.id)
        .eq('sender_role', 'coach')
        .eq('category', track)
        .is('read_at', null)
      if (error) {
        logFrontendError('markTrackRead fejlede', error, athlete.id)
        return
      }
    } catch (error) {
      logFrontendError('markTrackRead fejlede', error, athlete.id)
      return
    }
    fetchAthleteMessages(athlete.id)
  }

  // Markér én delt måling som set når atleten åbner den ("Se måling"), så
  // coachen kan se at feedbacken faktisk er set (parity med read_by_coach).
  async function markVideoSeen(id) {
    const target = sharedVideoAnalyses.find(a => a.id === id)
    if (!target || target.athlete_seen_at) return
    const now = new Date().toISOString()
    // Fejl her (RLS/net) må ikke vælte visningen; prøves igen næste åbning.
    const { error } = await supabase.from('video_analyses').update({ athlete_seen_at: now }).eq('id', id)
    if (!error) setSharedVideoAnalyses(prev => prev.map(a => a.id === id ? { ...a, athlete_seen_at: now } : a))
  }

  async function sendAthleteMessage() {
    if (!messageInput.trim() || !athlete) return
    const content = messageInput.trim()
    // Ryd IKKE feltet før skrivningen er bekræftet — ellers ser en fejlet
    // afsendelse ud som en succes, og beskeden er væk uden mulighed for at prøve igen.
    // U2: et dobbelttryk eller to Enter giver ikke to beskeder.
    // Ordre 3380a (F7): beskeden har sit eget id; et genforsøg efter et sent svar giver 23505 og tæller som sendt.
    const ok = await sendOnce(`${athlete.id}:${msgTrack}`, () => runGuardedWrite(
      () => indsaetMedEgetId(`besked:${athlete.id}:${msgTrack}:${content}`,
        id => supabase.from('messages').insert({ id, athlete_id: athlete.id, sender_role: 'athlete', content, category: msgTrack })),
      () => showFlash('Beskeden blev ikke sendt. Tjek din forbindelse og prøv igen.', 'error'),
    ))
    if (!ok) return
    setMessageInput('')
    fetchAthleteMessages(athlete.id)
  }

  // ORDRE 439 · blok 2: linjen fra "din uge" er en almindelig besked i
  // besked-sporet, samme skrivevej og samme fejlvisning som sendAthleteMessage.
  async function sendUgeLinje(ugeNr, tekst) {
    const content = ugeBesked(ugeNr, tekst)
    if (!content || !athlete) return false
    const ok = await sendOnce(`${athlete.id}:uge:${ugeNr}`, () => runGuardedWrite(
      () => supabase.from('messages').insert({ athlete_id: athlete.id, sender_role: 'athlete', content, category: 'besked' }),
      () => showFlash('Beskeden blev ikke sendt. Tjek din forbindelse og prøv igen.', 'error'),
    ))
    if (ok) fetchAthleteMessages(athlete.id)
    return ok
  }

  // Ordre 2769: "Forstået, jeg prøver det" er en almindelig teknikbesked til coachen.
  async function sendVideoKvittering(analysis, liftLabel) {
    if (!athlete || videoKvitteret(kvitteredeBeskeder.get(athlete.id), analysis?.id)) return false
    const content = videoKvitteringTekst(analysis, liftLabel)
    const ok = await sendOnce(`${athlete.id}:kvittering:${analysis.id}`, () => runGuardedWrite(
      () => supabase.from('messages').insert({ athlete_id: athlete.id, sender_role: 'athlete', content, category: 'teknik' }),
      () => showFlash('Kvitteringen blev ikke sendt. Tjek din forbindelse og prøv igen.', 'error'),
    ))
    if (!ok) return false
    kvitteredeBeskeder.set(athlete.id, [...(kvitteredeBeskeder.get(athlete.id) || []), { sender_role: 'athlete', content }])
    await fetchAthleteMessages(athlete.id)
    return true
  }

  function formatMsgTime(ts) {
    return formatMessageTime(ts)
  }

  // Coachens delte videofeedback som udfoldelige kort (én kilde: video_analyses).
  // Bruges både på hjem og i "Teknik & løft"-sporet — "se måling" udfolder banen.
  const renderSharedFeedbackCards = (analyses = sharedVideoAnalyses, { expanded = false, formatDate } = {}) => (
    <div style={{ display: 'grid', gap: '0.55rem' }}>
      {analyses.map(analysis => {
        const open = expanded || openSharedVideoId === analysis.id
        const Header = expanded ? 'div' : 'button'
        const preview = athleteVideoPathPreview(analysis.bar_path)
        const feedback = analysis.athlete_feedback || {}
        const reply = Array.isArray(feedback.reply) ? feedback.reply.filter(item => item?.text).slice(0, 1) : []
        const coachvideo = feedback.coachvideo && typeof feedback.coachvideo === 'object' && feedback.coachvideo.id ? feedback.coachvideo : null
        const talesvar = feedback.talesvar && typeof feedback.talesvar === 'object' && feedback.talesvar.id ? feedback.talesvar : null
        const works = Array.isArray(feedback.works) ? feedback.works.filter(item => item?.text).slice(0, 2) : []
        const focus = Array.isArray(feedback.focus) ? feedback.focus.filter(item => item?.text).slice(0, 2) : []
        const nextSet = Array.isArray(feedback.next_set) ? feedback.next_set.filter(item => item?.text).slice(0, 2) : []
        const personalBaseline = videoCoachPersonalBaselineForAnalysis(feedback, analysis,
          athlete?.id)
        return (
          <div key={analysis.id} style={{ border: '1px solid rgba(237,234,226,0.08)', background: 'rgba(20,20,16,0.55)' }}>
            <Header onClick={expanded ? undefined : () => { const opening = !open; setOpenSharedVideoId(opening ? analysis.id : null); if (opening) markVideoSeen(analysis.id) }} style={{ width: '100%', boxSizing: 'border-box', border: 0, background: 'transparent', color: '#edeae2', cursor: 'pointer', padding: '0.75rem', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.7rem' }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: '0.78rem' }}>
                  {!analysis.athlete_seen_at && <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: '#c8923a', marginRight: 6, verticalAlign: 'middle' }} />}
                  {ATHLETE_VIDEO_LIFTS[analysis.lift] || analysis.lift} · {athleteVideoVariationLabel(analysis.lift, analysis.variation)}
                </span>
                <span style={{ display: 'block', color: '#7a7770', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.48rem', marginTop: '0.25rem' }}>
                  {formatDate ? formatDate(analysis.analyzed_at) : new Date(analysis.analyzed_at).toLocaleDateString('da-DK')}{analysis.load_kg != null ? ` · ${komma(analysis.load_kg)} kg` : ''}{analysis.reps_count ? ` · ${analysis.reps_count} reps` : ''}{analysis.rpe != null ? ` · RPE ${komma(analysis.rpe)}` : ''}
                </span>
              </span>
              <span style={{ color: '#c8923a', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.5rem', letterSpacing: '0.06em', flexShrink: 0, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                {expanded ? 'Feedback' : open ? 'Skjul' : 'Se feedback'}<span style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>⌄</span>
              </span>
            </Header>
            {open && (
              <div style={{ borderTop: '1px solid rgba(237,234,226,0.07)', padding: '0.75rem', display: 'grid', gridTemplateColumns: '1fr', gap: '0.8rem' }}>
                <AthleteAnalysisConclusion athleteId={athlete?.id} analysis={analysis} />
                {videoFeedbackPlaybackEnabled() && <VideoFeedbackPlayback key={`${athlete?.id}:${analysis.id}`} athleteId={athlete?.id} analysisId={analysis.id} status={analysis.status} sendReply={createMarkerReplySender({ athleteId: athlete?.id, analysisId: analysis.id, insert: payload => supabase.from('messages').insert(payload) })} />}
                {preview && (
                  <div style={{ minHeight: '170px', background: '#141410', border: '1px solid rgba(237,234,226,0.07)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0.6rem' }}>
                    <svg viewBox={preview.viewBox} width="100%" height="170" preserveAspectRatio="xMidYMid meet" style={{ display: 'block', overflow: 'visible' }}>
                      <line x1={preview.referenceX} y1={preview.y1} x2={preview.referenceX} y2={preview.y2} stroke="rgba(237,234,226,0.14)" strokeWidth="1" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
                      <polyline points={preview.points} fill="none" stroke="#c8923a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                      <circle cx={preview.start.x} cy={preview.start.y} r="4" fill="#67dff5" vectorEffect="non-scaling-stroke" />
                      <circle cx={preview.end.x} cy={preview.end.y} r="4" fill="#edeae2" vectorEffect="non-scaling-stroke" />
                    </svg>
                  </div>
                )}
                <div style={{ display: 'grid', gap: '0.7rem' }}>
                  {videoKvitteret(kvitteredeBeskeder.get(athlete?.id), analysis.id)
                    ? <button type="button" disabled data-video-kvittering="sendt" style={{ ...s.btnGhost, minHeight: 44, whiteSpace: 'normal', opacity: 0.7 }}>Sendt ✓ Coachen ved, at du prøver det</button>
                    : <button type="button" data-video-kvittering="klar" style={{ ...s.btnGhost, minHeight: 44, whiteSpace: 'normal', borderColor: '#67dff5', color: '#67dff5' }} onClick={() => sendVideoKvittering(analysis, ATHLETE_VIDEO_LIFTS[analysis.lift] || analysis.lift)}>Forstået, jeg prøver det</button>}
                  <button type="button" style={{ ...s.btnGhost, minHeight: 44, whiteSpace: 'normal' }} onClick={() => openVideoFeedbackFollowUp(analysis, { setMessageInput, setMsgTrack, setTab }, ATHLETE_VIDEO_LIFTS[analysis.lift] || analysis.lift, athleteVideoVariationLabel(analysis.lift, analysis.variation))}>Spørg om denne feedback</button>
                  {personalBaseline && <div style={{ borderLeft: '2px solid #c8923a', background: 'rgba(200,146,58,0.04)', padding: '0.55rem 0.65rem' }}><div style={{ ...s.fieldLabel, color: '#c8923a' }}>Din udvikling</div><div style={{ color: '#c9b47f', fontSize: '0.68rem', lineHeight: 1.45, marginTop: '0.25rem' }}>{videoCoachPersonalBaselineAthleteText(personalBaseline)}</div><div style={{ color: '#77746d', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.44rem', lineHeight: 1.4, marginTop: '0.25rem' }}>Sammenlignet med {personalBaseline.evidence_ref.n_analyses} kvalitetssikrede analyser af samme løft og variation.</div></div>}
                  {talesvar && <div style={{ borderLeft: '2px solid #67dff5', paddingLeft: '0.6rem', display: 'grid', gap: '0.45rem' }}>
                    <div style={{ ...s.fieldLabel, color: '#67dff5' }}>Coachens gennemgang af dit sæt</div>
                    {talesvar.focus && <div style={{ color: '#edeae2', fontSize: '0.78rem', lineHeight: 1.45 }}>Fokus: {talesvar.focus}</div>}
                    <button type="button" style={{ ...s.btnGhost, minHeight: 44, whiteSpace: 'normal' }} onClick={() => import('../videoTalesvarOverlay.mjs').then(m => m.aabnAtletTalesvar({ analysis, supabase: database })).catch(error => showFlash?.(error?.message || 'Gennemgangen kunne ikke åbnes', 'error'))}>Afspil coachens gennemgang ({Math.floor(Math.round((Number(talesvar.duration_ms) || 0) / 1000) / 60)}:{String(Math.round((Number(talesvar.duration_ms) || 0) / 1000) % 60).padStart(2, '0')})</button>
                  </div>}
                  {coachvideo && <div style={{ borderLeft: '2px solid #67dff5', paddingLeft: '0.6rem', display: 'grid', gap: '0.45rem' }}>
                    <div style={{ ...s.fieldLabel, color: '#67dff5' }}>Coachens videosvar til dit sæt</div>
                    {coachvideo.focus && <div style={{ color: '#edeae2', fontSize: '0.78rem', lineHeight: 1.45 }}>Fokus: {coachvideo.focus}</div>}
                    <button type="button" style={{ ...s.btnGhost, minHeight: 44, whiteSpace: 'normal' }} onClick={() => import('../videoCoachvideoOverlay.mjs').then(m => m.aabnAtletCoachVideo({ analysis, supabase: database })).catch(error => showFlash?.(error?.message || 'Videosvaret kunne ikke åbnes', 'error'))}>Se coachens videosvar ({Math.floor(Math.round((Number(coachvideo.duration_ms) || 0) / 1000) / 60)}:{String(Math.round((Number(coachvideo.duration_ms) || 0) / 1000) % 60).padStart(2, '0')})</button>
                  </div>}
                  {reply.length > 0 && <div style={{ borderLeft: '2px solid #67dff5', paddingLeft: '0.6rem' }}><div style={{ ...s.fieldLabel, color: '#67dff5' }}>Svar fra din coach</div>{reply.map((item, index) => <div key={index} style={{ color: '#edeae2', fontSize: '0.74rem', lineHeight: 1.5, marginTop: '0.25rem', whiteSpace: 'pre-wrap' }}>{item.text}</div>)}</div>}
                  {works.length > 0 && <div><div style={s.fieldLabel}>Det fungerer</div>{works.map((item, index) => <div key={index} style={{ color: '#9fbd9a', fontSize: '0.68rem', lineHeight: 1.45, marginTop: '0.25rem' }}>{item.text}</div>)}</div>}
                  {focus.length > 0 && <div><div style={s.fieldLabel}>Dit fokus</div>{focus.map((item, index) => <div key={index} style={{ color: '#d79a83', fontSize: '0.68rem', lineHeight: 1.45, marginTop: '0.25rem' }}>{item.text}</div>)}</div>}
                  {nextSet.length > 0 && <div><div style={s.fieldLabel}>Næste gang</div>{nextSet.map((item, index) => <div key={index} style={{ color: '#c9b47f', fontSize: '0.68rem', lineHeight: 1.45, marginTop: '0.25rem' }}>{item.text}</div>)}</div>}
                  {!reply.length && !talesvar && !coachvideo && !works.length && !focus.length && !nextSet.length && <div style={{ color: '#7a7770', fontSize: '0.66rem', lineHeight: 1.45 }}>Din coach har delt stangbanen uden en tekstkommentar.</div>}
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )

  return {
    inboxDatabase: supabase,
    fetchWeightLogs, logWeight, fetchAthleteMessages, markTrackRead, sendAthleteMessage, formatMsgTime, renderSharedFeedbackCards,
    sendUgeLinje,
  }
}
