// Ordre 3858: planlinjen siger sæt, gentagelser og vægt i ord; uden kg står "vælg selv vægten".
import test from 'node:test'
import assert from 'node:assert/strict'
import { planLinje } from './enkelPas.mjs'

const rpe = () => 8
const ex = (extra = {}) => ({ name: 'Bænkpres', sets: 4, reps: '4-6', intensity: 'RPE 8', ...extra })

test('med kg: sæt, gentagelser, kg og RPE i ord', () => {
  assert.equal(planLinje(ex({ recommended_weight: 80 }), rpe), '4 sæt × 4-6 gentagelser · 80 kg · RPE 8 (stop med 2 gentagelser tilbage)')
})
test('uden kg: vælg selv vægten, og Sidst løftet står som oplysning', () => {
  assert.equal(planLinje(ex({ reps: '5' }), rpe), '4 sæt × 5 gentagelser · vælg selv vægten · RPE 8 (stop med 2 gentagelser tilbage)')
  const historik = { bænkpres: [{ date: '2026-12-05', sets: [{ weight: 80, reps: 5 }] }] }
  assert.equal(planLinje(ex({ reps: '5' }), rpe, historik), '4 sæt × 5 gentagelser · vælg selv vægten · RPE 8 (stop med 2 gentagelser tilbage) · Sidst løftet: 80 kg')
})
test('ét sæt og én gentagelse i ental', () => {
  assert.equal(planLinje(ex({ sets: 1, reps: '1', recommended_weight: 100 }), rpe), '1 sæt × 1 gentagelse · 100 kg · RPE 8 (stop med 2 gentagelser tilbage)')
  assert.equal(planLinje(ex({ sets: 1, reps: '3' }), rpe), '1 sæt × 3 gentagelser · vælg selv vægten · RPE 8 (stop med 2 gentagelser tilbage)')
})
test('interval og fri tekst', () => {
  assert.equal(planLinje(ex({ reps: '8-10', recommended_weight: 62.5 }), rpe), '4 sæt × 8-10 gentagelser · 62,5 kg · RPE 8 (stop med 2 gentagelser tilbage)')
  assert.equal(planLinje(ex({ reps: 'AMRAP', recommended_weight: 60 }), rpe), '4 sæt × AMRAP · 60 kg · RPE 8 (stop med 2 gentagelser tilbage)')
})
