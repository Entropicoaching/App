import test from 'node:test'
import assert from 'node:assert/strict'
import { foersteUgeInput } from './coach/foersteUgeModel.mjs'
import { opskriftUge } from './opskriftUge.mjs'
import { FOODS } from './foedevarer/index.mjs'
import { frugtAndel } from './maaltidsRegler.mjs'

// Ordre 4385 (4382: "regnemodellen kan ikke ramme 990 kcal inden for 5 %"): lettere løftere i vægttab ligger omkring
// 1.400 til 1.800 kcal, og coachens Generér næste uge (lavFoersteUge -> opskriftUge) skal ramme dem. Før stoppede 13
// af 18 uger her på 5 %-grænsen (protein op til 19 % under, fordi kulhydratvaren stod på sit minimum). Syntetisk atlet
// uden navn, tre sæt kostønsker, 4 og 5 måltider.
const byId = new Map(FOODS.map(f => [f.id, f]))
const PRAEF = [
  { kan_lide: [], ikke_lide: [], allergier: [], allergi_ord: [], budget_uge: 1500, tid_pr_dag: 60 },
  { kan_lide: ['kylling'], ikke_lide: ['svampe'], allergier: ['fisk'], allergi_ord: [], budget_uge: 900, tid_pr_dag: 45 },
  { kan_lide: ['laks'], ikke_lide: [], allergier: ['maelk'], allergi_ord: [], budget_uge: 1200, tid_pr_dag: 60 },
]
function uge(kcal, protein, kg, mc, p) {
  const athlete = { id: '43850000-0000-4000-8000-00000000a001', kcal_target: kcal, protein_target: protein, bodyweight: kg, goal: 'cut' }
  const { ind, praef } = foersteUgeInput({ athlete, praefRow: { athlete_id: athlete.id, ...p, maaltider: mc }, today: '2026-12-14' })
  return opskriftUge(ind, praef).ugeplan
}

test('4385: 1.400, 1.600 og 1.800 kcal med 4 og 5 måltider: alle dage inden for 5 % af kcal og protein, realistiske portioner', () => {
  const brud = [], smaa = [], frugt = []
  for (const [kcal, protein, kg] of [[1400, 120, 60], [1600, 130, 65], [1800, 140, 70]]) for (const mc of [4, 5]) for (const [pi, p] of PRAEF.entries()) {
    const navn = `${kcal} kcal, ${mc} måltider, ønsker ${pi}`
    let plan
    try { plan = uge(kcal, protein, kg, mc, p) } catch (e) { brud.push(`${navn}: ${e.message}`); continue }
    for (const d of plan.days) {
      let k = 0, pr = 0
      for (const m of d.meals) {
        const varer = m.portions.map(x => ({ name: byId.get(x.foodId).name, grams: x.grams }))
        const mk = m.portions.reduce((s, x) => s + byId.get(x.foodId).nutrientsPer100g.energyKcal * x.grams / 100, 0)
        k += mk; pr += m.portions.reduce((s, x) => s + byId.get(x.foodId).nutrientsPer100g.proteinG * x.grams / 100, 0)
        if (mk < 150) smaa.push(`${navn} ${d.date} ${m.name}: ${Math.round(mk)} kcal`)
        if (frugtAndel(varer)) frugt.push(`${navn} ${d.date} ${m.name}`)
      }
      if (Math.abs(k - kcal) > 0.05 * kcal || Math.abs(pr - protein) > 0.05 * protein) brud.push(`${navn} ${d.date}: ${Math.round(k)} kcal, ${Math.round(pr)} g protein`)
    }
  }
  assert.deepEqual(brud, [])
  assert.deepEqual(smaa, [])
  assert.deepEqual(frugt, [])
})

test('4385: høje mål (3.300 til 3.800 kcal) bliver ikke dårligere: 13 af 18 uger laves (før 11)', () => {
  let uger = 0
  for (const [kcal, protein, kg] of [[3300, 180, 90], [3600, 200, 100], [3800, 210, 105]]) for (const mc of [4, 5]) for (const p of PRAEF) {
    try { uge(kcal, protein, kg, mc, p); uger++ } catch (e) { assert.match(e.message, /afviger|Budgettet|ingen ret passer/) }
  }
  assert.ok(uger >= 13, `${uger} af 18 uger`)
})
