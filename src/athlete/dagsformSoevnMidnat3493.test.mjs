import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3493 (3460 F7 og F8): søvn 0 timer tæller i readiness_score, og gem og fortryd skriver i den dag,
// atleten ser. En Hjem åben over midnat skriver ikke i den nye dag; den nye dag hentes og vises først.
// Kun syntetiske id'er og tal.
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier) || specifier.endsWith('/progressionState.js')) {
    return { url: new URL('../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
  }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavLaesninger } = await import('./laesninger.js')

const ATLET = { id: '34933493-3493-4349-8349-349334933493' }

// Falsk PostgREST-kæde for readiness_logs: select svarer med serverens rækker, skrivninger og sletninger registreres.
function skriver() {
  const writes = []
  return { writes, from(table) {
    const call = { table, method: 'GET', filters: [] }
    const chain = {
      select() { return chain },
      insert(row) { call.method = 'POST'; call.row = { ...row }; return chain },
      update(patch) { call.method = 'PATCH'; call.patch = { ...patch }; return chain },
      delete() { call.method = 'DELETE'; return chain },
      eq(column, value) { call.filters.push([column, value]); return chain },
      limit() { return chain },
      then(resolve, reject) {
        if (call.method === 'GET') return Promise.resolve({ data: [], error: null }).then(resolve, reject)
        writes.push(call)
        return Promise.resolve({ data: null, error: null, count: 1 }).then(resolve, reject)
      },
    }
    return chain
  } }
}

function byg(db, readinessInput) {
  const s = { log: [], fejl: [] }
  const { saveReadiness } = lavLaesninger({ athlete: ATLET, readinessInput, guardWrite: () => db,
    onReadError: () => () => {}, setSavingReadiness: () => {}, setReadinessError: v => s.fejl.push(v), setReadinessLog: v => s.log.push(v),
    setLastReadiness: () => {}, setReadinessHistory: () => {} })
  return { saveReadiness, ...s }
}

const dato = row => row.row?.logged_date ?? row.filters.find(([c]) => c === 'logged_date')?.[1]

test('F7: søvn 0 timer tæller som kort søvn i scoren, ikke som manglende', async () => {
  const nul = skriver(), tom = skriver()
  await byg(nul, { kort: true, sleep: '0', energy: '4' }).saveReadiness()
  await byg(tom, { kort: true, sleep: '', energy: '4' }).saveReadiness()
  assert.equal(nul.writes[0].row.sleep_hours, 0)
  // Energi 4 = 75; søvn under 5 timer = 30; samme vægt 0,25 hver: (30 + 75) / 2 = 52,5 -> 53.
  assert.equal(nul.writes[0].row.readiness_score, 53)
  assert.equal(tom.writes[0].row.readiness_score, 75)
})

test('F8: Hjem åben over midnat, gem med den dag atleten ser: intet skrives i den nye dag', async t => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-09T22:59:30Z') }) // 23:59:30 dansk tid
  t.after(() => mock.timers.reset())
  const db = skriver()
  const r = byg(db, { kort: true, sleep: '7', energy: '4' })
  mock.timers.tick(60_000) // 00:00:30 den 10. dec.
  await r.saveReadiness('2026-12-09')
  assert.equal(db.writes.length, 0, 'ingen række i 10. dec., som atleten ikke har set')
  assert.match(r.fejl.at(-1) ?? '', /Dagen er skiftet/)
  assert.ok(r.log.includes(null), 'gårsdagens række vises ikke længere som dagens')
})

test('F8: gemt 23:59, fortryd 00:00 fjerner den gemte række, ikke den nye dags', async t => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-09T22:59:30Z') })
  t.after(() => mock.timers.reset())
  const db = skriver()
  const r = byg(db, { kort: true, sleep: '7', energy: '4' })
  await r.saveReadiness('2026-12-09')
  assert.equal(dato(db.writes[0]), '2026-12-09')
  mock.timers.tick(60_000)
  assert.equal(await r.saveReadiness.undo(), true)
  assert.equal(db.writes[1].method, 'DELETE')
  assert.equal(dato(db.writes[1]), '2026-12-09')
})

test('uden dag fra visningen gemmer og fortryder dagsformen i dag som før', async () => {
  const db = skriver()
  const r = byg(db, { kort: true, sleep: '7', energy: '4' })
  await r.saveReadiness({ type: 'click' }) // gammel onClick sender en hændelse
  assert.equal(db.writes.length, 1)
  assert.equal(await r.saveReadiness.undo(), true)
  assert.equal(dato(db.writes[1]), dato(db.writes[0]))
})
