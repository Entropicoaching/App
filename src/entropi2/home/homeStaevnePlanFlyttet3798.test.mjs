// Ordre 3798 (3781): meet_plans har én række pr. atlet og ingen stævnedato. Flytter coachen
// competition_date efter et afholdt stævne uden at rette planen, må Hjem ikke vise det gamle stævnes forsøg.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readMeetPlan } from './HomeStaevnedag.mjs'

const athleteId = '37980000-0000-4000-8000-000000000001'
const plan = updated_at => ({ id: 'plan-3798', athlete_id: athleteId, meet_type: 'sbd', squat1: 100, squat2: 105, squat3: 110,
  bench1: 60, bench2: 65, bench3: 70, dead1: 120, dead2: 130, dead3: 140, updated_at })

// Syntetisk klient, der faktisk anvender filtrene, så prøven ikke hviler på en bestemt kaldsrækkefølge.
function fakeClient({ planRow, results = [], resultsError = null }) {
  const calls = []
  return {
    calls,
    from(table) {
      const filters = []
      let limit = Infinity
      const rows = () => (table === 'meet_plans' ? (planRow ? [planRow] : []) : results)
        .filter(row => filters.every(([op, key, value]) => op === 'eq' ? row[key] === value
          : op === 'lt' ? row[key] < value : row[key] >= value)).slice(0, limit)
      const query = {
        select() { return query },
        eq(key, value) { filters.push(['eq', key, value]); return query },
        lt(key, value) { filters.push(['lt', key, value]); return query },
        gte(key, value) { filters.push(['gte', key, value]); return query },
        limit(count) { limit = count; return query },
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then(resolve, reject) {
          calls.push({ table, filters: [...filters] })
          return Promise.resolve(table === 'meet_results' && resultsError
            ? { data: null, error: resultsError } : { data: rows(), error: null }).then(resolve, reject)
        },
      }
      return query
    },
  }
}

const oldMeet = { athlete_id: athleteId, meet_date: '2026-11-15' }

test('3798: plan gemt før et afholdt stævne vises ikke på den flyttede dag', async () => {
  const client = fakeClient({ planRow: plan('2026-11-01T10:00:00Z'), results: [oldMeet] })
  assert.equal(await readMeetPlan({ athleteId, meetDate: '2026-12-05', client }), null)
})

test('3798: plan rettet på det gamle stævnes dag hører til det gamle stævne', async () => {
  const client = fakeClient({ planRow: plan('2026-11-15T07:30:00Z'), results: [oldMeet] })
  assert.equal(await readMeetPlan({ athleteId, meetDate: '2026-12-05', client }), null)
})

test('3798: plan gemt efter det gamle stævne vises', async () => {
  const row = plan('2026-11-20T18:00:00Z')
  const client = fakeClient({ planRow: row, results: [oldMeet] })
  assert.deepEqual(await readMeetPlan({ athleteId, meetDate: '2026-12-05', client }), row)
})

test('3798: udskudt stævne uden afholdt stævne imellem beholder planen', async () => {
  const row = plan('2026-10-01T09:00:00Z')
  const client = fakeClient({ planRow: row, results: [{ athlete_id: athleteId, meet_date: '2026-12-05' },
    { athlete_id: 'andet-id', meet_date: '2026-11-15' }] })
  assert.deepEqual(await readMeetPlan({ athleteId, meetDate: '2026-12-05', client }), row)
})

test('3798: plan uden tidsstempel vises ikke, når et tidligere stævne findes', async () => {
  const client = fakeClient({ planRow: plan(null), results: [oldMeet] })
  assert.equal(await readMeetPlan({ athleteId, meetDate: '2026-12-05', client }), null)
  const alone = fakeClient({ planRow: plan(null) })
  assert.equal((await readMeetPlan({ athleteId, meetDate: '2026-12-05', client: alone }))?.id, 'plan-3798')
})

test('3798: fejl ved opslag af tidligere stævner giver fejl, ikke en gammel plan', async () => {
  const client = fakeClient({ planRow: plan('2026-11-01T10:00:00Z'), results: [oldMeet], resultsError: new Error('net') })
  await assert.rejects(readMeetPlan({ athleteId, meetDate: '2026-12-05', client }), /net/)
})

test('3798: ingen plan giver null uden opslag i resultater', async () => {
  const client = fakeClient({ planRow: null, results: [oldMeet] })
  assert.equal(await readMeetPlan({ athleteId, meetDate: '2026-12-05', client }), null)
  assert.equal(client.calls.filter(call => call.table === 'meet_results').length, 0)
})
