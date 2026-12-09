import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument } from '../../onboarding/firstVisitDom.mjs'

// 3591 (3563 fund 7): en offline-vægt fra i går blev slettet stille ved åbning efter midnat uden sendeforsøg.
// Nu sendes den med sin egen dato ({ genafsendelse: true, dag }); fejler det, venter den i køen med sin dato.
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
const A = 'atlet-syntetisk-3591'
const today = '2026-12-09'
const iGaar = '2026-12-08'

function memoryStorage(seed = {}) {
  const m = new Map(Object.entries(seed))
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

// Værten efterligner logWeight: 'fejl' bevarer feltet; ellers gemmes vægten på den dag, kortet beder om.
function hostFor({ svar = 'ok', logs = [] }, writes, calls, felt) {
  return function Host() {
    const [weightInput, setWeightInput] = React.useState('')
    const [weightLogs, setWeightLogs] = React.useState(logs)
    felt.current = weightInput
    return h(TodayCard, { athlete: { id: A }, today, weightInput, setWeightInput, weightLogs,
      readinessInput: {}, setReadinessInput: () => {}, readinessLog: null, saveReadiness: async () => {},
      logWeight: async valg => {
        calls.push(valg ?? null)
        if (svar === 'fejl') return
        const dag = valg?.genafsendelse && valg?.dag ? valg.dag : today
        writes.push([dag, weightInput])
        setWeightInput(''); setWeightLogs(rows => [...rows, { id: 'r-' + dag, athlete_id: A, logged_at: dag, weight: Number(weightInput.replace(',', '.')) }])
      } })
  }
}

async function mount(node, storage) {
  const doc = createDocument(), host = doc.createElement('div')
  const win = doc.defaultView
  win.addEventListener = () => {}; win.removeEventListener = () => {}
  const prior = ['window', 'localStorage'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)])
  Object.defineProperty(globalThis, 'window', { configurable: true, value: win })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(host)
  await act(async () => root.render(node))
  return { host, text: () => host.textContent,
    async done() {
      await act(async () => root.unmount())
      for (const [k, d] of prior) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k] }
    } }
}
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)) })
const gemt = day => memoryStorage({ [`entropi_offline_weight:${A}`]: JSON.stringify({ day, value: '82' }) })

test('3591: vægt fra i går sendes med gårsdagens dato ved åbning efter midnat', gate, async () => {
  const writes = [], calls = [], felt = {}
  const m = await mount(h(hostFor({}, writes, calls, felt)), gemt(iGaar))
  try {
    await flush()
    assert.deepEqual(calls, [{ genafsendelse: true, dag: iGaar }], 'kortet beder værten om at sende på gårsdagens dato')
    assert.deepEqual(writes, [[iGaar, '82']], 'én vejning, på i går, ikke i dag')
    assert.equal(readOfflineWeight(A), null, 'først efter succes glemmes kopien')
    assert.doesNotMatch(m.text(), /ikke gemt endnu/)
  } finally { await m.done() }
})

test('3591: sendingen fejler; vægten fra i går venter i køen med sin dato, og dagens felt er tomt', gate, async () => {
  const writes = [], calls = [], felt = {}
  const m = await mount(h(hostFor({ svar: 'fejl' }, writes, calls, felt)), gemt(iGaar))
  try {
    await flush()
    assert.equal(calls.length, 1, 'ét sendeforsøg, ikke i ring')
    assert.deepEqual(readOfflineWeight(A), { day: iGaar, value: '82' }, 'vægten venter med gårsdagens dato')
    assert.equal(felt.current, '', 'gårsdagens tal står ikke i dagens felt')
    assert.equal((m.text().match(/ikke gemt endnu/g) ?? []).length, 1, 'én besked')
    assert.match(m.text(), /8\. dec\./, 'beskeden siger hvilken dag')
  } finally { await m.done() }
})

test('3591: gårsdagens vægt findes allerede i den hentede liste; intet sendes, kopien glemmes', gate, async () => {
  const writes = [], calls = [], felt = {}
  const logs = [{ id: 'g', athlete_id: A, logged_at: iGaar, weight: 81.9 }]
  const m = await mount(h(hostFor({ logs }, writes, calls, felt)), gemt(iGaar))
  try {
    await flush()
    assert.deepEqual(calls, [])
    assert.equal(readOfflineWeight(A), null)
  } finally { await m.done() }
})

test('3591: en vægt ældre end en uge droppes som før', gate, async () => {
  const writes = [], calls = [], felt = {}
  const m = await mount(h(hostFor({}, writes, calls, felt)), gemt('2026-11-30'))
  try {
    await flush()
    assert.deepEqual(calls, [])
    assert.equal(readOfflineWeight(A), null)
  } finally { await m.done() }
})
