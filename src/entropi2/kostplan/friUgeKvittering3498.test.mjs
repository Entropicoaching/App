// 3498: en dagskvittering ([appData2-day-v1]) er metadata, aldrig mad (coachNutrition.mjs:105, coachAttention followsPlan).
// En dag med kun en kvittering (fx efter at alle måltider er slettet) må ikke tælle som logget dag i friUge,
// hverken i atletens ugelinje (ugeFriModel) eller i coachens linje (nutritionWeek). Syntetiske data, ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { friUge } from './friPulje.mjs'
import { ugeFriLinje } from './atlet/ugeFriModel.mjs'
import { nutritionGoalWeek } from '../kostMaal/nutritionWeek.mjs'

const today = '2026-11-26'
const plan = date => ({ date, state: 'approved', friPct: 15, targets: { kcal: 2000, protein: 100 }, maaltider: ['Morgen', 'Middag'] })
const raekke = (date, meal, kcal = 800) => ({ athlete_id: 'a', date, meal, kcal, protein: 40 })
const kvittering = date => ({ athlete_id: 'a', date, meal: '[appData2-day-v1][]', kcal: 0, protein: 0 })
const dage = ['2026-11-24', '2026-11-25'].map(plan)

test('friUge: en dag med kun en kvittering er ikke logget og ikke holdt', () => {
  const rows = [raekke('2026-11-24', 'Morgen'), raekke('2026-11-24', 'Middag'), kvittering('2026-11-25')]
  assert.deepEqual(friUge({ dage, raekker: rows }), { basis: 2, basisAf: 4, holdt: 1, vurderede: 1, dage: 2 })
  assert.deepEqual(friUge({ dage, raekker: [kvittering('2026-11-24'), kvittering('2026-11-25')] }),
    { basis: 0, basisAf: 4, holdt: 0, vurderede: 0, dage: 2 })
})

test('friUge: kvittering ved siden af mad ændrer intet', () => {
  const uden = [raekke('2026-11-24', 'Morgen'), raekke('2026-11-25', 'Fri: stor', 450)]
  assert.deepEqual(friUge({ dage, raekker: [...uden, kvittering('2026-11-24'), kvittering('2026-11-25')] }), friUge({ dage, raekker: uden }))
})

test('atlet og coach viser samme antal loggede dage, kvitteringsdagen tæller ikke', () => {
  const rows = [raekke('2026-11-24', 'Morgen'), raekke('2026-11-24', 'Middag'), kvittering('2026-11-25')]
  assert.equal(ugeFriLinje({ dage, raekker: rows, today }), 'Seneste 7 dage: basemåltider fulgt 2 af 4, fri pulje holdt 1 af 1 logget dag.')
  assert.equal(ugeFriLinje({ dage, raekker: [kvittering('2026-11-25')], today }), null)
  const basis = { state: 'ready', days: new Map([['2026-11-24', { kcal: 1600, protein: 80 }]]) }
  const coach = nutritionGoalWeek({ athlete: { id: 'a', kcal_target: 2000, protein_target: 100 }, today, planDays: dage,
    coachNutrition: { rows }, session: { user: { id: 'c' } }, readContext: { coachId: 'c', day: today, athleteIds: ['a'] } }, basis)
  assert.match(coach.text, /Basemåltider fulgt: 2 af 4\. Fri pulje holdt: 1 af 1 logget dag\./)
})
