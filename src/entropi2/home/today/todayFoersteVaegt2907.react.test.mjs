import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements, click } from '../../onboarding/firstVisitDom.mjs'
import { stepKg } from './todayModel.mjs'

// 2907: første vægt. Uden tidligere vægt skjules ±0,1, til atleten har skrevet et tal; med tidligere vægt er alt som før.
let React, act, render, createRoot, TodayCard, missing = false
try {
  React = await import('react'); ({ act } = React)
  ;({ renderToStaticMarkup: render } = await import('react-dom/server'))
  ;({ createRoot } = await import('react-dom/client'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/Cannot find package '(react|react-dom)'/.test(error.message)) throw error
  missing = true
}
if (!missing) ({ default: TodayCard } = await import('./TodayCard.mjs'))
const gate = { skip: missing ? 'Kræver ægte React.' : false }
const h = (...a) => React.createElement(...a)
const A = 'atlet-syntetisk-2907'
const today = '2026-11-10'
const trackingData = { status: 'ready', complete: true, athleteId: A, today,
  readinessRows: [{ athlete_id: A, logged_date: '2026-11-08', energy: 2, motivation: 4, stress: 2, soreness_level: 3, sleep_hours: 7 }] }

function hostFor(writes, weightLogs) {
  return function Host() {
    const [weightInput, setWeightInput] = React.useState('')
    const [readinessInput, setReadinessInput] = React.useState({})
    return h(TodayCard, { athlete: { id: A }, today, trackingData, u5GraceMs: 20,
      weightInput, setWeightInput, weightLogs, readinessInput, setReadinessInput, readinessLog: null,
      logWeight: async () => { writes.push(['weight_logs', weightInput]) }, saveReadiness: async () => {} })
  }
}
async function mount(node) {
  const doc = createDocument(), host = doc.createElement('div')
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: doc.defaultView })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(host)
  await act(async () => root.render(node))
  return { host, text: () => host.textContent, async done() {
    await act(async () => root.unmount())
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
  } }
}
const tap = async (host, label) => act(async () => { click(host, label); await new Promise(r => setTimeout(r, 0)) })
const skriv = async (host, value) => act(async () => {
  const input = elements(host).find(n => n.tagName?.toLowerCase() === 'input')
  const props = input[Object.keys(input).find(k => k.startsWith('__reactProps'))]
  props.onChange({ target: { value } })
})

test('2907: stepKg uden tal giver stadig null (modellen er uændret)', () => {
  assert.equal(stepKg('', 0.1), null)
  assert.equal(stepKg('82,4', 0.1), 82.5)
})

test('2907: uden tidligere vægt er ±0,1 skjult og feltet har den nye pladsholder', gate, () => {
  const html = render(h(hostFor([], [])))
  assert.doesNotMatch(html, /0,1 kg mindre|0,1 kg mere|−0,1|\+0,1/)
  assert.match(html, /placeholder="Skriv din vægt, fx 82,4"/)
  assert.match(html, /Gem vægt/)
})

test('2907: efter et skrevet tal virker ±0,1 fra det tal, og Gem bruger det', gate, async () => {
  const writes = [], m = await mount(h(hostFor(writes, [])))
  try {
    assert.doesNotMatch(m.text(), /−0,1|\+0,1/)
    await skriv(m.host, '82,4')
    assert.match(m.text(), /−0,1/)
    assert.match(m.text(), /\+0,1/)
    await tap(m.host, '+0,1')
    await tap(m.host, 'Gem 82,5 kg')
    assert.deepEqual(writes, [['weight_logs', '82,5']])
  } finally { await m.done() }
})

test('2907: med tidligere vægt er alt som før (±0,1 fra start, forudfyldt)', gate, async () => {
  const writes = [], m = await mount(h(hostFor(writes, [{ athlete_id: A, logged_at: '2026-11-09', weight: 82.5 }])))
  try {
    assert.match(m.text(), /−0,1/)
    assert.match(m.text(), /\+0,1/)
    await tap(m.host, '+0,1')
    await tap(m.host, 'Gem 82,6 kg')
    assert.deepEqual(writes, [['weight_logs', '82,6']])
  } finally { await m.done() }
})
