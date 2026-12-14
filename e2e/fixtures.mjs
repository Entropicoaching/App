// ORDRE 153/155 · fiktiv seed til e2e-mocken. "Testatlet" er opdigtet, ingen
// rigtige navne/tal fra en rigtig atlet.
//
// ORDRE 155: alle id'er er nu ægte UUID'er (v4-formede, faste for
// determinisme) — src/videoCoachUpload.js's buildVideoUploadPath() kræver at
// athletes.id og client_analysis_id består `isUuid()`-tjekket, ellers
// afvises uploaden ("Videoformatet kunne ikke gemmes") før den overhovedet
// når mocken.

export const COACH_USER = { id: '11111111-1111-4111-8111-111111111111', email: 'coach@e2e.test', password: 'e2e-pass-coach', role: 'coach' }
export const ATHLETE_USER = { id: '22222222-2222-4222-8222-222222222222', email: 'atlet@e2e.test', password: 'e2e-pass-atlet', role: 'athlete' }

export const ATHLETE_ID = '33333333-3333-4333-8333-333333333333'
export const WEEK_ID = '44444444-4444-4444-8444-444444444444'
export const SESSION_ID = '55555555-5555-4555-8555-555555555555'
export const EXERCISE_ID = '66666666-6666-4666-8666-666666666666'
// Allerede-analyseret video (ordre 155 · commit 2): sætter analysis_state
// forbi 'awaiting_analysis', så review/feedback/del-flowet kan proves med
// rigtige klik uden at genskabe den ægte stangbane-sporing (se docs/E2E.md).
export const ANALYZED_VIDEO_ID = '77777777-7777-4777-8777-777777777777'
export const ANALYZED_VIDEO_CLIENT_ID = '88888888-8888-4888-8888-888888888888'
// Sporet, MÅLT video (ordre 266 · commit 3): samme mønster, egne id'er, så
// den ikke kolliderer med ANALYZED_VIDEO_ID i en fælles kørsel.
export const MEASURED_VIDEO_ID = '99999999-9999-4999-8999-999999999999'
export const MEASURED_VIDEO_CLIENT_ID = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa'

/**
 * Bygger et frisk sæt tabeller. `withLogs: true` seeder programmet som om
 * atleten allerede har logget dagens tre sæt + dagens parathed — bruges når
 * coach.spec.mjs køres alene (npm run e2e:coach), uden en forudgående
 * atlet-spec-kørsel i samme proces. `withAnalyzedVideo: true` (ordre 155)
 * tilføjer en færdig-sporet video, så video-review.spec.mjs kan køres alene.
 */
export function buildSeed({ withLogs = false, withAnalyzedVideo = false, withMeasuredVideo = false, withCheckin = false, now = new Date() } = {}) {
  // One injected clock keeps this synthetic program and its logs reproducible.
  // Use Copenhagen civil days so Monday does not drift at UTC midnight or DST.
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now).map(p => [p.type, p.value]))
  const today = `${parts.year}-${parts.month}-${parts.day}`
  const monday = new Date(today + 'T00:00:00Z')
  const weekday = (monday.getUTCDay() + 6) % 7
  monday.setUTCDate(monday.getUTCDate() - weekday)
  const isoNow = () => now.toISOString()
  const todayStr = () => today
  const todayWeekdayIdx = () => weekday

  const tables = {
    profiles: [
      { id: COACH_USER.id, role: 'coach', email: COACH_USER.email, last_seen: null },
      { id: ATHLETE_USER.id, role: 'athlete', email: ATHLETE_USER.email, last_seen: null },
    ],
    athletes: [
      {
        id: ATHLETE_ID,
        user_id: ATHLETE_USER.id,
        name: 'Testatlet',
        coach_id: COACH_USER.id, // egen-profil-reglen (coachSelfTraining.mjs) kræver coach_id
        email: ATHLETE_USER.email,
        status: 'active',
        hidden: false,
        snooze_until: null,
        competition_date: null,
        onboarding_completed_at: isoNow(),
        enkel_visning: null, // ordre 3370b: coachens valg; null = atletens eget valg
      },
    ],
    weeks: [
      { id: WEEK_ID, athlete_id: ATHLETE_ID, week_number: 1, block_name: 'Base', start_date: monday.toISOString().slice(0, 10) },
    ],
    sessions: [
      {
        id: SESSION_ID, week_id: WEEK_ID, title: 'Dag 1 — Squat',
        session_order: 1, weekday: todayWeekdayIdx(),
        athlete_rating: null, athlete_comment: null,
      },
    ],
    exercises: [
      {
        // sets: 4, ikke 3 — atlet.spec.mjs logger kun de tre første ("log tre
        // sæt"); det fjerde sæt står bevidst ulogget til fejl.spec.mjs (ordre
        // 155 · commit 3), som skal bruge et FRISK, ulogget sæt (en INSERT,
        // ikke en UPDATE) for reelt at kunne bevise "aldrig dobbelt-rækker".
        id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat',
        sets: 4, reps: '4-6', intensity: 'RPE 8', note: null,
        exercise_order: 1, recommended_weight: 80,
      },
    ],
    exercise_logs: [],
    readiness_logs: [],
    personal_records: [],
    messages: [],
    video_analyses: [],
  }

  if (withLogs) {
    const reps = [4, 5, 6]
    tables.exercise_logs = reps.map((r, i) => ({
      id: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${i + 1}`,
      exercise_id: EXERCISE_ID,
      athlete_id: ATHLETE_ID,
      set_number: i + 1,
      weight: 80,
      reps_completed: r,
      note: null,
      rpe_actual: 8,
      rpe_planned: 8,
      skipped: false,
      logged_at: isoNow(),
    }))
    tables.readiness_logs = [{
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      athlete_id: ATHLETE_ID,
      logged_date: todayStr(),
      sleep_hours: 8,
      energy: 4,
      motivation: 4,
      stress: 2,
      soreness_level: 2,
      sore_zones: null,
      readiness_score: 78,
    }]
  }

  if (withAnalyzedVideo) {
    tables.video_analyses = [{
      id: ANALYZED_VIDEO_ID,
      client_analysis_id: ANALYZED_VIDEO_CLIENT_ID,
      athlete_id: ATHLETE_ID,
      athlete_name: 'Testatlet',
      source_mode: 'athlete_submission',
      status: 'draft',
      schema_version: 3,
      schema_v: 3,
      lift: 'squat',
      variation: 'high-bar',
      load_kg: 80,
      rpe: 8,
      reps_count: 3,
      video_path: `${ATHLETE_ID}/${ANALYZED_VIDEO_CLIENT_ID}.mp4`,
      // Alt andet end 'awaiting_analysis' ruter AnalyseTab.jsx til den
      // færdig-analyserede visning (Dashboard.jsx/AnalyseTab.jsx tjekker kun
      // === 'awaiting_analysis', se docs/E2E.md).
      analysis_state: 'analyzed',
      coach_note: null,
      bias_note: null,
      metrics: {},
      findings: [],
      bar_path: null,
      athlete_feedback: null,
      analyzed_at: isoNow(),
      created_at: isoNow(),
      session_context: {
        training_session_id: null, program_item_id: null, coach_note_snapshot: null,
        baseline_snapshot: [], athlete_note: null, feedback_evidence: null, plate_calibration: null,
      },
    }]
  }

  // ORDRE 266 · commit 3: en atlet-indsendt video der ER blevet sporet (af
  // coachen, samme vej som ANALYZED_VIDEO_ID ovenfor) - med reps_count,
  // rep_details, metrics.bar_drift_cm og bar_path faktisk udfyldt, så
  // videoCoachMeasurementSummary (src/Dashboard.jsx) har noget at vise.
  // Adskilt fra ANALYZED_VIDEO_ID for ikke at ændre video-review.spec.mjs's
  // eksisterende, mindre seed (den bruger bevidst metrics:{}/bar_path:null).
  if (withMeasuredVideo) {
    tables.video_analyses.push({
      id: MEASURED_VIDEO_ID,
      client_analysis_id: MEASURED_VIDEO_CLIENT_ID,
      athlete_id: ATHLETE_ID,
      athlete_name: 'Testatlet',
      source_mode: 'athlete_submission',
      status: 'draft',
      schema_version: 3,
      schema_v: 3,
      lift: 'squat',
      variation: 'high-bar',
      load_kg: 80,
      rpe: 8,
      reps_count: 3,
      rep_details: [1, 2, 3].map(index => ({
        index, start_s: index, end_s: index + 1.8, valid: true, valid_ratio: 1, confidence: 0.9,
        quality_flags: [],
        metrics: {
          eccentric_s: { value: 1.0, unit: 's', method: 'bar_velocity_phase_v1', eligible_for_baseline: true, confidence: 0.9, source_refs: [] },
          pause_s: { value: 0.3, unit: 's', method: 'bar_velocity_phase_v1', eligible_for_baseline: true, confidence: 0.9, source_refs: [] },
          concentric_s: { value: 0.8, unit: 's', method: 'bar_velocity_phase_v1', eligible_for_baseline: true, confidence: 0.9, source_refs: [] },
        },
      })),
      metrics: {
        bar_drift_cm: { value: 2.4, unit: 'cm', method: 'tracked_path_calibrated_v1', eligible_for_baseline: true, confidence: 0.9, source_refs: [] },
      },
      findings: [],
      bar_path: { encoding: 'delta_int', version: 1, x0: 120, y0: 40,
        dx: [-2, -3, -1, 0, 1, 2, 1], dy: [6, 9, 11, 9, 6, 3, 2], cm_per_px: 0.18 },
      video_path: `${ATHLETE_ID}/${MEASURED_VIDEO_CLIENT_ID}.mp4`,
      analysis_state: 'analyzed',
      coach_note: null,
      bias_note: null,
      athlete_feedback: null,
      analyzed_at: isoNow(),
      created_at: isoNow(),
      session_context: {
        training_session_id: null, program_item_id: null, coach_note_snapshot: null,
        baseline_snapshot: [], athlete_note: null, feedback_evidence: null, plate_calibration: null,
      },
    })
  }

  // Ordre 4156: sidste uges check-in med smerte (sted i kommentaren, som appen sender det) og en vejning i går,
  // så atletens og coachens check-in kan prøves i mock. Kun syntetiske tal; tilvalg, så andre specs er uændrede.
  if (withCheckin) {
    const lastMonday = new Date(monday); lastMonday.setUTCDate(lastMonday.getUTCDate() - 7)
    const yesterday = new Date(`${today}T00:00:00Z`); yesterday.setUTCDate(yesterday.getUTCDate() - 1)
    tables.weekly_checkin_v1 = [{
      athlete_id: ATHLETE_ID, week_start: lastMonday.toISOString().slice(0, 10),
      sleep_hours: 7, energy: 3, stress: 3, pain: 4, comment: 'Smerte: højre skulder\nSyntetisk uge.', sent_at: isoNow(),
    }]
    tables.weight_logs = [{
      id: 'cccccccc-4156-4156-8156-cccccccccccc', athlete_id: ATHLETE_ID, weight: 83.1,
      logged_at: yesterday.toISOString().slice(0, 10),
    }]
  }

  return { users: [COACH_USER, ATHLETE_USER], tables }
}

// Ordre 2034f (Marc 23. nov.: kost er en pakke, skjult for atleter uden). Appen viser Kost, når
// atleten har en godkendt kostplan med start de sidste 42 dage eller senere. Specs, der åbner Kost
// uden at seede en rigtig uge, lægger denne markør: én godkendt plan 30 dage frem uden version, så
// hverken Kost i dag (kun planer til og med i dag), "ny uge"-linjen (13 dage frem) eller coachens
// "Forslag fra Claude" (kræver version) ændrer sig. Lægges sidst, så eksisterende [0]-opslag holder.
export const KOST_PAKKE_PLAN_ID = 'bbbbbbbb-2034-4034-8034-bbbbbbbbbbbb'
export function kostPakkeTilAtlet(tables, { athleteId = ATHLETE_ID, now = new Date() } = {}) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  const start = new Date(`${today}T00:00:00Z`); start.setUTCDate(start.getUTCDate() + 30)
  tables.kostplan_v1_plans = tables.kostplan_v1_plans ?? []
  if (!tables.kostplan_v1_plans.some(p => p.id === KOST_PAKKE_PLAN_ID)) {
    tables.kostplan_v1_plans.push({ id: KOST_PAKKE_PLAN_ID, athlete_id: athleteId, valid_from: start.toISOString().slice(0, 10), status: 'godkendt' })
  }
  return tables
}
