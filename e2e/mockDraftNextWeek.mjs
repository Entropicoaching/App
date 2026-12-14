// Ordre 4197: draft-next-week i mocken. Før svarede mocken 404 på /functions/v1/draft-next-week, så
// "Generér næste uge" altid stod med "Udkastet kunne ikke dannes". Her spejles edge-funktionens
// preview, approve_progression_state og commit (supabase/functions/draft-next-week/index.ts) mod
// mockens tabeller og med de samme fælles regler fra supabase/functions/_shared. Kun syntetiske data.
// Udkastet gemmes aldrig af sig selv: preview skriver intet; kun coachens godkend og gem skriver.
import { randomUUID } from 'node:crypto'
import {
  assessProgressionGate,
  buildProgressionStateV1,
  progressionModelContextV1,
  progressionStateMatchesDraftPayload,
  validateProgressionStateV1,
} from '../supabase/functions/_shared/progressionState.js'
import {
  forecastTargetForWeek,
  plannedWeekIsEmpty,
  sameTargetBlock,
  sameTargetWeekId,
} from '../supabase/functions/_shared/forecastPlanTarget.js'
import { copenhagenDate, dayForSession, sessionWeekdayUpdates, DAY_NAMES } from '../supabase/functions/_shared/draftWeekDays.js'

// Danske sætninger, der siger hvad coachen kan gøre. Appen viser dem i udkastpanelet.
import { INGEN_UGE, INGEN_PAS, ugeFindesTekst as UGE_FINDES } from '../src/dashboard/naesteUgeUdkast.js'

function num(txt) {
  if (txt === null || txt === undefined) return null
  const m = String(txt).replace(',', '.').match(/[\d.]+/)
  return m ? parseFloat(m[0]) : null
}

// Samme progressionsregel som edge-funktionen: ±2,5 kg ud fra snit-RPE mod plan.
function adjust(weight, planRpe, act) {
  if (weight === null || !act || act.total === 0) return [weight, null]
  if (act.skipped / act.total > 0.5) return [weight, 'gentag - mange skippede sæt sidste uge']
  if (weight === 0) return [weight, null]
  if (!act.rpes.length || planRpe === null) return [weight, null]
  const avg = act.rpes.reduce((a, b) => a + b, 0) / act.rpes.length
  if (avg <= planRpe - 1.0) return [Math.round((weight + 2.5) / 2.5) * 2.5, `+2.5kg (RPE ${avg.toFixed(1)} < plan)`]
  if (avg >= planRpe + 1.0) return [Math.round((weight - 2.5) / 2.5) * 2.5, `-2.5kg (RPE ${avg.toFixed(1)} > plan)`]
  return [weight, null]
}

const tbl = (db, name) => (db[name] ??= [])

function weekWithSessions(db, week) {
  if (!week) return null
  const sessions = tbl(db, 'sessions').filter(s => s.week_id === week.id)
    .map(s => ({ ...s, exercises: tbl(db, 'exercises').filter(e => e.session_id === s.id) }))
  return { ...week, sessions }
}

function preview(db, athleteId, now) {
  const today = copenhagenDate(now)
  const weeks = tbl(db, 'weeks').filter(w => w.athlete_id === athleteId)
  const byNewest = (a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')) || (b.week_number || 0) - (a.week_number || 0)
  const started = weeks.filter(w => w.start_date && w.start_date <= today).sort(byNewest)
  const source = started[0] || [...weeks].sort((a, b) => (b.week_number || 0) - (a.week_number || 0))[0]
  if (!source) return [404, { error: INGEN_UGE }]
  const week = weekWithSessions(db, source)
  if (!week.sessions.some(s => s.exercises.length)) return [409, { error: INGEN_PAS }]
  const nextNum = (week.week_number || 0) + 1
  const plannedRow = weeks.find(w => Number(w.week_number) === nextNum) || null
  const plannedWeek = plannedRow ? { ...plannedRow, sessions: tbl(db, 'sessions').filter(s => s.week_id === plannedRow.id).map(s => ({ id: s.id })) } : null
  if (plannedWeek && !plannedWeekIsEmpty(plannedWeek)) return [409, { error: UGE_FINDES(nextNum) }]
  const targetWeek = forecastTargetForWeek({ sourceWeek: week, plannedWeek, now })

  const latestProgressionState = tbl(db, 'training_progression_states')
    .filter(s => s.athlete_id === athleteId && s.status === 'approved')
    .sort((a, b) => (b.version || 0) - (a.version || 0))[0] || null

  const since7 = new Date(now.getTime() - 7 * 86400000).toISOString()
  const exById = new Map(tbl(db, 'exercises').map(e => [e.id, e]))
  const actuals = {}
  for (const l of tbl(db, 'exercise_logs')) {
    if (l.athlete_id !== athleteId || !(l.logged_at >= since7)) continue
    const name = exById.get(l.exercise_id)?.name
    if (!name) continue
    const a = (actuals[name] ??= { rpes: [], total: 0, skipped: 0 })
    a.total++
    if (l.skipped) a.skipped++
    else if (l.rpe_actual !== null && l.rpe_actual !== undefined) a.rpes.push(Number(l.rpe_actual))
  }

  const changes = []
  const sessionsSrc = [...week.sessions].sort((a, b) => (a.session_order ?? 0) - (b.session_order ?? 0))
  const sessionsOut = sessionsSrc.map(s => ({
    ...(dayForSession(s) ? { day: dayForSession(s) } : {}),
    label: s.title,
    exercises: [...s.exercises]
      .sort((a, b) => (a.exercise_order ?? 0) - (b.exercise_order ?? 0))
      .map(e => {
        const planRpe = num(e.intensity)
        const weight = num(e.recommended_weight)
        const [newW, adjNote] = adjust(weight, planRpe, actuals[e.name])
        if (adjNote && newW !== weight) changes.push(`${s.title}: ${e.name} ${weight} -> ${newW} kg (${adjNote})`)
        else if (adjNote) changes.push(`${s.title}: ${e.name} (${adjNote})`)
        const repsNum = num(e.reps)
        const oneSet = {}
        if (repsNum !== null) oneSet.reps = Math.round(repsNum)
        if (newW !== null) oneSet.weight = newW
        const ex = { name: e.name, sets: Array.from({ length: e.sets || 1 }, () => ({ ...oneSet })) }
        if (repsNum === null && e.reps) ex.reps = e.reps
        if (planRpe !== null) ex.rpeTarget = planRpe
        const note = [e.note, adjNote].filter(Boolean).join(' | ')
        if (note) ex.note = note
        return ex
      }),
  }))

  const candidateState = buildProgressionStateV1({
    sourceWeek: week,
    targetWeek: {
      id: targetWeek.id, week_number: targetWeek.week_number, block_name: targetWeek.block_name,
      block_description: targetWeek.block_description, start_date: targetWeek.start_date, sessions: sessionsOut,
    },
    actuals,
    logWindow: { from: since7, to: now.toISOString() },
    previousState: latestProgressionState?.state || null,
    createdAt: now.toISOString(),
  })
  const candidateValidation = validateProgressionStateV1(candidateState)
  const gate = candidateValidation.ok
    ? assessProgressionGate({ latestState: latestProgressionState, sourceWeek: week, targetWeekNumber: targetWeek.week_number, targetWeekId: targetWeek.id })
    : { status: 'context_missing', can_commit: false, reasons: candidateValidation.errors }
  const activeModelContext = latestProgressionState?.state
    ? progressionModelContextV1(latestProgressionState.state) : { available: false, missing: gate.reasons }
  const progression = {
    ...gate,
    state_id: gate.can_commit ? latestProgressionState?.id || null : null,
    version: gate.can_commit ? latestProgressionState?.version || null : null,
    proposal: gate.can_commit ? null : candidateState,
    display_state: gate.can_commit ? latestProgressionState?.state || null : candidateState,
    baseline_state: candidateState,
    model_context_available: activeModelContext.available,
  }

  const warnings = []
  const noWd = sessionsSrc.filter(s => !(typeof s.weekday === 'number' && s.weekday >= 0 && s.weekday <= 6)).map(s => s.title || '?')
  if (noWd.length) warnings.push(`Ugedag mangler på: ${noWd.join(', ')}. Sæt dagen på passet, ellers får det ingen ugedag.`)
  if (!targetWeek.is_planned) {
    const clash = weeks.find(w => w.start_date === targetWeek.start_date)
    if (clash) warnings.push(`Startdatoen ${targetWeek.start_date} er allerede brugt af uge ${clash.week_number}. Ret datoen, før du gemmer.`)
  }

  return [200, {
    source_week: { week_number: week.week_number, block_name: week.block_name, start_date: week.start_date },
    planned_target: targetWeek.is_planned ? {
      id: targetWeek.id, week_number: targetWeek.week_number, block_name: targetWeek.block_name,
      block_description: targetWeek.block_description, start_date: targetWeek.start_date,
    } : null,
    draft: {
      start_date: targetWeek.start_date,
      source_week_id: week.id,
      target_week_number: targetWeek.week_number,
      target_week_id: targetWeek.id,
      progression_state_id: progression.state_id,
      p_payload: {
        athleteId,
        week: targetWeek.week_number,
        blockName: targetWeek.block_name,
        coachNote: `UDKAST uge ${targetWeek.week_number} - genereret ${today}, SKAL reviewes af coach`,
        sessions: sessionsOut,
      },
    },
    changes,
    warnings,
    progression,
  }]
}

function approve(db, athleteId, payload, userId, now) {
  const state = payload?.state
  const validation = validateProgressionStateV1(state)
  if (!validation.ok) return [400, { error: 'Progressionstilstand mangler påkrævet kontekst', missing: validation.errors }]
  const draftMatch = progressionStateMatchesDraftPayload(state, payload?.draft_payload)
  if (!draftMatch.ok) return [409, { error: 'Kladde og progressionstilstand matcher ikke', missing: draftMatch.errors }]
  const targetWeekId = typeof payload?.target_week_id === 'string' && payload.target_week_id.trim() ? payload.target_week_id.trim() : null
  if (!sameTargetWeekId(state, targetWeekId) || !sameTargetBlock(state, payload?.draft_payload)) {
    return [409, { error: 'Kladde og planlagt måluge matcher ikke. Generér udkastet igen.' }]
  }
  const rows = tbl(db, 'training_progression_states')
  const version = rows.filter(r => r.athlete_id === athleteId).reduce((m, r) => Math.max(m, r.version || 0), 0) + 1
  for (const r of rows) if (r.athlete_id === athleteId && r.status === 'approved' && !r.target_week_id) r.status = 'superseded'
  const row = {
    id: randomUUID(), athlete_id: athleteId, version, status: 'approved', state,
    source_week_id: payload.source_week_id, target_week_id: null, target_week_number: Number(payload.target_week_number),
    approved_by: userId, created_at: now.toISOString(), updated_at: now.toISOString(),
  }
  rows.push(row)
  return [200, { progression: { status: 'approved_for_draft', can_commit: true, state_id: row.id, version, reasons: [] } }]
}

function commit(db, athleteId, payload, now) {
  if (!payload?.p_payload) return [400, { error: 'payload mangler' }]
  const state = tbl(db, 'training_progression_states').find(r => r.id === payload.progression_state_id && r.athlete_id === athleteId)
  if (!state || state.status !== 'approved' || state.target_week_id) {
    return [409, { error: 'Godkend progressionen for udkastet, før ugen gemmes.' }]
  }
  const match = progressionStateMatchesDraftPayload(state.state, payload.p_payload)
  if (!match.ok) return [409, { error: 'Kladden er ændret efter godkendelsen. Godkend ændringerne igen.', missing: match.errors }]
  const p = payload.p_payload
  let week = payload.target_week_id ? tbl(db, 'weeks').find(w => w.id === payload.target_week_id && w.athlete_id === athleteId) : null
  if (!week) {
    if (payload.start_date && tbl(db, 'weeks').some(w => w.athlete_id === athleteId && w.start_date === payload.start_date)) {
      return [409, { error: `Startdatoen ${payload.start_date} er allerede brugt. Ret datoen, før du gemmer.` }]
    }
    week = { id: randomUUID(), athlete_id: athleteId, week_number: p.week, block_name: p.blockName ?? null, start_date: payload.start_date ?? null, coach_note: p.coachNote ?? null }
    tbl(db, 'weeks').push(week)
  }
  const dayIndex = s => DAY_NAMES.indexOf(String(s?.day || '').toLowerCase())
  const ordered = (p.sessions || []).map((s, i) => ({ s, i, d: dayIndex(s) }))
    .sort((a, b) => ((a.d < 0 ? 99 : a.d) - (b.d < 0 ? 99 : b.d)) || a.i - b.i)
  const created = ordered.map(({ s }, order) => {
    const id = randomUUID()
    tbl(db, 'sessions').push({ id, week_id: week.id, title: s.label, session_order: order, weekday: null, athlete_rating: null, athlete_comment: null })
    ;(s.exercises || []).forEach((e, j) => tbl(db, 'exercises').push({
      id: randomUUID(), session_id: id, name: e.name, sets: (e.sets || []).length || 1,
      reps: e.sets?.[0]?.reps != null ? String(e.sets[0].reps) : (e.reps ?? null),
      intensity: e.rpeTarget != null ? `RPE ${e.rpeTarget}` : null, note: e.note ?? null,
      exercise_order: j + 1, recommended_weight: e.sets?.[0]?.weight ?? null,
    }))
    return { id, session_order: order }
  })
  const updates = sessionWeekdayUpdates(p.sessions, created)
  for (const u of updates) tbl(db, 'sessions').find(s => s.id === u.id).weekday = u.weekday
  state.target_week_id = week.id
  state.updated_at = now.toISOString()
  return [200, { week_id: week.id, week_number: week.week_number, start_date: week.start_date, weekdays_set: updates.length, planned_week: Boolean(payload.target_week_id), progression_warning: null }]
}

/** Svar som edge-funktionen: [status, json]. db er mockens tabeller, userId fra coachens token. */
export function draftNextWeekMock(db, { body, userId, now = new Date() }) {
  if (!userId) return [401, { error: 'Ikke logget ind' }]
  if (tbl(db, 'profiles').find(p => p.id === userId)?.role !== 'coach') return [403, { error: 'Kun coaches kan generere udkast' }]
  const { mode, athlete_id: athleteId, payload } = body || {}
  if (!athleteId) return [400, { error: 'athlete_id mangler' }]
  if (mode === 'approve_progression_state') return approve(db, athleteId, payload, userId, now)
  if (mode === 'commit') return commit(db, athleteId, payload, now)
  return preview(db, athleteId, now)
}
