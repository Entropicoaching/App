import test from 'node:test'
import assert from 'node:assert/strict'
import { databaseTemplates } from './model.mjs'

// 3527: kun syntetiske skabeloner. Én ugyldig vare eller et langt navn skjuler ikke skabelonen.
const athleteId = 'synthetic-a'
const good = { meal: 'Syntetisk a', kcal: '300', protein: '20', carb: '30', fat: '10' }

test('3527: en ugyldig vare springes over med en dansk linje, de gyldige bliver', () => {
  const result = databaseTemplates([{ id: 't1', athlete_id: athleteId, name: 'Syntetisk dag', items: [
    good, { meal: 'Syntetisk b', kcal: '-5', protein: '1', carb: '1', fat: '1' }, null,
  ] }], athleteId)
  assert.equal(result.length, 1)
  assert.equal(result[0].meal.kcal, 300)
  assert.match(result[0].note, /sprunget over/u)
})

test('3527: en skabelon uden gyldige varer vises stadig ikke', () => {
  assert.deepEqual(databaseTemplates([{ id: 't1', athlete_id: athleteId, name: 'Syntetisk', items: [null] }], athleteId), [])
})

test('3527: et navn over 80 tegn forkortes i stedet for at skjule skabelonen', () => {
  const [template] = databaseTemplates([{ id: 't1', athlete_id: athleteId, name: 'x'.repeat(120), items: [good] }], athleteId)
  assert.equal(template.name.length, 80)
  assert.equal(template.note, undefined)
})
