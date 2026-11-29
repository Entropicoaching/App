import test from 'node:test'
import assert from 'node:assert/strict'
import AthleteOverview, { athleteOverviewModel } from './AthleteOverview.mjs'

// Ordre 2571 (Marc 28. nov.: gør coachvisningen bedre): rækken viser Peaking og Off-season som mærke.
const day = '2026-11-28'
const athletes = [
  { id: 'a-1', name: 'Syntetisk Peaking', status: 'peaking', user_id: 'u-1' },
  { id: 'a-2', name: 'Syntetisk Offseason', status: 'offseason', user_id: 'u-2' },
  { id: 'a-3', name: 'Syntetisk Aktiv', status: 'active', user_id: 'u-3' },
  { id: 'a-4', name: 'Syntetisk Null', status: null, user_id: 'u-4' },
  { id: 'a-5', name: 'Syntetisk Ukendt', status: 'toString', user_id: 'u-5' },
  { id: 'a-6', name: 'Syntetisk Ferie', status: 'ferie', vacation_until: '2026-12-01', user_id: 'u-6' },
  { id: 'a-7', name: 'Syntetisk Udsat', status: 'peaking', snooze_until: '2026-12-07', user_id: 'u-7' },
  { id: 'a-8', name: 'Syntetisk Ferie slut', status: 'ferie', vacation_until: '2026-11-01', user_id: 'u-8' },
]
const by = () => Object.fromEntries(athleteOverviewModel({ day, athletes, plans: {}, calendarReady: false }).map(r => [r.athlete.id, r]))
const texts = r => r.marks.map(m => m.text)
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : !n || typeof n !== 'object' ? [] : [n, ...nodes(n.props?.children)]

test('2571 model: Peaking og Off-season giver mærke, resten intet', () => {
  const r = by()
  assert.deepEqual(texts(r['a-1']), ['Peaking'])
  assert.deepEqual(texts(r['a-2']), ['Off-season'])
  for (const id of ['a-3', 'a-4', 'a-5', 'a-8']) assert.deepEqual(texts(r[id]), [], id)
})

test('2571 model: Ferie står kun én gang og sammen med Udsat er der ét mærke pr. betydning', () => {
  const r = by()
  assert.deepEqual(texts(r['a-6']), ['Ferie til 1/12'])
  assert.deepEqual(texts(r['a-7']), ['Peaking', 'Udsat til 7/12'])
})

test('2571 render: mærket står én gang på rækken', () => {
  const tree = AthleteOverview({ context: { day, athletes: [athletes[0]], plans: {}, calendarReady: false } })
  // Ordre 2566m: mærket står i linjens note og i rækkens "⋯" (flere tal), aldrig som farvet mærke på selve linjen.
  const hits = nodes(tree).filter(n => n.props?.children === 'Peaking')
  assert.equal(hits.length, 2)
  assert.equal(hits.filter(n => n.props['data-u11-status']).length, 1)
  assert.equal(nodes(tree).filter(n => n.props?.['data-u11-note']).length, 1)
})
