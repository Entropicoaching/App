// Ordre 3419: L1 bad om loft plus 1 rækker, men serveren giver højst 1000. Svaret over 1000 rækker
// blev afskåret og så komplet ud (falsk "Check-in stoppet"). Falsk klient med serverens 1000-grænse.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readCoachAttention } from './coachAttentionRead.mjs'

function client(rowsByTable) {
  const reads = []
  return { reads, from(table) {
    const call = { table, limit: null, range: null }
    reads.push(call)
    const all = rowsByTable[table] || []
    const b = {
      select: () => b, in: () => b, eq: () => b, gte: () => b, lte: () => b, not: () => b, or: () => b, order: () => b,
      limit(n) { call.limit = n; return b },
      range(from, to) { call.range = [from, to]; return b },
      then(resolve, reject) {
        let rows = all
        if (call.range) rows = rows.slice(call.range[0], call.range[1] + 1)
        if (call.limit != null) rows = rows.slice(0, call.limit)
        return Promise.resolve({ data: rows.slice(0, 1000), error: null }).then(resolve, reject)
      },
    }
    return b
  }, rpc: () => Promise.resolve({ data: [], error: null }) }
}
const readiness = n => Array.from({ length: n }, (_, i) => ({ id: i, athlete_id: 'syn-a', logged_date: '2026-12-01', readiness_score: 7 }))

test('3419: 1500 readiness-rækker hentes alle, ikke kun serverens første 1000', async () => {
  const c = client({ readiness_logs: readiness(1500) })
  const result = await readCoachAttention(c, ['syn-a'], '2026-12-08', { daily: false, now: 1 })
  assert.equal(result.complete, true)
  assert.equal(result.readiness.length, 1500)
})

test('3419: over loftet (2000) er L1 ufuldstændig i stedet for afskåret', async () => {
  const c = client({ readiness_logs: readiness(2500) })
  const result = await readCoachAttention(c, ['syn-a'], '2026-12-08', { daily: false, now: 2 })
  assert.equal(result.complete, false)
})

test('3419: præcis 1000 beskeder plus flere er ikke komplette beskeder', async () => {
  const messages = Array.from({ length: 1200 }, (_, i) => ({ id: i, athlete_id: 'syn-a', sender_role: 'athlete', content: 'syn', created_at: '2026-12-01T10:00:00Z' }))
  const c = client({ messages })
  const result = await readCoachAttention(c, ['syn-a'], '2026-12-08', { daily: false, now: 3 })
  assert.equal(result.messages, null)
})
