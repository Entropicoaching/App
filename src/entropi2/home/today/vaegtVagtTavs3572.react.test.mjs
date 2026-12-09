import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements, click } from '../../onboarding/firstVisitDom.mjs'

// 3572: værtens vagt afviser en vejning, mens en anden allerede skrives. Feltet rydes ikke, og kortet tolkede det
// som en netfejl og lagde vægten i offlinekøen. Nu giver afvisningen én dansk besked og intet lægges lokalt.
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
const A = 'atlet-syntetisk-3572'
const today = '2026-12-09'

function memoryStorage(seed = {}) {
  const m = new Map(Object.entries(seed))
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

// Værten deler weightLogs med Kost; kost.save() svarer til en vellykket vægt fra Kost i dag.
function hostFor(net, writes, kost, startLogs = []) {
  return function Host() {
    const [weightInput, setWeightInput] = React.useState('')
    const [weightLogs, setWeightLogs] = React.useState(startLogs)
    kost.save = value => { setWeightLogs([{ id: 'r1', athlete_id: A, logged_at: today, weight: value }]) }
    return h(TodayCard, { athlete: { id: A }, today, weightInput, setWeightInput, weightLogs,
      readinessInput: {}, setReadinessInput: () => {}, readinessLog: null, saveReadiness: async () => {},
      logWeight: async () => {
        writes.push(weightInput)
        if (!net.up) return
        setWeightInput(''); setWeightLogs([{ id: 'r1', athlete_id: A, logged_at: today, weight: Number(weightInput.replace(',', '.')) }])
      } })
  }
}


function hostAfvist(writes) {
  return function Host() {
    const [weightInput, setWeightInput] = React.useState('')
    return h(TodayCard, { athlete: { id: A }, today, weightInput, setWeightInput, weightLogs: [],
      readinessInput: {}, setReadinessInput: () => {}, readinessLog: null, saveReadiness: async () => {},
      logWeight: async () => { writes.push(weightInput); return 'afvist' } })
  }
}
async function mount(node, storage = memoryStorage()) {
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
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)) })
const skriv = async (host, value) => act(async () => {
  const input = elements(host).find(n => n.tagName?.toLowerCase() === 'input')
  const props = input[Object.keys(input).find(k => k.startsWith('__reactProps'))]
  props.onChange({ target: { value } })
})


test('3572: afvist vejning giver en besked og lægges ikke i offlinekøen', gate, async () => {
  const writes = []
  const m = await mount(h(hostAfvist(writes)))
  try {
    await skriv(m.host, '82')
    await act(async () => { click(m.host, 'Gem 82 kg') })
    await flush()
    assert.deepEqual(writes, ['82'])
    assert.equal(readOfflineWeight(A), null)
    assert.doesNotMatch(m.text(), /ikke gemt endnu/)
    assert.match(m.text(), /Din vægt er allerede på vej/)
  } finally { await m.done() }
})

test('3572: en netfejl (feltet står) lægges stadig i offlinekøen (3172 uændret)', gate, async () => {
  const net = { up: false }, writes = [], kost = {}
  const m = await mount(h(hostFor(net, writes, kost)))
  try {
    await skriv(m.host, '82')
    await act(async () => { click(m.host, 'Gem 82 kg') })
    await flush()
    assert.deepEqual(readOfflineWeight(A), { day: today, value: '82' })
    assert.doesNotMatch(m.text(), /Din vægt er allerede på vej/)
  } finally { await m.done() }
})
