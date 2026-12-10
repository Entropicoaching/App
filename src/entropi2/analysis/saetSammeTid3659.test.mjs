// Ordre 3659: to sæt af samme øvelse logget i samme millisekund med forskellige tal
// må ikke falde ud af atletens tal. Rækkerne går gennem den rigtige fremgangLogsQuery
// og en falsk PostgREST, der kun giver de valgte kolonner tilbage. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fremgangLogsQuery } from '../../fremgangLogs.js'
import { adaptPublicContract } from './publicContract.mjs'
import { developmentSnapshot } from './developmentModel.mjs'

function topColumns(select) {
  const out = []; let depth = 0, cur = ''
  for (const ch of select) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { out.push(cur); cur = '' } else cur += ch
  }
  out.push(cur)
  return out.map(c => c.trim().split('(')[0])
}

function fakePostgrest(rows) {
  let cols = null
  const b = {
    from() { return b }, select(c) { cols = topColumns(c); return b },
    eq() { return b }, gt() { return b }, order() { return b }, limit() { return b }, range() { return b },
    then(resolve) {
      resolve({ data: rows.map(r => Object.fromEntries(cols.filter(c => c in r).map(c => [c, r[c]]))), error: null })
    },
  }
  return b
}

const at = '2026-12-01T10:00:00.000Z'
const ex = { name: 'Squat', sessions: { weeks: { block_name: 'Syntetisk blok' } } }
const row = (id, set_number, weight) => ({ id, set_number, athlete_id: 'synthetic-a', exercise_id: 'ex-1',
  weight, reps_completed: 3, rpe_actual: 8, note: null, logged_at: at, skipped: false, exercises: ex })

test('3659: fremgangLogsQuery henter id og set_number', async () => {
  const { data } = await fremgangLogsQuery(fakePostgrest([row(11, 1, 140)]), 'synthetic-a')
  assert.equal(data[0].id, 11)
  assert.equal(data[0].set_number, 1)
})

test('3659: to sæt samme tidspunkt tæller begge i publicContract', async () => {
  const { data } = await fremgangLogsQuery(fakePostgrest([row(11, 1, 140), row(12, 2, 150)]), 'synthetic-a')
  const { rows } = adaptPublicContract({ fremgangLogs: data }, new Date('2026-12-10T12:00:00Z'))
  assert.deepEqual(rows.map(r => r.weight).sort(), [140, 150])
})

test('3659: samme række to gange tæller stadig én gang', async () => {
  const { data } = await fremgangLogsQuery(fakePostgrest([row(11, 1, 140), row(11, 1, 140)]), 'synthetic-a')
  const { rows } = adaptPublicContract({ fremgangLogs: data }, new Date('2026-12-10T12:00:00Z'))
  assert.equal(rows.length, 1)
})

test('3659: to sæt samme tidspunkt tæller begge i developmentSnapshot', async () => {
  const { data } = await fremgangLogsQuery(fakePostgrest([row(11, 1, 140), row(12, 2, 150)]), 'synthetic-a')
  const snap = developmentSnapshot({ fremgangLogs: data }, new Date('2026-12-10T12:00:00Z'))
  assert.ok(Array.isArray(snap), 'developmentSnapshot giver en liste')
  assert.deepEqual(snap.map(r => Number(r.weight)).sort(), [140, 150])
})
