import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import AthleteOverview, { athleteOverviewModel } from './AthleteOverview.mjs'

// Ordre 3833 (Marc 7. dec.: "har nogle atleter der stadig er meget forvirret over appen"; 8. dec.: "1 jA"):
// coachen ser i atletlisten, hvem der har enkel visning. Kun coachens valg (athletes.enkel_visning === true) tæller.
const day = '2026-12-10'
const athletes = [
  { id: 'a-1', name: 'Syntetisk Alma', enkel_visning: true },
  { id: 'a-2', name: 'Syntetisk Bo', enkel_visning: false },
  { id: 'a-3', name: 'Syntetisk Cille', enkel_visning: null },
  { id: 'a-4', name: 'Syntetisk Dan' }]
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) :
  !n || typeof n !== 'object' ? [] : [n, ...nodes(n.props?.children ?? n.children)]
const text = n => Array.isArray(n) ? n.map(text).join('') : n == null || n === false ? '' :
  typeof n !== 'object' ? String(n) : text(n.props?.children)
const render = () => {
  const out = AthleteOverview({ context: { day, athletes, plans: {}, calendarReady: false, actions: [] } })
  return nodes(out).filter(n => n.props?.['data-u11-enkel'])
}

test('3833 model: enkel er true kun når coachen har valgt enkel visning', () => {
  const rows = athleteOverviewModel({ day, athletes, plans: {}, calendarReady: false, actions: [] })
  assert.deepEqual(Object.fromEntries(rows.map(r => [r.athlete.id, r.enkel])),
    { 'a-1': true, 'a-2': false, 'a-3': false, 'a-4': false })
})

test('3833 visning: mærket Enkel står kun på atleten med enkel visning', () => {
  const marks = render()
  assert.equal(marks.length, 1)
  assert.equal(marks[0].props['data-u11-enkel'], 'a-1')
  assert.equal(text(marks[0]), 'Enkel')
})
