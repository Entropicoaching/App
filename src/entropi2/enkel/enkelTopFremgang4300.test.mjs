// Ordre 4300: top set fremgang over uger i enkel visning; samme regler som 4228 (hovedloeftUger).
import test from 'node:test'
import assert from 'node:assert/strict'
import { fremgangsKort, topSetLinje, topSetUger } from './enkelTopFremgang.mjs'

const NOW = new Date('2026-12-16T12:00:00Z')
const r = (id, weight, reps, logged_at, extra = {}) => ({ id, weight, reps_completed: reps, logged_at, set_number: 1, skipped: false, ...extra })

test('4300: top set pr. hovedløft pr. uge fra seneste sæt og ugens logs, nyeste først; under 2 uger intet', () => {
  const historik = {
    'squat top set': [r(1, 147.5, 3, '2026-12-08T17:00:00Z'), r(2, 145, 3, '2026-12-01T17:00:00Z'), r(3, 120, 3, '2026-11-24T17:10:00Z', { antaget: true })],
    'squat back-off': [r(4, 160, 5, '2026-12-08T17:20:00Z')],
    'baenkpres top set': [r(5, 100, 3, '2026-12-09T17:00:00Z')],
    roning: [r(6, 60, 10, '2026-12-09T17:00:00Z'), r(7, 55, 10, '2026-12-02T17:00:00Z')],
  }
  const exercises = [{ id: 'sq', name: 'Squat top set' }, { id: 'bp', name: 'Bænkpres top set' }]
  const logs = [{ id: 8, exercise_id: 'sq', set_number: 1, weight: 150, reps_completed: 3, skipped: false, logged_at: '2026-12-15T17:00:00Z' }]
  const uger = topSetUger({ historik, logs, exercises, now: NOW })
  assert.deepEqual(Object.keys(uger), ['squat'])
  assert.deepEqual(uger.squat.map(u => [u.uge, u.weight, u.reps]), [['2026-W51', 150, 3], ['2026-W50', 147.5, 3], ['2026-W49', 145, 3], ['2026-W48', 120, 3]])
  assert.deepEqual(topSetUger({ historik: undefined, logs: [], exercises: [], now: NOW }), {})
})

test('4300: et afkrydset sæt i enkel visning ("Pas lavet"-mærket, planens tal) tæller som løftet', () => {
  const historik = { squat: [r(1, 140, 3, '2026-12-08T17:00:00Z', { antaget: true })] }
  const logs = [{ id: 2, exercise_id: 'sq', set_number: 1, weight: 142.5, reps_completed: 3, note: 'Pas lavet', skipped: false, logged_at: '2026-12-15T17:00:00Z' }]
  const uger = topSetUger({ historik, logs, exercises: [{ id: 'sq', name: 'Squat' }], now: NOW })
  assert.deepEqual(uger.squat.map(u => u.weight), [142.5, 140])
})

test('4300: et sæt i både opslaget og ugens logs tælles én gang (samme id)', () => {
  const historik = { squat: [r(1, 140, 3, '2026-12-15T17:00:00Z'), r(2, 137.5, 3, '2026-12-08T17:00:00Z')] }
  const logs = [{ id: 1, exercise_id: 'sq', set_number: 1, weight: 142.5, reps_completed: 3, skipped: false, logged_at: '2026-12-15T17:00:00Z' }]
  const uger = topSetUger({ historik, logs, exercises: [{ id: 'sq', name: 'Squat' }], now: NOW })
  assert.equal(uger.squat[0].weight, 142.5)
})

test('4300: linjen viser seneste top set og ændringen fra sidste uge, i kg, ellers i reps', () => {
  const u = (uge, weight, reps) => ({ uge, weight, reps, e1rm: 0 })
  assert.equal(topSetLinje([u('2026-W51', 150, 3), u('2026-W50', 147.5, 3)]), 'Sidst 150 kg × 3 · +2,5 kg fra sidste uge')
  assert.equal(topSetLinje([u('2026-W51', 145, 3), u('2026-W50', 147.5, 3)]), 'Sidst 145 kg × 3 · −2,5 kg fra sidste uge')
  assert.equal(topSetLinje([u('2026-W51', 100, 3), u('2026-W50', 100, 2)]), 'Sidst 100 kg × 3 · +1 rep fra sidste uge')
  assert.equal(topSetLinje([u('2026-W51', 100, 3), u('2026-W48', 100, 3)]), 'Sidst 100 kg × 3 · samme som uge 48')
  assert.equal(topSetLinje([u('2027-W01', 100, 5), u('2026-W53', 100, 3)]), 'Sidst 100 kg × 5 · +2 reps fra sidste uge')
  assert.equal(topSetLinje([u('2026-W51', 100, 3)]), null)
})

test('4300: linjen står ved top settet i et hovedløft, ellers ved løftets første række; ikke ved assistance', () => {
  const ex = [{ id: 'a', name: 'Squat back-off' }, { id: 'b', name: 'Squat top set' }, { id: 'c', name: 'Bænkpres' }, { id: 'd', name: 'Bænkpres' }, { id: 'e', name: 'Roning' }]
  const kort = fremgangsKort(ex, new Map([['b', 'Top set']]))
  assert.deepEqual([...kort], [['b', 'squat'], ['c', 'baenk']])
})
