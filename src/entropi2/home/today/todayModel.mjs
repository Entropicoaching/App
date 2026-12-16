import { calendarDay, addCalendarDays } from '../../../calendarDate.js'
import { parseInputNumber, optionalInput } from '../../../inputValues.js'
import { isDayReceipt } from '../../../mealEvidence.mjs'
import { mealTemplateItems } from '../../../athlete/kostSkabeloner.mjs'
import { fixedRepsEntry } from '../../../fixedRepsEntry.js'
import { navnNoegle } from '../../kostplan/friPulje.mjs'

// U5: rene beregninger bag "I dag"-kortet. Ingen skrivninger og ingen nye tabeller;
// alt kommer fra weight_logs, readiness_logs, meal_logs og exercise_logs, som appen allerede bruger.

const validDay = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && calendarDay(day) === day
const own = (row, athleteId) => row && row.athlete_id === athleteId && !row._optimistic

export function formatKg(value) {
  const n = parseInputNumber(value)
  return n == null ? '' : (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '').replace('.', ',')
}

// Vægt til et inputfelt: dansk komma og alle decimaler (87,5 og 11,25).
export const inputKg = value => String(value).replace('.', ',')

// ±0,1 kg uden flydende kommatal-støj.
export function stepKg(value, delta) {
  const n = parseInputNumber(value)
  if (n == null) return null
  const next = Math.round((n + delta) * 10) / 10
  return next > 0 ? next : null
}

// Skrevet vægt: dansk komma eller punktum, én decimal, 30 til 250 kg. Tom eller ugyldig tekst giver kg: null;
// empty skelner mellem et tomt felt og et forkert tal, så fejlteksten kun vises ved det sidste.
export const KG_MIN = 30
export const KG_MAX = 250
export function parseKgText(value) {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : ''
  if (!text) return { kg: null, empty: true }
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return { kg: null, empty: false }
  const n = parseInputNumber(text)
  const kg = n == null ? null : Math.round(n * 10) / 10
  return kg != null && kg >= KG_MIN && kg <= KG_MAX ? { kg, empty: false } : { kg: null, empty: false }
}

// Seneste vægt før i dag; forslaget til ét tryk.
export function latestWeight(weightLogs, athleteId, today) {
  if (!Array.isArray(weightLogs) || !athleteId || !validDay(today)) return null
  const rows = weightLogs.filter(row => own(row, athleteId) && validDay(row.logged_at) && row.logged_at < today &&
    parseInputNumber(row.weight) > 0).sort((a, b) => a.logged_at < b.logged_at ? 1 : -1)
  return rows.length ? Math.round(parseInputNumber(rows[0].weight) * 10) / 10 : null
}

export function weightDone(weightLogs, athleteId, today) {
  return Array.isArray(weightLogs) && weightLogs.some(row => own(row, athleteId) && row.logged_at === today &&
    parseInputNumber(row.weight) > 0)
}

export function readinessDone({ readinessLog, trackingData, athleteId, today }) {
  if (own(readinessLog, athleteId) && readinessLog.logged_date === today) return true
  return trackingData?.status === 'ready' && trackingData.athleteId === athleteId && trackingData.today === today &&
    Array.isArray(trackingData.readinessRows) &&
    trackingData.readinessRows.some(row => own(row, athleteId) && row.logged_date === today)
}

// Værten (useParathedUdkast, ordre 267) forudfylder udkastet med seneste række. Det er
// ikke atletens eget udkast; alt andet, der ikke er tomt, er.
const sameNumber = (a, b) => optionalInput(a) ? b == null : parseInputNumber(a) === parseInputNumber(b)
const hostPrefill = (input, row) => sameNumber(input?.sleep, row.sleep_hours) &&
  ['energy', 'motivation', 'stress'].every(key => sameNumber(input?.[key], row[key])) && sameNumber(input?.soreness, row.soreness_level)

// Dagsform på ét tryk: energi er dagens svar; motivation, stress og ømhed kommer fra
// den seneste række de sidste 7 dage (ikke kun i går). Søvn kopieres aldrig.
// Et udkast, atleten selv har rettet i, overskrives aldrig.
export function readinessSuggestion({ athleteId, today, trackingData, readinessLog, readinessInput }) {
  if (!athleteId || !validDay(today) || trackingData?.status !== 'ready' || trackingData.complete !== true ||
      trackingData.athleteId !== athleteId || trackingData.today !== today || !Array.isArray(trackingData.readinessRows)) return null
  if (readinessDone({ readinessLog, trackingData, athleteId, today })) return null
  const from = addCalendarDays(today, -7)
  const rows = trackingData.readinessRows.filter(row => own(row, athleteId) && validDay(row.logged_date) &&
    row.logged_date < today && row.logged_date >= from).sort((a, b) => a.logged_date < b.logged_date ? 1 : -1)
  if (!rows.length) return null
  const empty = ['sleep', 'energy', 'motivation', 'stress', 'soreness'].every(key => optionalInput(readinessInput?.[key]))
  if (!empty && !hostPrefill(readinessInput, rows[0])) return null
  const scores = Object.fromEntries(['motivation', 'stress', 'soreness_level'].map(key => [key, parseInputNumber(rows[0][key])]))
  if (Object.values(scores).some(value => !Number.isInteger(value) || value < 1 || value > 5)) return null
  return { from: rows[0].logged_date, motivation: String(scores.motivation), stress: String(scores.stress),
    soreness: String(scores.soreness_level) }
}

// 2359: for en kostklient tæller kun rækker, hvis navn matcher et plannavn (navnNoegle som friPulje.mjs);
// hver række dækker højst ét planmåltid. Resten er fri mad. Uden plannavne: alle rækker som før.
export function planTally(planNames, todayNames) {
  const rows = Array.isArray(todayNames) ? todayNames : []
  if (!Array.isArray(planNames) || !planNames.length) return { logged: rows.length, free: 0 }
  const open = new Map()
  for (const name of planNames) open.set(navnNoegle(name), (open.get(navnNoegle(name)) ?? 0) + 1)
  let logged = 0
  for (const name of rows) {
    const key = navnNoegle(name)
    if ((open.get(key) ?? 0) > 0) { open.set(key, open.get(key) - 1); logged++ }
  }
  return { logged, free: rows.length - logged }
}

// Dagens og gårsdagens måltider fra meal_logs. Dagskvitteringer tæller ikke som mad.
export function mealsModel(rows, athleteId, today) {
  if (!Array.isArray(rows) || !athleteId || !validDay(today)) return { status: 'error' }
  const yesterdayDay = addCalendarDays(today, -1)
  const meals = rows.filter(row => own(row, athleteId) && !isDayReceipt(row))
  const yesterday = meals.filter(row => row.date === yesterdayDay && mealTemplateItems([row]))
    .map(row => ({ meal: row.meal, kcal: row.kcal, protein: row.protein, carb: row.carb, fat: row.fat }))
  const todayRows = meals.filter(row => row.date === today)
  // 2353: dagens navne, så "Jeg spiste som i går" ikke kopierer et planmåltid, der allerede er logget.
  // 3289: dagens protein (samme rækker) til Enkel visnings protein mod plan.
  const todayProtein = Math.round(todayRows.reduce((sum, row) => sum + (Number.isFinite(Number(row.protein)) ? Number(row.protein) : 0), 0))
  // 3328: dagens kcal (samme rækker) til Enkel visnings kcal mod plan.
  // 3342: dagens kcal fra samme rækker, til Enkel visnings kostlinje uden plan.
  const todayKcal = Math.round(todayRows.reduce((sum, row) => sum + (Number.isFinite(Number(row.kcal)) ? Number(row.kcal) : 0), 0))
  return { status: 'ready', today: todayRows.length, todayNames: todayRows.map(row => String(row.meal ?? '')), todayProtein, todayKcal, yesterday }
}

// Første sæt uden coachens vægt forudfyldes med sidste pas for samme øvelse.
// Et allerede udfyldt felt eller en coachvægt bevares altid.
export function firstSetPrefill(exercises, lastByName, logInputs = {}) {
  const out = {}
  if (!Array.isArray(exercises) || !lastByName) return out
  for (const ex of exercises) {
    const key = `${ex?.id}_1`
    if (!ex?.id || typeof ex.name !== 'string') continue
    const given = v => v != null && String(v).trim() !== ''
    if (given(ex.recommended_weight) || given(logInputs?.[key]?.weight)) continue
    const last = lastByName[ex.name.trim().toLowerCase()]
    const weight = parseInputNumber(last?.weight)
    if (weight == null || weight < 0) continue
    const reps = fixedRepsEntry(ex.reps) ?? (Number.isInteger(last.reps_completed) && last.reps_completed > 0 ? String(last.reps_completed) : '')
    out[key] = { ...(logInputs?.[key] || {}), weight: inputKg(weight), reps: given(logInputs?.[key]?.reps) ? logInputs[key].reps : reps }
  }
  return out
}

const names = { weight: 'vægt', readiness: 'dagsform', training: 'træning', meal: 'mad' }
export function joinDanish(words) {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} og ${words[words.length - 1]}`
}

// Rækkefølgen er fast: vægt, dagsform, træning, mad. Træning tæller kun, når der er et pas i dag.
// Ordre 2425: på Hjem står et åbent pas i kortet "Dagens pas" lige over ("I dag" nævner det ikke igen, hverken som række eller mangel);
// Hjem sætter derfor passKort. Påmindelsen (u8) har intet pas-kort og tæller træningen som før.
export function todayItems({ weight, readiness, training, meal }, { passKort = false, madVenter = false } = {}) {
  const items = []
  if (weight) items.push({ key: 'weight', done: weight.done === true })
  if (readiness) items.push({ key: 'readiness', done: readiness.done === true })
  let openTraining = false
  if (training?.kind === 'today' || training?.kind === 'done' && training.today === true) {
    const done = training.kind === 'done' || training.total > 0 && training.logged >= training.total
    if (done || !passKort) items.push({ key: 'training', done })
    else openTraining = true
  }
  // Ordre 4274: før kostplanen er startet er mad ikke en mangel; rækken står, men tæller ikke i overskriften.
  if (meal && meal.status === 'ready' && madVenter) items.push({ key: 'meal', done: false, waiting: true })
  else if (meal && meal.status === 'ready') items.push({ key: 'meal', done: (Number.isFinite(meal.planLogged) ? meal.planLogged : meal.today) >= (Number.isSafeInteger(meal.planned) && meal.planned > 0 ? meal.planned : 1), free: meal.free > 0 ? meal.free : 0 })
  // 3590: en madpost, der ikke kunne hentes, er hverken logget eller manglende; Mad-rækken står med Prøv igen.
  else if (meal && meal.status === 'error') items.push({ key: 'meal', done: false, error: true })
  const missing = items.filter(item => !item.done).map(item => item.key)
  const done = items.filter(item => item.done).map(item => item.key)
  const known = items.filter(item => !item.done && !item.error && !item.waiting).map(item => item.key)
  // 3590: en delvis kopi (uden plan lukker første række Mad) siger ikke "Alt er logget".
  const lastLine = items.some(item => item.error) ? 'Mad kunne ikke hentes' : meal?.status === 'ready' && meal.partial === true ? 'Mad er kun delvist logget'
    : openTraining || items.some(item => item.waiting) ? 'Resten er logget i dag' : 'Alt er logget i dag'
  return { items, missing, done,
    headline: !items.length ? null : known.length ? `Mangler i dag: ${joinDanish(known.map(key => names[key]))}` : lastLine,
    doneLine: done.length && missing.length ? `Klaret: ${joinDanish(done.map(key => names[key]))}` : null,
    free: items.find(item => item.key === 'meal')?.free ?? 0 }
}
