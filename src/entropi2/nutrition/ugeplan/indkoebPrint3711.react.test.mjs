// 3711: print af ugens indkøbsliste skal vise tilberedning (samme felt som skærmen), så rå og kogt kan skelnes.
// Ægte React/ReactDOM og produktmoduler; syntetisk vært og lager.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { Ugeplan } from './Ugeplan.mjs'
import { createWeekPlan } from './model.mjs'
import { sessionReactDocument } from '../../session/sessionQuickSetReactDom.mjs'

const propsOf = node => node[Object.keys(node).find(k => k.startsWith('__reactProps$'))]
const template = { id: 'SYNTH-TEMPLATE', name: 'Syntetisk skål', meal: { meal: 'Syntetisk skål' },
  ingredients: [
    { name: 'Syntetisk kylling', quantity: 200, unit: 'g', preparation: 'rå', foodId: 'SYNTH-RAW', source: 'SYNTH-SOURCE' },
    { name: 'Syntetisk kylling', quantity: 300, unit: 'g', preparation: 'kogt', foodId: 'SYNTH-COOKED', source: 'SYNTH-SOURCE' }] }

function storageFixture() {
  const data = new Map()
  return { getItem: k => data.get(k) ?? null, setItem(k, v) { data.set(k, v) } }
}
const options = storage => ({ enabled: true, athleteId: 'synthetic:3711', date: '2026-11-04', templates: [template], storage })

test('3711: print viser tilberedning for hver vare, så rå og kogt kan skelnes', async t => {
  const doc = sessionReactDocument(), host = doc.createElement('div'); doc.body.append(host)
  const keys = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'], previous = keys.map(key => globalThis[key])
  const sheets = []
  doc.defaultView.print = () => sheets.push(doc.body.querySelectorAll('.e2-print-sheet').map(n => n.textContent).join('\n'))
  globalThis.window = doc.defaultView; globalThis.document = doc; globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(host), storage = storageFixture()
  t.after(async () => {
    try { await act(async () => root.unmount()) }
    finally { keys.forEach((key, i) => { if (previous[i] === undefined) delete globalThis[key]; else globalThis[key] = previous[i] }) }
  })
  createWeekPlan(options(storage)).add(0, template.id, '1')
  await act(async () => root.render(h(Ugeplan, { ...options(storage), clipboard: null })))
  const button = host.querySelectorAll('button').find(n => n.textContent === 'Print indkøbsliste')
  assert.ok(button)
  await act(async () => { propsOf(button).onClick() })
  assert.equal(sheets.length, 1)
  assert.match(sheets[0], /Syntetisk kylling: 200 g \(rå\)/)
  assert.match(sheets[0], /Syntetisk kylling: 300 g \(kogt\)/)
})
