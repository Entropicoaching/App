// Ordre 4413: fremgangsrapporten kender atletens fase (kostplanens goal). Kun opdigtede prøvedata og prøve-id'er.
// Stabil vægt er et højdepunkt i vedligehold; i cut og bulk siges en vægtændring kun i fasens retning.
// Mangler fasen, eller skiftede den i perioden, vises intet nyt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { maanedsRapport, FASER } from './maanedsRapport.mjs'
import { hentFase, lavRapport } from './fremgangsRapport.mjs'
import { createPlanAdapter } from '../kostplan/planAdapter.mjs'
import { syntheticTables } from '../kostplan/coach/activation.fixture.mjs'
import { catalogFoods } from '../kostplan/coach/model.mjs'
import { createFood } from '../kostplan/foedevarer/catalog.mjs'

const NOW = Date.parse('2026-12-18T12:00:00Z')
const ATLET = 'proeve-atlet-4413'
const vejninger = (start, slut) => [['2026-11-01', start], ['2026-11-03', start], ['2026-11-26', slut], ['2026-11-29', slut]]
  .map(([date, weight]) => ({ date, weight }))
const rapport = (fase, start, slut) => maanedsRapport({ vejninger: vejninger(start, slut), fase, maaned: '2026-11', today: '2026-12-18', now: NOW })
const vaegtPunkt = r => r.hoejdepunkter.find(h => h.type === 'vaegt')?.tekst ?? null

test('4413 vedligehold: stabil vægt er et højdepunkt med ordene "Vægten holdt stabil"', () => {
  assert.deepEqual(FASER, ['cut', 'bulk', 'vedligehold'])
  assert.equal(vaegtPunkt(rapport('vedligehold', 80.2, 80)), 'Vægten holdt stabil i vedligehold: −0,2 kg på perioden')
  assert.equal(vaegtPunkt(rapport('vedligehold', 80, 80)), 'Vægten holdt stabil i vedligehold: samme som ved start')
  assert.equal(vaegtPunkt(rapport('vedligehold', 80, 81)), null, '1 kg op er ikke stabil')
  assert.equal(rapport('vedligehold', 80, 80).vaegt.fase, 'vedligehold')
})

test('4413 cut og bulk: vægtændringen siges i fasens retning, aldrig modsat', () => {
  assert.equal(vaegtPunkt(rapport('cut', 80.4, 79.2)), 'Vægten gik 1,2 kg ned i cut, som fasen sigter mod')
  assert.equal(vaegtPunkt(rapport('bulk', 80, 80.8)), 'Vægten gik 0,8 kg op i bulk, som fasen sigter mod')
  assert.equal(vaegtPunkt(rapport('cut', 80, 80.9)), null, 'op i cut er intet højdepunkt')
  assert.equal(vaegtPunkt(rapport('bulk', 81, 80)), null, 'ned i bulk er intet højdepunkt')
  assert.equal(vaegtPunkt(rapport('cut', 80, 79.8)), null, 'under 0,5 kg siges ikke som retning')
})

test('4413 uden fase eller med ukendt fase vises intet nyt (ingen gæt)', () => {
  for (const fase of [null, undefined, 'staevne', 'maintain', ''])
    assert.equal(vaegtPunkt(rapport(fase, 80, 80)), null, String(fase))
  assert.equal(rapport(null, 80, 80).vaegt.fase, null)
  assert.equal(rapport('staevne', 80, 80).vaegt.fase, null)
})

// Kostplanens tabeller fra den syntetiske fixture; resten af rapportens tabeller fra en lille falsk klient.
const plan = (goal, date) => ({ athleteId: ATLET, date, goal, intensity: 10,
  meals: [{ id: 'proeve-maaltid', name: 'Prøvemåltid', items: [{ grams: 100, food: catalogFoods([createFood({
    id: 'proeve-mad-4413', name: 'Prøvemad', preparation: 'synthetic',
    source: { citation: 'Opdigtet prøvedata', verification: 'synthetic' },
    nutrientsPer100g: { energyKcal: 100, proteinG: 10, carbohydrateG: 10, fatG: 2 },
    prioritet: 'basis', prioritetBegrundelse: 'Prøve',
  })])[0] }] }] })

async function kostplanKlient(planer) {
  const f = syntheticTables()
  for (const [goal, date] of planer) await createPlanAdapter({ enabled: true, client: f.client, athleteId: ATLET, date }).activate(plan(goal, date))
  const tabeller = {
    exercise_logs: [], weeks: [], meal_logs: [],
    weight_logs: [['2026-11-01', 80.1], ['2026-11-03', 80.1], ['2026-11-26', 80], ['2026-11-29', 80]]
      .map(([d, w]) => ({ athlete_id: ATLET, weight: w, logged_at: d, created_at: `${d}T07:00:00Z` })),
  }
  return { from: t => {
    if (t.startsWith('kostplan_v1_')) return f.client.from(t)
    const q = { select: () => q, eq: () => q, gte: () => q, lte: () => q, gt: () => q, order: () => q, limit: () => q, range: () => q,
      then: (res, rej) => Promise.resolve({ data: tabeller[t], error: null }).then(res, rej) }
    return q
  } }
}

test('4413 data: fasen hentes ad kostplanens læsevej, og en atlet i vedligehold får "Vægten holdt stabil"', async () => {
  const client = await kostplanKlient([['maintain', '2026-11-02']])
  assert.equal(await hentFase({ client, athleteId: ATLET, maaned: '2026-11', today: '2026-12-18' }), 'vedligehold')
  const r = await lavRapport({ client, athleteId: ATLET, maaned: '2026-11', today: '2026-12-18' })
  assert.equal(r.vaegt.fase, 'vedligehold')
  assert.equal(vaegtPunkt(r), 'Vægten holdt stabil i vedligehold: −0,1 kg på perioden')
})

test('4413 data: cut gives videre; skiftet fase, ingen plan eller fejl giver ingen fase', async () => {
  assert.equal(await hentFase({ client: await kostplanKlient([['cut', '2026-11-02']]), athleteId: ATLET, maaned: '2026-11', today: '2026-12-18' }), 'cut')
  const skift = await kostplanKlient([['cut', '2026-11-02'], ['maintain', '2026-11-20']])
  assert.equal(await hentFase({ client: skift, athleteId: ATLET, maaned: '2026-11', today: '2026-12-18' }), null, 'skiftede fase')
  assert.equal(vaegtPunkt(await lavRapport({ client: skift, athleteId: ATLET, maaned: '2026-11', today: '2026-12-18' })), null)
  const ingen = await kostplanKlient([])
  assert.equal(await hentFase({ client: ingen, athleteId: ATLET, maaned: '2026-11', today: '2026-12-18' }), null, 'ingen plan')
  const r = await lavRapport({ client: ingen, athleteId: ATLET, maaned: '2026-11', today: '2026-12-18' })
  assert.ok(r, 'rapporten virker uden kostplan')
  assert.equal(vaegtPunkt(r), null)
  const fejl = { from: () => { throw Error('nej') } }
  assert.equal(await hentFase({ client: fejl, athleteId: ATLET, maaned: '2026-11', today: '2026-12-18' }), null)
})
