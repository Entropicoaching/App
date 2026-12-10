// Ordre 3706: Hjem vælger dagens pas på den rigtige ugedag og tåler øvelser uden sæt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { homeModel } from './homeModel.mjs'
import { findDagensPas } from '../../nextSet.js'
import { nextTrainingHome } from '../../athlete/nextTrainingHome.mjs'

const athlete = Object.freeze({ id: 'synthetic-athlete' })
const onsdag = new Date('2026-12-09T10:00:00+01:00')
const pas = (id, weekday, exercises) => ({ id, weekday, exercises })
const ex = (id, sets) => ({ id, name: `Syntetisk ${id}`, sets, reps: 5 })
// Coachens Startdato er et frit datofelt; ugen starter her en onsdag.
const week = sessions => ({ id: 'w-onsdag', athlete_id: athlete.id, week_number: 1, start_date: '2026-12-09', sessions })

test('3706: uge med onsdag som startdato, onsdagspasset er dagens pas på Hjem som i Dagens pas', () => {
  const w = week([pas('man', 0, [ex('m1', 3)]), pas('ons', 2, [ex('o1', 3)])])
  const dagens = findDagensPas([w], w, [], onsdag)
  assert.equal(dagens.session.id, 'ons')
  const hjem = homeModel({ allWeeks: [w], currentWeek: w, exerciseLogs: [], now: onsdag, athlete })
  assert.equal(hjem.kind, 'today')
  assert.equal(hjem.target?.session.id, 'ons')
  assert.equal(hjem.date, '2026-12-09')
})

test('3706: mandagspasset i en onsdagsuge ligger mandag 14.12, ikke i dag', () => {
  const w = week([pas('man', 0, [ex('m1', 3)])])
  const hjem = homeModel({ allWeeks: [w], currentWeek: w, exerciseLogs: [], now: onsdag, athlete })
  assert.equal(hjem.kind, 'next')
  assert.equal(hjem.target?.session.id, 'man')
  assert.equal(hjem.date, '2026-12-14')
  const kort = nextTrainingHome({ enabled: true, allWeeks: [w], currentWeek: w, exerciseLogs: [], now: onsdag })
  assert.equal(kort.day, 'Mandag')
  assert.equal(kort.date, '2026-12-14')
})

test('3706: mandagsuger er uændrede', () => {
  const w = { ...week([pas('man', 0, [ex('m1', 3)]), pas('ons', 2, [ex('o1', 3)])]), start_date: '2026-12-07' }
  const hjem = homeModel({ allWeeks: [w], currentWeek: w, exerciseLogs: [], now: onsdag, athlete })
  assert.equal(hjem.target?.session.id, 'ons')
  assert.equal(hjem.date, '2026-12-09')
})

test('3706: en øvelse uden sæt skjuler ikke dagens pas på Hjem', () => {
  const w = { ...week([pas('ons', 2, [ex('o1', 3), ex('o2', null), ex('o3', 0)])]), start_date: '2026-12-07' }
  const logs = [{ exercise_id: 'o1', set_number: 1 }]
  const hjem = homeModel({ allWeeks: [w], currentWeek: w, exerciseLogs: logs, now: onsdag, athlete })
  assert.equal(hjem.kind, 'today')
  assert.equal(hjem.target?.session.id, 'ons')
  assert.equal(hjem.logged, 1)
  assert.equal(hjem.total, 3)
})

test('3706: et pas helt uden sæt eller med ugyldige sæt er stadig ikke tilgængeligt', () => {
  for (const exercises of [[ex('o1', null)], [ex('o1', 3), ex('o2', -1)], [ex('o1', 3), ex('o2', 2.5)]]) {
    const w = { ...week([pas('ons', 2, exercises)]), start_date: '2026-12-07' }
    const hjem = homeModel({ allWeeks: [w], currentWeek: w, exerciseLogs: [], now: onsdag, athlete })
    assert.equal(hjem.target, null)
  }
})
