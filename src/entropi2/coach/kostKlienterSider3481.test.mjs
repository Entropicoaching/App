import test from 'node:test'
import assert from 'node:assert/strict'
import { laesKostKlienter } from './kostKlienter.mjs'

// Ordre 3481: coachens kostklientliste over 1000 planrækker. Kun syntetiske atleter og planer.
// Falsk klient der som PostgREST højst giver 1000 rækker pr. kald; limit og range respekteres, order sorterer efter id.
function falskKlient(rows, sideFejl = null) {
  const kald = []
  const client = { from() {
    const q = { orders: [] }
    const k = {
      select: () => k, in: () => k, gte: () => k,
      order: kol => (q.orders.push(kol), k),
      limit: n => { kald.push(['limit', n]); return Promise.resolve({ data: rows.slice(0, Math.min(n, 1000)), error: null }) },
      range: (fra, til) => {
        kald.push(['range', fra, til])
        if (sideFejl && fra >= sideFejl) return Promise.resolve({ data: null, error: { message: 'side nede' } })
        const sorteret = q.orders.includes('id') ? [...rows].sort((a, b) => a.id - b.id) : rows
        return Promise.resolve({ data: sorteret.slice(fra, Math.min(til, fra + 999) + 1), error: null })
      },
    }
    return k
  } }
  return { client, kald }
}

// 1200 rækker: 1100 forslag/godkendte for atlet a0 (daglige planer), de sidste 100 række hører til a1 og a2 efter række 1000.
const raekker = () => Array.from({ length: 1200 }, (_, i) => i < 1100
  ? { id: i, athlete_id: 'a0', status: 'godkendt', valid_from: '2026-11-10' }
  : { id: i, athlete_id: i < 1150 ? 'a1' : 'a2', status: i < 1150 ? 'godkendt' : 'forslag', valid_from: '2026-11-20' })

test('over 1000 planrækker: atleter efter række 1000 mangler ikke', async () => {
  const { client } = falskKlient(raekker())
  const set = await laesKostKlienter(client, ['a0', 'a1', 'a2'], '2026-11-24')
  assert.deepEqual([...set.keys()].sort(), ['a0', 'a1', 'a2'])
  assert.deepEqual(set.get('a1'), { sendtTil: '2026-11-20', kladde: false, godkendte: ['2026-11-20'] })
  assert.deepEqual(set.get('a2'), { sendtTil: null, kladde: true, godkendte: [] })
})

test('1001 rækker: den sidste række tæller (grænsen er ikke 1000)', async () => {
  const rows = Array.from({ length: 1001 }, (_, i) => ({ id: i, athlete_id: i < 1000 ? 'a0' : 'a1', status: 'godkendt', valid_from: '2026-11-20' }))
  const set = await laesKostKlienter(falskKlient(rows).client, ['a0', 'a1'], '2026-11-24')
  assert.equal(set.get('a1')?.sendtTil, '2026-11-20')
})

test('sidefejl midt i læsningen giver ingen kostklienter, ikke en halv liste', async () => {
  const { client } = falskKlient(raekker(), 1000)
  assert.equal((await laesKostKlienter(client, ['a0', 'a1', 'a2'], '2026-11-24')).size, 0)
})
