// Ordre 3940: kostugen af opskrifter ende til ende i det lokale prøveskema (generalprøvens PGlite
// med den live kostplan-migration). opskrift_id skal kunne gemmes uden migration: i
// calculation_basis.opskrift_ids, fordi kostplan_v1_valid_meals kun tillader name og portions.
// Atleten skal kunne læse id'erne med sin egen adgang (RLS). Opdigtede personer, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb } from '../generalproeve/proeveDb.mjs'
import { listenPgRest } from '../../e2e/pglite-postgrest.mjs'
import { opskriftUge } from './opskrift-uge.mjs'
import { skrivForslag } from './skriv-forslag.mjs'

const kbh = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })
const today = kbh.format(new Date())
const ind = (athleteId, kcal, protein) => ({ athleteId, goal: 'vedligehold', intensity: 0.5, rationale: 'Opdigtet prøveperson.',
  basisAsOf: today, targets: { kcal, protein, as_of: today }, carb: 300, fat: 80, start: today, kropsvaegt: 85 })
const praef = { kanLide: ['dansk', 'kartofler'], kanIkkeLide: ['kokos'], allergier: ['fisk'], budgetUge: 3000, tidPrDag: 60, maaltider: 4 }

test('opskriftsugen sendes i prøveskemaet, og atleten læser opskrift_ids med sin egen adgang', { timeout: 120000 }, async () => {
  const s = await createRehearsalDb()
  const server = await listenPgRest(s.rest, 0)
  try {
    const { ugeplan } = opskriftUge(ind(ATHLETES.mine, 2800, 180), praef)
    const { sql } = await skrivForslag(ugeplan, { send: true, fri: 15 })
    await s.db.exec(sql)
    const { rows } = await s.db.query(`select p.valid_from::text dag, p.status, v.meals, v.calculation_basis cb,
      public.kostplan_v1_valid_meals(v.meals) ok from public.kostplan_v1_plans p
      join public.kostplan_v1_versions v on v.plan_id = p.id where p.athlete_id = $1 order by 1`, [ATHLETES.mine])
    assert.equal(rows.length, 7)
    rows.forEach((r, i) => {
      assert.equal(r.status, 'godkendt'); assert.equal(r.ok, true)
      assert.equal(r.cb.fri_pct, 15)
      assert.deepEqual(r.cb.opskrift_ids, ugeplan.days[i].meals.map(m => m.opskrift_id))
      assert.equal(r.cb.opskrift_ids.length, r.meals.length)
      for (const m of r.meals) assert.deepEqual(Object.keys(m).sort(), ['name', 'portions'])
    })
    const atlet = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
      headers: { apikey: 'anon-proeve', Authorization: `Bearer tok-${PEOPLE.athlete.id}` } })
    const { data, error } = await atlet.from('kostplan_v1_versions').select('effective_from,calculation_basis').order('effective_from')
    assert.equal(error, null)
    assert.equal(data.length, 7)
    assert.deepEqual(data.map(v => v.calculation_basis.opskrift_ids), ugeplan.days.map(d => d.meals.map(m => m.opskrift_id)))
  } finally {
    await server.close(); await s.db.close()
  }
})
