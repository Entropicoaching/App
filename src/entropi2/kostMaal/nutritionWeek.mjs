import { antalOrd } from '../antalOrd.mjs'
import { activityDay } from '../../dashboard/coachInactive.mjs'
import { parseInputNumber } from '../../athlete/kostNumbers.mjs'
import { kostMaalModel } from './model.mjs'
import { ugeDageModPlan, kcalIndenForMaal, iDagIkkeVurderet } from '../analysis/kostDageModPlan.mjs'
import { friUge } from '../kostplan/friPulje.mjs'
import { MIN_AVERAGE_DAYS } from '../nutrition/weekSummary.mjs'

const ordinal = day => Date.parse(day + 'T00:00:00Z') / 86400000
const civilDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && activityDay(value) === value
const id = value => typeof value === 'string' && value.trim().length > 0
const ids = values => Array.isArray(values) && values.every(id) && new Set(values).size === values.length

// Consume only the existing coach receipt; never initiate or widen a read.
// Keep receipt and calendar guards aligned with coachNutrition.mjs;
// malformed meal content is skipped locally rather than hiding all athletes.
// Distinguish unavailable receipts from a complete receipt with few logged days.
export function nutritionBasis(props = {}) {
  const { athlete, today, coachNutrition: source, readContext: context } = props
  const day = civilDay(today) ? today : null
  const unavailable = { state: 'unavailable', text: 'Kostgrundlaget er ikke tilgængeligt for den valgte atlet og dag.' }
  if (props.loadError) return { state: 'error', text: 'Kostgrundlaget kunne ikke hentes. Prøv igen fra coachens overblik.' }
  if (props.loading || !context || !source)
    return { state: 'loading', text: 'Kostgrundlaget er endnu ikke indlæst.' }
  if (!day || !id(athlete?.id) || !id(props.session?.user?.id) ||
    context?.coachId !== props.session.user.id || context.day !== day || !ids(context.athleteIds) ||
    !context.athleteIds.includes(athlete.id) ||
    source?.coachId !== context.coachId || source.day !== day ||
    !ids(source.athleteIds) || source.athleteIds.length !== context.athleteIds.length ||
    !context.athleteIds.every(a => source.athleteIds.includes(a))) return unavailable
  if (source.state === 'error') return { state: 'error', text: 'Kostgrundlaget kunne ikke hentes. Prøv igen fra coachens overblik.' }
  if (source.state === 'loading') return { state: 'loading', text: 'Kostgrundlaget er endnu ikke indlæst.' }
  if (source.state === 'partial' || source.state === 'ready' && source.complete !== true)
    return { state: 'partial', text: 'Kostgrundlaget er ufuldstændigt.' }
  if (source.state !== 'ready' ||
    !civilDay(source.from) || source.through !== day || ordinal(source.from) !== ordinal(day) - 6 ||
    !Array.isArray(source.rows) || !Array.isArray(source.targets)) return unavailable

  const allowed = new Set(source.athleteIds), totals = new Map(), seen = new Set(), targets = new Set()
  let skipped = 0
  for (const row of source.rows) {
    if (!allowed.has(row?.athlete_id) || !civilDay(row.date) || row.date < source.from || row.date > day ||
      !id(row.id) || seen.has(row.id)) return unavailable
    seen.add(row.id)
    if (typeof row.meal === 'string' && row.meal.trimStart().startsWith('[appData2-day-v1]')) continue
    const kcal = parseInputNumber(row.kcal), protein = parseInputNumber(row.protein)
    if (typeof row.meal !== 'string' || !row.meal.trim() || kcal === null || protein === null) {
      if (row.athlete_id === athlete.id) skipped++
      continue
    }
    if (!totals.has(row.athlete_id)) totals.set(row.athlete_id, new Map())
    const days = totals.get(row.athlete_id), sum = days.get(row.date) || { kcal: 0, protein: 0, carb: 0, fat: 0 }
    sum.kcal += kcal; sum.protein += protein
    // Kulhydrat og fedt tælles kun, når alle dagens måltider har værdien; ellers null for dagen.
    for (const key of ['carb', 'fat']) {
      const value = parseInputNumber(row[key])
      sum[key] = sum[key] === null || value === null ? null : sum[key] + value
    }
    if (!Number.isFinite(sum.kcal) || !Number.isFinite(sum.protein)) return unavailable
    days.set(row.date, sum)
  }
  for (const target of source.targets) {
    if (!allowed.has(target?.athlete_id) || targets.has(target.athlete_id)) return unavailable
    targets.add(target.athlete_id)
  }
  return { state: 'ready', days: totals.get(athlete.id) ?? new Map(), skipped }
}

// Seneste dag med log ud fra samme kvittering som nutritionBasis; vises også under 3 loggede dage og uden kostmål.
// Ordre 2695: uden log i vinduet, men med en ældre log (before), står datoen som "sidst d/m".
export function kostlogTekst(last, today, before = null) {
  if (!civilDay(last) && civilDay(before) && civilDay(today) && ordinal(today) - ordinal(before) > 6)
    return `Ingen kostlog de seneste 7 dage (sidst ${Number(before.slice(8, 10))}/${Number(before.slice(5, 7))})`
  if (!civilDay(last) || !civilDay(today)) return 'Ingen kostlog endnu'
  const n = ordinal(today) - ordinal(last)
  if (n <= 0) return 'Seneste kostlog: i dag'
  return n === 1 ? 'Seneste kostlog: i går' : `Seneste kostlog: for ${n} dage siden`
}

export function nutritionLastLog(props = {}, basis = nutritionBasis(props)) {
  if (basis.state !== 'ready') return null
  const last = [...basis.days.keys()].sort().at(-1) ?? null
  const before = last ? null : props.coachNutrition?.lastBefore?.[props.athlete?.id] ?? null
  // Ordre 3936: måltider uden kcal eller protein er logget; "Ingen kostlog endnu" må ikke stå sammen med dem.
  if (!last && basis.skipped > 0) return { day: null, text: 'Kostlog uden kcal eller protein de seneste 7 dage' }
  return { day: last, text: kostlogTekst(last, props.today, before) }
}

// Dækning af 7-dages vinduet: kun når færre end 7 dage er logget (ellers intet at sige).
export function dageLoggetTekst(days) {
  if (!Number.isInteger(days) || days < 1 || days > 6) return null
  // Ordre 4151 (H rettelse 7): én ordlyd for loggede dage i hele kostfanen: "N af 7 dage logget" som KostMaal og weekText.
  return `${days} af 7 dage logget`
}

export function nutritionWeek(props = {}, basis = nutritionBasis(props)) {
  const days = basis.state === 'ready' ? basis.days : null
  if (!days || days.size < MIN_AVERAGE_DAYS) return null
  const kcal = [...days.values()].reduce((n, d) => n + d.kcal, 0) / days.size
  const protein = [...days.values()].reduce((n, d) => n + d.protein, 0) / days.size
  if (!Number.isFinite(kcal) || !Number.isFinite(protein)) return null
  const whole = value => Math.round(value).toLocaleString('da-DK')
  // Gennemsnit for kulhydrat og fedt kun, når alle loggede dage har værdien.
  const mean = key => {
    const values = [...days.values()].map(d => d[key])
    if (values.some(v => typeof v !== 'number')) return null
    const avg = values.reduce((n, v) => n + v, 0) / values.length
    return Number.isFinite(avg) ? avg : null
  }
  const carb = mean('carb'), fat = mean('fat')
  const parts = [`${whole(kcal)} kcal`, `${whole(protein)} g protein`,
    ...(carb === null ? [] : [`${whole(carb)} g kulhydrat`]), ...(fat === null ? [] : [`${whole(fat)} g fedt`])]
  return { days: days.size, kcal, protein, carb, fat,
    text: `Seneste 7 dage: gns. ${parts.join(' / ')} (${days.size} ${antalOrd(days.size, 'logget dag', 'loggede dage')})` }
}

// Compare logged daily totals with the current saved goals, not historical goals
// or unsaved editor drafts. No logging is not evidence of reaching either goal.
// Ordre 2030 (valg A som 1587): dage med godkendt kostplan tælles mod planens dagsmål (samme dagsvurdering
// som kostlinjen og ugerapporten, kostDageModPlan.mjs), øvrige dage mod profilens mål som ugerapporten
// (weeklyReportModel.mjs:49-62). De to tal blandes aldrig. Uden plandage er teksten som før.
export function nutritionGoalWeek(props = {}, basis = nutritionBasis(props)) {
  const days = basis.state === 'ready' ? basis.days : null
  if (!days) return null
  const model = kostMaalModel({ athlete: props.athlete })
  const plan = Array.isArray(props.planDays) && civilDay(props.today)
    ? ugeDageModPlan({ planDays: props.planDays, through: props.today,
      meals: props.coachNutrition.rows.filter(row => row?.athlete_id === props.athlete.id) })
    : null
  const planDates = plan ? plan.planDates : new Set()
  const rest = new Map([...days].filter(([date]) => !planDates.has(date)))
  // Fixed absolute tolerance repairs binary decimal summation noise only.
  // It never scales with the goal or rounds a 0.01 shortfall up to attainment.
  const ramt = { kcal: day => kcalIndenForMaal(day.kcal, model.kcal), protein: day => model.protein - day.protein <= 1e-9 }
  // 3740: energi nået er inden for 10 % over og under målet, som kostplanen og coachens kostlinje (ikke kun på eller over).
  const count = key => model[key] === null ? null : [...rest.values()].filter(ramt[key]).length
  const kcal = count('kcal'), protein = count('protein')
  // 3758: i dag uden nået mål (halvt eller ikke logget) står uden for nævneren, så ugen ikke ser dårligere ud om formiddagen.
  const today = props.today, iPlan = planDates.has(today)
  const af = (key, of, mod) => of - (iDagIkkeVurderet(today, today, mod ? !iPlan || plan[key].get(today)
    : iPlan || rest.has(today) && ramt[key](rest.get(today))) ? 1 : 0)
  // 3972: én kort sætning pr. mål ("Energi mod profilens mål: ramt 0 af 3 dage."); blokke uden loggede dage vises ikke.
  const part = (kcalCount, proteinCount, days, mod, where) => [['Energi', kcalCount, af('kcal', days, mod)], ['Protein', proteinCount, af('protein', days, mod)]]
    .filter(([, n, of]) => n !== null && of > 0)
    .map(([label, n, of]) => `${label} ${where}: ramt ${n} af ${of} ${antalOrd(of, 'dag', 'dage')}.`).join(' ')
  if (!planDates.size) {
    if (days.size === 0 || kcal === null && protein === null) return null
    return { days: days.size, kcal, protein, text: part(kcal, protein, 7, 0, 'mod profilens mål') }
  }
  const hits = map => [...map.values()].filter(Boolean).length
  const planLogged = [...planDates].some(date => days.has(date))
  const planPart = planLogged ? part(hits(plan.kcal), hits(plan.protein), planDates.size, 1, 'mod kostplanen') || 'Kostplanen: i dag ikke nået endnu.' : ''
  const restDays = 7 - planDates.size
  const restPart = restDays > 0 && rest.size > 0 ? part(kcal, protein, restDays, 0, 'mod profilens mål på øvrige dage') : ''
  // 3171: uden profilmål forsvandt loggede dage uden plan stille; coachen får at vide, at de ikke vurderes.
  const uvurderet = restDays > 0 && model.kcal === null && model.protein === null && rest.size > 0
    ? `${rest.size} ${antalOrd(rest.size, 'logget dag', 'loggede dage')} uden kostplan vurderes ikke, fordi profilens kostmål ikke er sat.` : ''
  // 2137: med en fri pulje i ugen kommer basemåltider fulgt og dage med puljen holdt (kun plandage med niveau over 0 %).
  const fri = friUge({ dage: props.planDays, raekker: props.coachNutrition.rows.filter(row => row?.athlete_id === props.athlete.id) })
  const friPart = fri ? `Basemåltider fulgt: ${fri.basis} af ${fri.basisAf}. Fri pulje holdt: ${fri.holdt} af ${fri.vurderede} ${antalOrd(fri.vurderede, 'logget dag', 'loggede dage')}.` : ''
  const text = [planPart, restPart || uvurderet, friPart].filter(Boolean).join(' ')
  if (!text) return null
  return { days: days.size, mod: 'plan', kcal: hits(plan.kcal), protein: hits(plan.protein), ...(fri ? { fri } : {}), text }
}

// Seneste logdags måltider (navn, kcal og makroer) ud fra samme kvittering og samme gyldighed som
// nutritionBasis; ingen nyt kald. Datoen er en kalenderdag (Europe/Copenhagen), aldrig UTC-regnet.
export function nutritionLatestMeals(props = {}, basis = nutritionBasis(props)) {
  if (basis.state !== 'ready' || basis.days.size === 0) return null
  const day = [...basis.days.keys()].sort().at(-1)
  const meals = props.coachNutrition.rows.filter(row => row.athlete_id === props.athlete.id && row.date === day &&
    !(typeof row.meal === 'string' && row.meal.trimStart().startsWith('[appData2-day-v1]')) &&
    typeof row.meal === 'string' && row.meal.trim() &&
    parseInputNumber(row.kcal) !== null && parseInputNumber(row.protein) !== null)
    .map(row => ({ id: row.id, name: row.meal.trim(), kcal: parseInputNumber(row.kcal),
      protein: parseInputNumber(row.protein), carb: parseInputNumber(row.carb), fat: parseInputNumber(row.fat) }))
  if (!meals.length) return null
  const label = new Date(day + 'T12:00:00Z').toLocaleDateString('da-DK', { day: 'numeric', month: 'short', timeZone: 'Europe/Copenhagen' })
  return { day, label, meals }
}
