import test from 'node:test'
import assert from 'node:assert/strict'
import { laesKostHul } from './nyKostuge.mjs'

// 4354: ugeskiftet søndag til mandag som atlet med træning. Mandag uden ny uge kørte sidste søndags plan videre i Kost uden
// besked, fordi hullet kun blev læst for kostklienter. Nu får en træningsatlet beskeden, når en hel sendt uge er slut; uden
// nogen sendt uge (atlet uden kost) aldrig. Kun syntetiske atleter, faste datoer og en klient med { data, error } som Supabase.
function klient({ planer = [], uger = [{ id: 'w1' }] } = {}) {
  return { from(tabel) {
    const q = {}
    const svar = () => {
      if (tabel === 'kostplan_v1_plans') {
        const raekke = planer.filter(p => (!q.gte || p.valid_from >= q.gte) && (!q.lte || p.valid_from <= q.lte))
          .sort((a, b) => b.valid_from.localeCompare(a.valid_from))
        return Promise.resolve({ data: raekke.slice(0, q.limit ?? 1000), error: null })
      }
      return Promise.resolve({ data: tabel === 'weeks' ? uger : [], error: null })
    }
    const kaede = { select: () => kaede, eq: () => kaede, gt: () => kaede, order: () => kaede, range: () => kaede,
      limit: n => { q.limit = n; return kaede }, gte: (k, v) => { q.gte = v; return kaede }, lte: (k, v) => { q.lte = v; return kaede },
      then: (a, b) => svar().then(a, b) }
    return kaede
  } }
}
const uge = fra => Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, valid_from: new Date(Date.parse(`${fra}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10) }))
const TRAENER = { id: 'synthetic-athlete', kostPakke: true }

test('4354: træningsatlet mandag efter en sendt uge uden ny uge får "ny kostuge er på vej"', async () => {
  assert.deepEqual(await laesKostHul({ athlete: TRAENER, today: '2026-12-21', client: klient({ planer: uge('2026-12-14') }) }),
    { kostKlient: false, nyUge: true })
})
test('4354: uden kostpakke (eller ukendt) læses intet hul for træningsatleten', async () => {
  assert.deepEqual(await laesKostHul({ athlete: { id: 'synthetic-athlete' }, today: '2026-12-21', client: klient({ planer: uge('2026-12-14') }) }),
    { kostKlient: false, nyUge: false })
  assert.deepEqual(await laesKostHul({ athlete: { id: 'synthetic-athlete', kostPakke: false }, today: '2026-12-21', client: klient({ planer: uge('2026-12-14') }) }),
    { kostKlient: false, nyUge: false })
})
test('4354: søndag i ugen, ny uge sendt eller ingen sendt uge giver ingen besked til træningsatleten', async () => {
  assert.deepEqual(await laesKostHul({ athlete: TRAENER, today: '2026-12-20', client: klient({ planer: uge('2026-12-14') }) }),
    { kostKlient: false, nyUge: false })
  assert.deepEqual(await laesKostHul({ athlete: TRAENER, today: '2026-12-21', client: klient({ planer: [...uge('2026-12-14'), ...uge('2026-12-21')] }) }),
    { kostKlient: false, nyUge: false })
  assert.deepEqual(await laesKostHul({ athlete: TRAENER, today: '2026-12-21', client: klient() }), { kostKlient: false, nyUge: false })
  // KONTROL: en uge der sluttede for 60 dage siden giver ikke beskeden; 14 dage efter ugens slut gør stadig.
  assert.deepEqual(await laesKostHul({ athlete: TRAENER, today: '2027-02-18', client: klient({ planer: uge('2026-12-14') }) }),
    { kostKlient: false, nyUge: false })
  assert.deepEqual(await laesKostHul({ athlete: TRAENER, today: '2027-01-03', client: klient({ planer: uge('2026-12-14') }) }),
    { kostKlient: false, nyUge: true })
  assert.deepEqual(await laesKostHul({ athlete: TRAENER, today: '2027-01-04', client: klient({ planer: uge('2026-12-14') }) }),
    { kostKlient: false, nyUge: false })
  // En enkelt plan (manuel aktivering) gælder videre og er ingen uge (3819).
  assert.deepEqual(await laesKostHul({ athlete: TRAENER, today: '2026-12-21', client: klient({ planer: [{ id: 'p', valid_from: '2026-12-19' }] }) }),
    { kostKlient: false, nyUge: false })
})
