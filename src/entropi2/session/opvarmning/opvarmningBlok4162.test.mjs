// Ordre 4162 (Marc 13. dec.: "lige nu er mine øvelser til opvarmning skrevet ind som alm øvelser og det er
// bare lidt bøvlet at bladre igennem for at komme til top set"). Opvarmningsøvelser står som én blok øverst,
// passet åbner på første arbejdssæt, og opvarmning tæller ikke som sæt, i volumen eller i sæt-loggen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { dom, button } from '../a11y-dom.mjs'
import { mountSession } from '../sessionView.mjs'
import { createSessionController } from '../sessionModel.mjs'
import { volumeModel } from '../../volume/volumeModel.mjs'
import { isWarmupExercise, warmupName, toggleWarmupName, warmupMinutes, withWarmupBlocks, readWarmupDone } from './opvarmningBlok.mjs'

function fixture({ marked = true } = {}) {
  const values = new Map()
  const name = n => marked ? `Opvarmning: ${n}` : n
  const exercises = [
    { id: 'w1', name: name('Cat-cow'), sets: 1, reps: '10', exercise_order: 1 },
    { id: 'w2', name: name('Glute bridge'), sets: 2, reps: '12', note: 'Rolig', exercise_order: 2 },
    { id: 'lift', name: 'Squat', sets: 2, reps: '3', recommended_weight: 100, exercise_order: 3 },
  ]
  const week = { id: 'week', start_date: '2026-10-26', week_number: 1,
    sessions: [{ id: 'session', title: 'Pas', weekday: 3, exercises }] }
  const calls = []
  const p = { enabled: true, athleteId: 'synthetic', athlete: { id: 'synthetic' }, allWeeks: [week], currentWeek: week,
    storage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) },
    exerciseLogs: [], logInputs: {}, now: new Date('2026-10-29T12:00Z'), parsePlannedRpe: () => null,
    setLogInputs() {}, onLogSet: async (ex, set_number) => { calls.push([ex.id, set_number]); p.exerciseLogs.push({ exercise_id: ex.id, set_number }); return { phase: 'saved' } } }
  return { p, calls, values }
}
const clock = { Date: { now: () => 0 }, setInterval() {}, clearInterval() {} }

test('genkendelse: "Opvarmning:" foran navnet eller is_warmup; almindelige navne er ikke opvarmning', () => {
  for (const name of ['Opvarmning: Cat-cow', 'opvarmning - hofte', 'Opv. Pallof press', 'Warm-up: band pull', 'Opvarmning'])
    assert.equal(isWarmupExercise({ name }), true, name)
  for (const name of ['Squat', 'Opvarmningssæt squat', 'Bænkpres', '', null])
    assert.equal(isWarmupExercise({ name }), false, String(name))
  assert.equal(isWarmupExercise({ name: 'Cat-cow', is_warmup: true }), true)
  assert.equal(warmupName('Opvarmning: Cat-cow'), 'Cat-cow')
  assert.equal(warmupName('Opvarmning'), 'Opvarmning')
})

test('coachens ene tryk sætter og fjerner markeringen', () => {
  assert.equal(toggleWarmupName('Cat-cow'), 'Opvarmning: Cat-cow')
  assert.equal(toggleWarmupName('Opvarmning: Cat-cow'), 'Cat-cow')
  assert.equal(toggleWarmupName(toggleWarmupName('Glute bridge')), 'Glute bridge')
})

test('programmer uden markering er uændrede, også som samme objekter', () => {
  const { p } = fixture({ marked: false })
  assert.equal(withWarmupBlocks(p), p)
  // Et pas, hvor alt er opvarmning, vises som i dag.
  const week = { id: 'w', sessions: [{ id: 's', exercises: [{ id: 'a', name: 'Opvarmning: A', sets: 1 }] }] }
  const all = { enabled: true, allWeeks: [week], currentWeek: week }
  assert.equal(withWarmupBlocks(all), all)
})

test('markeret opvarmning flyttes til session.opvarmning; samme indgang giver samme program', () => {
  const { p } = fixture()
  const a = withWarmupBlocks(p), b = withWarmupBlocks({ ...p })
  assert.deepEqual(a.currentWeek.sessions[0].exercises.map(e => e.id), ['lift'])
  assert.deepEqual(a.currentWeek.sessions[0].opvarmning.map(e => e.id), ['w1', 'w2'])
  assert.equal(a.allWeeks, b.allWeeks); assert.equal(a.currentWeek, b.currentWeek)
  assert.equal(warmupMinutes(a.currentWeek.sessions[0].opvarmning), 3)
})

test('passet åbner på første arbejdssæt, og opvarmning tæller ikke i passets sæt', () => {
  const { p } = fixture()
  const c = createSessionController(() => withWarmupBlocks(p))
  assert.equal(c.start(), true)
  const s = c.state()
  assert.equal(s.key, 'lift_1')
  assert.equal(s.total, 2)
})

test('passet med blok: titel, afkrydsning på telefonen, intet i sæt-loggen, Squat står stadig', async () => {
  const { p, calls, values } = fixture()
  const root = dom()
  const view = mountSession(root, () => withWarmupBlocks(p), { clock })
  button(root, 'Start dagens pas').click()
  assert.equal(root.querySelector('[data-heading]').textContent, 'Squat')
  const block = () => root.querySelector('[data-opvarmning-blok]')
  assert.equal(block().querySelector('summary').textContent, 'Opvarmning (2 øvelser, ca. 3 min)')
  assert.equal(block().querySelectorAll('[data-opvarmning-oevelse]').length, 2)
  assert.match(block().textContent, /Cat-cow · 1 × 10/)
  assert.match(block().textContent, /Rolig/)
  button(root, 'Kryds hele opvarmningen af').click()
  assert.equal(block().getAttribute('data-opvarmning-blok'), 'klaret')
  assert.equal(block().querySelector('summary').textContent, 'Opvarmning klaret (2 øvelser)')
  assert.deepEqual([...readWarmupDone('session', p.storage)].sort(), ['w1', 'w2'])
  assert.equal(calls.length, 0)
  assert.equal(root.querySelector('[data-heading]').textContent, 'Squat')
  button(root, 'Fjern afkrydsning').click()
  assert.equal(values.size, 0)
  await view.controller.approve('lift_1', { weight: '100', reps: '3', rpe: '' }, view.controller.state().selection.stamp)
  assert.deepEqual(calls, [['lift', 1]])
  view.dispose()
})

test('pas uden markering ser ud som i dag: ingen blok, åbner på første øvelse', () => {
  const { p } = fixture({ marked: false })
  const root = dom()
  const view = mountSession(root, () => withWarmupBlocks(p), { clock })
  button(root, 'Start dagens pas').click()
  assert.equal(root.querySelector('[data-opvarmning-blok]'), null)
  assert.equal(root.querySelector('[data-heading]').textContent, 'Cat-cow')
  view.dispose()
})

test('volumen tæller ikke sæt i opvarmningsøvelser', () => {
  const now = new Date('2026-10-29T12:00:00Z')
  const log = name => ({ exercises: { name }, logged_at: '2026-10-28T10:00:00Z', skipped: false })
  const med = volumeModel({ volumeLoading: false, volumeLogs: [log('Squat'), log('Opvarmning: Goblet squat')], now })
  const uden = volumeModel({ volumeLoading: false, volumeLogs: [log('Squat')], now })
  assert.deepEqual(med.rows, uden.rows)
  // Før 4162 talte opvarmningssættet som et ukendt sæt i ugens volumen.
  assert.equal(med.current.ukendteSaet, uden.current.ukendteSaet)
})
