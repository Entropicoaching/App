import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements, click } from '../../onboarding/firstVisitDom.mjs'

// 3619 (3591 TJEK): køen havde én plads pr. atlet. Fejlede dagens gem, mens gårsdagens vægt ventede offline,
// overskrev dagens den; og en vellykket gem i dag slettede hele køen. Nu nøgles køen på atlet og dato.
let React, act, createRoot, TodayCard, missing = false
try {
  React = await import('react'); ({ act } = React)
  ;({ createRoot } = await import('react-dom/client'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/Cannot find package '(react|react-dom)'/.test(error.message)) throw error
  missing = true
}
if (!missing) ({ default: TodayCard } = await import('./TodayCard.mjs'))
const gate = { skip: missing ? 'Kræver ægte React.' : false }
const h = (...a) => React.createElement(...a)
const A = 'atlet-syntetisk-3619'
const today = '2026-12-09'
const iGaar = '2026-12-08'
const key = `entropi_offline_weight:${A}`

function memoryStorage(seed = {}) {
  const m = new Map(Object.entries(seed))
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}
// Læser lageret uanset format (gammelt: ét objekt; nyt: en liste), så prøven tester adfærd, ikke format.
const ventende = storage => {
  const v = JSON.parse(storage.getItem(key) ?? 'null')
  return (v == null ? [] : Array.isArray(v) ? v : [v]).map(r => r.day).sort()
}

// Værten efterligner logWeight: uden net bevares feltet; en genafsendelse skriver intet, hvis dagen har en række (3573).
function hostFor(net, writes, felt) {
  return function Host() {
    const [weightInput, setWeightInput] = React.useState('')
    const [weightLogs, setWeightLogs] = React.useState([])
    const rows = React.useRef([])
    felt.current = weightInput
    return h(TodayCard, { athlete: { id: A }, today, weightInput, setWeightInput, weightLogs,
      readinessInput: {}, setReadinessInput: () => {}, readinessLog: null, saveReadiness: async () => {},
      logWeight: async valg => {
        if (!net.up) return
        const dag = valg?.genafsendelse && valg?.dag ? valg.dag : today
        if (!(valg?.genafsendelse && rows.current.some(r => r.logged_at === dag))) {
          writes.push([dag, weightInput])
          rows.current = [...rows.current, { id: 'r-' + dag + rows.current.length, athlete_id: A, logged_at: dag, weight: Number(weightInput.replace(',', '.')) }]
          setWeightLogs(rows.current)
        }
        setWeightInput('')
      } })
  }
}

async function mount(node, storage) {
  const doc = createDocument(), host = doc.createElement('div')
  const win = doc.defaultView
  const listeners = {}
  win.addEventListener = (type, fn) => { (listeners[type] ??= new Set()).add(fn) }
  win.removeEventListener = (type, fn) => { listeners[type]?.delete(fn) }
  const prior = ['window', 'localStorage'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)])
  Object.defineProperty(globalThis, 'window', { configurable: true, value: win })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(host)
  await act(async () => root.render(node))
  return { host, text: () => host.textContent,
    async online() { await act(async () => { for (const fn of listeners.online ?? []) fn(); await new Promise(r => setTimeout(r, 0)) }) },
    async done() {
      await act(async () => root.unmount())
      for (const [k, d] of prior) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k] }
    } }
}
const flush = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise(r => setTimeout(r, 0)) })
const skriv = async (host, value) => act(async () => {
  const input = elements(host).find(n => n.tagName?.toLowerCase() === 'input')
  const props = input[Object.keys(input).find(k => k.startsWith('__reactProps'))]
  props.onChange({ target: { value } })
})
const gemtIGaar = () => memoryStorage({ [key]: JSON.stringify({ day: iGaar, value: '82' }) })

test('3619: dagens fejlede gem overskriver ikke gårsdagens ventende vægt; begge sendes med egen dato', gate, async () => {
  const net = { up: false }, writes = [], felt = {}, storage = gemtIGaar()
  const m = await mount(h(hostFor(net, writes, felt)), storage)
  try {
    await flush()
    await skriv(m.host, '81,4')
    await act(async () => { click(m.host, 'Gem 81,4 kg') })
    await flush()
    assert.deepEqual(ventende(storage), [iGaar, today], 'begge dage venter i køen')
    net.up = true
    await m.online()
    await flush(); await flush()
    assert.deepEqual([...writes].sort(), [[iGaar, '82'], [today, '81,4']], 'hver vejning på sin egen dato, én gang')
    assert.deepEqual(ventende(storage), [], 'køen er tom efter succes')
    assert.doesNotMatch(m.text(), /ikke gemt endnu/)
    await m.online(); await flush()
    assert.equal(writes.length, 2, 'ingen dublet ved næste net-signal')
  } finally { await m.done() }
})

test('3619: en vellykket gem i dag sletter ikke gårsdagens ventende vægt', gate, async () => {
  const net = { up: false }, writes = [], felt = {}, storage = gemtIGaar()
  const m = await mount(h(hostFor(net, writes, felt)), storage)
  try {
    await flush()
    net.up = true
    await skriv(m.host, '81,4')
    await act(async () => { click(m.host, 'Gem 81,4 kg') })
    await flush()
    assert.deepEqual(writes, [[today, '81,4']])
    assert.deepEqual(ventende(storage), [iGaar], 'gårsdagens vægt venter stadig')
    await m.online()
    await flush()
    assert.deepEqual(writes, [[today, '81,4'], [iGaar, '82']])
    assert.deepEqual(ventende(storage), [])
  } finally { await m.done() }
})

test('3619: gammelt kø-format (ét objekt) læses stadig og sendes med sin dato', gate, async () => {
  const net = { up: true }, writes = [], felt = {}, storage = gemtIGaar()
  const m = await mount(h(hostFor(net, writes, felt)), storage)
  try {
    await flush()
    assert.deepEqual(writes, [[iGaar, '82']])
    assert.deepEqual(ventende(storage), [])
  } finally { await m.done() }
})
