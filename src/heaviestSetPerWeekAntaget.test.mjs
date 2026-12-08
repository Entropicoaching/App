import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heaviestSetPerWeek, PAS_LAVET_NOTE } from './exerciseProgress.js'

const row = (weight, extra = {}) => ({ weight, reps_completed: 5, logged_at: '2026-10-28', ...extra })

test('antagne saet taeller ikke som ugens tungeste', () => {
  const out = heaviestSetPerWeek([row(200, { note: PAS_LAVET_NOTE }), row(100)])
  assert.equal(out.length, 1)
  assert.equal(out[0].weight, 100)
})

test('antagne saet med RPE-markoer udelukkes ogsaa', () => {
  const out = heaviestSetPerWeek([row(200, { note: `${PAS_LAVET_NOTE}
[appData2-rpe-v1:{"a":1}]` }), row(90)])
  assert.equal(out[0].weight, 90)
})

test('uge med kun antagne saet giver intet bedste saet og ingen fejl', () => {
  assert.deepEqual(heaviestSetPerWeek([row(200, { note: PAS_LAVET_NOTE })]), [])
})

test('almindelige noter og skipped er uaendret', () => {
  assert.equal(heaviestSetPerWeek([row(110, { note: 'tungt' }), row(300, { skipped: true })])[0].weight, 110)
})
