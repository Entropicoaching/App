// 3948: skillens uge (opdigtede testpersoner) gennem appens egen læsevej. Kun import, ingen ændring af planAdapter eller indkøbsmodel.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { opskriftIdFraBasis } from './planAdapter.mjs'
import { sumApprovedShopping, shoppingWindow } from './atlet/approvedShoppingModel.mjs'
import { createPlanSnapshot } from './planSnapshot.mjs'
import { ALLE_OPSKRIFTER } from './husstand/opskrifter.mjs'
import { FOODS } from './foedevarer/index.mjs'

const laes = navn => JSON.parse(readFileSync(new URL(`./skillKaede3948.${navn}.json`, import.meta.url), 'utf8'))
const PERSONER = [
  { navn: 'a', uge: laes('fixture-a'), praef: laes('praef-a') },
  { navn: 'b', uge: laes('fixture-b'), praef: laes('praef-b') },
]
const FISK = ['torsk', 'laks', 'tun', 'makrel', 'sild', 'fisk', 'rødspætte', 'sej', 'hellefisk']
const opskrifter = new Map(ALLE_OPSKRIFTER.map(r => [r.id, r]))
const foods = new Map(FOODS.map(f => [f.id, f]))
const navnFor = foodId => foods.get(foodId).name.toLowerCase()
const maalOgSum = day => day.meals.flatMap(m => m.portions)
const dagTal = day => maalOgSum(day).reduce((s, p) => {
  const n = foods.get(p.foodId).nutrientsPer100g
  return { kcal: s.kcal + n.energyKcal * p.grams / 100, protein: s.protein + n.proteinG * p.grams / 100 }
}, { kcal: 0, protein: 0 })

for (const { navn, uge, praef } of PERSONER) {
  test(`skill-kæde ${navn}: 7 dage, opskrift_ids kan slås op gennem appens basis-læser`, () => {
    assert.equal(uge.days.length, 7)
    for (const day of uge.days) {
      const basis = { opskrift_ids: day.meals.map(m => m.opskrift_id) }
      day.meals.forEach((meal, mi) => {
        const id = opskriftIdFraBasis(basis, mi)
        assert.equal(id, meal.opskrift_id)
        const opskrift = opskrifter.get(id)
        assert.ok(opskrift, `opskrift findes ikke i appen: ${id}`)
        assert.ok(opskrift.steps.length > 0)
      })
      assert.equal(opskriftIdFraBasis(basis, day.meals.length), null)
    }
  })

  test(`skill-kæde ${navn}: allergen og ikke-kan-lide optræder ikke i nogen ret eller portion`, () => {
    const forbudt = [...(praef.allergier.includes('fisk') ? FISK : []), ...(praef.allergiOrd ?? []), ...praef.kanIkkeLide.map(w => w.toLowerCase())]
    for (const day of uge.days) for (const meal of day.meals) {
      const opskrift = opskrifter.get(meal.opskrift_id)
      const tekster = [opskrift.name, ...opskrift.ingredients.map(i => navnFor(i.foodId)), ...meal.portions.map(p => navnFor(p.foodId))].map(t => t.toLowerCase())
      for (const ord of forbudt) assert.ok(!tekster.some(t => t.includes(ord)), `${ord} i ${opskrift.id}`)
    }
  })

  test(`skill-kæde ${navn}: indkøbslisten summerer gram som planens portioner`, () => {
    const today = uge.days[0].date
    const dates = shoppingWindow(today)
    assert.deepEqual(dates, uge.days.map(d => d.date))
    const evidence = uge.days.map((day, i) => {
      const snap = createPlanSnapshot({ goal: uge.goal, intensity: uge.intensity, meals: day.meals.map(m => ({ name: m.name,
        portions: m.portions.map(p => ({ grams: p.grams, food: foods.get(p.foodId) })) })) })
      return { date: day.date, versionId: `v${i}`, versionNumber: 1, effectiveFrom: day.date, meals: snap.meals }
    })
    const result = sumApprovedShopping(today, dates, evidence)
    assert.equal(result.complete, true)
    const forventet = new Map()
    for (const day of uge.days) for (const p of maalOgSum(day)) forventet.set(p.foodId, (forventet.get(p.foodId) ?? 0) + p.grams)
    assert.equal(result.items.length, forventet.size)
    for (const item of result.items) assert.equal(Number(item.grams), forventet.get(item.foodId), item.foodId)
    const samlet = result.items.reduce((s, i) => s + Number(i.grams), 0)
    assert.equal(samlet, [...forventet.values()].reduce((s, g) => s + g, 0))
  })

  test(`skill-kæde ${navn}: dagens makroer passer til målet inden for 2 %`, () => {
    for (const day of uge.days) {
      const t = dagTal(day)
      assert.ok(Math.abs(t.kcal - uge.targets.kcal) / uge.targets.kcal <= 0.02, `${day.date} kcal ${Math.round(t.kcal)} mod ${uge.targets.kcal}`)
      assert.ok(Math.abs(t.protein - uge.targets.protein) / uge.targets.protein <= 0.02, `${day.date} protein ${Math.round(t.protein)} mod ${uge.targets.protein}`)
    }
  })
}

test('skill-kæde: fiskefilteret kan fange fisk (prøven er ikke tom)', () => {
  const med = ALLE_OPSKRIFTER.filter(r => r.ingredients.some(i => FISK.some(w => navnFor(i.foodId).includes(w))))
  assert.ok(med.length > 0)
})
