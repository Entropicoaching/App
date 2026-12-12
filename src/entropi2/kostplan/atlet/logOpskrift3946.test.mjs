// 3946: "Spist som opskriften" logger et planmåltid med opskrift med ét tryk. Samme række og kvittering
// som "som planlagt", altid med planens gram og makroer; uden opskrift_id er alt som før.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import KostIDag from './KostIDag.mjs'
import { athleteId, date, source, setup } from './day.fixture.mjs'

const medOpskrift = () => { const value = source(); value.plan.meals[0].opskrift_id = 'kylling-ris-3946'; return value }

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

test('KostIDag: kun måltidet med opskrift får knappen Spist som opskriften', async () => {
  const { model } = setup({ value: medOpskrift() })
  await model.load()
  const tracker = { snapshot: () => ({ loaded: true, phase: 'ready', athleteId, date, logs: [], foods: [] }), subscribe: () => () => {} }
  const html = renderToStaticMarkup(h(KostIDag, { tracker, controller: model, athleteId, date }))
  assert.equal((html.match(/data-spist-opskrift="kylling-ris-3946"/g) ?? []).length, 1)
  assert.match(html, /aria-label="Frokost &lt;test&gt;: spist som opskriften"/)
  assert.doesNotMatch(html, /Mellemmåltid: spist som opskriften/)
  assert.match(html, /Frokost &lt;test&gt; som planlagt/)
  const uden = setup()
  await uden.model.load()
  assert.doesNotMatch(renderToStaticMarkup(h(KostIDag, { tracker, controller: uden.model, athleteId, date })), /Spist som opskriften/)
})
