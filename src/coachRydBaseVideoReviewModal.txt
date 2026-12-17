// u8d: lukkede prøve-loadere tillader ingen ny import; samme regel som danskTal.mjs.
const komma = value => String(value ?? '').replace(/(\d)\.(\d)/, '$1,$2')
// Ordre 2578: kendte quality_flags fra videocoachen som dansk tekst; ukendte vises ikke.
// Ordre 2947: tracker_lost (videocoachen mistede stangen) vises også, så et forkert reptal ikke ser sikkert ud.
const KVALITETSFLAG = { tracking_coverage_low: 'Sporingen dækker ikke hele løftet', tracking_confidence_low: 'Usikker sporing', tracker_lost: 'Sporingen mistede stangen, tjek reptallet' }
import VideoMarkerTemplates from './VideoMarkerTemplates.mjs'
import { videoFeedbackPlaybackEnabled } from '../athlete/videoFeedbackPlayback.mjs'
import { markerRepliesEnabled } from '../videoMarkerReplies.mjs'
import VideoMarkerReplyReview from './VideoMarkerReplyReview.jsx'
import VideoReviewTemplates, { DEFAULT_VIDEO_REVIEW_TEMPLATES } from './VideoReviewTemplates.mjs'
import { ReviewConclusion } from '../coachRyd.mjs'
import * as React from 'react'
import { createElement, Fragment } from 'react'
import { konklusionSektion, readVideoReviewFlag, renderVideoFlow, videoReviewConclusion, videoReviewSkalLukke } from './videoReviewLayout.mjs'
// ORDRE 377: flyttet uændret fra src/Dashboard.jsx (se docs/DASHBOARD-KORT.md).
// "Gennemgå måling" (video-review-modalen).
// Samme navne som props som i Dashboard; kun kroppen er flyttet.
import { VIDEOCOACH_STATUS, s, VIDEOCOACH_METRICS, videoCoachMetric, videoCoachBaseline, videoCoachMetricText, videoCoachBaselineText } from '../dashboardShared.js'
import { videoCoachPathPreview } from './coachVideoHjaelp.js'
import { sanitizeVideoCoachFeedbackEvidence } from '../videoCoachFeedbackEvidence.js'
import { videoCoachPersonalBaselineOptions, videoCoachPersonalBaselineForAnalysis } from '../videoCoachPersonalFeedback.js'
import { videoCoachFeedbackQuality } from '../videoCoachFeedbackQuality.js'
import { videoCoachBaselineReviewImpact } from '../videoCoachBaselineProgress.js'
import { VIDEOCOACH_LIFT_LABELS as VIDEOCOACH_LIFTS, videoCoachVariationLabel } from '../videoCoachLabels.js'
import AnalysePakkeReview from './AnalysePakkeReview.jsx'

// Ordre 2924: efter vellykket deling lukkes dialogen med den eksisterende Luk (Dashboard fører coachen tilbage).
// Hooks hentes fra navnerummet, fordi de hermetiske prøvestubs af 'react' ikke alle kender useEffect.
const useLukEfterDeling = React.useEffect && React.useRef ? (review, luk) => {
  const foer = React.useRef(null)
  React.useEffect(() => {
    const skalLukke = videoReviewSkalLukke(foer.current, review)
    foer.current = review
    if (skalLukke) luk()
  }, [review]) // eslint-disable-line react-hooks/exhaustive-deps -- luk må ikke genstarte effekten
} : () => {}

// Ordre 3991: null = ikke åbnet fra tråden (knappen skjules), ellers om der findes et næste klip.
// Uden hooks (de pinnede prøvetræer forbyder dem): modulet hentes første gang og er klar ved næste gengivelse, fx når coachen skriver svaret.
let gemOgNaesteModul = null
const harNaesteKlip = athleteId => {
  if (!gemOgNaesteModul) { import('../entropi2/coach/gemOgNaeste.mjs').then(m => { gemOgNaesteModul = m }).catch(() => {}); return null }
  // De hermetiske prøveharnesser kan svare med en stub uden disse navne.
  if (typeof gemOgNaesteModul.gemOgNaesteVideoKlar !== 'function' || typeof gemOgNaesteModul.harNaesteVideo !== 'function') return null
  return gemOgNaesteModul.gemOgNaesteVideoKlar(athleteId) ? gemOgNaesteModul.harNaesteVideo(athleteId) : null
}

// Ordre 4392: atletens video står øverst, klar til afspilning. Hentes som i Analyse-fanen (videolageret først, ellers kortlivet signeret URL).
// Supabase og lageret hentes først ved visning (u8d: ingen nye importer). Uden hooks (prøvestubs forbyder dem): videoens ref henter adressen.
async function hentAtletensVideo(videoPath) {
  const [{ supabase }, { VIDEOCOACH_UPLOAD_BUCKET }] = await Promise.all([import('../supabase.js'), import('../videoCoachUpload.js')])
  const lagerKlient = import.meta.env?.VITE_VIDEOLAGER_URL ? await import('../videolager/klient.js') : null
  const lager = lagerKlient ? lagerKlient.videolagerUrl() : ''
  const url = lager ? await lagerKlient.hentFraVideolager({ base: lager, videoPath,
    token: (await supabase.auth.getSession()).data?.session?.access_token }).catch(() => null) : null
  if (url) return url
  const { data, error } = await supabase.storage.from(VIDEOCOACH_UPLOAD_BUCKET).createSignedUrl(videoPath, 600)
  if (error || !data?.signedUrl) throw error || new Error('Videoen kunne ikke åbnes')
  return data.signedUrl
}
function AtletensVideo({ videoPath }) {
  const ramme = { width: '100%', minHeight: 200, background: '#000', color: '#9f9b91', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.6rem', textAlign: 'center', boxSizing: 'border-box' }
  if (!videoPath) return <div data-video-flow-video="" style={{ ...ramme, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>Atleten sendte målingen uden video.</div>
  const hent = el => {
    if (!el || el.dataset.hentet === videoPath) return
    el.dataset.hentet = videoPath
    const besked = el.nextSibling
    hentAtletensVideo(videoPath).then(url => {
      if (el.dataset.hentet !== videoPath) return
      el.src = url
      if (besked) besked.hidden = true
    }, () => {
      if (!besked) return
      besked.textContent = 'Videoen kunne ikke åbnes. Luk og prøv igen.'
      besked.setAttribute('role', 'alert')
    })
  }
  return <div data-video-flow-video="" style={{ position: 'relative' }}>
    <video ref={hent} controls playsInline preload="metadata" style={{ ...ramme, maxHeight: '60vh', display: 'block' }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: '45%', color: '#9f9b91', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.6rem', textAlign: 'center', pointerEvents: 'none' }}>Henter videoen</div>
  </div>
}
const datoFmt = new Intl.DateTimeFormat('da-DK', { timeZone: 'Europe/Copenhagen', day: 'numeric', month: 'short' })

export default function VideoReviewModal({ coachRyd = false, coachId, videoReviewTemplates = DEFAULT_VIDEO_REVIEW_TEMPLATES,
  closeVideoAnalysisReview, discardVideoAnalysisFeedback, isMobile, saveApproveShareVideoAnalysis, sendVideoReply, openTalesvar, openCoachVideo, reviewVideoAnalysis, saveVideoAnalysisFeedback, selectedAthlete,
  saveNextAvailable = false, saveNextBusy = false, saveNextError, saveVideoAndNext,
  setVideoAnalysisBaselineFindingId, setVideoAnalysisCloseWarning, setVideoAnalysisFeedbackDirty, setVideoAnalysisFeedbackDraft, videoAnalyses, videoAnalysisBaselineFindingId,
  videoAnalysisCloseWarning, videoAnalysisFeedbackDirty, videoAnalysisFeedbackDraft, videoAnalysisReview, videoAnalysisUpdatingId, videoBaselines,
}) {
        const analysis = videoAnalysisReview
        useLukEfterDeling(videoAnalysisReview, closeVideoAnalysisReview)
        const status = VIDEOCOACH_STATUS[analysis.status] || VIDEOCOACH_STATUS.draft
        const pathPreview = videoCoachPathPreview(analysis.bar_path)
        const findings = Array.isArray(analysis.findings)
          ? analysis.findings.filter(item => item && typeof item.summary === 'string').slice(0, 6) : []
        const baselineSnapshot = Array.isArray(analysis.session_context?.baseline_snapshot)
          ? analysis.session_context.baseline_snapshot : []
        const athleteNote = typeof analysis.session_context?.athlete_note === 'string'
          ? analysis.session_context.athlete_note.trim() : ''
        // ORDRE 109 · commit 3: "atleten kalibrerede manuelt" uden at Marc skal
        // spørge - kort årsag sat af videocoach.html (docs/videocoach/
        // SKIVEN-FINDES-IKKE.md), auto-kalibrering uden problemer giver ingen tekst.
        const plateCalibrationText = {
          'plate:manual:ok': 'Atleten kalibrerede skiven manuelt (auto-genkendelsen fandt den ikke).',
          'plate:fail:auto': 'Auto-genkendelsen af skiven fejlede først, men blev rettet manuelt.',
          'plate:fail:small-video': 'Auto-genkendelsen fejlede først (lav videoopløsning), men blev rettet manuelt.',
        }[analysis.session_context?.plate_calibration] || null
        const feedbackEvidence = sanitizeVideoCoachFeedbackEvidence(
          analysis.session_context?.feedback_evidence)
        const athleteFeedback = analysis.athlete_feedback || {}
        const personalBaselineOptions = videoCoachPersonalBaselineOptions(videoBaselines,
          analysis, selectedAthlete?.id)
        const sharedPersonalBaseline = videoCoachPersonalBaselineForAnalysis(
          athleteFeedback, analysis, selectedAthlete?.id)
        const athleteFeedbackSections = [
          ['Svar til atleten', athleteFeedback.reply, '#67dff5'],
          ['Det fungerer', athleteFeedback.works, '#8caf88'],
          ['Atletens fokus', athleteFeedback.focus, '#d79a83'],
          ['Næste gang', athleteFeedback.next_set, '#c9b47f'],
        ].map(([label, items, color]) => ({
          label,
          color,
          items: Array.isArray(items) ? items.filter(item => item?.text).slice(0, 2) : [],
        })).filter(section => section.items.length > 0)
        const feedbackEditable = analysis.status === 'draft' || analysis.status === 'coach_approved'
        const feedbackEditorFields = [
          ['works', 'Det fungerer'],
          ['focus', 'Atletens fokus'],
          ['next_set', 'Næste gang'],
        ]
        const feedbackQuality = videoCoachFeedbackQuality(feedbackEditable
          ? videoAnalysisFeedbackDraft : athleteFeedback)
        const feedbackQualityColor = ({ strong: '#6cba6c', review: '#c8923a', blocked: '#cf6b4e' })[feedbackQuality.level]
        const baselineImpact = videoCoachBaselineReviewImpact(videoBaselines, videoAnalyses, analysis)
        const updating = videoAnalysisUpdatingId === analysis.id
        // Ordre 3991: Gem og næste er slået fra, når tråden ikke har et næste klip (gemOgNaeste.mjs hentes først her, jf. u8d).
        const harNaeste = harNaesteKlip(analysis.athlete_id)
        // Ordre 4151 (H rettelse 1): åbnet fra tråden efter en beskedrække har indbakkens Gem og næste (saveVideoAndNext) beskedens scope og gør intet
        // for videoen. Så deles svaret her, og gemOgNaeste åbner næste atlet. Knappen følger da trådens kø, ikke indbakkens.
        const traadEfterBesked = Boolean(gemOgNaesteModul && typeof gemOgNaesteModul.aabenRaekkeArt === 'function' && gemOgNaesteModul.aabenRaekkeArt(analysis.athlete_id) === 'message')
        const naesteFindes = traadEfterBesked ? Boolean(harNaeste) : Boolean(saveNextAvailable || harNaeste)
        const gemOgNaesteSynlig = saveNextAvailable || harNaeste !== null
        const kvalitetsflag = Array.isArray(analysis.quality_flags)
          ? [...new Set(analysis.quality_flags.filter(flag => typeof flag === 'string' && Object.hasOwn(KVALITETSFLAG, flag)))] : []
        const measurement = (
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(220px,0.8fr) minmax(0,1.2fr)', gap: '0.9rem' }}>
                <div style={{ border: '1px solid rgba(237,234,226,0.09)', background: '#141410', minHeight: '260px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0.8rem' }}>
                  {pathPreview ? (
                    <svg viewBox={pathPreview.viewBox} width="100%" height="260" preserveAspectRatio="xMidYMid meet" style={{ display: 'block', overflow: 'visible' }}>
                      <line x1={pathPreview.referenceX} y1={pathPreview.y1} x2={pathPreview.referenceX} y2={pathPreview.y2} stroke="rgba(237,234,226,0.16)" strokeWidth="1" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
                      <polyline points={pathPreview.points} fill="none" stroke="#c8923a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                      <circle cx={pathPreview.start.x} cy={pathPreview.start.y} r="4" fill="#67dff5" vectorEffect="non-scaling-stroke" />
                      <circle cx={pathPreview.end.x} cy={pathPreview.end.y} r="4" fill="#edeae2" vectorEffect="non-scaling-stroke" />
                    </svg>
                  ) : (
                    <div style={{ color: '#7a7770', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.54rem', lineHeight: 1.5, textAlign: 'center' }}>Ingen gyldig, gemt stangbane på denne analyse.</div>
                  )}
                </div>

                <div>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.8rem' }}>
                    <span style={{ color: status.color, border: `1px solid ${status.color}55`, padding: '0.22rem 0.45rem', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.48rem', textTransform: 'uppercase' }}>{status.label}</span>
                    {analysis.status === 'shared' && analysis.athlete_seen_at && <span style={{ color: '#7a9f78', border: '1px solid rgba(122,159,120,0.35)', padding: '0.22rem 0.45rem', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.48rem', textTransform: 'uppercase' }}>Læst</span>}
                    <span style={{ color: Number(analysis.low_conf_pct) > 15 ? '#cf6b4e' : '#7a9f78', border: '1px solid rgba(237,234,226,0.1)', padding: '0.22rem 0.45rem', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.48rem' }}>Lav tracking-confidence {Number(analysis.low_conf_pct || 0).toLocaleString('da-DK', { maximumFractionDigits: 1 })}%</span>
                    {analysis.position_quality_pct != null && <span style={{ color: Number(analysis.position_quality_pct) > 25 ? '#cf6b4e' : '#7a9f78', border: '1px solid rgba(237,234,226,0.1)', padding: '0.22rem 0.45rem', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.48rem' }}>Positionsafvigelse {Number(analysis.position_quality_pct).toLocaleString('da-DK', { maximumFractionDigits: 1 })}%</span>}
                    {kvalitetsflag.map(flag => <span key={flag} style={{ color: '#c8923a', border: '1px solid rgba(200,146,58,0.4)', padding: '0.22rem 0.45rem', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.48rem', overflowWrap: 'anywhere' }}>{KVALITETSFLAG[flag]}</span>)}
                  </div>

                  {baselineImpact && (() => {
                    const impactColor = ({
                      ready: '#6cba6c',
                      preliminary: '#c8923a',
                      building: '#67dff5',
                      included: '#7fa188',
                      blocked: '#cf6b4e',
                      excluded: '#7a7770',
                    })[baselineImpact.kind] || '#7a7770'
                    return (
                      <div style={{ borderLeft: `2px solid ${impactColor}`, background: `${impactColor}0a`, padding: '0.6rem 0.7rem', marginBottom: '0.85rem' }}>
                        <div style={{ ...s.fieldLabel, color: impactColor }}>Baseline-effekt</div>
                        <div style={{ color: '#edeae2', fontFamily: "'IBM Plex Sans', sans-serif", fontSize: '0.7rem', marginTop: '0.2rem' }}>{baselineImpact.title}</div>
                        <div style={{ color: '#8f8b82', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.46rem', lineHeight: 1.45, marginTop: '0.22rem' }}>{baselineImpact.detail}</div>
                      </div>
                    )
                  })()}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '0.6rem', marginBottom: '0.9rem' }}>
                    {VIDEOCOACH_METRICS.map(def => {
                      const metric = videoCoachMetric(analysis, def.key)
                      if (!metric) return null
                      const baseline = videoCoachBaseline(videoBaselines, analysis, def.key)
                      return <div key={def.key}><div style={s.fieldLabel}>{def.label}</div><div style={{ color: '#edeae2', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.68rem' }}>{videoCoachMetricText(metric)}</div>{videoCoachBaselineText(baseline, metric) && <div style={{ color: '#7a9f78', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.44rem', marginTop: '0.18rem', lineHeight: 1.35 }}>{videoCoachBaselineText(baseline, metric)}</div>}</div>
                    })}
                  </div>

                  {findings.length > 0 && <div style={{ borderTop: '1px solid rgba(237,234,226,0.07)', paddingTop: '0.75rem' }}><div style={s.fieldLabel}>Fund</div><div style={{ display: 'grid', gap: '0.4rem', marginTop: '0.4rem' }}>{findings.map((finding, index) => <div key={finding.id || index} style={{ color: finding.kind === 'focus' ? '#d79a83' : finding.kind === 'works' ? '#8caf88' : '#b8b4a8', fontSize: '0.66rem', lineHeight: 1.45 }}>{finding.summary}</div>)}</div></div>}
                  {baselineSnapshot.length > 0 && <div style={{ color: '#7a7770', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.46rem', lineHeight: 1.45, marginTop: '0.75rem' }}>Personlig baseline blev brugt på {baselineSnapshot.length} tydelig{baselineSnapshot.length === 1 ? 't' : 'e'} signal{baselineSnapshot.length === 1 ? '' : 'er'}.</div>}
                  {plateCalibrationText && <div style={{ color: '#c8923a', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.46rem', lineHeight: 1.45, marginTop: '0.35rem' }}>{plateCalibrationText}</div>}
                </div>
              </div>
        )
        const packageReview = (
          <AnalysePakkeReview key={analysis.id} />
        )
        const athleteNoteSection = (
          athleteNote && (
                <div style={{ marginTop: '0.9rem', borderLeft: '2px solid #67dff5', background: 'rgba(103,223,245,0.04)', padding: '0.7rem 0.8rem' }}>
                  <div style={s.fieldLabel}>Atletens notat</div>
                  <div style={{ color: '#c7c3b9', fontSize: '0.7rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: '0.3rem' }}>{athleteNote}</div>
                </div>
              )
        )
        const evidence = (
          feedbackEvidence && (
                <div style={{ marginTop: '0.9rem', borderLeft: '2px solid #c8923a', background: 'rgba(200,146,58,0.045)', padding: '0.7rem 0.8rem' }}>
                  <div style={{ ...s.fieldLabel, color: '#c8923a' }}>Målegrundlag for feedbackudkastet</div>
                  {feedbackEvidence.priority && (
                    <div style={{ marginTop: '0.4rem' }}>
                      <div style={{ color: '#edeae2', fontSize: '0.7rem', lineHeight: 1.45 }}>{feedbackEvidence.priority.title}</div>
                      {feedbackEvidence.priority.why && <div style={{ color: '#b8b4a8', fontSize: '0.64rem', lineHeight: 1.5, marginTop: '0.2rem' }}>{feedbackEvidence.priority.why}</div>}
                      <div style={{ color: '#c9b47f', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.48rem', lineHeight: 1.45, marginTop: '0.3rem' }}>{feedbackEvidence.priority.evidence}</div>
                    </div>
                  )}
                  {feedbackEvidence.strength && (
                    <div style={{ marginTop: feedbackEvidence.priority ? '0.55rem' : '0.4rem', paddingTop: feedbackEvidence.priority ? '0.5rem' : 0, borderTop: feedbackEvidence.priority ? '1px solid rgba(237,234,226,0.07)' : 'none' }}>
                      <div style={{ color: '#8caf88', fontSize: '0.64rem', lineHeight: 1.45 }}>{feedbackEvidence.strength.title} · {feedbackEvidence.strength.evidence}</div>
                    </div>
                  )}
                  <div style={{ color: '#77746d', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.44rem', lineHeight: 1.45, marginTop: '0.45rem' }}>Coach-only · automatisk udgangspunkt, som kan redigeres før deling</div>
                </div>
              )
        )
        // Ordre 3922: ét tryk pr. video. Felter (fokus, cue) deles samlet i én opdatering; et rent skriftligt svar sendes som svar. Fejler kaldet, er intet delt, og teksten er bevaret.
        const draftFields = ['works', 'focus', 'next_set'].some(key => String(videoAnalysisFeedbackDraft?.[key] || '').trim())
        const replyText = String(videoAnalysisFeedbackDraft?.reply || '').trim()
        const replyOnly = !draftFields && replyText && typeof sendVideoReply === 'function' && analysis.athlete_id === selectedAthlete?.id
        const sendBlocked = updating || saveNextBusy || (replyOnly ? false : !draftFields || !feedbackQuality.canShare)
        // Ordre 3974: åbnet fra tråden uden indbakke-scope går Send videre til næste atlet, når svaret er bekræftet delt.
        // Ordre 4392: Send fører coachen tilbage, hvor videoen blev åbnet fra; kun Gem og næste går videre til næste klip.
        const sendToAthlete = async (naeste = false) => {
          if (naeste && saveNextAvailable && !replyOnly && !traadEfterBesked) return saveVideoAndNext()
          const ok = await (replyOnly ? sendVideoReply(analysis, replyText) : saveApproveShareVideoAnalysis(analysis))
          // Hentes først ved tryk: de hermetiske prøveharnesser godkender ikke nye importer, og fejler hentningen, er svaret stadig sendt.
          if (ok && analysis.athlete_id) import('../entropi2/coach/gemOgNaeste.mjs').then(m => naeste ? m.efterVideoSvar(analysis.athlete_id) : m.tilbageEfterVideoSvar?.(analysis.athlete_id)).catch(() => {})
          return ok
        }
        const svarRaekke = (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <span style={{ color: '#7a7770', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.45rem' }}>Højst 2 observationer · præcis ét cue til næste sæt</span>
                      <span style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        {videoAnalysisFeedbackDirty && <button disabled={updating} onClick={() => discardVideoAnalysisFeedback(analysis)} style={{ ...s.btnGhost, padding: '0.36rem 0.65rem', fontSize: '0.5rem', opacity: updating ? 0.5 : 1 }}>Fortryd ændringer</button>}
                        {saveNextAvailable && saveNextError && <p role="alert">{saveNextError}</p>}
                        {videoAnalysisFeedbackDirty && <button disabled={updating} onClick={() => saveVideoAnalysisFeedback(analysis)} style={{ ...s.btnGhost, padding: '0.36rem 0.65rem', fontSize: '0.5rem', opacity: updating ? 0.5 : 1 }}>Gem som kladde</button>}
                        {gemOgNaesteSynlig && <button type="button" disabled={sendBlocked || !naesteFindes} onClick={() => sendToAthlete(true)} title={naesteFindes ? undefined : 'Der er ikke flere klip at gå videre til'} style={{ ...s.btnGhost, minHeight: 44, opacity: sendBlocked || !naesteFindes ? 0.5 : 1 }}>Gem og næste</button>}
                        <button type="button" disabled={sendBlocked} onClick={() => sendToAthlete(false)} style={{ ...s.btnPrimary, minHeight: 44, opacity: sendBlocked ? 0.5 : 1 }}>{updating || saveNextBusy ? 'Sender…' : 'Send til atleten'}</button>
                      </span>
                    </div>
        )
        const feedback = (
              <div style={{ marginTop: '0.9rem', border: '1px solid rgba(103,223,245,0.18)', background: 'rgba(103,223,245,0.035)', padding: '0.75rem 0.8rem' }}>
                <div style={{ ...s.fieldLabel, color: '#67dff5' }}>Det atleten ser, når du deler</div>
                {feedbackEditable ? (
                  <div style={{ display: 'grid', gap: '0.7rem', marginTop: '0.55rem' }}>
                    {typeof sendVideoReply === 'function' && analysis.athlete_id === selectedAthlete?.id && (() => {
                      // Ordre 2757: skriftligt svar er grundformen. Teksten lever i kladden (reply), gemmes og deles i eet tryk.
                      const reply = String(videoAnalysisFeedbackDraft.reply || '')
                      return (
                        <div style={{ display: 'grid', gap: '0.4rem', borderLeft: '2px solid #67dff5', paddingLeft: '0.7rem' }}>
                          <label style={{ display: 'grid', gap: '0.3rem' }}>
                            <span style={{ ...s.fieldLabel, color: '#67dff5' }}>Svar til atleten</span>
                            <textarea rows="3" maxLength="600" value={reply} disabled={updating}
                              placeholder="Skriv kort, hvad atleten skal vide om det her sæt."
                              onChange={event => setVideoAnalysisFeedbackDraft(current => ({ ...current, reply: event.target.value }))}
                              style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', minHeight: '76px', border: '1px solid rgba(237,234,226,0.12)', background: '#141410', color: '#edeae2', padding: '0.55rem 0.6rem', fontFamily: "'IBM Plex Sans', sans-serif", fontSize: '0.78rem', lineHeight: 1.45 }} />
                          </label>
                        </div>
                      )
                    })()}
                    {svarRaekke}
                    {typeof openTalesvar === 'function' && analysis.athlete_id === selectedAthlete?.id && (
                      // Ordre 2764: valg nummer to efter skrift. Coachen spiller, fryser, tegner og taler oven på atletens egen video.
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', borderLeft: '2px solid #67dff5', paddingLeft: '0.7rem' }}>
                        <span style={{ color: '#7a7770', fontSize: '0.7rem', lineHeight: 1.4 }}>{analysis.athlete_feedback?.talesvar?.id ? 'Gennemgang med tale er sendt' : 'Eller tal og tegn over videoen'}</span>
                        <button type="button" disabled={updating} onClick={() => openTalesvar(analysis)} style={{ ...s.btnGhost, minHeight: 44 }}>Tal og tegn</button>
                      </div>
                    )}
                    {typeof openCoachVideo === 'function' && analysis.athlete_id === selectedAthlete?.id && (
                      // Ordre 2784: valg nummer tre. Kort video af coachen selv, højst 60 s, lille fil.
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', borderLeft: '2px solid #67dff5', paddingLeft: '0.7rem' }}>
                        <span style={{ color: '#7a7770', fontSize: '0.7rem', lineHeight: 1.4 }}>{analysis.athlete_feedback?.coachvideo?.id ? 'Kort videosvar er sendt' : 'Eller send en kort video af dig selv (højst 60 s)'}</span>
                        <button type="button" disabled={updating} onClick={() => openCoachVideo(analysis)} style={{ ...s.btnGhost, minHeight: 44 }}>Kort video</button>
                      </div>
                    )}
                    {(videoReviewTemplates === true || videoReviewTemplates === 'hurtig') && coachId && selectedAthlete?.id === analysis.athlete_id && <VideoReviewTemplates
                      key={JSON.stringify([coachId, selectedAthlete.id, analysis.id])}
                      coachId={coachId} athleteName={selectedAthlete.name} updating={updating} quick={videoReviewTemplates === 'hurtig'}
                      focus={videoAnalysisFeedbackDraft.focus}
                      onApply={text => {
                        setVideoAnalysisFeedbackDraft(current => ({ ...current, focus: text }))
                        setVideoAnalysisFeedbackDirty(true)
                        setVideoAnalysisCloseWarning(false)
                      }} />}
                    {coachId && selectedAthlete?.id === analysis.athlete_id && videoFeedbackPlaybackEnabled() && <VideoMarkerTemplates
                      key={JSON.stringify([coachId, selectedAthlete.id, analysis.id])}
                      coachId={coachId} athleteId={selectedAthlete.id} analysisId={analysis.id} updating={updating} />}
                    {feedbackEditorFields.map(([key, label]) => (
                      <label key={key} style={{ display: 'grid', gap: '0.3rem' }}>
                        <span style={s.fieldLabel}>{label}</span>
                        <textarea rows="2" maxLength="600" value={videoAnalysisFeedbackDraft[key]} disabled={updating}
                          placeholder={key === 'works' ? 'Hvad gik godt? Det skal atleten blive ved med.' : key === 'focus' ? 'Hvad er det ene, atleten skal have fokus på?' : 'Ét cue til næste sæt. Hvad skal atleten gøre?'}
                          onChange={event => { setVideoAnalysisFeedbackDraft(current => ({ ...current, [key]: event.target.value })); setVideoAnalysisFeedbackDirty(true); setVideoAnalysisCloseWarning(false) }}
                          style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', minHeight: '58px', border: '1px solid rgba(237,234,226,0.12)', background: '#141410', color: '#edeae2', padding: '0.55rem 0.6rem', fontFamily: "'IBM Plex Sans', sans-serif", fontSize: '0.68rem', lineHeight: 1.45 }} />
                      </label>
                    ))}
                    <fieldset disabled={updating} style={{ margin: 0, border: '1px solid rgba(200,146,58,0.2)', background: 'rgba(200,146,58,0.035)', padding: '0.7rem' }}>
                      <legend style={{ ...s.fieldLabel, color: '#c8923a', padding: '0 0.25rem' }}>Personlig baseline · valgfri</legend>
                      <div style={{ color: '#9f9b91', fontSize: '0.6rem', lineHeight: 1.45, marginBottom: '0.5rem' }}>
                        Vælg højst ét kvalitetssikret fund. Intet deles automatisk.
                      </div>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem', color: '#b8b4a8', fontSize: '0.64rem', lineHeight: 1.4, cursor: 'pointer' }}>
                        <input type="radio" name={`personal-baseline-${analysis.id}`} checked={!videoAnalysisBaselineFindingId}
                          onChange={() => { setVideoAnalysisBaselineFindingId(''); setVideoAnalysisFeedbackDirty(true); setVideoAnalysisCloseWarning(false) }} />
                        Ingen personlig sammenligning
                      </label>
                      {personalBaselineOptions.map(option => (
                        <label key={option.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem', color: '#edeae2', fontSize: '0.64rem', lineHeight: 1.45, cursor: 'pointer', marginTop: '0.5rem' }}>
                          <input type="radio" name={`personal-baseline-${analysis.id}`} checked={videoAnalysisBaselineFindingId === option.id}
                            onChange={() => { setVideoAnalysisBaselineFindingId(option.id); setVideoAnalysisFeedbackDirty(true); setVideoAnalysisCloseWarning(false) }} />
                          <span>
                            <span style={{ display: 'block' }}>{option.text}</span>
                            <span style={{ display: 'block', color: '#7a7770', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.44rem', marginTop: '0.18rem' }}>
                              {VIDEOCOACH_METRICS.find(metric => metric.key === option.evidence_ref.metric_key)?.label || 'Målepunkt'} · samme målemetode · n={option.evidence_ref.n_analyses}
                            </span>
                          </span>
                        </label>
                      ))}
                      {personalBaselineOptions.length === 0 && (
                        <div style={{ color: '#7a7770', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.46rem', lineHeight: 1.45, marginTop: '0.45rem' }}>
                          Intet fund opfylder endnu identitets-, metode- og confidencekravene (mindst 3 analyser).
                        </div>
                      )}
                    </fieldset>
                    <div style={{ borderLeft: `2px solid ${feedbackQualityColor}`, background: `${feedbackQualityColor}0b`, padding: '0.6rem 0.7rem' }}>
                      <div style={{ ...s.fieldLabel, color: feedbackQualityColor }}>{feedbackQuality.title}</div>
                      <div style={{ color: '#b8b4a8', fontSize: '0.62rem', lineHeight: 1.45, marginTop: '0.22rem' }}>{feedbackQuality.detail}</div>
                      {feedbackQuality.blockers.length > 1 && <div style={{ color: '#8f8b82', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.46rem', lineHeight: 1.45, marginTop: '0.25rem' }}>{feedbackQuality.blockers.slice(1).join(' · ')}</div>}
                    </div>
                    {videoAnalysisCloseWarning && <div style={{ border: '1px solid rgba(200,146,58,0.28)', background: 'rgba(200,146,58,0.065)', color: '#c9b58f', padding: '0.55rem 0.65rem', fontSize: '0.62rem', lineHeight: 1.45 }}>Du har ændringer, der ikke er gemt. Tryk Gem feedback eller Fortryd ændringer, før du lukker.</div>}
                  </div>
                ) : athleteFeedbackSections.length > 0 ? (
                  <div style={{ display: 'grid', gap: '0.65rem', marginTop: '0.55rem' }}>
                    {sharedPersonalBaseline && (
                      <div style={{ borderLeft: '2px solid #c8923a', paddingLeft: '0.6rem' }}>
                        <div style={{ ...s.fieldLabel, color: '#c8923a', marginBottom: '0.22rem' }}>Personlig udvikling</div>
                        <div style={{ color: '#c9b47f', fontSize: '0.68rem', lineHeight: 1.45 }}>{sharedPersonalBaseline.text}</div>
                        <div style={{ color: '#77746d', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.44rem', marginTop: '0.2rem' }}>Samme løft og variation · n={sharedPersonalBaseline.evidence_ref.n_analyses}</div>
                      </div>
                    )}
                    {athleteFeedbackSections.map(section => (
                      <div key={section.label}>
                        <div style={{ ...s.fieldLabel, marginBottom: '0.22rem' }}>{section.label}</div>
                        {section.items.map((item, index) => <div key={index} style={{ color: section.color, fontSize: '0.68rem', lineHeight: 1.45 }}>{item.text}</div>)}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ color: '#7a7770', fontSize: '0.66rem', lineHeight: 1.45, marginTop: '0.35rem' }}>Der er ingen tekstfeedback. Atleten ser kun stangbanen, når du deler.</div>
                )}
                {/* Ordre 2792: tale og kort video kan komme oven på et skriftligt svar, også når svaret er delt (samme rækker som i kladden). */}
                {analysis.status === 'shared' && analysis.athlete_id === selectedAthlete?.id && (typeof openTalesvar === 'function' || typeof openCoachVideo === 'function') && (
                  <div style={{ display: 'grid', gap: '0.7rem', marginTop: '0.8rem' }}>
                    {typeof openTalesvar === 'function' && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', borderLeft: '2px solid #67dff5', paddingLeft: '0.7rem' }}>
                        <span style={{ color: '#7a7770', fontSize: '0.7rem', lineHeight: 1.4 }}>{analysis.athlete_feedback?.talesvar?.id ? 'Gennemgang med tale er sendt' : 'Eller tal og tegn over videoen'}</span>
                        <button type="button" disabled={updating} onClick={() => openTalesvar(analysis)} style={{ ...s.btnGhost, minHeight: 44 }}>Tal og tegn</button>
                      </div>
                    )}
                    {typeof openCoachVideo === 'function' && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', borderLeft: '2px solid #67dff5', paddingLeft: '0.7rem' }}>
                        <span style={{ color: '#7a7770', fontSize: '0.7rem', lineHeight: 1.4 }}>{analysis.athlete_feedback?.coachvideo?.id ? 'Kort videosvar er sendt' : 'Eller send en kort video af dig selv (højst 60 s)'}</span>
                        <button type="button" disabled={updating} onClick={() => openCoachVideo(analysis)} style={{ ...s.btnGhost, minHeight: 44 }}>Kort video</button>
                      </div>
                    )}
                  </div>
                )}
              </div>

        )
        const actions = (
              <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid rgba(237,234,226,0.08)' }}>
                <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {analysis.status === 'draft' && <><button disabled={updating} onClick={() => reviewVideoAnalysis(analysis, 'invalid')} style={{ ...s.btnGhost, opacity: updating ? 0.55 : 1 }}>{updating ? 'Gemmer…' : 'Udelad måling'}</button><button disabled={updating} onClick={() => reviewVideoAnalysis(analysis, 'coach_approved')} style={{ ...s.btnPrimary, background: '#4f7d50', opacity: updating ? 0.55 : 1 }}>{updating ? 'Gemmer…' : 'Godkend til baseline'}</button></>}
                  {analysis.status === 'coach_approved' && <><button disabled={updating} onClick={() => reviewVideoAnalysis(analysis, 'invalid')} style={{ ...s.btnGhost, opacity: updating ? 0.55 : 1 }}>{updating ? 'Gemmer…' : 'Fjern fra baseline'}</button><button disabled={updating || videoAnalysisFeedbackDirty || !feedbackQuality.canShare} onClick={() => reviewVideoAnalysis(analysis, 'shared')} style={{ ...s.btnPrimary, background: '#3f7c87', opacity: updating || videoAnalysisFeedbackDirty || !feedbackQuality.canShare ? 0.5 : 1 }}>{updating ? 'Deler…' : videoAnalysisFeedbackDirty ? 'Gem feedback først' : !feedbackQuality.canShare ? 'Ret feedback først' : 'Del feedback med atlet'}</button></>}
                  {analysis.status === 'shared' && <button disabled={updating} onClick={() => reviewVideoAnalysis(analysis, 'invalid')} style={{ ...s.btnGhost, opacity: updating ? 0.55 : 1 }}>{updating ? 'Gemmer…' : 'Skjul og udelad måling'}</button>}
                  {analysis.status === 'invalid' && <button disabled={updating} onClick={() => reviewVideoAnalysis(analysis, 'draft')} style={{ ...s.btnGhost, opacity: updating ? 0.55 : 1 }}>{updating ? 'Gemmer…' : 'Tilbage til kladde'}</button>}
                </div>
              </div>
        )
        // Ordre 4392: hovedet over videoen har kun atletens navn, løft og dato; Luk står i samme række.
        const navn = (selectedAthlete?.id === analysis.athlete_id && selectedAthlete?.name) || analysis.athlete_name || 'Atleten'
        const tid = new Date(analysis.created_at || analysis.analyzed_at)
        const hoved = (
              <div data-video-flow-hoved="" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.8rem', minHeight: 56, margin: isMobile ? '-1rem -1rem 0' : '0 0 0.8rem', padding: isMobile ? '0.5rem 1rem' : 0, position: isMobile ? 'sticky' : undefined, top: isMobile ? '-1rem' : 0, zIndex: 2, background: '#1c1c18', borderBottom: isMobile ? '1px solid rgba(237,234,226,0.08)' : 'none', boxSizing: 'border-box' }}>
                <div style={{ minWidth: 0, color: '#edeae2', fontFamily: "'Playfair Display', serif", fontSize: isMobile ? '1.05rem' : '1.3rem', overflowWrap: 'anywhere' }}>
                  {navn} · {VIDEOCOACH_LIFTS[analysis.lift] || analysis.lift}{Number.isFinite(tid.getTime()) ? ` · ${datoFmt.format(tid)}` : ''}
                </div>
                <button onClick={closeVideoAnalysisReview} style={{ ...s.btnGhost, minHeight: 44, padding: '0.35rem 0.65rem', flexShrink: 0 }}>Luk</button>
              </div>
        )
        const meta = (
              <div style={{ color: '#7a7770', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.5rem', margin: '0.6rem 0 0.8rem', overflowWrap: 'anywhere' }}>
                {videoCoachVariationLabel(analysis.lift, analysis.variation)} · {analysis.load_kg != null ? `${komma(analysis.load_kg)} kg` : 'kg ikke angivet'} · {analysis.reps_count || 0} reps{analysis.rpe != null ? ` · RPE ${komma(analysis.rpe)}` : ''}{analysis.source_mode === 'athlete_submission' ? ' · Sendt af atleten' : ''}
              </div>
        )
        const ingenNote = <div style={{ color: '#7a7770', fontSize: '0.66rem', lineHeight: 1.45 }}>Atleten skrev ingen kommentar.</div>
        const mere = (
              <details style={{ marginTop: '0.6rem' }}>
                <summary style={{ minHeight: 44, cursor: 'pointer', color: '#edeae2', display: 'list-item', padding: '0.65rem', boxSizing: 'border-box' }}>Mere om målingen</summary>
                {packageReview}{evidence}
              </details>
        )
        const conclusion = coachRyd
          ? <ReviewConclusion analysis={analysis} draft={videoAnalysisFeedbackDraft} editable={feedbackEditable} quality={feedbackQuality} dirty={videoAnalysisFeedbackDirty} />
          : readVideoReviewFlag() ? konklusionSektion(createElement, videoReviewConclusion({ status: analysis.status, dirty: videoAnalysisFeedbackDirty, quality: feedbackQuality, updating,
            focus: feedbackEditable ? videoAnalysisFeedbackDraft.focus : athleteFeedbackSections.find(section => section.label === 'Atletens fokus')?.items.map(item => item.text).join('\n'),
          })) : null
        return (
          <div role="dialog" aria-modal="true" aria-label={`Video fra ${navn}`} style={{ ...s.overlay, padding: isMobile ? 0 : '1.5rem', alignItems: isMobile ? 'stretch' : 'center', overflow: 'hidden', zIndex: 10020 }} onClick={e => { if (e.target === e.currentTarget) closeVideoAnalysisReview() }}>
            <div data-video-flow-indhold="" style={{ ...s.modal, width: '100%', maxWidth: isMobile ? 'none' : '760px', height: isMobile ? '100dvh' : undefined, maxHeight: isMobile ? '100dvh' : '90vh', boxSizing: 'border-box', overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', border: isMobile ? 'none' : s.modal.border, padding: isMobile ? '1rem' : '1.4rem' }} onClick={e => e.stopPropagation()}>
              {renderVideoFlow(createElement, Fragment, {
                hoved,
                video: <AtletensVideo key={analysis.id} videoPath={analysis.video_path} />,
                athleteNote: athleteNoteSection || ingenNote, meta,
                markers: markerRepliesEnabled() && <VideoMarkerReplyReview key={`${selectedAthlete?.id}:${analysis.id}`} athleteId={selectedAthlete?.id} analysisId={analysis.id} />,
                measurement, mere, conclusion, feedback, actions,
              })}
            </div>
          </div>
        )
}
