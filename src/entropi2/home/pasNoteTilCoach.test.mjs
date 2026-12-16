// Ordre 4252: atletens note til coachen efter et pas sendes som én besked i sporet besked.
import test from 'node:test'
import assert from 'node:assert/strict'
import { sendPasNoteTilCoach, pasNoteTekst } from './pasNoteTilCoach.mjs'

const lager = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const klient = (svar = {}) => {
  const rows = []
  return { rows, from: tabel => ({ insert: async row => { if (svar.kast) throw Error('net'); rows.push({ tabel, ...row }); return svar.error ? { error: svar.error } : { error: null } } }) }
}
const basis = { athleteId: 'a1', sessionId: 's1', title: 'Dag 1 · Squat', rating: 4, note: '  Knæet drillede  ' }

test('noten sendes som atletens besked med passets navn og tal', async () => {
  const c = klient(), storage = lager()
  assert.equal(await sendPasNoteTilCoach({ ...basis, client: c, storage }), true)
  assert.equal(c.rows.length, 1)
  const [r] = c.rows
  assert.equal(r.tabel, 'messages'); assert.equal(r.athlete_id, 'a1'); assert.equal(r.sender_role, 'athlete'); assert.equal(r.category, 'besked')
  assert.equal(r.content, 'Note til Dag 1 · Squat (4 af 5): Knæet drillede')
  assert.match(r.id, /^[0-9a-f-]{36}$/)
})

test('samme note til samme pas sendes kun én gang, en ændret note sendes igen', async () => {
  const c = klient(), storage = lager()
  await sendPasNoteTilCoach({ ...basis, client: c, storage })
  assert.equal(await sendPasNoteTilCoach({ ...basis, rating: 5, client: c, storage }), 'sendt')
  assert.equal(c.rows.length, 1)
  await sendPasNoteTilCoach({ ...basis, note: 'Knæet ok igen', client: c, storage })
  assert.equal(c.rows.length, 2)
  await sendPasNoteTilCoach({ ...basis, sessionId: 's2', client: c, storage })
  assert.equal(c.rows.length, 3)
})

test('tom note, manglende atlet eller fejl sender intet og husker intet', async () => {
  const storage = lager()
  for (const ekstra of [{ note: '   ' }, { note: null }, { athleteId: '' }, { sessionId: undefined }]) {
    const c = klient()
    assert.equal(await sendPasNoteTilCoach({ ...basis, ...ekstra, client: c, storage }), false)
    assert.equal(c.rows.length, 0)
  }
  assert.equal(await sendPasNoteTilCoach({ ...basis, client: klient({ error: { status: 403 } }), storage }), false)
  assert.equal(await sendPasNoteTilCoach({ ...basis, client: klient({ kast: true }), storage }), false)
  const c = klient()
  assert.equal(await sendPasNoteTilCoach({ ...basis, client: c, storage }), true, 'efter fejl prøves igen')
})

test('teksten tåler manglende titel og tal', () => {
  assert.equal(pasNoteTekst({ note: 'x' }), 'Note til passet: x')
  assert.equal(pasNoteTekst({ title: ' ', rating: 3, note: 'x' }), 'Note til passet (3 af 5): x')
})

test('to hurtige gemninger af samme note giver én besked', async () => {
  const c = klient(), storage = lager()
  const [a, b] = await Promise.all([sendPasNoteTilCoach({ ...basis, client: c, storage }), sendPasNoteTilCoach({ ...basis, rating: 5, client: c, storage })])
  assert.equal(c.rows.length, 1)
  assert.deepEqual([a, b].sort(), ['sendt', true].sort())
})
