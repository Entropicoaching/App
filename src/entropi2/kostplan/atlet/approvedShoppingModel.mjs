import { supportedPlanSnapshot } from '../sqlSnapshot.mjs'
import { upcomingDates } from './upcomingPlanModel.mjs'
import { readAthletePlan } from './dayModel.mjs'
import { calendarTime } from '../../../athlete/kostNumbers.mjs'
import { rowTekst, toerVisning } from './shoppingGroups.mjs'

export const grossLabel = 'Bruttobehov – lager ikke fratrukket'
export const maxShoppingText = 200000
export const freezeShopping = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeShopping); Object.freeze(value)
  }
  return value
}
const invalid = () => { throw new TypeError('Kostplanens indkøbsgrundlag kunne ikke bekræftes.') }
const UGEDAGE = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag']
// 2123: "tirsdag 24. nov." i stedet for ISO-datoen. Ren kalenderregning på selve datoen, uden "i dag" og uden tidszone.
export const danskDato = iso => {
  const d = new Date(`${iso}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso)) || Number.isNaN(d.getTime())) return String(iso)
  return `${UGEDAGE[d.getUTCDay()]} ${new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d)}`
}
// 2123: en sendt uge er 7 dagsplaner i træk; dagene efter den sidste er efter ugens slut. En enkelt plan (fx manuel aktivering)
// er ingen uge og gælder videre til den næste kommer. Ukendt eller ufuldstændig række fjerner intet.
const ISO_DAG = /^\d{4}-\d{2}-\d{2}$/
// 2373: weekEnd giver den sendte uges sidste dag, eller null når der ikke er en sendt uge (fx en enkelt plan).
export const weekEnd = validFroms => {
  const days = Array.isArray(validFroms) ? [...new Set(validFroms)].filter(d => ISO_DAG.test(String(d))).sort().reverse() : []
  if (days.length < 7) return null
  const last = days[0], time = iso => Date.parse(iso + 'T00:00:00Z')
  return days.slice(0, 7).every((d, i) => time(last) - time(d) === i * 86400000) ? last : null
}
export const datesAfterWeek = (window, validFroms) => {
  const last = weekEnd(validFroms)
  return last ? window.filter(date => date > last) : []
}
export const shoppingNumber = value => String(value).replace('.', ',')
export const foodKey = food => JSON.stringify([food.id, food.preparation, food.source.citation, food.source.verification])

// Sum canonical decimal gram values without binary-float drift or rounding.
// Inputs are validated positive JSON numbers by the existing snapshot contract.
function decimal(value) {
  const [mantissa, exp = '0'] = String(value).split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  const scale = fraction.length - Number(exp)
  return { units: BigInt(whole + fraction) * 10n ** BigInt(Math.max(0, -scale)), scale: Math.max(0, scale) }
}
function addGrams(before, value) {
  const a = decimal(before), b = decimal(value), scale = Math.max(a.scale, b.scale)
  const units = a.units * 10n ** BigInt(scale - a.scale) + b.units * 10n ** BigInt(scale - b.scale)
  const digits = String(units).padStart(scale + 1, '0')
  return scale ? (digits.slice(0, -scale) + '.' + digits.slice(-scale)).replace(/\.?0+$/, '') : digits
}

// 2373: hele ugen fra i dag (7 dage). Læsningen tager én dato ad gangen, så vinduet er kun en grænse for valget.
export const SHOPPING_DAYS = 7
export const shoppingWindow = today => calendarTime(today) === null ? []
  : Array.from({ length: SHOPPING_DAYS }, (_, i) => new Date(calendarTime(today) + i * 86400000).toISOString().slice(0, 10))

export function shoppingDates(today, selected) {
  const window = shoppingWindow(today)
  if (!window.length || !Array.isArray(selected) || selected.length > SHOPPING_DAYS
    || new Set(selected).size !== selected.length || selected.some(d => !window.includes(d))) invalid()
  return window.filter(d => selected.includes(d))
}

// Validate the ORIGINAL immutable food snapshots before any normalization.
// The day adapter deliberately projects away identity/state/source; its selected
// revision authorizes this exact secondary read, never a title-based lookup.
export function shoppingVersion(row, active, athleteId, date) {
  if (!row || active?.athlete_id !== athleteId || active.date !== date || active.active !== true
    || row.id !== active.revision || row.plan_id !== active.id
    || !Number.isSafeInteger(row.version_no) || row.version_no < 1
    || !upcomingDates(row.effective_from).length || row.effective_from > date
    || new TextEncoder().encode(JSON.stringify(row)).length > 200000) invalid()
  const snapshot = supportedPlanSnapshot(row)
  if (!snapshot.meals.length || snapshot.meals.length !== active.meals.length) invalid()
  const metrics = [['kcal100', 'energyKcal'], ['protein100', 'proteinG'], ['carb100', 'carbohydrateG'], ['fat100', 'fatG']]
  snapshot.meals.forEach((meal, mi) => {
    const selected = active.meals[mi]
    if (selected?.id !== `${row.id}:meal:${mi}` || selected.name !== meal.name
      || selected.foods?.length !== meal.portions.length) invalid()
    meal.portions.forEach((portion, fi) => {
      const food = selected.foods[fi]
      if (food?.id !== `${row.id}:meal:${mi}:food:${fi}` || food.name !== portion.food.name
        || food.grams !== portion.grams || metrics.some(([key, nutrient]) => food[key] !== portion.food.nutrientsPer100g[nutrient])) invalid()
    })
  })
  return freezeShopping({ date, versionId: row.id, planId: row.plan_id,
    versionNumber: row.version_no, effectiveFrom: row.effective_from, meals: snapshot.meals })
}

// 2373: dagen viser gram efter skalering til basen og 5 g-afrunding (readAthletePlan); listen skal summere de samme gram.
// Måltider og fødevarer ligger i samme rækkefølge i planen og i den validerede version.
export function scaleShoppingVersion(version, active, athleteId, date) {
  if (!(active?.friPct > 0)) return version
  const day = readAthletePlan(active, athleteId, date)
  if (!day || day.meals.length !== version.meals.length) invalid()
  return freezeShopping({ ...version, meals: version.meals.map((meal, mi) => {
    const foods = day.meals[mi].foods
    if (foods.length !== meal.portions.length) invalid()
    return { ...meal, portions: meal.portions.map((portion, fi) => ({ ...portion, grams: foods[fi].grams })) }
  }) })
}

// Each selected DATE contributes all planned portions, even when it resolves
// the same version as another date. No consumption/stock or nutrient arithmetic.
// 4165: faellesDage er datoer med fælles aftensmad i husstanden; den dag tælles personens eget aftensmåltid ikke med,
// fordi den fælles aftensmad står på den fælles liste i stedet. Andre dage og måltider er uændrede.
export const erAftensmad = name => /^aftensmad(?:\s+\d+)?$/.test(String(name ?? '').trim().toLocaleLowerCase('da-DK'))
export function sumApprovedShopping(today, selected, evidence, faellesDage = []) {
  const dates = shoppingDates(today, selected), items = new Map()
  if (!dates.length || !Array.isArray(evidence) || evidence.length !== dates.length) invalid()
  const faelles = new Set(Array.isArray(faellesDage) ? faellesDage : [])
  const days = dates.map(date => {
    const rows = evidence.filter(v => v.date === date)
    if (rows.length !== 1) invalid()
    const day = rows[0]
    const udelad = faelles.has(date) && day.meals.some(m => erAftensmad(m.name))
    const meals = udelad ? day.meals.filter(m => !erAftensmad(m.name)) : day.meals
    for (const meal of meals) for (const { grams, food } of meal.portions) {
      const key = foodKey(food), before = items.get(key)
      const quantity = addGrams(before?.grams ?? 0, grams)
      items.set(key, { key, foodId: food.id,
        names: [...new Set([...(before?.names ?? []), food.name])], preparation: food.preparation,
        source: { ...food.source }, grams: quantity })
    }
    return { date, versionId: day.versionId, versionNumber: day.versionNumber,
      effectiveFrom: day.effectiveFrom, mealNames: meals.map(m => m.name), ...(udelad ? { faellesAftensmad: true } : {}) }
  })
  const result = freezeShopping({ complete: true, dates, days, items: [...items.values()] })
  formatApprovedShopping(result) // Bound the selectable/copy text before publishing completeness.
  return result
}

// The catalogue's placeholder preparation is not information for a person.
export const preparationSuffix = preparation => ['unspecified', 'as-named; otherwise unspecified'].includes(preparation)
  ? '' : ` Tilberedning: ${preparation}.`

export function shoppingItemText(item) {
  // 3990: samme tørvægt som skærm og Print (toerVisning), så Kopiér ikke giver kogt vægt.
  return `${rowTekst({ item, visning: toerVisning(item) })} `
    + `Fødevare-id: ${item.foodId}. Kilde: ${item.source.citation} (${item.source.verification}).`
}

// The accepted local-week formatter includes stock/week semantics that do not
// apply here. Keep the same pure formatting / explicit clipboard boundary.
export function formatApprovedShopping(result) {
  if (result?.complete !== true) invalid()
  const text = ['Indkøb fra kostplanen', grossLabel,
    ...result.days.map(d => `${d.date}: godkendt version ${d.versionNumber} (${d.versionId}), gældende fra ${d.effectiveFrom}. Måltider: ${d.mealNames.join(', ')}.${d.faellesAftensmad ? ' Fælles aftensmad i husstanden; eget aftensmåltid er ikke med.' : ''}`),
    ...result.items.map(shoppingItemText)].join('\n')
  if (text.length > maxShoppingText) invalid()
  return text
}
