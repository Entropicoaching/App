import { antalOrd } from '../../antalOrd.mjs'
import { calendarDay } from '../../../calendarDate.js'
import { buildNutritionReport, buildDailyPlanNutritionReport } from '../../kostplan/rapport/nutritionReport.mjs'

const number = value => value > 0 && value < 0.1 ? '<0,1'
  : new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }).format(value)
const identity = value => typeof value === 'string' && value.trim().length > 0
const day = value => typeof value === 'string' && calendarDay(value) === value

// Observations, never a recovery score or a claim about causes. Native
// readiness_logs soreness_level is 1–5, unlike coachuge's soreness (0–10).
function recoveryContext(data, from, asOf, sleepThin = false) {
  const rows = data.recoveryDays
  if (!Array.isArray(rows) || rows.length > 7 || !rows.every(row => row
    && row.source === 'athlete_manual' && day(row.day) && row.day >= from && row.day <= asOf)
    || new Set(rows.map(row => row.day)).size !== rows.length) return null
  const metrics = [['energy', 'energi'], ['motivation', 'motivation'], ['stress', 'stress'], ['sorenessLevel', 'ømhed']].flatMap(([key, title]) => {
    if (rows.some(row => row[key] != null && (!Number.isInteger(row[key]) || row[key] < 1 || row[key] > 5))) return []
    const known = rows.filter(row => row[key] != null)
    // Motivation is mentioned from three logged days; below that it stays out of the draft.
    if (!known.length || key === 'motivation' && known.length < 3) return []
    const value = known.length >= (key === 'motivation' ? 3 : 4) ? known.reduce((sum, row) => sum + row[key], 0) / known.length : null
    return [{ key, title, sampleCount: known.length, value }]
  })
  if (!metrics.length) return null
  const observations = metrics.filter(m => m.value !== null)
    .map(m => `${m.title}: ${number(m.value)}/5 i gennemsnit på ${m.sampleCount}/7 dage`)
  // "For lidt til et ugesnit" siges én gang, samlet for de mål der mangler data.
  const thin = metrics.filter(m => m.value === null)
  // Har søvnlinjen allerede sagt det, siger restitutionen det ikke igen.
  const tail = sleepThin ? 'tilsvarende få' : 'for lidt til et ugesnit'
  if (thin.length === 1) observations.push(`${thin[0].title}: ${thin[0].sampleCount}/7 dage, ${tail}`)
  else if (thin.length) observations.push(`${thin.map(m => `${m.title} ${m.sampleCount}/7`).join(', ')} dage, ${tail}`)
  return { id: 'recovery', title: 'Restitution', from, to: asOf,
    source: 'readiness_logs: atletens egne registreringer', minimumSampleCount: 4,
    metrics, text: `Om din restitution har du registreret ${observations.join('; ')} (${from} – ${asOf}). Det er observationer, ikke en samlet vurdering af din restitution.` }
}

// Ordre 4013: atletens ugentlige check-in (weekly_checkin_v1) og dagsregistreringerne fra
// tracking_daily_v1 er også grundlag. Kun atletens egne tal og ord; ingen vurdering.
const scale = (v, lo, hi) => v == null || (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi)
function checkinContext(data) {
  const c = data.checkin
  if (c == null) return null
  const d = c.daily ?? {}
  if (!day(c.weekStart) || !scale(c.sleepHours, 0, 24) || !scale(c.energy, 1, 5) || !scale(c.stress, 1, 5)
    || !scale(c.pain, 0, 10) || (c.comment != null && typeof c.comment !== 'string')
    || ![d.sleepQuality ?? [], d.pain ?? []].every(a => Array.isArray(a) && a.length <= 7)
    || (d.sleepQuality ?? []).some(v => !scale(v, 1, 5)) || (d.pain ?? []).some(v => !scale(v, 0, 10))) throw Error('Ugyldigt check-in')
  const parts = [c.sleepHours != null && `søvn ${number(c.sleepHours)} t`, c.energy != null && `energi ${c.energy}/5`,
    c.stress != null && `stress ${c.stress}/5`, c.pain != null && `smerte ${c.pain}/10`].filter(Boolean)
  const comment = typeof c.comment === 'string' ? c.comment.replace(/\s+/g, ' ').trim() : ''
  const clipped = Array.from(comment).slice(0, 200).join('')
  const quality = (d.sleepQuality ?? []).filter(v => v != null), pains = (d.pain ?? []).filter(v => v != null)
  const extra = [quality.length && `søvnkvalitet ${number(quality.reduce((a, b) => a + b, 0) / quality.length)}/5 i gennemsnit på ${quality.length}/7 dage`,
    pains.length && `højeste dagssmerte ${Math.max(...pains)}/10 på ${pains.length}/7 dage`].filter(Boolean)
  if (!parts.length && !comment && !extra.length) return null
  const sentences = [parts.length && `Dit ugentlige check-in (uge fra ${c.weekStart}) siger ${parts.join(', ')}.`,
    clipped && `Du skrev: "${clipped}"`, extra.length && `Dine dagsregistreringer viser ${extra.join('; ')}.`].filter(Boolean)
  return { id: 'checkin', title: 'Ugentligt check-in', from: c.weekStart, to: data.asOf,
    source: 'weekly_checkin_v1 og tracking_daily_v1: atletens egne registreringer',
    sleepHours: c.sleepHours ?? null, energy: c.energy ?? null, stress: c.stress ?? null, pain: c.pain ?? null,
    text: sentences.join(' ') }
}

function nutritionContext(data) {
  const receipt = data.nutritionRead
  // Use only the existing complete, coach/athlete/day-bound report contract.
  // The current conversation host has no receipt: no query, plan or goal is invented.
  if (receipt == null) return null
  if (receipt.state !== 'ready' || receipt.complete !== true
    || !identity(data.coachId) || receipt.coachId !== data.coachId
    || receipt.athleteId !== data.athleteId || receipt.date !== data.asOf) throw Error('Ugyldigt kostgrundlag')
  try {
    // Saved daily references, when the host supplies them, give the dated targets;
    // without them the older receipt.plans contract is used unchanged.
    const report = receipt.dailyReferences != null
      ? buildDailyPlanNutritionReport({ enabled: true, athleteId: data.athleteId, date: data.asOf,
        dailyReferences: receipt.dailyReferences, mealLogs: receipt.mealLogs })
      : buildNutritionReport({ enabled: true, athleteId: data.athleteId, date: data.asOf,
        plans: receipt.planHistory === 'unavailable' ? [] : receipt.plans,
        mealLogs: receipt.mealLogs, weightLogs: receipt.weightLogs })
    if (!report.week.loggedDays) return null
    const metrics = ['kcal', 'protein'].flatMap(key => {
      const metric = report.week.metrics[key]
      if (metric.actual === null) return []
      const unit = key === 'kcal' ? 'kcal' : 'g protein'
      const comparison = metric.target === null ? 'uden kendt, entydigt dateret mål'
        : `mod ${number(metric.target)} ${unit} i daterede planmål for de samme loggede dage (${metric.percent === null ? 'procent ukendt' : `${number(metric.percent)} %`})`
      return [{ key, ...metric, text: `${number(metric.actual)} ${unit} ${comparison}` }]
    })
    if (!metrics.length) return null
    return { id: 'nutrition', title: 'Kost i forhold til plan', from: report.from, to: report.date,
      source: 'kostplan/rapport: måltidslog og dateret planhistorik',
      sampleCount: report.week.loggedDays, elapsedDays: report.week.elapsedDays, metrics,
      text: `Du har logget måltider på ${report.week.loggedDays}/${report.week.elapsedDays} ${antalOrd(report.week.elapsedDays, 'dag', 'dage')} (${report.from} – ${report.date}): ${metrics.map(m => m.text).join('; ')}. Loggen viser ikke nødvendigvis hele dit indtag, og dage uden log er ukendte.` }
  } catch {
    // Failed/invalid supplied reads are errors, not authoritatively empty reads.
    throw Error('Kostgrundlaget kunne ikke bruges')
  }
}

export function weeklyLetterContext(data, evaluation) {
  const { from, asOf } = evaluation
  const sleep = evaluation.sections.find(section => section.id === 'sleepHours')
  const contexts = []
  if (sleep.dataBasis.sampleCount > 0) {
    const count = sleep.dataBasis.sampleCount, value = sleep.value
    contexts.push({ id: 'sleep', title: 'Søvn', from, to: asOf, sampleCount: count,
      minimumSampleCount: 4, value, source: 'atletens egne søvnregistreringer',
      text: value === null
        ? `Du har registreret søvn på ${count}/7 dage (${from} – ${asOf}); det er for lidt til et ugesnit.`
        : `Din registrerede søvn var i gennemsnit ${number(value)} ${antalOrd(value, 'time', 'timer')} på ${count}/7 dage (${from} – ${asOf}). Dage uden registrering er ukendte.` })
  }
  const recovery = recoveryContext(data, from, asOf, contexts.length > 0 && contexts[0].value === null), nutrition = nutritionContext(data)
  if (recovery) contexts.push(recovery)
  const checkin = checkinContext(data)
  if (checkin) contexts.push(checkin)
  if (nutrition) contexts.push(nutrition)
  return contexts
}
