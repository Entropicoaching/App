// Ordre 4338: coachen rettede én dag i ugen (Ret denne dag, Generér, Aktivér); det giver en ny plan med samme startdag.
// Når ugen er slut, skal kostklienten stadig se "Ny kostuge er på vej fra Marc" (før: kun de 7 nyeste planstarter blev
// læst, dubletten gav 6 forskellige dage, ugen blev ikke genkendt, og banneret udeblev). Samme fund som 4329 i indkøb.
// Kun syntetiske data og faste datoer. Klienten respekterer limit som Supabase.
import test from 'node:test'
import assert from 'node:assert/strict'
import { laesNyKostuge } from './nyKostuge.mjs'

function klient(planer) {
  return { from() {
    const q = { filtre: [], limit: Infinity }
    const svar = () => {
      const fra = q.filtre.find(f => f[0] === 'gte')?.[1], til = q.filtre.find(f => f[0] === 'lte')?.[1]
      const raekke = planer.filter(p => (!fra || p.valid_from >= fra) && (!til || p.valid_from <= til))
        .sort((a, b) => b.valid_from.localeCompare(a.valid_from))
      return Promise.resolve({ data: raekke.slice(0, q.limit), error: null })
    }
    const kaede = { select: () => kaede, eq: () => kaede, order: () => kaede,
      limit: n => { q.limit = n; return kaede },
      gte: (k, v) => { q.filtre.push(['gte', v]); return kaede },
      lte: (k, v) => { q.filtre.push(['lte', v]); return kaede }, then: (a, b) => svar().then(a, b) }
    return kaede
  } }
}

const dag = n => new Date(Date.parse('2026-11-17T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const uge = [0, 1, 2, 3, 4, 5, 6].map(n => ({ id: `p${n}`, valid_from: dag(n) }))

test('4338: en uge med én rettet dag (to planer samme startdag) giver stadig "ny kostuge" dagen efter ugens slut', async () => {
  const rettet = [...uge, { id: 'p-rettet', valid_from: dag(3) }]
  assert.equal(await laesNyKostuge(klient(rettet), 'synthetic-athlete', dag(7)), true)
  // Tre rettede dage i samme uge holder også.
  const tre = [...rettet, { id: 'p-r2', valid_from: dag(5) }, { id: 'p-r3', valid_from: dag(6) }]
  assert.equal(await laesNyKostuge(klient(tre), 'synthetic-athlete', dag(9)), true)
})

test('4338: sidste dag i den rettede uge er stadig ikke et hul, og en enkelt plan giver aldrig banneret', async () => {
  const rettet = [...uge, { id: 'p-rettet', valid_from: dag(6) }]
  assert.equal(await laesNyKostuge(klient(rettet), 'synthetic-athlete', dag(6)), false)
  const enkelt = [{ id: 'a', valid_from: dag(5) }, { id: 'b', valid_from: dag(5) }]
  assert.equal(await laesNyKostuge(klient(enkelt), 'synthetic-athlete', dag(7)), false)
})
