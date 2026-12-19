// Ordre 4425: atletens afvigelser på dagen ligger i kost_dag_afvigelser_v1 (supabase/migrations/20261219200000_kost_dag_afvigelser_4425.sql).
// Atleten skriver sine egne i dag og i går, coachen læser dem, ingen andre kan læse eller skrive, og coachens plan røres ikke.
// Kun syntetiske prøvebrugere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPlanSnapshot } from './planSnapshot.mjs'

const fil = navn => readFileSync(new URL('../../../supabase/' + navn, import.meta.url), 'utf8')
const id = n => `44250000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [coach, fremmedCoach, uA, uB, aA, aB, pA, vA] = Array.from({ length: 8 }, (_, i) => id(i + 1))
const basis = Object.fromEntries(['weight_trend', 'training_volume', 'training_intensity', 'food_log', 'readiness', 'competition_date'].map(k => [k, null]))
const meals = createPlanSnapshot({ goal: 'vedligehold', intensity: 0.5, meals: [{ name: 'Frokost', portions: [{ grams: 200, food: {
  name: 'Syntetisk vare', nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 20, fatG: 5 },
  source: { citation: 'syntetisk prøve', verification: 'synthetic' } } }] }] }).meals
const kbh = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date(Date.now() + n * 86400000))
const ude = JSON.stringify([{ type: 'ude', mealId: 'm1', skoen: 'normal' }])

async function fixture(run) {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  const as = async uid => {
    await db.exec('reset role')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ''])
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(uid ? { sub: uid } : {})])
    await db.exec('set role authenticated')
  }
  const rows = async (sql, args) => (await db.query(sql, args)).rows
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as
        $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
      grant usage on schema public, auth to authenticated, anon;
      grant execute on function auth.uid(), auth.jwt() to authenticated, anon;
      create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid, name text not null, notes text, bodyweight numeric);
      alter table public.athletes enable row level security;
      grant select on public.athletes to authenticated;
      create policy fixture_athletes_read on public.athletes for select to authenticated using (user_id = auth.uid() or coach_id = auth.uid());`)
    await db.query('insert into public.athletes(id,user_id,coach_id,name) values ($1,$2,$3,$4),($5,$6,$3,$7)', [aA, uA, coach, 'Prøve A', aB, uB, 'Prøve B'])
    await db.exec(fil('sql/udkast/20261104211000_kostplan_v1_DRAFT.sql'))
    await db.exec(fil('migrations/20261219200000_kost_dag_afvigelser_4425.sql'))
    await db.query('insert into public.kostplan_v1_plans(id,athlete_id,valid_from) values ($1,$2,$3)', [pA, aA, kbh(0)])
    await db.query(`insert into public.kostplan_v1_versions(id,plan_id,version_no,effective_from,basis_as_of,calculation_basis,rationale,goal,intensity,meals)
      values ($1,$2,1,$3,'2026-01-01',$4,'Syntetisk uge.','vedligehold',0.5,$5)`, [vA, pA, kbh(0), JSON.stringify(basis), JSON.stringify(meals)])
    await run({ db, as, rows })
  } finally { await db.close() }
}
const fejler = async (p, koder = ['42501']) => {
  await assert.rejects(p, e => (assert.ok(koder.includes(e.code), `${e.code} ${e.message}`), true))
}

test('4425 RLS: atleten gemmer dagens afvigelser, coachen læser dem, coachens plan er uændret', async () => fixture(async ({ db, as, rows }) => {
  await db.exec('reset role')
  const foer = await rows('select meals from public.kostplan_v1_versions where id = $1', [vA])
  await as(uA)
  await db.query(`insert into public.kost_dag_afvigelser_v1(athlete_id,dato,version_id,handlinger) values ($1,$2,$3,$4)
    on conflict (athlete_id,dato) do update set handlinger = excluded.handlinger, updated_at = clock_timestamp()`, [aA, kbh(0), vA, ude])
  await db.query(`insert into public.kost_dag_afvigelser_v1(athlete_id,dato,version_id,handlinger) values ($1,$2,$3,$4)
    on conflict (athlete_id,dato) do update set handlinger = excluded.handlinger, updated_at = clock_timestamp()`, [aA, kbh(0), vA, '[]'])
  await db.query('insert into public.kost_dag_afvigelser_v1(athlete_id,dato,handlinger) values ($1,$2,$3)', [aA, kbh(-1), ude])
  await as(coach)
  assert.equal((await rows('select * from public.kost_dag_afvigelser_v1 where athlete_id = $1', [aA])).length, 2)
  await db.exec('reset role')
  assert.deepEqual(await rows('select meals from public.kostplan_v1_versions where id = $1', [vA]), foer)
}))

test('4425 RLS: andre atleter, fremmede coacher og coachen selv kan ikke skrive; ingen fremtidige dage eller ukendte handlinger', async () => fixture(async ({ db, as, rows }) => {
  await as(uA)
  await db.query('insert into public.kost_dag_afvigelser_v1(athlete_id,dato,handlinger) values ($1,$2,$3)', [aA, kbh(0), ude])
  await fejler(db.query('insert into public.kost_dag_afvigelser_v1(athlete_id,dato,handlinger) values ($1,$2,$3)', [aA, kbh(1), ude]))
  await fejler(db.query('insert into public.kost_dag_afvigelser_v1(athlete_id,dato,handlinger) values ($1,$2,$3)', [aA, kbh(-3), ude]))
  await fejler(db.query('insert into public.kost_dag_afvigelser_v1(athlete_id,dato,handlinger) values ($1,$2,$3)', [aA, kbh(-1), '[{"type":"slet_plan","mealId":"m1"}]']), ['23514'])
  await fejler(db.query('delete from public.kost_dag_afvigelser_v1'))
  await as(uB)
  assert.equal((await rows('select * from public.kost_dag_afvigelser_v1')).length, 0)
  await fejler(db.query('insert into public.kost_dag_afvigelser_v1(athlete_id,dato,handlinger) values ($1,$2,$3)', [aA, kbh(-1), ude]))
  await db.query("update public.kost_dag_afvigelser_v1 set handlinger = '[]'")
  await as(coach)
  await fejler(db.query('insert into public.kost_dag_afvigelser_v1(athlete_id,dato,handlinger) values ($1,$2,$3)', [aA, kbh(-1), ude]))
  await db.query("update public.kost_dag_afvigelser_v1 set handlinger = '[]'")
  await as(fremmedCoach)
  assert.equal((await rows('select * from public.kost_dag_afvigelser_v1')).length, 0)
  await db.exec('reset role')
  assert.deepEqual((await rows('select handlinger from public.kost_dag_afvigelser_v1'))[0].handlinger, JSON.parse(ude))
}))
