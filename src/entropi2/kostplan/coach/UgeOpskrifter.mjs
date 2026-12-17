import * as React from 'react'
import { readClaudeWeek } from './claudeWeekModel.mjs'
import { opskriftIdFraBasis } from '../planAdapter.mjs'
import { supportedPlanSnapshot } from '../sqlSnapshot.mjs'
import { friFraBasis, skalerMaaltider } from '../friPulje.mjs'
import { sumApprovedShopping, formatApprovedShopping, grossLabel } from '../atlet/approvedShoppingModel.mjs'
import { groupShopping, rowTekst } from '../atlet/shoppingGroups.mjs'
import MealRecipe from '../atlet/MealRecipe.mjs'
import * as opskrifter from '../husstand/opskrifter.mjs'
import { kostlogModel, kostlogView } from './KostlogModPlan.mjs'

// 3945: coachen ser det samme som atleten: opskriftens navn og "Se opskrift" pr. måltid og ugens indkøb i gram.
// Opskriftens id ligger i versionens calculation_basis.opskrift_ids (som 3941). Præferencer vises kun, hvis planens
// calculation_basis bærer dem; i dag gør den ikke, så linjen udebliver. Alt læses kun ved visning; intet skrives.
const h = React.createElement
const ALLE = opskrifter.ALLE_OPSKRIFTER ?? opskrifter.HUSSTAND_OPSKRIFTER
const VERSIONS = 'kostplan_v1_versions'

export function praeferenceLinje(basis) {
  const value = basis?.praeferencer
  const list = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  const clean = list.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim().slice(0, 200)).slice(0, 12)
  return clean.length ? `Præferencer: ${clean.join(', ')}` : null
}

const metric = (food, key) => food.nutrientsPer100g[key]

// Rækker fra versionerne bliver til dage med måltider (opskrift og gram som atleten ser dem) og samlet indkøb.
// Dage med fri pulje skaleres som hos atleten; uden kcal-mål kan skaleringen ikke bekræftes, og indkøbet udelades.
export function ugeOpskrifterModel({ week, versions, athlete }) {
  if (week?.state !== 'ready') return null
  const rows = new Map((versions ?? []).map(v => [v.id, v]))
  let shoppingOk = true
  const evidence = [], praef = []
  const days = week.days.map(d => {
    const row = rows.get(d.versionId)
    if (!row) { if (d.mealCount) shoppingOk = false; return { date: d.date, label: d.label, meals: [] } }
    let snapshot
    try { snapshot = supportedPlanSnapshot(row) } catch { shoppingOk = false; return { date: d.date, label: d.label, meals: [] } }
    const line = praeferenceLinje(row.calculation_basis)
    if (line && !praef.includes(line)) praef.push(line)
    const fri = friFraBasis(row.calculation_basis)
    let portions = snapshot.meals.map(meal => meal.portions.map(p => ({ food: p.food, grams: p.grams })))
    if (fri > 0) {
      const kcal = Number(athlete?.kcal_target)
      if (!(kcal > 0)) shoppingOk = false
      else {
        const scaled = skalerMaaltider(snapshot.meals.map(meal => ({ name: meal.name, foods: meal.portions.map(p => ({ name: p.food?.name, grams: p.grams,
          kcal100: metric(p.food, 'energyKcal'), protein100: metric(p.food, 'proteinG') })) })), fri)
        portions = portions.map((list, mi) => list.map((p, fi) => ({ ...p, grams: scaled.meals[mi].foods[fi].grams })))
      }
    }
    const meals = snapshot.meals.map((meal, mi) => {
      const opskriftId = opskriftIdFraBasis(row.calculation_basis, mi)
      const kcal = portions[mi].reduce((n, p) => n + (Number(metric(p.food, 'energyKcal')) || 0) * p.grams / 100, 0)
      return { name: meal.name, kcal: kcal > 0 ? kcal : null, opskriftId, recipeName: opskriftId ? ALLE.find(item => item.id === opskriftId)?.name ?? null : null,
        foods: portions[mi].map((p, fi) => ({ id: `${row.id}:${mi}:${fi}`, name: p.food.name, grams: p.grams })) }
    })
    evidence.push({ date: d.date, versionId: row.id, versionNumber: row.version_no, effectiveFrom: row.effective_from,
      meals: snapshot.meals.map((meal, mi) => ({ name: meal.name, portions: portions[mi] })) })
    // 4345: dagens mål som planens tal (samme som atletens Ugen), til Kostlog mod planens spist af mål.
    return { date: d.date, label: d.label, meals, maal: { kcal: d.kcal ?? null, protein: d.protein ?? null } }
  })
  let shopping = null
  if (shoppingOk && evidence.length === 7) {
    try { shopping = sumApprovedShopping(week.start, evidence.map(e => e.date), evidence) } catch { shopping = null }
  }
  return { days, praeferencer: praef[0] ?? null, shopping }
}

export function ugeOpskrifterView(model) {
  if (!model) return null
  const medOpskrift = model.days.some(d => d.meals.some(m => m.recipeName))
  if (!medOpskrift && !model.shopping && !model.praeferencer) return null
  return h('section', { 'data-uge-opskrifter': true, style: { textAlign: 'left', overflowWrap: 'anywhere', marginTop: 12 } },
    h('h3', { style: { marginBottom: 8 } }, 'Opskrifter og indkøb i ugen'),
    model.praeferencer && h('p', { 'data-praeferencer': true, style: { margin: '0 0 8px' } }, model.praeferencer),
    medOpskrift && h('ul', { style: { listStyle: 'none', padding: 0, margin: 0 } }, ...model.days.filter(d => d.meals.some(m => m.recipeName)).map(d =>
      h('li', { key: d.date, 'data-opskrift-dag': d.date, style: { borderTop: '1px solid rgba(127,127,127,.3)', padding: '8px 0' } },
        h('strong', null, d.label),
        ...d.meals.filter(m => m.recipeName).map((meal, i) => h('div', { key: i, style: { marginTop: 6 } },
          h('p', { style: { margin: '0 0 4px' } }, `${meal.name}: ${meal.recipeName}`),
          h(MealRecipe, { meal })))))),
    model.shopping && h('details', { 'data-indkoeb': true, style: { marginTop: 12 } },
      h('summary', { style: { minHeight: 44, padding: '10px 0', cursor: 'pointer' } }, 'Indkøb til ugen i gram'),
      h('p', { style: { margin: '0 0 8px', fontSize: 14 } }, grossLabel),
      // 3970: samme afdelinger og tørvægte som atleten ser (shoppingGroups.mjs).
      h('ul', { 'aria-label': 'Indkøb pr. afdeling', style: { listStyle: 'none', padding: 0, margin: 0 } }, ...groupShopping(model.shopping.items).map(g =>
        h('li', { key: g.afdeling, 'data-indkoeb-afdeling': g.afdeling },
          h('h4', { style: { margin: '12px 0 4px' } }, g.afdeling),
          h('ul', { 'aria-label': g.afdeling, style: { paddingInlineStart: '1.25rem', margin: 0 } }, ...g.rows.map(row =>
            h('li', { key: row.item.key }, rowTekst(row)))))))))
}

export { formatApprovedShopping }

// Monteres ved siden af "Forslag fra Claude" med coachens egen klient. Fejl i læsningen viser intet; ugen står som før.
export default function UgeOpskrifter({ client, athlete, today, mealLogs }) {
  const [model, setModel] = React.useState(null)
  React.useEffect(() => {
    let current = true
    ;(async () => {
      const week = await readClaudeWeek({ client, athlete, today })
      if (week.state !== 'ready') return null
      const ids = week.days.map(d => d.versionId).filter(Boolean)
      if (!ids.length) return null
      const result = await client.from(VERSIONS)
        .select('id,plan_id,version_no,effective_from,basis_as_of,goal,intensity,meals,portion_guidance,calculation_basis').in('id', ids).limit(50)
      if (!result || result.error || !Array.isArray(result.data)) return null
      return ugeOpskrifterModel({ week, versions: result.data, athlete })
    })().then(value => { if (current) setModel(value) }, () => { if (current) setModel(null) })
    return () => { current = false }
  }, [client, athlete?.id, athlete?.kcal_target, today])
  // 3957: loggen pr. måltid mod planen, fra coachens egen 7-dages læsning af meal_logs.
  const log = kostlogView(kostlogModel({ days: model?.days, mealLogs, today }))
  const uge = ugeOpskrifterView(model)
  return log && uge ? h(React.Fragment, null, log, uge) : log ?? uge
}
