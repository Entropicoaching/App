import test from 'node:test'
import assert from 'node:assert/strict'
import AthleteOverview, { athleteOverviewModel } from './AthleteOverview.mjs'

// Ordre 2559 (Marc 28. nov.: gør coachvisningen bedre): rækken i Dine atleter viser Ferie og Ikke tilknyttet.
const day = '2026-11-28'
const athletes = [
  { id: 'a-1', name: 'Syntetisk Aktiv', status: 'active', user_id: 'u-1' },
  { id: 'a-2', name: 'Syntetisk Ferie', status: 'ferie', vacation_until: null, user_id: 'u-2' },
  { id: 'a-3', name: 'Syntetisk Dato', status: 'ferie', vacation_until: '2026-12-07', user_id: 'u-3' },
  { id: 'a-4', name: 'Syntetisk Fri', status: 'active', user_id: null },
  { id: 'a-5', name: 'Syntetisk Begge', status: 'ferie', vacation_until: '2026-12-01', user_id: null },
  { id: 'a-6', name: 'Syntetisk Slut', status: 'ferie', vacation_until: '2026-11-20', user_id: 'u-6' },
]
const rows = () => Object.fromEntries(athleteOverviewModel({ day, athletes, plans: {}, calendarReady: false }).map(r => [r.athlete.id, r]))
const texts = r => (r.marks || []).map(m => m.text)
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : !n || typeof n !== 'object' ? [] : [n, ...nodes(n.props?.children)]

test('2559 model: Ferie med og uden dato, aktiv atlet, ikke tilknyttet og begge på én gang', () => {
  const by = rows()
  assert.deepEqual(texts(by['a-1']), [])
  assert.deepEqual(texts(by['a-2']), ['Ferie'])
  assert.deepEqual(texts(by['a-3']), ['Ferie til 7/12'])
  assert.deepEqual(texts(by['a-4']), ['Ikke tilknyttet'])
  assert.deepEqual(texts(by['a-5']), ['Ferie til 1/12', 'Ikke tilknyttet'])
  // Ferien er slut: intet mærke.
  assert.deepEqual(texts(by['a-6']), [])
})

test('2559 model: manglende user_id (undefined) er ikke "Ikke tilknyttet"; data skjules ikke', () => {
  const [row] = athleteOverviewModel({ day, athletes: [{ id: 'x', name: 'Syntetisk X', status: 'ferie' }],
    plans: {}, calendarReady: true, complete: true, logs: { usable: true, complete: true, rows: [] } })
  assert.deepEqual(texts(row), ['Ferie'])
  assert.equal(row.lastSession, 'Intet pas logget')
  assert.equal(row.program, 'Intet program')
})

test('2559 render: mærkerne står én gang på rækken', () => {
  const tree = AthleteOverview({ context: { day, athletes: [athletes[4]], plans: {}, calendarReady: false } })
  const marks = nodes(tree).filter(n => n.props?.['data-u11-status']).map(n => n.props.children)
  assert.deepEqual(marks, ['Ferie til 1/12', 'Ikke tilknyttet'])
})

test('2559 model: ugyldig slutdato giver "Ferie" uden dato, aldrig NaN', () => {
  const by = Object.fromEntries(athleteOverviewModel({ day, plans: {}, calendarReady: false, athletes: [
    { id: 'i-1', name: 'Syntetisk Et', status: 'ferie', vacation_until: 'abc' },
    { id: 'i-2', name: 'Syntetisk To', status: 'ferie', vacation_until: '2026-13-45' },
    { id: 'i-3', name: 'Syntetisk Tre', status: 'ferie', vacation_until: day }] }).map(r => [r.athlete.id, texts(r)]))
  assert.deepEqual(by, { 'i-1': ['Ferie'], 'i-2': ['Ferie'], 'i-3': ['Ferie til 28/11'] })
})
