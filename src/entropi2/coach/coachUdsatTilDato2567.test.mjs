import test from 'node:test'
import assert from 'node:assert/strict'
import AthleteOverview, { athleteOverviewModel } from './AthleteOverview.mjs'

// Ordre 2567 (Marc 28. nov.: gør coachvisningen bedre): en udsat atlet viser "Udsat til <dato>" i stedet for udløbsmærker.
const day = '2026-11-28'
const weeks = (start) => [{ week_number: 1, start_date: start, exercise_count: 3 }]
// Programmet sluttede for 10 dage siden (uden udsættelse: "Program udløbet") og slutter om 3 dage ("Slutter snart").
const plans = { 'a-1': weeks('2026-11-01'), 'a-2': weeks('2026-11-01'), 'a-3': weeks('2026-11-01'), 'a-4': weeks('2026-11-01'),
  'a-5': weeks('2026-11-24'), 'a-6': weeks('2026-11-24') }
const athletes = [
  { id: 'a-1', name: 'Syntetisk Fremtid', status: 'active', user_id: 'u-1', snooze_until: '2026-12-07' },
  { id: 'a-2', name: 'Syntetisk Fortid', status: 'active', user_id: 'u-2', snooze_until: '2026-11-20' },
  { id: 'a-3', name: 'Syntetisk Null', status: 'active', user_id: 'u-3', snooze_until: null },
  { id: 'a-4', name: 'Syntetisk Ferie', status: 'ferie', vacation_until: '2026-12-01', user_id: 'u-4', snooze_until: '2026-12-07' },
  { id: 'a-5', name: 'Syntetisk Snart', status: 'active', user_id: 'u-5', snooze_until: '2026-12-01' },
  { id: 'a-6', name: 'Syntetisk Idag', status: 'active', user_id: 'u-6', snooze_until: day },
]
const by = () => Object.fromEntries(athleteOverviewModel({ day, athletes, plans, calendarReady: true }).map(r => [r.athlete.id, r]))
const texts = r => r.marks.map(m => m.text)
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : !n || typeof n !== 'object' ? [] : [n, ...nodes(n.props?.children)]

test('2567 model: fremtidig udsættelse giver Udsat til og skjuler udløbsmærkerne', () => {
  const r = by()
  assert.deepEqual(texts(r['a-1']), ['Udsat til 7/12'])
  assert.equal(r['a-1'].badge, null)
  assert.deepEqual(texts(r['a-5']), ['Udsat til 1/12'])
  assert.equal(r['a-5'].badge, null)
})

test('2567 model: udløbet eller manglende udsættelse er som i dag', () => {
  const r = by()
  for (const id of ['a-2', 'a-3']) assert.deepEqual(texts(r[id]), [])
  assert.equal(r['a-2'].badge?.text, 'Program udløbet')
  assert.equal(r['a-3'].badge?.text, 'Program udløbet')
  assert.deepEqual(texts(r['a-6']), [])
  assert.equal(r['a-6'].badge?.text, 'Slutter snart')
})

test('2567 model: ferie og udsat giver begge mærker, hvert én gang', () => {
  assert.deepEqual(texts(by()['a-4']), ['Ferie til 1/12', 'Udsat til 7/12'])
})

test('2567 render: Udsat står én gang og ingen udløbsmærke på rækken', () => {
  const tree = AthleteOverview({ context: { day, athletes: [athletes[0]], plans, calendarReady: true } })
  const all = nodes(tree)
  assert.deepEqual(all.filter(n => n.props?.['data-u11-status']).map(n => n.props.children), ['Udsat til 7/12'])
  assert.equal(all.filter(n => n.props?.['data-u11-maerke']).length, 0)
})
