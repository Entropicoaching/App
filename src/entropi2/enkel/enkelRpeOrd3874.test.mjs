// Ordre 3874: RPE og RIR forklaret i ord i planlinjen; kun teksten, intet gemmes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { planLinje } from './enkelPas.mjs'

const ex = intensity => ({ name: 'Bænkpres', sets: 4, reps: '4-6', recommended_weight: 80, intensity })
const linje = (intensity, rpe) => planLinje(ex(intensity), () => rpe)

test('rent RPE-tal fra 6 til 10 forklares i gentagelser tilbage', () => {
  assert.equal(linje('RPE 8', 8), '4 sæt × 4-6 gentagelser · 80 kg · RPE 8 (stop med 2 gentagelser tilbage)')
  assert.equal(linje('RPE 9', 9), '4 sæt × 4-6 gentagelser · 80 kg · RPE 9 (stop med 1 gentagelse tilbage)')
  assert.equal(linje('RPE 10', 10), '4 sæt × 4-6 gentagelser · 80 kg · RPE 10 (ingen gentagelser tilbage)')
  assert.equal(linje('RPE 8.5', 8.5), '4 sæt × 4-6 gentagelser · 80 kg · RPE 8,5 (stop med 1 til 2 gentagelser tilbage)')
})
test('RPE under 6 står uændret', () => {
  assert.equal(linje('RPE 5', 5), '4 sæt × 4-6 gentagelser · 80 kg · RPE 5')
})
test('N RIR forklares, og den gamle tekst står i parentes', () => {
  assert.equal(linje('2 RIR'), '4 sæt × 4-6 gentagelser · 80 kg · stop med 2 gentagelser tilbage (2 RIR)')
  assert.equal(linje('1 RIR'), '4 sæt × 4-6 gentagelser · 80 kg · stop med 1 gentagelse tilbage (1 RIR)')
  assert.equal(linje('1-2 rir'), '4 sæt × 4-6 gentagelser · 80 kg · stop med 1-2 gentagelser tilbage (1-2 rir)')
  assert.equal(linje('0 RIR'), '4 sæt × 4-6 gentagelser · 80 kg · ingen gentagelser tilbage (0 RIR)')
})
test('andet står som i dag', () => {
  assert.equal(linje('80%'), '4 sæt × 4-6 gentagelser · 80 kg · 80%')
  assert.equal(linje('RPE 7-8'), '4 sæt × 4-6 gentagelser · 80 kg · RPE 7-8')
})
