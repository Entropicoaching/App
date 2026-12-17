// Ordre 4349 (opfølgning på 4345 KONTROL): ved fri procent over 0 viser coachen og atleten samme kcal-mål.
// Ordre 2137: dagens kcal-mål er base + fri pulje (hele dagens kcal). Kost i dag og coachen viste det allerede;
// atletens Ugen viste kun basen. Nu bruger Ugen og Kost i dag samme funktion (dagensMaal). Protein er uændret.
// Kun syntetiske rækker, ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { plusDage, readClaudeWeek } from './claudeWeekModel.mjs'
import { ugeOpskrifterModel } from './UgeOpskrifter.mjs'
import { kostlogModel, kostlogView } from './KostlogModPlan.mjs'
import { readAthletePlan } from '../atlet/dayModel.mjs'
import { ugeDagFraPlan } from '../atlet/ugeOverblikModel.mjs'
import { food } from '../atlet/approvedShopping.fixture.mjs'

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: uuid(1), kcal_target: 2800, protein_target: 180 }
const D = '2026-12-14'
const medTal = (f, energyKcal, proteinG) => ({ ...f, nutrientsPer100g: { energyKcal, proteinG, carbohydrateG: 20, fatG: 2 } })
const linser = medTal(food('synthetic:lentils', 'Linser', 'kogte'), 116, 9), ris = medTal(food('synthetic:rice', 'Ris', 'tørre'), 360, 7)
const meals = [
  { name: 'Morgenmad', portions: [{ grams: 100, food: linser }, { grams: 50, food: ris }] },
  { name: 'Aftensmad', portions: [{ grams: 200, food: ris }] }]
const uge = basis => {
  const plans = Array.from({ length: 7 }, (_, i) => ({ id: uuid(100 + i), athlete_id: athlete.id, valid_from: plusDage(D, i), status: 'forslag' }))
  const versions = plans.map((p, i) => ({ id: uuid(300 + i), plan_id: p.id, version_no: 1, effective_from: p.valid_from,
    basis_as_of: plusDage(D, -2), rationale: 'Syntetisk uge', goal: 'vedligehold', intensity: 0.5, meals, calculation_basis: basis }))
  return { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kostplan_v1_approvals: [] }
}
const klient = data => ({ from: table => {
  const q = { select: () => q, eq: () => q, in: () => q, order: () => q, gte: () => q,
    limit: () => table === 'kostplan_v1_seen' ? { data: [] } : { data: data[table] ?? [] } }
  return q } })
const bygUge = async basis => {
  const data = uge(basis)
  const week = await readClaudeWeek({ client: klient(data), athlete, today: plusDage(D, -1) })
  return { week, model: ugeOpskrifterModel({ week, versions: data.kostplan_v1_versions, athlete }) }
}
// Atletens Ugen for samme dag: readAthletePlan med dagens planlagte kcal og fri procent.
const atletensMaal = (kcal, protein, friPct) => ugeDagFraPlan(readAthletePlan({ id: 'p1', revision: 'r1', athlete_id: 'a', date: D, active: true, friPct,
  targets: { kcal, protein, carb: 0, fat: 0 },
  meals: [{ id: 'm1', name: 'Morgenmad', foods: [{ id: 'f1', name: 'Ris', grams: 300, kcal100: kcal / 3, protein100: protein / 3, carb100: 0, fat100: 0 }] }] },
'a', D), D).targets

for (const friPct of [10, 0]) {
  test(`fri ${friPct} %: coachens kcal-mål er det samme som atletens`, async () => {
    const { week, model } = await bygUge({ fri_pct: friPct })
    assert.equal(model.days.length, 7)
    for (const [i, d] of model.days.entries()) {
      const plan = week.days[i]
      assert.ok(plan.kcal > 0)
      const atlet = atletensMaal(plan.kcal, plan.protein, friPct)
      assert.equal(d.maal.kcal, plan.kcal, d.date)
      assert.equal(d.maal.kcal, atlet.kcal, d.date)
      assert.equal(d.maal.protein, plan.protein, d.date)
      assert.equal(d.maal.protein, atlet.protein, d.date)
    }
    const dag = model.days[0]
    const html = renderToStaticMarkup(kostlogView(kostlogModel({ days: model.days,
      mealLogs: [{ id: 'x', date: dag.date, meal: 'Morgenmad', kcal: 400, protein: 20 }], today: plusDage(D, 6) })))
    const maalTekst = Math.round(dag.maal.kcal).toLocaleString('da-DK')
    assert.match(html, new RegExp(`Spist 400 af ${maalTekst.replace('.', '\\.')} kcal`))
  })
}
