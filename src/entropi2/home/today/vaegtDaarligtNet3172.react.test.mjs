import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements, click } from '../../onboarding/firstVisitDom.mjs'

// 3172: en vægt, der ikke nåede frem på dårligt net, gik tabt uden besked på Hjem. Nu står den lokalt med en tydelig
// besked og sendes igen, når nettet kommer tilbage; efter succes forsvinder både besked og lokal kopi.
let React, act, createRoot, TodayCard, readOfflineWeight, missing = false
try {
  React = await import('react'); ({ act } = React)
  ;({ createRoot } = await import('react-dom/client'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/Cannot find package '(react|react-dom)'/.test(error.message)) throw error
  missing = true
}
if (!missing) ({ default: TodayCard, readOfflineWeight } = await import('./TodayCard.mjs'))
const gate = { skip: missing ? 'Kræver ægte React.' : false }
const h = (...a) => React.createElement(...a)
const A = 'atlet-syntetisk-3172'
const today = '2026-12-07'

function memoryStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

function hostFor(net, writes) {
  return function Host() {
    const [weightInput, setWeightInput] = React.useState('')
    const [weightLogs, setWeightLogs] = React.useState([])
    return h(TodayCard, { athlete: { id: A }, today, weightInput, setWeightInput, weightLogs,
      readinessInput: {}, setReadinessInput: () => {}, readinessLog: null, saveReadiness: async () => {},
      logWeight: async () => {
        writes.push(weightInput)
        if (!net.up) return // som værtens logWeight: feltet bevares ved fejl
        setWeightInput(''); setWeightLogs([{ athlete_id: A, logged_at: today, weight: Number(weightInput.replace(',', '.')) }])
      } })
  }
}

async function mount(node) {
  const doc = createDocument(), host = doc.createElement('div')
  const win = doc.defaultView
  const listeners = {}
  win.addEventListener = (type, fn) => { (listeners[type] ??= new Set()).add(fn) }
  win.removeEventListener = (type, fn) => { listeners[type]?.delete(fn) }
  const prior = ['window', 'localStorage'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)])
  Object.defineProperty(globalThis, 'window', { configurable: true, value: win })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage() })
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
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)) })
const skriv = async (host, value) => act(async () => {
  const input = elements(host).find(n => n.tagName?.toLowerCase() === 'input')
  const props = input[Object.keys(input).find(k => k.startsWith('__reactProps'))]
  props.onChange({ target: { value } })
})

test('3172: vægt uden net står lokalt med besked og sendes én gang, når nettet kommer tilbage', gate, async () => {
  const net = { up: false }, writes = []
  const m = await mount(h(hostFor(net, writes)))
  try {
    await skriv(m.host, '81,4')
    await act(async () => { click(m.host, 'Gem 81,4 kg') })
    await flush()
    assert.deepEqual(writes, ['81,4'])
    assert.match(m.text(), /81,4 kg er ikke gemt endnu\. Vægten ligger på telefonen og sendes, når du har net\./)
    assert.deepEqual(readOfflineWeight(A), { day: today, value: '81,4' })
    net.up = true
    await m.online()
    await flush()
    assert.deepEqual(writes, ['81,4', '81,4'])
    assert.doesNotMatch(m.text(), /ikke gemt endnu/)
    assert.equal(readOfflineWeight(A), null)
  } finally { await m.done() }
})

test('3172: Prøv igen uden net sender igen, men kører ikke i ring', gate, async () => {
  const net = { up: false }, writes = []
  const m = await mount(h(hostFor(net, writes)))
  try {
    await skriv(m.host, '80')
    await act(async () => { click(m.host, 'Gem 80 kg') })
    await flush()
    await act(async () => { click(m.host, 'Prøv igen') })
    await flush(); await flush()
    assert.equal(writes.length, 2)
    assert.match(m.text(), /80 kg er ikke gemt endnu/)
  } finally { await m.done() }
})
