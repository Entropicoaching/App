import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument } from '../../onboarding/firstVisitDom.mjs'

// 3573: ved koldstart kunne genafsendelsen af en lokal vægt (3172) køre, før weightLogs var hentet. Kortets eget
// tjek (3546) så en tom liste, og værtens logWeight rettede dagens nyere række til den gamle værdi. Nu sender kortet
// { genafsendelse: true }, og værten slår dagens række op og skriver intet, når den findes.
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
const A = 'atlet-syntetisk-3573'
const today = '2026-12-09'

function memoryStorage(seed = {}) {
  const m = new Map(Object.entries(seed))
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

// Værten efterligner logWeight: weightLogs er tom (ikke hentet), serveren har måske dagens række.
// opslag 'fejl' svarer til et fejlet opslag: intet skrives, feltet bevares.
function hostFor({ serverRow, opslag = 'ok' }, writes, calls) {
  return function Host() {
    const [weightInput, setWeightInput] = React.useState('')
    const [weightLogs, setWeightLogs] = React.useState([])
    return h(TodayCard, { athlete: { id: A }, today, weightInput, setWeightInput, weightLogs,
      readinessInput: {}, setReadinessInput: () => {}, readinessLog: null, saveReadiness: async () => {},
      logWeight: async valg => {
        calls.push(valg ?? null)
        if (opslag === 'fejl') return
        if (serverRow && valg?.genafsendelse === true) { setWeightInput(''); setWeightLogs([serverRow]); return }
        writes.push(weightInput)
        setWeightInput(''); setWeightLogs([{ id: 'r1', athlete_id: A, logged_at: today, weight: Number(weightInput.replace(',', '.')) }])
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
const gemt = () => memoryStorage({ [`entropi_offline_weight:${A}`]: JSON.stringify({ day: today, value: '82' }) })

test('3573: koldstart med lokal vægt, dagens nyere række er ikke hentet endnu; genafsendelsen retter den ikke', gate, async () => {
  const writes = [], calls = []
  const serverRow = { id: 'nyere', athlete_id: A, logged_at: today, weight: 81.5 }
  const m = await mount(h(hostFor({ serverRow }, writes, calls)), gemt())
  try {
    await flush()
    assert.deepEqual(calls, [{ genafsendelse: true }], 'kortet beder værten om en genafsendelse')
    assert.deepEqual(writes, [], 'den nyere række overskrives ikke')
    assert.equal(readOfflineWeight(A), null, 'den forældede lokale kopi glemmes')
    assert.doesNotMatch(m.text(), /ikke gemt endnu/)
  } finally { await m.done() }
})

test('3573: opslaget fejler ved genafsendelse; vægten venter lokalt med én besked', gate, async () => {
  const writes = [], calls = []
  const m = await mount(h(hostFor({ opslag: 'fejl' }, writes, calls)), gemt())
  try {
    await flush()
    assert.deepEqual(writes, [])
    assert.deepEqual(readOfflineWeight(A), { day: today, value: '82' }, 'vægten venter')
    assert.equal((m.text().match(/ikke gemt endnu/g) ?? []).length, 1, 'én besked')
  } finally { await m.done() }
})
