// ORDRE 3403: en ny uge får nummer max(week_number)+1. Dens startdato skal
// passe til det nummer, også når de seneste uger endnu ikke har en dato.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextWeekStartDate, fillMissingWeekDates } from './weekDates.js'

test('ny uge efter udaterede uger kolliderer ikke med deres udfyldte datoer', () => {
  const weeks = [
    { id: 'a', week_number: 1, start_date: '2026-12-07' },
    { id: 'b', week_number: 2, start_date: null },
    { id: 'c', week_number: 3 },
  ]
  const fyldt = fillMissingWeekDates(weeks).map(w => w.start_date)
  assert.deepEqual(fyldt, ['2026-12-14', '2026-12-21'])
  assert.equal(nextWeekStartDate(weeks), '2026-12-28')
  assert.ok(!fyldt.includes(nextWeekStartDate(weeks)))
})

test('ankeret er den højeste daterede uge, afstanden tælles i ugenumre', () => {
  const weeks = [
    { week_number: 4 },
    { week_number: 2, start_date: '2026-12-28' },
    { week_number: 1, start_date: '2026-12-21' },
  ]
  // uge 4 er 2027-01-11, så den nye uge 5 starter ugen efter
  assert.equal(nextWeekStartDate(weeks), '2027-01-18')
})

test('alle uger daterede giver samme dato som før', () => {
  assert.equal(nextWeekStartDate([{ week_number: 1, start_date: '2026-12-14' }, { week_number: 2, start_date: '2026-12-28' }]), '2027-01-04')
})
