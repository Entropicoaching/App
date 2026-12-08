import test from 'node:test'
import assert from 'node:assert/strict'
import { databaseTemplates } from './model.mjs'

// 3404: kun syntetiske skabeloner. En skabelon med flere måltider summeres til
// ét måltid; summen må ikke bære flydende støj videre til meal_logs.
const athleteId = 'synthetic-a'

test('3404: summen af en skabelon med flere måltider har ingen flydende støj', () => {
  const [template] = databaseTemplates([{ id: 't1', athlete_id: athleteId, name: 'Syntetisk dag', items: [
    { meal: 'Syntetisk a', kcal: '312,1', protein: '0,1', carb: '10,1', fat: '0,7' },
    { meal: 'Syntetisk b', kcal: '210,2', protein: '0,2', carb: '20,2', fat: '0,1' },
  ] }], athleteId)
  assert.deepEqual(
    { kcal: template.meal.kcal, protein: template.meal.protein, carb: template.meal.carb, fat: template.meal.fat },
    { kcal: 522.3, protein: 0.3, carb: 30.3, fat: 0.8 })
})
