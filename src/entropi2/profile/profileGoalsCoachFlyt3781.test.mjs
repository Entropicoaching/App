import test from 'node:test'
import assert from 'node:assert/strict'
import { createProfileGoals } from './profileGoalsController.mjs'
import { goalStorageKey } from './profileGoalsStore.mjs'

// Ordre 3781: atletens lokale profilmål viste den gamle stævnedato, efter coachen havde flyttet eller slettet stævnet.
const athlete = Object.freeze({ id: 'fixture-athlete', user_id: 'fixture-user', goal: 'bulk', weight_class: 83, competition_date: '2026-12-20' })
const own = () => ({ enabled: true, athleteId: athlete.id, ownerId: athlete.user_id, athleteUserId: athlete.user_id })
const memory = () => { const rows = new Map(); return { rows, storage: () => ({ getItem: key => rows.get(key) ?? null, setItem: (key, value) => rows.set(key, value) }) } }
const open = (source, storage) => { const c = createProfileGoals({ enabled: true, athlete: source, getScope: own, storage }); assert.equal(c.load(), true); return c }

test('3781: coachen flytter eller sletter stævnet efter atletens gem; profilen viser coachens dato', async () => {
  const m = memory(), first = open(athlete, m.storage)
  assert.equal(first.change('target_weight', '81'), true); assert.equal(await first.save(), true)
  const moved = open({ ...athlete, competition_date: '2027-01-10' }, m.storage).snapshot()
  assert.equal(moved.values.competition_date, '2027-01-10')
  assert.equal(moved.values.target_weight, 81)
  assert.deepEqual(moved.localFields.sort(), ['goal', 'target_weight', 'weight_class'])
  assert.equal(open({ ...athlete, competition_date: null }, m.storage).snapshot().values.competition_date, null)
  assert.equal(open(athlete, m.storage).snapshot().values.competition_date, '2026-12-20')
})

test('3781: atletens egen dato vinder, så længe coachen ikke har ændret sin', async () => {
  const m = memory(), first = open(athlete, m.storage)
  assert.equal(first.change('competition_date', '2027-02-07'), true); assert.equal(await first.save(), true)
  assert.equal(open(athlete, m.storage).snapshot().values.competition_date, '2027-02-07')
  assert.equal(open({ ...athlete, competition_date: '2027-03-01' }, m.storage).snapshot().values.competition_date, '2027-03-01')
  // Ældre poster uden base læses som før.
  m.rows.set(goalStorageKey(own()), JSON.stringify({ schema: 'entropi2-profile-goals/v1', fields: { competition_date: '2027-02-07' } }))
  assert.equal(open({ ...athlete, competition_date: '2027-03-01' }, m.storage).snapshot().values.competition_date, '2027-02-07')
})
