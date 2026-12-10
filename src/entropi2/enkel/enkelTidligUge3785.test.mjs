import test from 'node:test'
import assert from 'node:assert/strict'
import { pasDag } from './enkelPas.mjs'

// Ordre 3785: næste uge låst op tidligt (laesninger.js: denne uge fuldt logget) er currentWeek i enkel visning.
// Dens pas ligger efter i dag og skal være 'kommer', så "Pas lavet" kræver ét ekstra tryk som andre kommende pas.
// 2026-12-10 er en torsdag; den oplåste uge starter mandag 2026-12-14. Syntetiske data.
const NU = new Date('2026-12-10T10:00:00+01:00')
const ex = id => ({ id, name: 'Knæbøj', sets: 3, reps: '5', intensity: 'RPE 8', recommended_weight: 60 })
const denne = { id: 'w1', week_number: 1, start_date: '2026-12-07', sessions: [] }
const naeste = { id: 'w2', week_number: 2, start_date: '2026-12-14', sessions: [
  { id: 's-man', title: 'Mandag pas', weekday: 0, exercises: [ex('e1')] },
  { id: 's-fri', title: 'Uden dag', exercises: [ex('e2')] },
] }

test('3785: pas i en uge, der starter efter i dag, er kommende', () => {
  assert.equal(pasDag(naeste.sessions[0], naeste, [denne, naeste], NU), 'kommer')
  assert.equal(pasDag(naeste.sessions[1], naeste, [denne, naeste], NU), 'kommer', 'også pas uden ugedag')
})

test('3785: afsluttet uge og ukendt dato er uændret', () => {
  const gammel = { ...naeste, id: 'w0', start_date: '2026-11-23' }
  assert.equal(pasDag(gammel.sessions[0], gammel, [gammel], NU), null)
  assert.equal(pasDag(naeste.sessions[0], naeste, [naeste], 'ikke en dato'), null)
  assert.equal(pasDag(naeste.sessions[0], null, [naeste], NU), null)
})
