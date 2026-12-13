// 3946: "Spist som opskriften" logger et planmåltid med opskrift med ét tryk. Samme række og kvittering
// som "som planlagt", altid med planens gram og makroer; uden opskrift_id er alt som før.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import KostIDag from './KostIDag.mjs'
import { athleteId, date, source, setup } from './day.fixture.mjs'

const medOpskrift = (id = 'kylling-ris-3946') => { const value = source(); value.plan.meals[0].opskrift_id = id; return value }

test('Spist som opskriften skriver samme række som som planlagt, med planens gram og makroer', async () => {
  const planlagt = setup({ value: medOpskrift() }), opskrift = setup({ value: medOpskrift() })
  await planlagt.model.load(); await opskrift.model.load()
  assert.equal(opskrift.model.snapshot().meals[0].opskriftId, 'kylling-ris-3946')
  assert.equal(await planlagt.model.markEaten('lunch'), true)
  assert.equal(await opskrift.model.markEatenAsRecipe('lunch'), true)
  assert.deepEqual(opskrift.calls, planlagt.calls)
  const [payload] = opskrift.calls
  assert.deepEqual(payload.log, { meal: 'Frokost <test>', kcal: 420, protein: 37, carb: 58, fat: 3 })
  assert.deepEqual(payload.foods.map(food => food.grams), [200, 100, 50])
  assert.equal(payload.athlete_id, athleteId); assert.equal(payload.date, date); assert.equal(payload.meal_id, 'lunch')
  const s = opskrift.model.snapshot()
  assert.equal(s.meals[0].eaten, true); assert.deepEqual(s.totals, { kcal: 420, protein: 37, carb: 58, fat: 3 })
})

test('rettede gram i et udkast droppes; opskriften logges med planens portion', async () => {
  const { model, calls } = setup({ value: medOpskrift() })
  await model.load()
  assert.equal(model.toggleEdit('lunch'), true)
  assert.equal(model.setGrams('lunch', 'rice', 400), true)
  assert.equal(model.snapshot().meals[0].values.kcal, 680)
  assert.equal(await model.markEatenAsRecipe('lunch'), true)
  assert.deepEqual(calls[0].foods.map(food => food.grams), [200, 100, 50])
  assert.equal(calls[0].log.kcal, 420)
  assert.equal(model.snapshot().meals[0].editing, false)
})

test('uden opskrift, spist eller logget to gange skriver intet', async () => {
  const { model, calls } = setup({ value: medOpskrift() })
  await model.load()
  assert.equal(await model.markEatenAsRecipe('snack'), false)
  assert.equal(await model.markEatenAsRecipe('findes-ikke'), false)
  assert.equal(await model.markEatenAsRecipe('lunch'), true)
  assert.equal(await model.markEatenAsRecipe('lunch'), false)
  assert.equal(await model.markEaten('lunch'), false)
  assert.equal(calls.length, 1)
  const fejl = setup({ value: medOpskrift(), saveMeal: async () => false })
  await fejl.model.load()
  assert.equal(await fejl.model.markEatenAsRecipe('lunch'), false)
  assert.equal(fejl.model.snapshot().meals[0].eaten, false)
})

// 3992: uden rettede gram logger de to knapper det samme; opskriftsvarianten vises kun under Se opskrift, når gramene er rettet.
test('KostIDag: kun et måltid med opskrift og rettede gram får Spist som opskriften, under Se opskrift', async () => {
  const { model } = setup({ value: medOpskrift('hh-havregroed-skyr') })
  await model.load()
  const tracker = { snapshot: () => ({ loaded: true, phase: 'ready', athleteId, date, logs: [], foods: [] }), subscribe: () => () => {} }
  const vis = controller => renderToStaticMarkup(h(KostIDag, { tracker, controller, athleteId, date }))
  assert.doesNotMatch(vis(model), /spist som opskriften/)
  assert.equal(model.setGrams('lunch', 'rice', 400), true)
  const html = vis(model)
  assert.equal((html.match(/data-spist-opskrift="hh-havregroed-skyr"/g) ?? []).length, 1)
  assert.match(html, /aria-label="Frokost &lt;test&gt;: spist som opskriften"/)
  assert.match(html, /Spist som opskriften \(350 g\)/)
  assert.ok(html.indexOf('<summary') < html.indexOf('data-spist-opskrift'))
  assert.doesNotMatch(html, /Mellemmåltid: spist som opskriften/)
  assert.match(html, /Frokost &lt;test&gt; som planlagt/)
  const uden = setup()
  await uden.model.load()
  assert.equal(uden.model.setGrams('lunch', 'rice', 400), true)
  assert.doesNotMatch(vis(uden.model), /Spist som opskriften/)
})
