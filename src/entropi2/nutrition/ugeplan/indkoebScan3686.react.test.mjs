// 3686: kommaportioner må ikke give kommarester i nettokøb, og fuld beholdning er ikke en printfejl.
// Ægte React/ReactDOM og produktmoduler; syntetisk vært, lager og udklipsholder.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { Ugeplan } from './Ugeplan.mjs'
import { createWeekPlan } from './model.mjs'
import { ingredientKey } from '../indkoeb/ingredients.mjs'
import { sessionReactDocument } from '../../session/sessionQuickSetReactDom.mjs'

const propsOf = node => node[Object.keys(node).find(k => k.startsWith('__reactProps$'))]
const template = { id: 'SYNTH-TEMPLATE', name: 'Syntetisk skål', meal: { meal: 'Syntetisk skål' },
  ingredients: [{ name: 'Syntetisk kylling', quantity: 100, unit: 'g', preparation: 'rå', foodId: 'SYNTH-FOOD', source: 'SYNTH-SOURCE' }] }

function storageFixture() {
  const data = new Map()
  return { getItem: k => data.get(k) ?? null, setItem(k, v) { data.set(k, v) } }
}
const options = storage => ({ enabled: true, athleteId: 'synthetic:3686', date: '2026-11-04', templates: [template], storage })

test('3686: portioner 1,1 og bekræftet beholdning lig behovet giver nettokøb 0, ikke en kommarest', () => {
  const storage = storageFixture(), plan = createWeekPlan(options(storage))
  assert.equal(plan.add(0, template.id, '1,1'), true)
  assert.equal(plan.add(2, template.id, '1,1'), true)
  assert.equal(plan.add(4, template.id, '1,1'), true)
  const item = plan.snapshot().shopping.items[0]
  assert.equal(item.quantity, 330)
  assert.equal(plan.confirmStock(ingredientKey(item), '330'), true)
  assert.equal(plan.snapshot().shopping.items[0].netPurchase, 0)
  assert.equal(plan.confirmStock(ingredientKey(item), '300'), true)
  assert.equal(plan.snapshot().shopping.items[0].netPurchase, 30)
})

test('3686: Print med alt på lager viser "intet at købe" og ingen printfejl', async t => {
  const doc = sessionReactDocument(), host = doc.createElement('div'); doc.body.append(host)
  const keys = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'], previous = keys.map(key => globalThis[key])
  const printed = []
  doc.defaultView.print = () => printed.push(true)
  globalThis.window = doc.defaultView; globalThis.document = doc; globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(host), storage = storageFixture()
  t.after(async () => {
    try { await act(async () => root.unmount()) }
    finally { keys.forEach((key, i) => { if (previous[i] === undefined) delete globalThis[key]; else globalThis[key] = previous[i] }) }
  })
  const seed = createWeekPlan(options(storage))
  seed.add(0, template.id, '1,1')
  seed.confirmStock(ingredientKey(seed.snapshot().shopping.items[0]), '110')
  await act(async () => root.render(h(Ugeplan, { ...options(storage), clipboard: null })))
  const button = host.querySelectorAll('button').find(n => n.textContent === 'Print indkøbsliste')
  assert.ok(button)
  await act(async () => { propsOf(button).onClick() })
  const alerts = host.querySelectorAll('[role="alert"]').map(n => n.textContent)
  assert.deepEqual(alerts.filter(text => text.includes('print')), [])
  assert.ok(host.querySelectorAll('[role="status"]').some(n => n.textContent === 'Intet at købe. Beholdningen dækker hele listen.'))
  assert.deepEqual(printed, [])
  assert.doesNotMatch(host.textContent, /0,0000/)
})
