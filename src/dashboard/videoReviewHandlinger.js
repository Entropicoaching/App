import { canonicalFeedback } from './coachSaveNext.mjs'
import { createSaveApproveShareHandler, createSendReplyHandler } from './videoSaveApproveShare.mjs'
// ORDRE 377: flyttet uændret fra src/Dashboard.jsx (se docs/DASHBOARD-KORT.md).
// "Gennemgå måling": status (godkend/del/udelad), feedback gem/fortryd/luk,
// åbn en afventende atlet-video til sporing og åbn review-modalen.
// Handler-fabrik: Dashboard kalder den i hvert render.
import { videoCoachFeedbackQuality } from '../videoCoachFeedbackQuality.js'
import { videoCoachPersonalBaselineOptions, videoCoachPersonalBaselineSelection } from '../videoCoachPersonalFeedback.js'
import { supabase } from '../supabase.js'
import { danskFejl } from '../danskFejl.js'
import { videoCoachFeedbackPayload, videoCoachFeedbackDraft } from './coachVideoHjaelp.js'
import { VIDEOCOACH_UPLOAD_BUCKET } from '../videoCoachUpload.js'
import { createVideoReviewStatusHandler } from './videoReviewStatus.mjs'

// Sammenlign og skriv i samme UPDATE, så et gammelt review ikke overskriver nyere arbejde.
function unchangedVideoAnalysis(query, analysis) {
  query = query.eq('status', analysis.status)
  return analysis.athlete_feedback == null
    ? query.is('athlete_feedback', null)
    : query.filter('athlete_feedback', 'eq', JSON.stringify(analysis.athlete_feedback))
}

export function lavVideoReviewHandlinger({
  fetchVideoCoachHistory, fetchVideoReviewQueue, openVideoCoachV3, selectedAthlete, setVideoAnalyses, setVideoAnalysisBaselineFindingId,
  setVideoAnalysisCloseWarning, setVideoAnalysisError, setVideoAnalysisFeedbackDirty, setVideoAnalysisFeedbackDraft, setVideoAnalysisReview, setVideoAnalysisReviewError,
  setVideoAnalysisReviewLoadingId, setVideoAnalysisUpdatingId, showFlash, videoAnalysisBaselineFindingId, videoAnalysisFeedbackDirty, videoAnalysisFeedbackDraft,
  videoAnalysisReviewLoadingId, videoAnalysisUpdatingId, videoBaselines, videoCoachPendingCompletionRef,
}) {
  const saveApproveShareVideoAnalysis = createSaveApproveShareHandler({
    enabled: true, selectedAthlete, videoAnalysisUpdatingId, videoBaselines, videoAnalysisFeedbackDraft,
    videoAnalysisBaselineFindingId, supabase, setVideoAnalysisUpdatingId,
    setVideoAnalysisReviewError, setVideoAnalysisReview, setVideoAnalyses,
    setVideoAnalysisFeedbackDraft, setVideoAnalysisBaselineFindingId,
    setVideoAnalysisFeedbackDirty, setVideoAnalysisCloseWarning,
    fetchVideoCoachHistory, fetchVideoReviewQueue, showFlash,
  })
  const sendVideoReply = createSendReplyHandler({
    selectedAthlete, videoAnalysisUpdatingId, supabase, setVideoAnalysisUpdatingId,
    setVideoAnalysisReviewError, setVideoAnalysisReview, setVideoAnalyses,
    setVideoAnalysisFeedbackDraft, setVideoAnalysisFeedbackDirty, setVideoAnalysisCloseWarning,
    fetchVideoCoachHistory, fetchVideoReviewQueue, showFlash, videoCoachFeedbackDraft,
  })
  const reviewVideoAnalysis = createVideoReviewStatusHandler({
  selectedAthlete, videoAnalysisUpdatingId, videoAnalysisFeedbackDirty,
  videoBaselines, videoCoachFeedbackQuality, videoCoachPersonalBaselineOptions,
  videoCoachPersonalBaselineSelection, openVideoAnalysisReview,
  setVideoAnalysisReviewError, showFlash, setVideoAnalysisUpdatingId,
  setVideoAnalysisError, supabase, fetchVideoCoachHistory, fetchVideoReviewQueue,
  setVideoAnalysisReview,
  })

  async function saveVideoAnalysisFeedback(analysis, options) {
    const confirmed = options?.confirmed === true
    // Ordre 3922: Send til atleten og næste. Den bekræftede vej (Gem og næste fra 3918) gemmer, godkender og deler i ét kald; fejler det, er intet delt.
    if (confirmed) return saveApproveShareVideoAnalysis(analysis)
    if (!selectedAthlete?.id || !analysis?.id || videoAnalysisUpdatingId) return
    if (!['draft', 'coach_approved'].includes(analysis.status)) return
    if (confirmed && analysis.athlete_id && analysis.athlete_id !== selectedAthlete.id) return
    const values = Object.values(videoAnalysisFeedbackDraft).map(value => String(value || '').trim())
    if (confirmed && !values.some(Boolean)) return
    if (values.some(value => value.length > 600)) {
      showFlash('Hvert feedbackfelt må højst være 600 tegn', 'error')
      return
    }
    const baselineOptions = videoCoachPersonalBaselineOptions(videoBaselines, analysis,
      selectedAthlete.id)
    const selectedBaseline = baselineOptions.find(option =>
      option.id === videoAnalysisBaselineFindingId) || null
    let athleteFeedback
    try {
      athleteFeedback = videoCoachFeedbackPayload(analysis.athlete_feedback,
        videoAnalysisFeedbackDraft, selectedBaseline)
    } catch (error) {
      showFlash(danskFejl(error, 'Feedbacken kunne ikke gemmes'), 'error')
      return
    }
    setVideoAnalysisUpdatingId(analysis.id)
    setVideoAnalysisReviewError(null)
    try {
      let query = supabase.from('video_analyses')
        .update({ athlete_feedback: athleteFeedback,
          feedback_version: 'coach-edited-personal-baseline-v1-2026-07-30' })
        .eq('id', analysis.id)
        .eq('athlete_id', selectedAthlete.id)
      if (analysis.client_analysis_id)
        query = query.eq('client_analysis_id', analysis.client_analysis_id)
      query = unchangedVideoAnalysis(query, analysis)
      const { data, error } = await query
        .select('id,client_analysis_id,athlete_id,status,athlete_feedback,feedback_version').single()
      if (error) throw error
      if (!data || data.id !== analysis.id || data.athlete_id !== selectedAthlete.id)
        throw new Error('Databasen bekræftede ikke feedbacken')
      if (confirmed && (data.status !== analysis.status ||
          (analysis.client_analysis_id && data.client_analysis_id !== analysis.client_analysis_id) ||
          canonicalFeedback(data.athlete_feedback) !== canonicalFeedback(athleteFeedback)))
        throw new Error('Databasen bekræftede ikke feedbacken')
      setVideoAnalyses(current => current.map(item => item.id === analysis.id
        ? { ...item, athlete_feedback: data.athlete_feedback,
          feedback_version: data.feedback_version } : item))
      setVideoAnalysisReview(current => current?.id === analysis.id
        ? { ...current, athlete_feedback: data.athlete_feedback,
          feedback_version: data.feedback_version } : current)
      setVideoAnalysisFeedbackDraft(videoCoachFeedbackDraft(data.athlete_feedback))
      setVideoAnalysisBaselineFindingId(videoCoachPersonalBaselineSelection(
        data.athlete_feedback, baselineOptions))
      setVideoAnalysisFeedbackDirty(false)
      setVideoAnalysisCloseWarning(false)
      showFlash('Feedback gemt', 'success')
      if (confirmed) return true
    } catch (error) {
      setVideoAnalysisReviewError(danskFejl(error, 'Feedbacken kunne ikke gemmes'))
      showFlash('Feedbacken kunne ikke gemmes', 'error')
    } finally {
      setVideoAnalysisUpdatingId(null)
    }
  }

  function closeVideoAnalysisReview() {
    if (videoAnalysisFeedbackDirty) {
      setVideoAnalysisCloseWarning(true)
      return
    }
    setVideoAnalysisReview(null)
    setVideoAnalysisReviewError(null)
    setVideoAnalysisCloseWarning(false)
  }

  function discardVideoAnalysisFeedback(analysis) {
    setVideoAnalysisFeedbackDraft(videoCoachFeedbackDraft(analysis?.athlete_feedback, analysis))
    const baselineOptions = videoCoachPersonalBaselineOptions(videoBaselines, analysis,
      selectedAthlete?.id)
    setVideoAnalysisBaselineFindingId(videoCoachPersonalBaselineSelection(
      analysis?.athlete_feedback, baselineOptions))
    setVideoAnalysisFeedbackDirty(false)
    setVideoAnalysisCloseWarning(false)
  }

  // Kortlivet signeret URL til en analyses video; lageret (R2) spørges først, når det er slået til.
  async function hentVideoUrl(analysis) {
    // ORDRE 1537v0: nye klip ligger i videolageret (R2), ældre i Supabase. Lageret spørges først, når det er slået til.
    // Klienten hentes først, når lageret er slået til; uden variablen er alt som før.
    const lagerKlient = import.meta.env?.VITE_VIDEOLAGER_URL ? await import('../videolager/klient.js') : null
    const lager = lagerKlient ? lagerKlient.videolagerUrl() : ''
    let url = lager ? await lagerKlient.hentFraVideolager({ base: lager, videoPath: analysis.video_path,
      token: (await supabase.auth.getSession()).data?.session?.access_token }) : null
    if (!url) {
      const { data, error } = await supabase.storage.from(VIDEOCOACH_UPLOAD_BUCKET)
        .createSignedUrl(analysis.video_path, 600)
      if (error || !data?.signedUrl) throw error || new Error('Videoen kunne ikke åbnes')
      url = data.signedUrl
    }
    return url
  }

  // ORDRE 57 · commit 2: ét klik henter videoen via en kortlivet signeret URL
  // og åbner den i coach-VideoCoach med løft/variation forudfyldt - coachen
  // sporer den fulde sporing selv, uændret. Gemmet dernede opdaterer SAMME
  // række (client_analysis_id er nøglen), se save-draft-handleren ovenfor.
  async function openAwaitingAnalysisVideo(analysis) {
    // athlete_id følger kun med i den globale reviewkø (fetchVideoReviewQueue) -
    // fra atletens egen analyse-fane er den underforstået af selectedAthlete.
    const athleteId = analysis?.athlete_id || selectedAthlete?.id
    if (!analysis?.id || !analysis.video_path || !athleteId || videoAnalysisReviewLoadingId) return
    setVideoAnalysisReviewLoadingId(analysis.id)
    setVideoAnalysisReviewError(null)
    try {
      const url = await hentVideoUrl(analysis)
      videoCoachPendingCompletionRef.current = {
        clientAnalysisId: analysis.client_analysis_id, athleteId,
        url, lift: analysis.lift, variation: analysis.variation,
      }
      openVideoCoachV3()
    } catch (error) {
      showFlash(danskFejl(error, 'Videoen kunne ikke åbnes'), 'error')
    } finally {
      setVideoAnalysisReviewLoadingId(null)
    }
  }

  // Ordre 2764: tale og tegning oven på atletens video. Modulet hentes først ved tryk (de låste loadere kender ikke nye imports).
  async function openTalesvar(analysis) {
    const athleteId = analysis?.athlete_id || selectedAthlete?.id
    if (!analysis?.id || !athleteId) return
    try {
      // Gennemgangens række har ikke video_path med; hent den kun her.
      let videoPath = analysis.video_path
      if (!videoPath) {
        const res = await supabase.from('video_analyses').select('video_path').eq('id', analysis.id).eq('athlete_id', athleteId).single()
        if (res.error) throw res.error
        videoPath = res.data?.video_path
      }
      if (!videoPath) throw new Error('Der er ingen video på denne måling')
      analysis = { ...analysis, video_path: videoPath }
      const talesvar = await import('../videoTalesvarOverlay.mjs')
      const videoUrl = await talesvar.hentVideoUrl({ supabase, videoPath, bucket: VIDEOCOACH_UPLOAD_BUCKET })
      await talesvar.aabnCoachTalesvar({ analysis, athleteId, videoUrl, supabase, showFlash,
        onSendt: row => {
          if (row?.id) setVideoAnalysisReview(current => current?.id === row.id ? { ...current, ...row } : current)
          fetchVideoCoachHistory?.(); fetchVideoReviewQueue?.()
        } })
    } catch (error) {
      showFlash(danskFejl(error, 'Videoen kunne ikke åbnes'), 'error')
    }
  }

  // Ordre 2784: kort videosvar fra coachen. Samme åbning som openTalesvar, men uden at hente atletens klip.
  async function openCoachVideo(analysis) {
    const athleteId = analysis?.athlete_id || selectedAthlete?.id
    if (!analysis?.id || !athleteId) return
    try {
      const modul = await import('../videoCoachvideoOverlay.mjs')
      await modul.aabnCoachVideoSvar({ analysis, athleteId, supabase, showFlash,
        onSendt: row => {
          if (row?.id) setVideoAnalysisReview(current => current?.id === row.id ? { ...current, ...row } : current)
          fetchVideoCoachHistory?.(); fetchVideoReviewQueue?.()
        } })
    } catch (error) {
      showFlash(danskFejl(error, 'Videosvaret kunne ikke åbnes'), 'error')
    }
  }

  async function openVideoAnalysisReview(analysis) {
    if (!selectedAthlete?.id || !analysis?.id || videoAnalysisReviewLoadingId) return
    setVideoAnalysisReviewLoadingId(analysis.id)
    setVideoAnalysisReviewError(null)
    try {
      // Ordre 4392: video_path og created_at med, så videoen står øverst i gennemgangen med dato.
      const { data, error } = await supabase.from('video_analyses')
        .select('id,client_analysis_id,athlete_id,source_mode,lift,variation,load_kg,rpe,reps_count,status,analyzed_at,created_at,video_path,low_conf_pct,position_quality_pct,quality_flags,metrics,findings,athlete_feedback,bar_path,session_context,engine_version,tracker_version,skeleton_version,feedback_version')
        .eq('id', analysis.id)
        .eq('athlete_id', selectedAthlete.id)
        .single()
      if (error) throw error
      if (!data || data.id !== analysis.id || data.athlete_id !== selectedAthlete.id)
        throw new Error('Databasen returnerede reviewdata for en forkert analyse')
      setVideoAnalysisReview(data)
      setVideoAnalysisFeedbackDraft(videoCoachFeedbackDraft(data.athlete_feedback, data))
      const baselineOptions = videoCoachPersonalBaselineOptions(videoBaselines, data,
        selectedAthlete.id)
      setVideoAnalysisBaselineFindingId(videoCoachPersonalBaselineSelection(
        data.athlete_feedback, baselineOptions))
      setVideoAnalysisFeedbackDirty(false)
      setVideoAnalysisCloseWarning(false)
    } catch (error) {
      setVideoAnalysisReviewError(danskFejl(error, 'Målingen kunne ikke åbnes'))
    } finally {
      setVideoAnalysisReviewLoadingId(null)
    }
  }

  return {
    saveApproveShareVideoAnalysis, sendVideoReply, openTalesvar, openCoachVideo, reviewVideoAnalysis, saveVideoAnalysisFeedback, closeVideoAnalysisReview, discardVideoAnalysisFeedback, openAwaitingAnalysisVideo, openVideoAnalysisReview, hentVideoUrl,
  }
}
