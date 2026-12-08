import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readReplied } from './CoachWeeklyCheckin.mjs'

// Ordre 3013: usvaret ugentligt check-in står først og har kommentaren åben; besvaret check-in står som før.
const row = { athlete_id: 'synthetic-a', week_start: '2026-11-30', comment: 'Syntetisk kommentar' }

function client(result) {
  const calls = []
  const q = { select: () => q, eq: (k, v) => { calls.push(['eq', v]); return q }, like: (k, v) => { calls.push(['like', k, v]); return q },
    gte: (k, v) => { calls.push(['gte', k, v]); return q },
    limit: async () => (result instanceof Error ? Promise.reject(result) : result) }
  return { calls, from: table => { calls.push(['from', table]); return q } }
}

test('svaret findes som coachbesked med ugens præfiks', async () => {
  const c = client({ data: [{ id: 'm1' }], error: null })
  assert.equal(await readReplied({ client: c, athleteId: 'synthetic-a', row }), true)
  assert.deepEqual(c.calls.find(x => x[0] === 'like'), ['like', 'content', 'Svar på dit check-in uge 49:%'])
  assert.deepEqual(c.calls.find(x => x[0] === 'gte'), ['gte', 'created_at', '2026-11-30'])
  assert.deepEqual(c.calls.filter(x => x[0] === 'eq'), [['eq', 'synthetic-a'], ['eq', 'coach']])
})

test('intet svar, fejl eller manglende klient tæller som usvaret', async () => {
  assert.equal(await readReplied({ client: client({ data: [], error: null }), athleteId: 'synthetic-a', row }), false)
  assert.equal(await readReplied({ client: client({ data: null, error: { message: 'x' } }), athleteId: 'synthetic-a', row }), false)
  assert.equal(await readReplied({ client: client(new Error('net')), athleteId: 'synthetic-a', row }), false)
  assert.equal(await readReplied({ client: null, athleteId: 'synthetic-a', row }), false)
  assert.equal(await readReplied({ client: client({ data: [{ id: 'm' }] }), athleteId: 'synthetic-a', row: { week_start: null } }), false)
})

test('kortet er først og kommentaren åben, når check-in er usvaret', () => {
  const source = readFileSync(new URL('./CoachWeeklyCheckin.mjs', import.meta.url), 'utf8')
  assert.match(source, /h\('details', \{ open: true/)
  assert.match(source, /order: -1/)
  const oversigt = readFileSync(new URL('../../dashboard/OversigtTab.jsx', import.meta.url), 'utf8')
  assert.match(oversigt, /display: 'flex', flexDirection: 'column' \}\}>\s*\{\(\(\) => \{\s*if \(coachTabState/)
})
