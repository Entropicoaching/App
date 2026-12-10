// Ordre 3401: coachens svar på check-in kendes kun på ugenummeret. Et svar fra samme uge sidste år må ikke
// markere årets check-in som besvaret; kun svar fra ugens start og frem tæller. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readReplied } from './CoachWeeklyCheckin.mjs'

// Falsk messages-tabel: filtrerer som PostgREST på athlete_id, sender_role, content like og created_at gte.
function client(rows) {
  const from = () => {
    const filters = []
    const q = {
      select: () => q,
      eq: (k, v) => { filters.push(r => r[k] === v); return q },
      like: (k, v) => { const prefix = v.replace(/%$/, ''); filters.push(r => r[k].startsWith(prefix)); return q },
      gte: (k, v) => { filters.push(r => Date.parse(r[k]) >= Date.parse(v)); return q },
      limit: async n => ({ data: rows.filter(r => filters.every(f => f(r))).slice(0, n), error: null }),
    }
    return q
  }
  return { from }
}
const svar = (created_at, uge) => ({ id: created_at, athlete_id: 'synthetic-a', sender_role: 'coach', created_at,
  content: `Svar på dit check-in uge ${uge}: syntetisk` })

test('svar på uge 2 sidste år markerer ikke årets uge 2 som besvaret', async () => {
  const c = client([svar('2026-01-08T12:00:00Z', 2)])
  assert.equal(await readReplied({ client: c, athleteId: 'synthetic-a', row: { week_start: '2027-01-11' } }), false)
  assert.equal(await readReplied({ client: c, athleteId: 'synthetic-a', row: { week_start: '2026-01-05' } }), true)
})

test('uge 1 på tværs af årsskiftet: kun årets svar tæller', async () => {
  const c = client([svar('2025-01-02T09:00:00Z', 1)])
  assert.equal(await readReplied({ client: c, athleteId: 'synthetic-a', row: { week_start: '2025-12-29' } }), false)
  const nu = client([svar('2025-01-02T09:00:00Z', 1), svar('2026-01-01T09:00:00Z', 1)])
  assert.equal(await readReplied({ client: nu, athleteId: 'synthetic-a', row: { week_start: '2025-12-29' } }), true)
})
