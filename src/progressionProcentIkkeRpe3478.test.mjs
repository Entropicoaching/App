// 3478: "80%" er en belastning i procent, ikke RPE 80.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { targetPrescriptionForExercise } from '../supabase/functions/_shared/progressionState.js'

const rpeFor = exercise => targetPrescriptionForExercise(exercise).rpe_target

test('3478: procent i intensity bliver ikke til RPE', () => {
  assert.equal(rpeFor({ intensity: '80%' }), null)
  assert.equal(rpeFor({ intensity: '80 %' }), null)
  assert.equal(rpeFor({ intensity: '@80%' }), null)
})

test('3478: RPE over 10 afvises, gyldig RPE bevares', () => {
  assert.equal(rpeFor({ intensity: 80 }), null)
  assert.equal(rpeFor({ intensity: 'RPE 80' }), null)
  assert.equal(rpeFor({ rpeTarget: 11 }), null)
  assert.equal(rpeFor({ intensity: 8 }), 8)
  assert.equal(rpeFor({ intensity: 'RPE 7,5' }), 7.5)
  assert.equal(rpeFor({ rpeTarget: 9 }), 9)
  assert.equal(rpeFor({ intensity: 0 }), 0)
})
