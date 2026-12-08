// 3447: draft-next-week kopierer ugens øvelser til næste uge. Reps og intensitet
// må ikke klippes til første tal, og den interne udkastnote må ikke nå atleten.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const helperUrl = new URL('../../supabase/functions/_shared/draftExercise.js', import.meta.url)
const indexSource = readFileSync(new URL('../../supabase/functions/draft-next-week/index.ts', import.meta.url), 'utf8')
const load = () => import(helperUrl.href)

test('3447 F1: reps-interval og procent-intensitet bevares i udkastet', async () => {
  const { draftExerciseFromPlan } = await load()
  const ex = draftExerciseFromPlan({ name: 'Squat', sets: 3, reps: '6-8', intensity: '80%', recommended_weight: 100 }, 100, null)
  assert.equal(ex.reps, '6-8')
  assert.equal(ex.intensity, '80%')
  assert.equal(ex.rpeTarget, undefined)
  assert.equal(ex.sets.length, 3)
  for (const set of ex.sets) {
    assert.equal(set.reps, undefined)
    assert.equal(set.weight, 100)
  }
})

test('3447 F1: rene tal og RPE-tal kopieres som før', async () => {
  const { draftExerciseFromPlan, planRpeFromIntensity } = await load()
  const ex = draftExerciseFromPlan({ name: 'Bænk', sets: 2, reps: '5', intensity: 'RPE 8', note: 'pause' }, 82.5, '+2.5kg (RPE 6.5 < plan)')
  assert.deepEqual(ex.sets, [{ reps: 5, weight: 82.5 }, { reps: 5, weight: 82.5 }])
  assert.equal(ex.rpeTarget, 8)
  assert.equal(ex.intensity, undefined)
  assert.equal(ex.note, 'pause | +2.5kg (RPE 6.5 < plan)')
  assert.equal(planRpeFromIntensity('7,5'), 7.5)
  assert.equal(planRpeFromIntensity('RPE 7-8'), null)
  assert.equal(planRpeFromIntensity('80%'), null)
  assert.equal(planRpeFromIntensity(null), null)
})

test('3447 F1: progression bruger ikke procent som RPE', () => {
  assert.doesNotMatch(indexSource, /const planRpe = num\(e\.intensity\)/)
  assert.match(indexSource, /planRpeFromIntensity\(e\.intensity\)/)
  assert.match(indexSource, /draftExerciseFromPlan\(/)
})

test('3447 F2: udkastets ugenote er tom, så atleten ikke ser intern tekst', async () => {
  const { DRAFT_COACH_NOTE } = await load()
  assert.equal(DRAFT_COACH_NOTE, '')
  assert.doesNotMatch(indexSource, /SKAL reviewes af Marc/)
  assert.match(indexSource, /coachNote: DRAFT_COACH_NOTE/)
})
