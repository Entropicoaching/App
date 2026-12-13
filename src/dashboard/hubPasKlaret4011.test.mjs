import test from 'node:test'
import assert from 'node:assert/strict'
import { pasKlaretTal, pasKlaretKort } from './pasKlaret4011.mjs'
import { installCoachTabsFixture, expand, text, baseProps } from './coachTabsFixture.mjs'

installCoachTabsFixture()
const { default: HubTab } = await import('./HubTab.jsx')

// Opdigtet uge: ét pas, 4 sæt (2 øvelser med 2 sæt hver), mandag 2026-12-07.
const week = { id: 'w1', athlete_id: 'syn-a', start_date: '2026-12-07', sessions: [
  { id: 's1', title: 'Pas 1', weekday: 0, exercises: [{ id: 'e1', sets: 2, reps: '5' }, { id: 'e2', sets: 2, reps: '8' }] }] }
const now = '2026-12-09T10:00:00Z'
const log = (exercise_id, set_number) => ({ exercise_id, set_number, athlete_id: 'syn-a', skipped: false, reps_completed: 5, weight: 60, logged_at: '2026-12-08T09:00:00Z', note: null })
const tal = logs => pasKlaretTal({ week, exerciseLogs: logs, athleteId: 'syn-a', now })

test('1 af 4 sæt giver Pas klaret 0 af 1 og Påbegyndt 1', () => {
  const kort = pasKlaretKort(tal([log('e1', 1)]))
  assert.equal(kort.value, '0 af 1')
  assert.match(kort.sub, /Påbegyndt 1 · 1 sæt/)
})

test('4 af 4 sæt giver Pas klaret 1 af 1', () => {
  const kort = pasKlaretKort(tal([log('e1', 1), log('e1', 2), log('e2', 1), log('e2', 2)]))
  assert.equal(kort.value, '1 af 1')
  assert.match(kort.sub, /Påbegyndt 1 · 4 sæt/)
})

test('intet logget giver 0 af 1 og Påbegyndt 0, manglende data giver ingen opfundne tal', () => {
  assert.equal(pasKlaretKort(tal([])).value, '0 af 1')
  assert.match(pasKlaretKort(tal([])).sub, /Påbegyndt 0 · 0 sæt/)
  assert.equal(tal(undefined), null)
  assert.doesNotMatch(pasKlaretKort(null, 1).value, /^\d+ af/)
})

test('coachens Hjem-kort viser Pas klaret og Påbegyndt, ikke Træninger denne uge', () => {
  const vis = pasKlaret => text(expand(HubTab(baseProps({ weeklyActivity: { 'synthetic-a': { sessions: 1, sets: 1 } }, plannedPas: 1, pasKlaret }))))
  const en = vis(tal([log('e1', 1)]))
  assert.match(en, /Pas klaret/); assert.match(en, /0 af 1/); assert.match(en, /Påbegyndt 1 · 1 sæt/)
  assert.doesNotMatch(en, /Træninger denne uge|1 af 1/)
  assert.match(vis(tal([log('e1', 1), log('e1', 2), log('e2', 1), log('e2', 2)])), /1 af 1/)
})
