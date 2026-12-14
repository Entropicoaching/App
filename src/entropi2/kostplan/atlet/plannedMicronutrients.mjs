import { MICRONUTRIENTS, NUTRIENTS, sumDay } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { mikroSum, LAV_PROCENT, KILDE_FRIDA, KILDE_NNR } from '../foedevarer/naeringsopslag.mjs'

const nutrients = Object.values(MICRONUTRIENTS).map(({ nutrient }) => nutrient)

// Inspect the original stored food before normalization can discard fields.
// Legacy/unsupported metadata keeps its historical macro-only projection shape.
export function retainedNutrition(input) {
  try {
    const nutrition = supportedFoodSnapshot(input)
    return nutrients.some(key => nutrition.nutrientsPer100g[key] !== null) ? { nutrition } : {}
  } catch { return {} }
}

// Called only with the validated approved portions, before any edits or receipts.
// A food without retained evidence makes every micronutrient unknown for the day.
export function plannedMicronutrients(meals) {
  if (!meals.length || meals.some(meal => meal.foods.some(food => !food.nutrition))) return []
  const day = sumDay(meals.map(meal => meal.foods.map(food => ({ food: food.nutrition, grams: food.grams }))))
  return nutrients.filter(key => day.nutrients[key].complete).map(nutrient => ({
    nutrient, ...NUTRIENTS[nutrient], value: day.nutrients[nutrient].value,
  }))
}

const fmt = value => value.toLocaleString('da-DK', { maximumFractionDigits: value < 10 ? 1 : 0 })
const cell = { padding: '4px 4px', textAlign: 'right', whiteSpace: 'nowrap' }

// 4163 (Marc 13. dec.): dagens eller ugens vitaminer og mineraler med tal og procent af NNR 2023.
// foods: de planlagte fødevarer ({ name, grams, nutrition? }); dage: 1 for en dag, ellers antal plandage.
// Ukendt er undtagelsen: et stof uden tal for en fødevare viser summen af resten og nævner fødevaren.
// Lavt markeres med fed skrift og "▼ lavt", uden alarmfarve hos atleten (U10d, plan 11. nov.).
export function plannedMicronutrientsView(h, foods = [], { koen, dage = 1, titel = 'Vitaminer og mineraler i dag', uge = false } = {}) {
  if (!Array.isArray(foods) || !foods.length) return null
  const liste = mikroSum(foods, { dage, koen })
  const lave = liste.filter(s => s.lav)
  const huller = liste.filter(s => s.mangler.length)
  return h('details', { 'data-mikro': uge ? 'uge' : 'dag' },
    h('summary', { style: { minHeight: 44, paddingBlock: 12, cursor: 'pointer', font: 'inherit' } },
      `${titel} · ${lave.length ? `${lave.length} lave` : 'ingen lave'}`),
    h('p', { style: { fontSize: 14 } }, (uge
      ? `Snit pr. dag af planens ${dage} ${dage === 1 ? 'dag' : 'dage'} i ugen, sammenlignet med de nordiske anbefalinger for voksne. Under ${LAV_PROCENT} % er markeret som lavt.`
      : `Planlagte mængder for dagen, sammenlignet med de nordiske anbefalinger for voksne. Under ${LAV_PROCENT} % er markeret som lavt. Rettede gram og spist-markeringer ændrer ikke disse plantal.`
    ) + (koen === 'm' || koen === 'f' ? '' : ' Køn er ikke oplyst, så der sammenlignes med den laveste anbefaling for mænd og kvinder.')),
    h('div', { style: { overflowX: 'auto', maxWidth: '100%' } },
      h('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: 14 } },
        h('thead', null, h('tr', null,
          h('th', { scope: 'col', 'data-mikro-del': '', style: { ...cell, textAlign: 'left' } }, 'Stof'),
          h('th', { scope: 'col', 'data-mikro-del': '', style: cell }, uge ? 'Pr. dag' : 'I dag'),
          h('th', { scope: 'col', 'data-mikro-del': '', style: cell }, 'Anbefalet'),
          h('th', { scope: 'col', 'data-mikro-del': '', style: cell }, '%'))),
        h('tbody', null, ...liste.map(s => h('tr', { key: s.key, 'data-mikro-del': '', 'data-lav': s.lav ? '' : undefined,
          style: { borderTop: '1px solid #414139', ...(s.lav ? { fontWeight: 700 } : {}) } },
          h('th', { scope: 'row', style: { ...cell, textAlign: 'left', fontWeight: 'inherit' } }, s.lav ? `${s.label} ▼ lavt` : s.label),
          h('td', { style: cell }, s.value === null ? 'ukendt' : `${s.mindst ? 'mindst ' : ''}${fmt(s.value)} ${s.unit}`),
          h('td', { style: cell }, `${fmt(s.ref)} ${s.unit}`),
          h('td', { style: cell }, s.procent === null ? '?' : `${s.mindst ? '≥ ' : ''}${s.procent} %`)))))),
    huller.length > 0 && h('p', { style: { fontSize: 14 } }, `Mangler data i Frida: ${
      [...new Set(huller.flatMap(s => s.mangler))].map(navn => {
        const stoffer = liste.filter(s => s.mangler.includes(navn))
        return `${navn} (${stoffer.length === liste.length ? 'alle stoffer' : stoffer.map(s => s.label).join(', ')})`
      }).join('; ')}. Tal med mindst er summen af de øvrige fødevarer og markeres ikke som lave.`),
    h('p', { style: { fontSize: 12, opacity: 0.8 } }, `Anbefalinger: ${KILDE_NNR} Fødevaredata: ${KILDE_FRIDA}`))
}
