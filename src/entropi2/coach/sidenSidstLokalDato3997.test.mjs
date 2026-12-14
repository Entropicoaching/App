// Ordre 3997: Siden sidst tæller efter lokal dato (log kl. 00:30 dansk tid) og viser de seneste 1000 ved loftet. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { laesSidst, lokalDag, AFKORTET_TEKST } from './sidenSidst.mjs'

function client(tables, log = []) {
  return { from: name => {
    const f = []
    let desc = null
    const q = { select: () => q, in: (k, v) => { f.push(r => v.includes(r[k])); return q }, gte: (k, v) => { f.push(r => String(r[k]) >= v); return q },
      order: (k, o) => { desc = { k, up: o?.ascending !== false }; log.push(`${name}:order:${k}`); return q },
      limit: async n => {
        let rows = (tables[name] ?? []).filter(r => f.every(x => x(r)))
        if (desc) rows = [...rows].sort((a, b) => (String(a[desc.k]) < String(b[desc.k]) ? -1 : 1) * (desc.up ? 1 : -1))
        return { data: rows.slice(0, n), error: null }
      } }
    return q
  } }
}

test('log kl. 00:30 dansk tid tælles på den lokale dag, ikke UTC-dagen', async () => {
  // 23:30 UTC den 10. dec. er 00:30 den 11. dec. i Danmark.
  assert.equal(lokalDag('2026-12-10T23:30:00.000Z'), '2026-12-11')
  const tables = {
    meal_logs: [{ athlete_id: 'syn-a', date: '2026-12-11' }, { athlete_id: 'syn-a', date: '2026-12-12' }],
    exercise_logs: [
      { athlete_id: 'syn-a', logged_at: '2026-12-11T23:30:00.000Z' }, // 00:30 den 12. lokalt
      { athlete_id: 'syn-a', logged_at: '2026-12-11T22:50:00.000Z' }, // 23:50 den 11. lokalt
      { athlete_id: 'syn-a', logged_at: '2026-12-12T08:00:00.000Z' }, // den 12. lokalt
    ],
  }
  const ud = await laesSidst(client(tables), ['syn-a'], '2026-12-10T23:30:00.000Z')
  assert.equal(ud['syn-a'].kost, 1)
  assert.equal(ud['syn-a'].traening, 2)
})

test('loftet henter de nyeste rækker og siger det i teksten', async () => {
  const rows = Array.from({ length: 1100 }, (_, i) => ({ athlete_id: 'syn-a', created_at: `2026-12-11T09:00:00Z`, id: i, sender_role: i < 100 ? 'coach' : 'athlete' }))
  const gamle = Array.from({ length: 5 }, () => ({ athlete_id: 'syn-b', created_at: '2026-12-10T09:00:00Z', sender_role: 'athlete' }))
  const log = []
  const info = {}
  const ud = await laesSidst(client({ messages: [...gamle, ...rows] }, log), ['syn-a', 'syn-b'], '2026-12-10T08:00:00.000Z', info)
  assert.equal(info.afkortet, true)
  assert.ok(log.includes('messages:order:created_at'))
  // De fem ældste (syn-b) falder bort, når de nyeste 1000 hentes.
  assert.equal(ud['syn-b'], undefined)
  assert.match(AFKORTET_TEKST, /kan være højere/) // Ordre 4201: kortere tekst
})
