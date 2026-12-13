import { addCalendarDays } from '../calendarDate.js'
import { isDay } from '../entropi2/tracking/visning/trackingContract.mjs'
import { isoWeek } from '../entropi2/checkin/weeklySend.mjs'

export const WEEK_READ_CAP = 1000
export const validWeekScope = ({ coachId, athleteId, asOf } = {}) =>
  typeof coachId === 'string' && coachId.trim().length > 0 &&
  typeof athleteId === 'string' && athleteId.trim().length > 0 && isDay(asOf)

const fields = {
  training: ['exercise_logs', 'id, athlete_id, exercise_id, set_number, logged_at, weight, reps_completed, skipped', 'logged_at'],
  nutrition: ['meal_logs', 'id, athlete_id, date, meal, kcal, protein', 'date'],
  weight: ['weight_logs', 'id, athlete_id, logged_at, weight', 'logged_at'],
  readiness: ['readiness_logs', 'id, athlete_id, logged_date, readiness_score, sleep_hours, energy, stress', 'logged_date'],
}

// Ordre 4014: ugens check-in (weekly_checkin_v1) og dagstjek (tracking_daily_v1) vises ved siden af
// evaluatoren. De er ekstra kilder: en manglende tabel eller en fejl giver en tom kilde, aldrig en fejl.
const EXTRA = [
  ['checkin', 'weekly_checkin_v1', 'athlete_id, week_start, sleep_hours, energy, stress, pain, sent_at', 'week_start'],
  ['daily', 'tracking_daily_v1', 'athlete_id, logged_date, sleep_quality, pain', 'logged_date'],
]
async function readExtras(client, athleteId, asOf) {
  const from = addCalendarDays(asOf, -6)
  const out = {}
  await Promise.all(EXTRA.map(async ([key, table, columns, date]) => {
    out[key] = []
    try {
      const result = await client.from(table).select(columns).eq('athlete_id', athleteId)
        .gte(date, from).lte(date, asOf).order(date).limit(WEEK_READ_CAP)
      if (result?.error || !Array.isArray(result?.data)) return
      out[key] = result.data.filter(row => row && row.athlete_id === athleteId && isDay(row[date]))
    } catch { /* tom kilde */ }
  }))
  const sent = out.checkin.filter(row => row.sent_at != null)
  return { checkin: sent.length ? sent[sent.length - 1] : null, daily: out.daily }
}

export function extraLines(extras) {
  const lines = []
  const row = extras?.checkin
  if (row) {
    const week = isoWeek(row.week_start)
    const decimal = value => String(value).replace('.', ',')
    const parts = [
      row.sleep_hours != null && `søvn ${decimal(Number(row.sleep_hours))} t`,
      row.energy != null && `energi ${row.energy}/5`,
      row.stress != null && `stress ${row.stress}/5`,
      row.pain != null && `smerte ${row.pain}/10`,
    ].filter(Boolean)
    if (week && parts.length) lines.push(`Check-in uge ${week}: ${parts.join(', ')}`)
  }
  const daily = Array.isArray(extras?.daily) ? extras.daily : []
  const days = key => new Set(daily.filter(r => r[key] != null).map(r => r.logged_date)).size
  const sleep = days('sleep_quality'), pain = days('pain')
  if (sleep || pain) lines.push(`Dagstjek: ${sleep} dage med søvnkvalitet, ${pain} med smerte`)
  return lines
}

// Own scoped reads: never infer completeness from the legacy graph arrays.
// No mutation API, cycle columns, current goals copied backwards or raw errors.
export async function readAnalyseWeek(client, scope) {
  if (!validWeekScope(scope)) return null
  const { coachId, athleteId, asOf } = scope
  const from = addCalendarDays(asOf, -27)
  const sources = Object.fromEntries(await Promise.all(Object.entries(fields).map(async ([domain, [table, columns, date]]) => {
    const base = { athleteId }
    try {
      let query = client.from(table).select(columns).eq('athlete_id', athleteId)
      // UTC bounds deliberately overfetch Danish midnight; downstream models
      // apply their own calendar-day cutoff. Date columns need no conversion.
      query = domain === 'training'
        ? query.gte(date, `${addCalendarDays(from, -1)}T00:00:00Z`).lt(date, `${addCalendarDays(asOf, 1)}T00:00:00Z`)
        : query.gte(date, from).lte(date, asOf)
      const result = await query.order(date).order('id').limit(WEEK_READ_CAP)
      if (result?.error || !Array.isArray(result?.data)) return [domain, { ...base, state: 'error', complete: false }]
      if (result.data.length >= WEEK_READ_CAP) return [domain, { ...base, state: 'partial', complete: false }]
      // Reject unexpected identities rather than exposing an unrelated row.
      if (result.data.some(row => !row || row.athlete_id !== athleteId)) return [domain, { ...base, state: 'error', complete: false }]
      const rows = result.data.map(row => Object.fromEntries(columns.split(', ').map(key => [key,
        key === 'id' && typeof row[key] === 'number' ? String(row[key]) : row[key]])))
      return [domain, { ...base, state: 'ready', complete: true, rows }]
    } catch {
      return [domain, { ...base, state: 'error', complete: false }]
    }
  })))
  return { coachId, athleteId, asOf, sources, extras: await readExtras(client, athleteId, asOf) }
}

// Ordre 3699: a weigh-in that landed twice (timeout plus retry) is one day, not a
// conflicting day. Different weights on the same day stay duplicates, so the evaluator
// still refuses them rather than guessing which one is right.
function weightDays(rows) {
  const seen = new Set()
  return rows.filter(row => {
    const key = JSON.stringify([row.logged_at, row.weight])
    return !seen.has(key) && seen.add(key)
  }).map(row => ({ day: row.logged_at, kg: row.weight }))
}

export function analyseWeekSnapshot(batch) {
  if (!batch) return { state: 'loading' }
  const usable = source => source?.state === 'ready' && source.complete === true
  // Ordre 3738: only weight and readiness feed the evaluator, so a failed training or
  // nutrition read is reported beside the week instead of hiding what read fine.
  if (!usable(batch.sources.readiness) || !usable(batch.sources.weight)) return { state: 'error' }
  const failedDomains = ['training', 'nutrition'].filter(domain => !usable(batch.sources[domain]))
  return { state: 'ready', complete: true, failedDomains, athleteId: batch.athleteId, asOf: batch.asOf,
    daily: batch.sources.readiness.rows.map(row => ({ day: row.logged_date, source: 'athlete_manual',
      sleepHours: row.sleep_hours, energy: row.energy, stress: row.stress })),
    weightDays: weightDays(batch.sources.weight.rows),
    // Missing evidence stays unknown, not empty: no confirmed rest days,
    // 84-day variant history, dated nutrition targets or completed-set proof.
  }
}

// Synchronous stale-result guard, including before effect cleanup has run.
export function selectAnalyseWeek(result, enabled, client, scope, attempt) {
  if (enabled !== true || !validWeekScope(scope)) return null
  return result?.client === client && result?.attempt === attempt && result?.coachId === scope.coachId &&
    result?.athleteId === scope.athleteId && result?.asOf === scope.asOf ? result.batch : null
}

export function startAnalyseWeek({ enabled, client, scope, attempt }, onResult) {
  if (enabled !== true || !validWeekScope(scope) || !client) return undefined
  let current = true
  readAnalyseWeek(client, scope).then(batch => {
    if (current) onResult({ client, attempt, ...scope, batch })
  })
  return () => { current = false }
}
