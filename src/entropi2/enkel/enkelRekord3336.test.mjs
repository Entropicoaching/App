// Ordre 3336 (Marc 7. dec.: atleter er stadig meget forvirrede over appen): Enkel visning viser "Ny rekord" i 3 dage som fuld Hjem.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createDocument, elements } from '../onboarding/firstVisitDom.mjs'
import { readHomeRecordHistory } from '../home/homeRecordRead.mjs'

const { createElement: h, act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { default: EnkelRekord } = await import('./EnkelRekord.mjs')

const ATLET = 'synthetic-enkel-rekord'
const uge = { id: 'synthetic-week', athlete_id: ATLET, block_name: 'Styrke', start_date: '2026-11-30',
  sessions: [{ id: 'synthetic-session', exercises: [{ id: 'synthetic-squat', name: 'Squat', sets: 1 }] }] }
const tidligere = { athlete_id: ATLET, exercise_id: 'synthetic-prior', set_number: 1, weight: 130, reps_completed: 3,
  logged_at: '2026-10-01T12:00:00Z', exercises: { name: 'Squat', sessions: { weeks: { block_name: 'Styrke' } } } }
const historie = { status: 'ready', complete: true, athleteId: ATLET, rows: [tidligere] }
const log = dag => ({ athlete_id: ATLET, exercise_id: 'synthetic-squat', set_number: 1, weight: 140, reps_completed: 3,
  skipped: false, logged_at: `${dag}T12:00:00Z` })
const basis = { enabled: true, athlete: { id: ATLET }, currentWeek: uge, allWeeks: [uge], storage: null,
  onLogSet() {}, setLogInputs() {}, readHomeRecordHistory: async () => historie }

async function vis(props) {
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const priorAct = Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT')
  const doc = createDocument(), host = doc.createElement('div')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: doc.defaultView })
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true })
  const root = createRoot(host)
  try {
    await act(async () => root.render(h(EnkelRekord, props)))
    return elements(host).filter(n => n.getAttribute('data-home-record') !== null).map(n => n.textContent)
  } finally {
    await act(async () => root.unmount())
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
    if (priorAct) Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', priorAct); else delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
}

test('3336: ny rekord i dag vises i Enkel visning', async () => {
  const kort = await vis({ ...basis, now: new Date('2026-12-02T12:00:00Z'), exerciseLogs: [log('2026-12-02')] })
  assert.equal(kort.length, 1); assert.match(kort[0], /Ny rekord: Squat 140 kg × 3/)
})

test('3336: rekord for 4 dage siden vises ikke (3 dages udløb)', async () => {
  assert.deepEqual(await vis({ ...basis, now: new Date('2026-12-06T12:00:00Z'), exerciseLogs: [log('2026-12-02')] }), [])
})

test('3336: ingen rekord giver intet kort', async () => {
  const svagere = { ...log('2026-12-02'), weight: 100 }
  assert.deepEqual(await vis({ ...basis, now: new Date('2026-12-02T12:00:00Z'), exerciseLogs: [svagere] }), [])
})

test('3336: coachens forhåndsvisning og læsefejl viser intet', async () => {
  const nu = { now: new Date('2026-12-02T12:00:00Z'), exerciseLogs: [log('2026-12-02')] }
  let laest = 0
  assert.deepEqual(await vis({ ...basis, ...nu, readOnly: true, readHomeRecordHistory: async () => { laest++; return historie } }), [])
  assert.equal(laest, 0)
  assert.deepEqual(await vis({ ...basis, ...nu, readHomeRecordHistory: async () => ({ status: 'error' }) }), [])
})

test('3336: en anden atlets log ignoreres; læsningen er kun egne logs og kun læsning', async () => {
  const kald = []
  const query = { select() { kald.push('select'); return query }, eq(k, v) { kald.push([k, v]); return query },
    order() { return query }, range: async () => ({ data: [tidligere, { ...tidligere, athlete_id: 'synthetic-anden' }], error: null }) }
  const klient = { from: tabel => { kald.push(tabel); return query } }
  assert.equal((await readHomeRecordHistory({ athleteId: ATLET, client: klient })).status, 'error')
  assert.deepEqual(kald.slice(0, 3), ['exercise_logs', 'select', ['athlete_id', ATLET]])
  assert.ok(!kald.some(k => ['insert', 'update', 'upsert', 'delete'].includes(k)))
  const andens = await vis({ ...basis, now: new Date('2026-12-02T12:00:00Z'), exerciseLogs: [{ ...log('2026-12-02'), athlete_id: 'synthetic-anden' }],
    readHomeRecordHistory: async () => ({ status: 'ready', complete: true, athleteId: 'synthetic-anden', rows: [] }) })
  assert.deepEqual(andens, [])
})

test('3336: HomeSession monterer rekorden kun i Enkel; fuld Hjem og EnkelUge er uændret', () => {
  const hs = readFileSync(new URL('../home/HomeSession.mjs', import.meta.url), 'utf8')
  assert.match(hs, /enkel && h\(EnkelRekord,/)
  assert.doesNotMatch(readFileSync(new URL('./EnkelUge.mjs', import.meta.url), 'utf8'), /Rekord|readHomeRecordHistory/)
})
