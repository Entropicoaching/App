// 3992: ét måltid i Kost i dag giver én logknap på kortet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import KostIDag from './KostIDag.mjs'
import { athleteId, date, source, setup } from './day.fixture.mjs'

const tracker = { snapshot: () => ({ loaded: true, phase: 'ready', athleteId, date, logs: [], foods: [] }), subscribe: () => () => {} }
const vis = controller => renderToStaticMarkup(h(KostIDag, { tracker, controller, athleteId, date }))
const logKnapper = html => html.match(/<button[^>]*>[^<]*(?:som planlagt|som opskriften)[^<]*<\/button>/g) ?? []
const medOpskrift = () => { const value = source(); value.plan.meals[0].opskrift_id = 'hh-havregroed-skyr'; return value }

test('3992: et måltid med opskrift har én logknap på kortet, Spist som planlagt', async () => {
  const { model } = setup({ value: medOpskrift() })
  await model.load()
  const html = vis(model)
  const knapper = logKnapper(html).filter(knap => /Frokost &lt;test&gt;/.test(knap))
  assert.equal(knapper.length, 1)
  assert.match(knapper[0], /som planlagt/)
  assert.doesNotMatch(html, /data-spist-opskrift/)
})

test('3992: rettede gram flytter opskriftsvarianten ind under Se opskrift og den logger planens gram', async () => {
  const { model, calls } = setup({ value: medOpskrift() })
  await model.load()
  model.setGrams('lunch', 'rice', 400)
  const html = vis(model)
  assert.equal(logKnapper(html).filter(knap => /Frokost &lt;test&gt;/.test(knap) && !/data-spist-opskrift/.test(knap)).length, 1)
  const detaljer = html.slice(html.indexOf('<details'), html.indexOf('</details>'))
  assert.match(detaljer, /data-spist-opskrift="hh-havregroed-skyr"[^>]*>Spist som opskriften \(350 g\)</)
  assert.equal(await model.markEatenAsRecipe('lunch'), true)
  assert.deepEqual(calls[0].foods.map(food => food.grams), [200, 100, 50])
})
