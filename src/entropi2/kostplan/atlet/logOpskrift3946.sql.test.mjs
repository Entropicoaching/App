// 3946: "Spist som opskriften" skriver én række i meal_logs under den eksisterende RLS (prøveskemaet fra
// scripts/generalproeve, produktionens regler 8. nov.). Atleten skriver kun egne rækker; coachen ser dem;
// en anden atlet ser og skriver intet. Kun eksisterende kolonner; ingen migration. Kun syntetiske personer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { createRehearsalDb, PEOPLE, ATHLETES } from '../../../../scripts/generalproeve/proeveDb.mjs'
import { createAthleteDay } from './dayModel.mjs'
import { planRowId } from './trackerAdapter.mjs'
import { source } from './day.fixture.mjs'

const date = '2026-12-14'
const auth = person => ({ authorization: `Bearer tok-${person.id}` })
const post = (r, person, row) => r.rest.handle({ method: 'POST', table: 'meal_logs', params: new URLSearchParams(), body: row,
  headers: { ...auth(person), prefer: 'return=minimal' } })
const get = (r, person) => r.rest.handle({ method: 'GET', table: 'meal_logs', params: new URLSearchParams('select=*'), body: null, headers: auth(person) })
const plan = athleteId => {
  const value = source()
  Object.assign(value.plan, { athlete_id: athleteId, date })
  value.plan.meals[0].opskrift_id = 'kylling-ris-3946'
  return value
}
// Samme række som trackerAdapterens saveMeal (fast id ud fra planmåltidets nøgle, planens log).
const dag = (r, person, athleteId) => createAthleteDay({ enabled: true, athleteId, date, loadDay: async () => plan(athleteId),
  saveMeal: async payload => {
    const svar = await post(r, person, { id: planRowId(payload.key), athlete_id: payload.athlete_id, date: payload.date, ...payload.log })
    return svar.status === 201
  } })

test('atleten logger opskriften som egen række; coachen ser den; en anden atlet hverken ser eller skriver', { timeout: 60000 }, async () => {
  const r = await createRehearsalDb({ PGlite })
  const egen = dag(r, PEOPLE.athlete, ATHLETES.mine)
  await egen.load()
  assert.equal(await egen.markEatenAsRecipe('lunch'), true)
  const rows = (await get(r, PEOPLE.athlete)).body
  assert.equal(rows.length, 1)
  assert.deepEqual({ ...rows[0], id: undefined, created_at: undefined },
    { id: undefined, created_at: undefined, athlete_id: ATHLETES.mine, date, meal: 'Frokost <test>', kcal: 420, protein: 37, carb: 58, fat: 3 })
  assert.deepEqual((await get(r, PEOPLE.coach)).body.map(row => row.id), [rows[0].id])
  assert.deepEqual((await get(r, PEOPLE.otherAthlete)).body, [])
  assert.deepEqual((await get(r, PEOPLE.otherCoach)).body, [])

  // Atleten kan ikke logge opskriften på en andens atlet-id; RLS afviser, og intet bliver skrevet.
  const fremmed = dag(r, PEOPLE.athlete, ATHLETES.other)
  await fremmed.load()
  assert.equal(await fremmed.markEatenAsRecipe('lunch'), false)
  const direkte = await post(r, PEOPLE.otherAthlete, { athlete_id: ATHLETES.mine, date, meal: 'Frokost', kcal: 1, protein: 1, carb: 1, fat: 1 })
  assert.ok(direkte.status >= 400, `forventede afvisning, fik ${direkte.status}`)
  assert.equal(await r.count('meal_logs'), 1)
  await r.db.close()
})
