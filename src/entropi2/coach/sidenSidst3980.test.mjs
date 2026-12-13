// Ordre 3980: Siden sidst læses én gang pr. åbning, kostdato er lokal, 1000 rækker giver besked. Kun syntetiske data, fast dato.
import test from 'node:test'
import assert from 'node:assert/strict'
import { aabningFor, nulstilAabninger, laesSidst, lokalDag, indlaesSidst, AFKORTET_TEKST } from './sidenSidst.mjs'

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
function client(tables) {
  return { from: name => {
    const f = []
    const q = { select: () => q, in: (k, v) => { f.push(r => v.includes(r[k])); return q }, gte: (k, v) => { f.push(r => String(r[k]) >= v); return q },
      limit: async n => ({ data: (tables[name] ?? []).filter(r => f.every(x => x(r))).slice(0, n), error: null }) }
    return q
  } }
}

test('første åbning gemmes én gang; gentaget kald i samme åbning giver samme svar, ikke genåbnet', () => {
  nulstilAabninger()
  const lager = memory()
  const a = aabningFor('syn-coach', '2026-12-12T08:00:00.000Z', lager)
  assert.deepEqual(a, { since: null, mode: 'foerste' })
  const gemt = lager.getItem('entropi2:coach-sidst:syn-coach')
  const b = aabningFor('syn-coach', '2026-12-12T08:00:05.000Z', lager)
  assert.equal(b.mode, 'foerste')
  assert.equal(lager.getItem('entropi2:coach-sidst:syn-coach'), gemt)
  assert.equal(indlaesSidst('syn-coach', lager).seenAt, '2026-12-12T08:00:00.000Z')
})

test('kostdato sammenlignes som lokal dato i Europe/Copenhagen', async () => {
  assert.equal(lokalDag('2026-12-10T23:30:00.000Z'), '2026-12-11')
  assert.equal(lokalDag('ugyldig'), '')
  const tables = { meal_logs: [{ athlete_id: 'syn-a', date: '2026-12-11' }, { athlete_id: 'syn-a', date: '2026-12-12' }] }
  // 23:30 UTC den 10. er 00:30 lokalt den 11.: kun 12. tæller.
  assert.deepEqual((await laesSidst(client(tables), ['syn-a'], '2026-12-10T23:30:00.000Z'))['syn-a'], { kost: 1 })
})

test('1000 rækker giver afkortet-markering og kort tekst', async () => {
  const rows = Array.from({ length: 1200 }, (_, i) => ({ athlete_id: 'syn-a', created_at: '2026-12-11T09:00:00Z', id: i }))
  const info = {}
  const ud = await laesSidst(client({ video_analyses: rows }), ['syn-a'], '2026-12-10T08:00:00.000Z', info)
  assert.equal(info.afkortet, true)
  assert.equal(ud['syn-a'].video, 1000)
  assert.match(AFKORTET_TEKST, /kan være højere/)
  const lille = {}
  await laesSidst(client({ video_analyses: rows.slice(0, 5) }), ['syn-a'], '2026-12-10T08:00:00.000Z', lille)
  assert.equal(lille.afkortet, undefined)
})
