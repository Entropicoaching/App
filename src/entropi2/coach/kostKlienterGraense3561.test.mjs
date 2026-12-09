import test from 'node:test'
import assert from 'node:assert/strict'
import { laesKostKlienter } from './kostKlienter.mjs'

// Ordre 3561: en rigtig server afkorter ved limit uden fejl. Kun syntetiske atleter.
// 30 kostklienter med en sendt plan pr. dag i 42 dage og en sendt uge frem giver 1470 rækker.
const plusDage = (dag, n) => new Date(Date.parse(`${dag}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const dag = '2026-12-09'
const atleter = Array.from({ length: 30 }, (_, i) => `syn-${String(i).padStart(2, '0')}`)
const raekker = atleter.flatMap(id => Array.from({ length: 49 }, (_, d) => ({ athlete_id: id, status: 'godkendt', valid_from: plusDage(dag, d - 42) })))
  .concat([{ athlete_id: 'syn-29', status: 'forslag', valid_from: plusDage(dag, 7) }])

function server(rows) {
  const kald = []
  return { kald, from: () => {
    const f = { ids: [], status: [], fra: '' }
    const kaede = { select: () => kaede,
      in: (k, v) => ((k === 'athlete_id' ? f.ids = v : f.status = v), kaede),
      gte: (_k, v) => ((f.fra = v), kaede),
      limit: n => { kald.push(f.ids.length); return Promise.resolve({ data: rows.filter(r => f.ids.includes(r.athlete_id) && f.status.includes(r.status) && r.valid_from >= f.fra).slice(0, n), error: null }) } }
    return kaede
  } }
}

test('3561: mange kostklienter, ingen tabes ved serverens grænse; sidste sendte dag og kladde for alle', async () => {
  const klient = server(raekker)
  const set = await laesKostKlienter(klient, atleter, dag)
  assert.equal(set.size, 30, 'alle 30 kostklienter er med')
  for (const id of atleter) assert.equal(set.get(id)?.sendtTil, plusDage(dag, 6), id)
  assert.equal(set.get('syn-29').kladde, true, 'kladden hos den sidste atlet ses')
  assert.ok(klient.kald.every(n => n <= 10), 'hvert opslag har højst 10 atleter')
})

test('3561: et fyldt hold deles pr. atlet; en atlet over grænsen giver ingen kostklienter frem for et halvt svar', async () => {
  const tung = Array.from({ length: 900 }, (_, i) => ({ athlete_id: 'syn-00', status: 'forslag', valid_from: plusDage(dag, i % 40) }))
  const set = await laesKostKlienter(server(raekker.concat(tung)), atleter, dag)
  assert.equal(set.size, 30)
  assert.equal(set.get('syn-00').kladde, true)
  assert.equal(set.get('syn-01').sendtTil, plusDage(dag, 6))
  const overfyldt = Array.from({ length: 1000 }, () => ({ athlete_id: 'syn-00', status: 'forslag', valid_from: dag }))
  assert.equal((await laesKostKlienter(server(raekker.concat(overfyldt)), atleter, dag)).size, 0)
})
