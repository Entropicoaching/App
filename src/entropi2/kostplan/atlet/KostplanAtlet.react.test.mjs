// Rigtig React, direkte fundet af npm test. 4238: den gamle dagsliste er væk; Spist og Ret gram
// bor i MaaltidHandling (Ugens måltid) og kører mod samme dagsmodel. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, isValidElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import MaaltidHandling from './MaaltidHandling.mjs'
import { createTrackedAthleteDay } from './trackerAdapter.mjs'
import { athleteId, date, setup, source } from './day.fixture.mjs'

const nodes = node => !isValidElement(node) ? []
  : [node, ...[node.props.children].flat(Infinity).flatMap(nodes)]
const handling = (model, id = 'lunch') => MaaltidHandling({ styring: { snapshot: model.snapshot(), controller: model }, mealId: id })
const render = (model, id) => renderToStaticMarkup(h(MaaltidHandling, { styring: { snapshot: model.snapshot(), controller: model }, mealId: id ?? 'lunch' }))

test('real React: handling viser gram, makroer, escaped navne, native fold og touch-mål', async () => {
  const { model } = setup(); await model.load()
  const html = render(model)
  for (const expected of ['420 kcal', '37 g protein', '58 g kulhydrat', '3 g fedt',
    'Frokost &lt;test&gt;', 'min-height:44px', 'Spist som planlagt']) assert.ok(html.includes(expected), expected)
  assert.deepEqual(nodes(handling(model)).filter(n => n.type === 'input').map(n => n.props.value), [200, 100, 50])
  assert.match(html, /<details style="margin-top:8px"><summary/); assert.doesNotMatch(html, /<details open/)
  assert.doesNotMatch(html, /NaN|Infinity|undefined|<test>/)
  assert.equal(nodes(handling(model)).filter(n => n.type === 'input').length, 3)
  assert.equal(nodes(handling(model, 'snack')).filter(n => n.type === 'input').length, 1)
})

test('real React: ret gram og ét tryk gemmer og viser bekræftet status', async () => {
  const f = setup(); await f.model.load()
  nodes(handling(f.model)).find(n => n.type === 'input').props.onChange({ currentTarget: { value: '125,5' } })
  assert.match(render(f.model), /323 kcal/)
  const save = nodes(handling(f.model)).find(n => n.type === 'button')
  await save.props.onClick()
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].foods[0].grams, 125.5)
  assert.match(render(f.model), /role="status">Spist</)
  assert.equal(f.model.snapshot().eatenCount, 1)
  await save.props.onClick(); assert.equal(f.calls.length, 1)
})

test('real React: uden tilsluttet gemning og med ukendte næringsdata er det tydeligt', async () => {
  const unknownValue = source(); unknownValue.plan.meals[0].foods[0].kcal100 = null; unknownValue.plan.targets = {}
  const unknown = setup({ value: unknownValue }); await unknown.model.load()
  assert.match(render(unknown.model), /Næringsdata mangler/)
  const noSave = setup({ saveMeal: undefined }); await noSave.model.load()
  assert.match(render(noSave.model), /Registrering af planmåltider er ikke tilsluttet/)
})

test('real React: planlagt handling bruger tracker-adapteren og gendanner sin kvittering', async t => {
  const values = new Map(), rows = []
  const options = { enabled: true, athleteId, date, loadPlan: async () => source().plan,
    storage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
    // Som den rigtige meal_logs-læsning: hver indlæsning giver en ny liste (intet alias til senere inserts).
    contracts: { load: async () => [...rows], async saveWithIdentity(row) {
      rows.push({ ...row, id: 'synthetic-react-log' }); return { ok: true, id: 'synthetic-react-log' }
    } } }
  const model = createTrackedAthleteDay(options); t.after(model.dispose); await model.load()
  assert.equal(rows.length, 0); assert.equal(values.size, 0)
  const action = nodes(handling(model)).find(n => n.type === 'button' && n.props['aria-label'] === 'Frokost <test>: Spist som planlagt')
  await action.props.onClick()
  assert.equal(rows.length, 1)
  assert.equal(model.snapshot().meals[0].eaten, true)
  assert.equal(model.snapshot().remaining.kcal, 1780)
  const again = createTrackedAthleteDay(options); t.after(again.dispose); await again.load()
  assert.equal(again.snapshot().eatenCount, 1)
  assert.match(render(again), /role="status">Spist</)
  assert.equal(await again.markEaten('lunch'), false); assert.equal(rows.length, 1)
})
