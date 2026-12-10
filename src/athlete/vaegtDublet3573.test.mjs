// Ordre 3573: et fejlet opslag af dagens vægtrække gav null og dermed en insert ved siden af rækken (to
// vejninger samme dag). En genafsendelse fra TodayCard må heller ikke rette en række, der allerede findes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { contactModules } from './contactHarness.mjs'
import { setBackend, setWriteGuard } from './contactFakes.mjs'

// Syntetisk PostgREST-kæde: opslaget på weight_logs kan svare med fejl eller kaste; skrivninger registreres.
function syntheticBackend({ serverRows = [], opslag = 'ok' } = {}) {
  const writes = []
  return { writes, from(table) {
    const call = { table, method: 'GET', filters: [] }
    const chain = {
      insert(row) { call.method = 'POST'; call.row = row; return chain },
      update(patch) { call.method = 'PATCH'; call.patch = patch; return chain },
      select() { return chain },
      eq(column, value) { call.filters.push([column, value]); return chain },
      order() { return chain },
      limit() { return chain },
      then(resolve, reject) {
        if (call.method !== 'GET') { writes.push(call); return resolve({ data: [{ id: 'x' }], error: null }) }
        if (opslag === 'fejl') return resolve({ data: null, error: { message: 'syntetisk netfejl' } })
        if (opslag === 'kast') return reject(new Error('syntetisk afbrudt forbindelse'))
        return resolve({ data: serverRows.filter(r => call.filters.every(([c, v]) => r[c] === v)), error: null })
      },
    }
    return chain
  } }
}

async function byg({ serverRows, opslag }) {
  const backend = syntheticBackend({ serverRows, opslag })
  setBackend(backend, async fn => { await fn(); return { data: [], ok: true } })
  setWriteGuard(async run => { const { error } = await run(); return !error })
  const saving = [], inputs = [], flash = []
  const { lavBeskederOgVaegt } = await contactModules()
  const { logWeight } = lavBeskederOgVaegt({ athlete: { id: 'syn-atlet' }, weightInput: '82.5', weightLogs: [],
    setSavingWeight: v => saving.push(v), setWeightInput: v => inputs.push(v), setWeightLogs() {}, setWeightStatus() {},
    weightReadRef: { current: 0 }, onReadError: () => () => {}, showFlash: (...x) => flash.push(x), sharedVideoAnalyses: [], setSharedVideoAnalyses() {} })
  return { logWeight, backend, saving, inputs, flash }
}

for (const opslag of ['fejl', 'kast']) {
  test(`ordre 3573: opslaget af dagens række ${opslag === 'fejl' ? 'svarer med fejl' : 'kaster'}: ingen insert, feltet bevares, én besked`, async () => {
    const { logWeight, backend, saving, inputs, flash } = await byg({ serverRows: [], opslag })
    try {
      await logWeight()
      assert.deepEqual(backend.writes, [], 'ingen skrivning, når det ikke vides, om dagen har en række')
      assert.deepEqual(inputs, [], 'vejningen venter i feltet (TodayCard gemmer den lokalt)')
      assert.equal(flash.length, 1)
      assert.equal(flash[0][1], 'error')
      assert.deepEqual(saving, [true, false], 'vagten frigives')
    } finally { setBackend(null); setWriteGuard(null) }
  })
}

test('ordre 3573: genafsendelse ved koldstart, dagens række findes på serveren: ingen skrivning, feltet ryddes', async () => {
  const { logWeight, backend, inputs } = await byg({ serverRows: [{ id: 'nyere', athlete_id: 'syn-atlet', logged_at: '2026-10-27' }] })
  try {
    await logWeight({ genafsendelse: true })
    assert.deepEqual(backend.writes, [], 'den nyere række rettes ikke til den gamle lokale værdi')
    assert.deepEqual(inputs, [''], 'feltet ryddes, så TodayCard glemmer den lokale kopi')
  } finally { setBackend(null); setWriteGuard(null) }
})

test('ordre 3573: genafsendelse uden række i dag gemmer som før (én insert)', async () => {
  const { logWeight, backend } = await byg({ serverRows: [] })
  try {
    await logWeight({ genafsendelse: true })
    assert.deepEqual(backend.writes.map(w => w.method), ['POST'])
  } finally { setBackend(null); setWriteGuard(null) }
})

test('ordre 3573: almindelig gem med dagens række på serveren retter den som før', async () => {
  const { logWeight, backend } = await byg({ serverRows: [{ id: 'i-dag', athlete_id: 'syn-atlet', logged_at: '2026-10-27' }] })
  try {
    await logWeight()
    assert.deepEqual(backend.writes.map(w => [w.method, w.filters]), [['PATCH', [['id', 'i-dag']]]])
  } finally { setBackend(null); setWriteGuard(null) }
})
