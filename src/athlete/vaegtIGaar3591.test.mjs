// Ordre 3591: en vejning fra i går, der lå i TodayCards offlinekø, skal sendes med sin egen dato.
// Værten tager kun en dag ved genafsendelse, aldrig en fremtidig dag, og retter aldrig en række, der findes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { contactModules } from './contactHarness.mjs'
import { setBackend, setWriteGuard } from './contactFakes.mjs'

// I dag er 2026-10-27 i harnessen (contactFakes.today).
const I_GAAR = '2026-10-26'

function syntheticBackend({ serverRows = [] } = {}) {
  const writes = [], reads = []
  return { writes, reads, from(table) {
    const call = { table, method: 'GET', filters: [] }
    const chain = {
      insert(row) { call.method = 'POST'; call.row = row; return chain },
      update(patch) { call.method = 'PATCH'; call.patch = patch; return chain },
      select() { return chain },
      eq(column, value) { call.filters.push([column, value]); return chain },
      order() { return chain },
      limit() { return chain },
      then(resolve) {
        if (call.method !== 'GET') { writes.push(call); return resolve({ data: [{ id: 'x' }], error: null }) }
        reads.push(call)
        return resolve({ data: serverRows.filter(r => call.filters.every(([c, v]) => r[c] === v)), error: null })
      },
    }
    return chain
  } }
}

async function byg({ serverRows } = {}) {
  const backend = syntheticBackend({ serverRows })
  setBackend(backend, async fn => { await fn(); return { data: [], ok: true } })
  setWriteGuard(async run => { const { error } = await run(); return !error })
  const inputs = []
  const { lavBeskederOgVaegt } = await contactModules()
  const { logWeight } = lavBeskederOgVaegt({ athlete: { id: 'syn-atlet' }, weightInput: '82.5', weightLogs: [],
    setSavingWeight() {}, setWeightInput: v => inputs.push(v), setWeightLogs() {}, setWeightStatus() {},
    weightReadRef: { current: 0 }, onReadError: () => () => {}, showFlash() {}, sharedVideoAnalyses: [], setSharedVideoAnalyses() {} })
  return { logWeight, backend, inputs }
}
const ryd = () => { setBackend(null); setWriteGuard(null) }

test('ordre 3591: genafsendelse af gårsdagens vejning indsættes med gårsdagens dato', async () => {
  const { logWeight, backend, inputs } = await byg()
  try {
    await logWeight({ genafsendelse: true, dag: I_GAAR })
    assert.deepEqual(backend.writes.map(w => [w.method, w.row?.logged_at]), [['POST', I_GAAR]])
    assert.ok(backend.reads.some(r => r.filters.some(([c, v]) => c === 'logged_at' && v === I_GAAR)), 'gårsdagens række slås op')
    assert.deepEqual(inputs, [''], 'feltet ryddes ved succes, så kortet glemmer kopien')
  } finally { ryd() }
})

test('ordre 3591: gårsdagens række findes allerede: ingen skrivning, ingen dublet', async () => {
  const { logWeight, backend, inputs } = await byg({ serverRows: [{ id: 'gaar', athlete_id: 'syn-atlet', logged_at: I_GAAR }] })
  try {
    await logWeight({ genafsendelse: true, dag: I_GAAR })
    assert.deepEqual(backend.writes, [])
    assert.deepEqual(inputs, [''])
  } finally { ryd() }
})

test('ordre 3591: en fremtidig eller ugyldig dag skrives aldrig', async () => {
  for (const dag of ['2026-10-28', 'i går']) {
    const { logWeight, backend } = await byg()
    try {
      await logWeight({ genafsendelse: true, dag })
      assert.deepEqual(backend.writes, [], dag)
    } finally { ryd() }
  }
})

test('ordre 3591: almindelig gem ignorerer en dag og gemmer på i dag', async () => {
  const { logWeight, backend } = await byg()
  try {
    await logWeight({ dag: I_GAAR })
    assert.deepEqual(backend.writes.map(w => [w.method, w.row?.logged_at]), [['POST', '2026-10-27']])
  } finally { ryd() }
})
