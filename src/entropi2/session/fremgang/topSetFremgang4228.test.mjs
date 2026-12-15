// Ordre 4228: fremgang i top set og e1RM pr. hovedløft og ændringen mod sidste gang.
import test from 'node:test'
import assert from 'node:assert/strict'
import { hovedloeftUger, topSetAendring, ugeLinje, ugeTekst } from './topSetFremgang.mjs'
import { readHomeLastSets } from '../../home/homeLastSetRead.mjs'

const NOW = Date.parse('2026-12-15T12:00:00Z')
const log = (name, weight, reps, logged_at, extra = {}) => ({ weight, reps_completed: reps, logged_at, skipped: false, exercises: { name }, ...extra })

test('4228: top set og bedste e1RM pr. hovedløft pr. uge, nyeste uge først; lette og antagne sæt tæller ikke', () => {
  const rows = [
    log('Squat top set', 140, 3, '2026-12-14T17:00:00Z'),
    log('Squat backoff', 150, 2, '2026-12-14T17:10:00Z'),
    log('Squat', 120, 8, '2026-12-14T17:20:00Z'),
    log('Squat', 137.5, 3, '2026-12-08T17:00:00Z'),
    log('Squat', 160, 1, '2026-12-08T17:00:00Z', { note: 'Pas lavet' }),
    log('Bænkpres', 100, 5, '2026-12-10T17:00:00Z'),
    log('Front squat', 200, 1, '2026-12-10T17:00:00Z'),
    log('Dødløft', 200, 12, '2026-12-10T17:00:00Z')
  ]
  const lifts = hovedloeftUger(rows, { now: NOW })
  assert.deepEqual(lifts.map(l => l.key), ['squat', 'baenk'])
  const squat = lifts[0]
  assert.deepEqual(squat.uger.map(u => u.uge), ['2026-W51', '2026-W50'])
  assert.deepEqual(squat.uger[0], { uge: '2026-W51', weight: 140, reps: 3, e1rm: 154 })
  assert.equal(squat.uger[1].weight, 137.5)
  assert.equal(ugeTekst('2026-W51'), 'Uge 51')
  assert.equal(ugeLinje(squat.uger[0]), '140 kg × 3 · e1RM 154 kg')
  assert.deepEqual(hovedloeftUger([], { now: NOW }), [])
})

const EX = [{ id: 'sq', name: 'Squat' }, { id: 'rdl', name: 'Rumænsk dødløft' }]
const today = (exercise_id, set_number, weight, reps, at) => ({ exercise_id, set_number, weight, reps_completed: reps, skipped: false, logged_at: at })
const history = { squat: [{ weight: 137.5, reps_completed: 3, logged_at: '2026-12-08T17:00:00Z' }, { weight: 120, reps_completed: 5, logged_at: '2026-12-08T17:10:00Z' },
  { weight: 130, reps_completed: 3, logged_at: '2026-12-01T17:00:00Z' }] }

test('4228: efter et loget top set én linje med ændringen i kg og e1RM mod sidste gang', () => {
  const r = topSetAendring({ logs: [today('sq', 1, 140, 3, '2026-12-15T11:00:00Z')], exercises: EX, history, now: NOW })
  assert.equal(r.kg, 2.5)
  assert.equal(r.e1rm, 154 - 151)
  assert.equal(r.tekst, 'Top set 140 kg × 3: +2,5 kg og e1RM +3 kg mod sidst (8. dec.)')
})

test('4228: intet tal uden sidste gang, efter et lettere sæt eller for andet end hovedløft', () => {
  const first = today('sq', 1, 140, 3, '2026-12-15T11:00:00Z')
  assert.equal(topSetAendring({ logs: [first], exercises: EX, history: {}, now: NOW }), null)
  assert.equal(topSetAendring({ logs: [first], exercises: EX, history: undefined, now: NOW }), null)
  assert.equal(topSetAendring({ logs: [first, today('sq', 2, 120, 5, '2026-12-15T11:05:00Z')], exercises: EX, history, now: NOW }), null)
  assert.equal(topSetAendring({ logs: [first, today('rdl', 1, 100, 5, '2026-12-15T11:10:00Z')], exercises: EX, history, now: NOW }), null)
  const fald = topSetAendring({ logs: [today('sq', 1, 135, 3, '2026-12-15T11:00:00Z')], exercises: EX, history, now: NOW })
  assert.match(fald.tekst, /^Top set 135 kg × 3: −2,5 kg og e1RM −2 kg mod sidst/)
})

test('4228: "Pas lavet" fra sidste-sæt-opslaget er mærket og bliver ikke sidste gangs top set', async () => {
  const rows = [{ weight: 180, reps_completed: 3, logged_at: '2026-12-10T17:00:00Z', note: 'Pas lavet', exercises: { name: 'Squat' } },
    { weight: 137.5, reps_completed: 3, logged_at: '2026-12-08T17:00:00Z', note: null, exercises: { name: 'Squat' } }]
  const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: rows, error: null }) }
  const map = await readHomeLastSets({ athleteId: 'a1', client: { from: () => q } })
  const r = topSetAendring({ logs: [today('sq', 1, 140, 3, '2026-12-15T11:00:00Z')], exercises: EX, history: map, now: NOW })
  assert.equal(r.sidst.weight, 137.5)
})
