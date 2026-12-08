import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { kommerBudskab } from '../home/AthleteHome.mjs'

// Ordre 3266: Enkel visning viser Hjems linje om stævne, blok slut og næste uge; højst én, stævne først.
const now = new Date('2026-12-02T09:00:00+01:00')
const pas = [{ id: 's', exercises: [{ id: 'e' }] }]
const uge = (id, start, n) => ({ id, week_number: n, start_date: start, sessions: pas })
const athlete = { id: 'synthetic-a', competition_date: '2026-12-05' }
const gammel = [uge('w1', '2026-11-09', 1)]

test('stævne går forud for blok slut og næste uge', () => {
  const k = kommerBudskab({ athlete, allWeeks: gammel, currentWeek: gammel[0] }, 'no-next', now)
  assert.equal(k.art, 'staevne'); assert.match(k.tekst, /^3 dage til stævne/)
})
test('blok slut og næste uge med Hjems tekster', () => {
  assert.equal(kommerBudskab({ athlete: { id: 'a' }, allWeeks: gammel, currentWeek: gammel[0] }, 'no-next', now).tekst, 'Blokken er slut. Din coach lægger næste blok.')
  const ugeer = [uge('w1', '2026-11-30', 1), uge('w2', '2026-12-07', 2)]
  const k = kommerBudskab({ athlete: { id: 'a' }, allWeeks: ugeer, currentWeek: ugeer[0] }, 'today', now)
  assert.equal(k.art, 'naeste-uge'); assert.equal(k.ugeId, 'w2')
})
test('intet ved indlæsning, fejl, coachens egen træning eller uden grund', () => {
  for (const extra of [{ programLoading: true }, { programError: 'x' }, { coachOwnTraining: true }, { offlineSnapshotAt: 1 }])
    assert.equal(kommerBudskab({ athlete, allWeeks: gammel, currentWeek: gammel[0], ...extra }, 'no-next', now), null)
  assert.equal(kommerBudskab({ athlete: { id: 'a' }, allWeeks: [uge('w1', '2026-11-30', 1)], currentWeek: { id: 'w1' } }, 'today', now), null)
})
test('EnkelUge viser linjen som knap eller tekst, og intet uden budskab', () => {
  const week = { id: 'w', sessions: pas }
  const r = kommer => renderToStaticMarkup(h(EnkelUge, { week, exerciseLogs: [], gem: async () => {}, kommer }))
  assert.match(r({ art: 'naeste-uge', tekst: 'Næste uges program er klar · Se ugen', aabn: () => {} }), /<button[^>]*data-enkel-kommer="naeste-uge"/)
  assert.match(r({ art: 'blok-slut', tekst: 'Blokken er slut.' }), /<p[^>]*data-enkel-kommer="blok-slut"[^>]*>Blokken er slut\./)
  assert.doesNotMatch(r(undefined), /data-enkel-kommer/)
})
