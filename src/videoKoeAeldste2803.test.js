import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

// Ordre 2803: koen henter de aeldste kladder foerst, saa graensen paa 50 skaerer de nyeste fra.
// Kun databasegraensen erstattes; alle rakker er syntetiske og holdes i hukommelsen.
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("VIDEO-KOE-2803.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavLaesninger
try { ;({ lavLaesninger } = await import('./dashboard/laesninger.js')) } finally { guard.deregister() }

const raekker = antal => Array.from({ length: antal }, (_, i) => ({
  id: `v${i}`, athlete_id: 'syn-a', status: 'draft', created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
}))

async function hent(antal) {
  const alle = raekker(antal)
  let order = null
  let limit = null
  globalThis[Symbol.for('VIDEO-KOE-2803.database')] = {
    from() {
      const query = {}
      // is: ordre 4359 henter køen uden coachens fjernede videoer (coach_dismissed_at).
      for (const op of ['select', 'eq', 'is']) query[op] = () => query
      query.order = (kolonne, valg) => { order = [kolonne, valg.ascending]; return query }
      query.limit = n => { limit = n; return query }
      query.then = (resolve, reject) => {
        const sorteret = [...alle].sort((a, b) => (order[1] ? 1 : -1) * a.created_at.localeCompare(b.created_at))
        return Promise.resolve({ data: sorteret.slice(0, limit), error: null }).then(resolve, reject)
      }
      return query
    },
  }
  let koe = []
  const l = lavLaesninger({ setVideoReviewQueue: v => { koe = v }, setVideoReviewQueueError: () => {}, session: { user: { id: 'c' } } })
  assert.equal(await l.fetchVideoReviewQueue(), true)
  return { koe, order, limit }
}

test('60 ventende videoer: de 50 aeldste hentes, de 10 nyeste skaeres fra', async () => {
  const { koe, order, limit } = await hent(60)
  assert.deepEqual(order, ['created_at', true])
  assert.equal(limit, 50)
  assert.equal(koe.length, 50)
  assert.equal(koe[0].id, 'v0')
  assert.equal(koe.at(-1).id, 'v49')
  assert.ok(!koe.some(v => Number(v.id.slice(1)) >= 50))
})

test('Indbakken viser "50+ venter" kun naar koen rammer graensen', () => {
  for (const fil of ['ForsideView.jsx', 'ForsideBase.jsx', 'followUpBaseline.jsx']) {
    const kilde = readFileSync(new URL(`./dashboard/${fil}`, import.meta.url), 'utf8')
    assert.ok(kilde.includes("videoReviewQueue?.length >= 50 ? ' · 50+ venter' : ''"), fil)
  }
})
