import test from 'node:test'
import assert from 'node:assert/strict'
import { laesNyKostuge, laesNyKostugeSikkert, laesKostHul, NY_KOSTUGE_TEKST } from './nyKostuge.mjs'

// Ordre 2145: kun syntetiske atleter og faste datoer (ingen Date.now). Svar som i Supabase-klienten: { data, error }.
const ATLET = { id: 'synthetic-athlete', kostPakke: true }
function klient({ planer = [], uger = [], logs = [], fejl = null, kast = false } = {}) {
  const kald = []
  return { kald, from(tabel) {
    const q = { filtre: [] }
    const svar = () => {
      kald.push({ tabel, filtre: q.filtre })
      if (kast) return Promise.reject(Error('synthetic'))
      if (fejl === tabel) return Promise.resolve({ data: null, error: Error('synthetic') })
      if (tabel === 'kostplan_v1_plans') {
        const fra = q.filtre.find(f => f[0] === 'gte' && f[1] === 'valid_from')?.[2]
        const til = q.filtre.find(f => f[0] === 'lte' && f[1] === 'valid_from')?.[2]
        const raekke = planer.filter(p => (!fra || p.valid_from >= fra) && (!til || p.valid_from <= til))
          .sort((a, b) => b.valid_from.localeCompare(a.valid_from))
        return Promise.resolve({ data: raekke.slice(0, til ? 7 : 1), error: null })
      }
      return Promise.resolve({ data: tabel === 'weeks' ? uger : logs, error: null })
    }
    const kaede = { select: () => kaede, eq: () => kaede, gt: () => kaede, order: () => kaede, limit: () => kaede, range: () => kaede,
      gte: (k, v) => { q.filtre.push(['gte', k, v]); return kaede },
      lte: (k, v) => { q.filtre.push(['lte', k, v]); return kaede }, then: (a, b) => svar().then(a, b) }
    return kaede
  } }
}

const uge = (fra, antal = 7) => Array.from({ length: antal }, (_, i) => ({ id: `p${i}`, valid_from: new Date(Date.parse(`${fra}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10) }))
test('hul: en sendt uge er slut og ingen plan starter fra i dag giver "ny kostuge"', async () => {
  const k = klient({ planer: uge('2026-11-17') })
  assert.equal(await laesNyKostuge(k, 'synthetic-athlete', '2026-11-24'), true)
  assert.equal(await laesNyKostuge(klient(), 'synthetic-athlete', '2026-11-24'), true)
  assert.equal(NY_KOSTUGE_TEKST, 'Ny kostuge er på vej fra Marc')
})
test('sidste dag og dage med en sendt plan er ikke et hul', async () => {
  const k = klient({ planer: [{ id: 'p', valid_from: '2026-11-24' }] })
  assert.equal(await laesNyKostuge(k, 'synthetic-athlete', '2026-11-24'), false)
  assert.equal(await laesNyKostuge(k, 'synthetic-athlete', '2026-11-23'), false)
})
test('læsefejl, kast, ukendt klient eller ugyldig dato giver aldrig teksten', async () => {
  assert.equal(await laesNyKostuge(klient({ fejl: 'kostplan_v1_plans' }), 'synthetic-athlete', '2026-11-24'), false)
  assert.equal(await laesNyKostuge(klient({ kast: true }), 'synthetic-athlete', '2026-11-24'), false)
  assert.equal(await laesNyKostuge(null, 'synthetic-athlete', '2026-11-24'), false)
  assert.equal(await laesNyKostuge(klient(), 'synthetic-athlete', 'i dag'), false)
  assert.equal(await laesNyKostuge(klient(), '', '2026-11-24'), false)
  assert.equal(await laesNyKostugeSikkert({ athleteId: 'synthetic-athlete', today: '2026-11-24', client: klient({ kast: true }) }), false)
})
test('laesKostHul: kun kostklient uden uger og løftehistorik; træningsatlet får aldrig hul', async () => {
  assert.deepEqual(await laesKostHul({ athlete: ATLET, today: '2026-11-24', client: klient() }), { kostKlient: true, nyUge: true })
  assert.deepEqual(await laesKostHul({ athlete: ATLET, today: '2026-11-24', client: klient({ planer: [{ id: 'p', valid_from: '2026-11-25' }] }) }),
    { kostKlient: true, nyUge: false })
  const traener = await laesKostHul({ athlete: ATLET, today: '2026-11-24', client: klient({ uger: [{ id: 'w1' }] }) })
  assert.deepEqual(traener, { kostKlient: false, nyUge: false })
  assert.deepEqual(await laesKostHul({ athlete: { id: 'synthetic-athlete' }, today: '2026-11-24', client: klient() }), { kostKlient: false, nyUge: false })
})

test('3819: en enkelt plan aktiveret i går gælder videre og giver ikke banneret', async () => {
  assert.equal(await laesNyKostuge(klient({ planer: [{ id: 'p', valid_from: '2026-11-23' }] }), 'synthetic-athlete', '2026-11-24'), false)
  assert.equal(await laesNyKostuge(klient({ planer: uge('2026-11-19', 5) }), 'synthetic-athlete', '2026-11-24'), false)
})
test('3819: planen aktiveret midt i dagen fjerner banneret ved næste læsning', async () => {
  const planer = uge('2026-11-17')
  const k = klient({ planer })
  assert.equal(await laesNyKostuge(k, 'synthetic-athlete', '2026-11-24'), true)
  planer.push({ id: 'ny', valid_from: '2026-11-23' })
  assert.equal(await laesNyKostuge(k, 'synthetic-athlete', '2026-11-24'), false)
})
