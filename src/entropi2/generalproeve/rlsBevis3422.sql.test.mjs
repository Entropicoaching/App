// Ordre 3422: RLS-bevis i PGlite for athletes.enkel_visning og kostplanens tabeller.
// Skemaet er kopien af produktion (generalproeve) med kolonnen fra 3190 lagt på. Kun syntetiske brugere, ingen net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, PEOPLE, ATHLETES, KOSTPLAN_TABLES } from '../../../scripts/generalproeve/proeveDb.mjs'
import { createPlanSnapshot } from '../kostplan/planSnapshot.mjs'

const { coach, athlete, otherCoach, otherAthlete } = PEOPLE
const mine = ATHLETES.mine
const other = ATHLETES.other
const ids = Array.from({ length: 12 }, (_, i) => `3422a000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
const [p1, p2, v1, v2] = ids
const basis = Object.fromEntries(['weight_trend', 'training_volume', 'training_intensity', 'food_log', 'readiness', 'competition_date'].map(k => [k, null]))
const snapshot = () => createPlanSnapshot({ goal: 'bulk', intensity: 0.5, meals: [
  { name: 'Syntetisk maaltid', portions: [{ grams: 150, food: {
    name: 'Syntetisk foede', nutrientsPer100g: { energyKcal: 200, proteinG: 10, carbohydrateG: 25, fatG: 6, ironMg: 2 },
    source: { citation: 'synthetic fixture', verification: 'synthetic' },
  } }] },
] })
// Ordre 3190, MIGRATION.md: kolonnen er kørt i prod 8. dec.
const ENKEL_VISNING_SQL = `alter table public.athletes add column if not exists enkel_visning boolean;`

async function withDb(run) {
  const { db } = await createRehearsalDb({ withExtra: false })
  try {
    await db.exec(ENKEL_VISNING_SQL)
    const query = (sql, args = []) => db.query(sql, args)
    const as = async (person, role = 'authenticated') => {
      await db.exec('reset role')
      await query("select set_config('request.jwt.claim.sub', $1, false)", [person?.id || ''])
      await query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(person ? { sub: person.id, email: person.email, role } : { role })])
      await db.exec(`set role ${role}`)
    }
    await run({ db, query, as })
  } finally { await db.close() }
}
const visning = async (query, id) => (await query('select enkel_visning from public.athletes where id = $1', [id])).rows
const update = (query, id, value) => query('update public.athletes set enkel_visning = $2 where id = $1', [id, value])

test('RLS 3422: enkel_visning, atleten laeser egen raekke men kan ikke opdatere; coachen kun egne atleter', { timeout: 120000 }, () => withDb(async ({ query, as }) => {
  await as(coach)
  assert.equal((await update(query, mine, true)).affectedRows, 1)
  assert.deepEqual(await visning(query, mine), [{ enkel_visning: true }])
  assert.equal((await update(query, other, true)).affectedRows, 0, 'coach kan ikke opdatere en anden coachs atlet')
  assert.equal((await update(query, mine, null)).affectedRows, 1)
  await update(query, mine, true)

  await as(athlete)
  assert.deepEqual(await visning(query, mine), [{ enkel_visning: true }], 'atleten laeser egen enkel_visning')
  assert.deepEqual(await visning(query, other), [], 'atleten ser ikke en andens raekke')
  assert.equal((await update(query, mine, false)).affectedRows, 0, 'atleten kan ikke opdatere sin egen enkel_visning')
  assert.equal((await update(query, other, false)).affectedRows, 0)

  await as(otherCoach)
  assert.deepEqual(await visning(query, mine), [], 'anden coach ser ikke atleten')
  assert.equal((await update(query, mine, false)).affectedRows, 0)
  await as(otherAthlete)
  assert.deepEqual(await visning(query, mine), [])

  await as(null, 'anon')
  assert.deepEqual(await visning(query, mine), [])
  assert.equal((await update(query, mine, false)).affectedRows, 0)

  await as(coach)
  assert.deepEqual(await visning(query, mine), [{ enkel_visning: true }], 'vaerdien er uaendret af de afviste forsoeg')
}))

test('RLS 3422: kostplanens tabeller, atleten ser kun egne godkendte planer, coachen kun egne atleters', { timeout: 120000 }, () => withDb(async ({ db, query, as }) => {
  const count = async table => {
    assert.ok(KOSTPLAN_TABLES.includes(table))
    return Number((await query(`select count(*) n from public.${table}`)).rows[0].n)
  }
  const plan = (id, athleteId) => query("insert into public.kostplan_v1_plans(id,athlete_id,valid_from) values ($1,$2,'2026-11-02')", [id, athleteId])
  const version = (id, parent) => {
    const data = { id, plan_id: parent, version_no: 1, effective_from: '2026-11-02', basis_as_of: '2026-11-01',
      calculation_basis: basis, rationale: 'Syntetisk forklaring', ...snapshot() }
    const keys = Object.keys(data)
    return query(`insert into public.kostplan_v1_versions(${keys.join(',')}) values (${keys.map((_, i) => '$' + (i + 1)).join(',')})`,
      keys.map(k => ['calculation_basis', 'meals'].includes(k) ? JSON.stringify(data[k]) : data[k]))
  }
  const approve = id => query("insert into public.kostplan_v1_approvals(version_id,approval_kind) values ($1,'coach')", [id])
  const deny = promise => assert.rejects(promise, { code: '42501' })

  await as(coach); await plan(p1, mine); await version(v1, p1)
  await as(otherCoach); await plan(p2, other); await version(v2, p2); await approve(v2)

  // Udkast: kun egen coach ser det.
  await as(athlete)
  for (const table of KOSTPLAN_TABLES) assert.equal(await count(table), 0, `atleten ser intet udkast i ${table}`)
  await as(otherCoach)
  assert.equal(await count('kostplan_v1_plans'), 1)
  assert.equal(await count('kostplan_v1_versions'), 1)
  await as(coach)
  assert.equal(await count('kostplan_v1_plans'), 1)
  assert.equal(await count('kostplan_v1_versions'), 1)

  // Godkendt: atleten ser egen plan, ikke den andens; coachen stadig kun sine egne.
  await approve(v1)
  await as(athlete)
  for (const table of KOSTPLAN_TABLES) assert.equal(await count(table), 1, `atleten ser egen godkendte ${table}`)
  assert.deepEqual((await query('select athlete_id from public.kostplan_v1_plans')).rows, [{ athlete_id: mine }])
  await as(otherAthlete)
  assert.deepEqual((await query('select athlete_id from public.kostplan_v1_plans')).rows, [{ athlete_id: other }])
  await as(coach)
  assert.deepEqual((await query('select athlete_id from public.kostplan_v1_plans')).rows, [{ athlete_id: mine }])
  await as(otherCoach)
  assert.deepEqual((await query('select athlete_id from public.kostplan_v1_plans')).rows, [{ athlete_id: other }])

  // Skrivning: atleten kan intet; coachen kan ikke skrive paa en anden coachs atlet; anon intet.
  await as(athlete)
  await deny(plan(ids[5], mine))
  await deny(version(ids[6], p1))
  await deny(approve(v1))
  assert.equal((await query("update public.kostplan_v1_plans set status='arkiveret' where id=$1", [p1])).affectedRows, 0)
  await as(coach)
  await deny(plan(ids[7], other))
  assert.equal((await query("update public.kostplan_v1_plans set status='arkiveret' where id=$1", [p2])).affectedRows, 0)
  await as(null, 'anon')
  await deny(count('kostplan_v1_plans'))
  await db.exec('reset role')
  assert.equal(await count('kostplan_v1_plans'), 2, 'ingen afviste forsoeg har aendret raekker')
}))
