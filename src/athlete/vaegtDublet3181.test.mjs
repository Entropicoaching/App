// Ordre 3181: logWeight må ikke give to vægtrækker samme dag, hverken ved Enter plus tryk før
// gen-rendering eller når den hentede liste er forældet (hentning i gang eller fejlet).
import test from 'node:test'
import assert from 'node:assert/strict'
import { contactModules } from './contactHarness.mjs'
import { setBackend, setWriteGuard } from './contactFakes.mjs'

// Syntetisk PostgREST-kæde: registrerer inserts og updates; select på weight_logs svarer med serverens rækker.
function syntheticBackend({ serverRows = [], delayMs = 0, tomUpdate = false } = {}) {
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
      then(resolve) {
        const answer = () => {
          if (call.method !== 'GET') { writes.push(call); return resolve({ data: tomUpdate && call.method === 'PATCH' ? [] : null, error: null }) }
          const rows = serverRows.filter(r => call.filters.every(([c, v]) => r[c] === v))
          return resolve({ data: rows, error: null })
        }
        return delayMs ? new Promise(r => setTimeout(() => r(answer()), delayMs)) : answer()
      },
    }
    return chain
  } }
}

async function byg({ serverRows, weightLogs = [], delayMs = 0, tomUpdate = false }) {
  const backend = syntheticBackend({ serverRows, delayMs, tomUpdate })
  setBackend(backend, async fn => { await fn(); return { data: [], ok: true } })
  setWriteGuard(async run => { const { error } = await run(); return !error })
  const saving = [], inputs = [], flash = []
  const { lavBeskederOgVaegt } = await contactModules()
  // contactFakes' parseInputNumber er Number, så tallet skrives med punktum her.
  const { logWeight } = lavBeskederOgVaegt({ athlete: { id: 'syn-atlet' }, weightInput: '82.5', weightLogs,
    setSavingWeight: v => saving.push(v), setWeightInput: v => inputs.push(v), setWeightLogs() {}, setWeightStatus() {},
    weightReadRef: { current: 0 }, onReadError: () => () => {}, showFlash: (...x) => flash.push(x), sharedVideoAnalyses: [], setSharedVideoAnalyses() {} })
  return { logWeight, backend, saving, inputs, flash }
}

test('ordre 3181: Enter og tryk før gen-rendering giver én insert, ikke to', async () => {
  const { logWeight, backend, saving } = await byg({ serverRows: [], delayMs: 5 })
  try {
    await Promise.all([logWeight(), logWeight(), logWeight()])
    const inserts = backend.writes.filter(w => w.method === 'POST')
    assert.equal(inserts.length, 1)
    assert.deepEqual(inserts[0].row, { athlete_id: 'syn-atlet', weight: 82.5, logged_at: '2026-10-27' })
    assert.deepEqual(saving, [true, false], 'vagten frigives, så næste vejning kan gemmes')
  } finally { setBackend(null); setWriteGuard(null) }
})

test('ordre 3181: dagens række findes på serveren men ikke i den hentede liste: update, ikke insert', async () => {
  const { logWeight, backend, inputs } = await byg({ serverRows: [{ id: 'raekke-i-dag', athlete_id: 'syn-atlet', logged_at: '2026-10-27' }] })
  try {
    await logWeight()
    assert.deepEqual(backend.writes.map(w => w.method), ['PATCH'])
    assert.deepEqual(backend.writes[0].patch, { weight: 82.5 })
    assert.deepEqual(backend.writes[0].filters, [['id', 'raekke-i-dag']])
    assert.deepEqual(inputs, [''], 'feltet ryddes efter gemt vægt')
  } finally { setBackend(null); setWriteGuard(null) }
})

test('ordre 3181: den hentede liste har dagens række: update uden opslag, som før', async () => {
  const { logWeight, backend } = await byg({ serverRows: [], weightLogs: [{ id: 'kendt', logged_at: '2026-10-27', weight: 81 }] })
  try {
    await logWeight()
    assert.deepEqual(backend.writes.map(w => [w.method, w.filters]), [['PATCH', [['id', 'kendt']]]])
  } finally { setBackend(null); setWriteGuard(null) }
})

test('ordre 3181: en fejlet skrivning frigiver vagten og bevarer feltet', async () => {
  const { logWeight, backend, saving, inputs } = await byg({ serverRows: [] })
  setWriteGuard(async () => false)
  try {
    await logWeight()
    assert.deepEqual(inputs, [], 'input bevares, så atleten ikke skal taste igen')
    assert.deepEqual(saving, [true, false])
    setWriteGuard(async run => { const { error } = await run(); return !error })
    await logWeight()
    assert.equal(backend.writes.filter(w => w.method === 'POST').length, 1, 'andet forsøg kan gemme')
  } finally { setBackend(null); setWriteGuard(null) }
})

test('ordre 3183 (F17): update, der rører 0 rækker (RLS eller slettet række), melder "ikke gemt" og bevarer feltet', async () => {
  const { logWeight, backend, inputs } = await byg({ serverRows: [], weightLogs: [{ id: 'vaek', logged_at: '2026-10-27', weight: 81 }], tomUpdate: true })
  const fejl = []
  setWriteGuard(async run => { const { error } = await run(); if (error) fejl.push(error); return !error })
  try {
    await logWeight()
    assert.deepEqual(backend.writes.map(w => w.method), ['PATCH'])
    assert.deepEqual(inputs, [], 'input bevares')
    assert.equal(fejl.length, 1, 'tomt svar er en fejl for skrivevagten')
    assert.match(String(fejl[0]?.message), /ingen vægtrække/)
  } finally { setBackend(null); setWriteGuard(null) }
})
