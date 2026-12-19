// Ordre 4436: coachens Kost-fane læser atletens valg og ønsker (kost_valg_v1_valg, kost_oensker_v1 og
// kost_valg_v1_alternativer fra migration 4423 og 4424). RLS: coachen læser kun sine egne atleters rækker og skriver intet.
// Kun syntetiske prøvebrugere og faste datoer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPlanSnapshot } from '../planSnapshot.mjs'

const fil = navn => readFileSync(new URL('../../../../supabase/' + navn, import.meta.url), 'utf8')
const id = n => `44360000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [coach, fremmedCoach, uA, uC, aA, aC, pA, vA, pC, vC] = Array.from({ length: 10 }, (_, i) => id(i + 1))
const basis = Object.fromEntries(['weight_trend', 'training_volume', 'training_intensity', 'food_log', 'readiness', 'competition_date'].map(k => [k, null]))
const ret = (name, kcal) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0.5, meals: [{ name, portions: [{ grams: 200, food: {
  name: 'Syntetisk vare ' + kcal, nutrientsPer100g: { energyKcal: kcal, proteinG: 10, carbohydrateG: 20, fatG: 5 },
  source: { citation: 'syntetisk prøve', verification: 'synthetic' } } }] }] }).meals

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
    // A hører til coachen, C til en anden coach.
    await db.query('insert into public.athletes(id,user_id,coach_id,name) values ($1,$2,$3,$4),($5,$6,$7,$8)', [aA, uA, coach, 'Prøve A', aC, uC, fremmedCoach, 'Prøve C'])
    await db.exec(fil('sql/udkast/20261104211000_kostplan_v1_DRAFT.sql'))
    await db.exec(fil('migrations/20261218220000_kost_valg_4423.sql'))
    await db.exec(fil('migrations/20261219100000_kost_valg_laas_4424.sql'))
    // Som ejer uden RLS: én sendt dag pr. atlet med to retter, atletens valg og ønsker.
    for (const [p, v, a] of [[pA, vA, aA], [pC, vC, aC]]) {
      await db.query("insert into public.kostplan_v1_plans(id,athlete_id,valid_from,status) values ($1,$2,'2027-01-04','godkendt')", [p, a])
      await db.query(`insert into public.kostplan_v1_versions(id,plan_id,version_no,effective_from,basis_as_of,calculation_basis,rationale,goal,intensity,meals)
        values ($1,$2,1,'2027-01-04','2026-01-01',$3,'Syntetisk uge.','vedligehold',0.5,$4)`, [v, p, JSON.stringify(basis), JSON.stringify(ret('Aftensmad', 150))])
      for (const [nr, kcal] of [[0, 150], [1, 155]])
        await db.query('insert into public.kost_valg_v1_alternativer(version_id,dagtype,maaltid_nr,alternativ_nr,meal) values ($1,0,0,$2,$3)', [v, nr, JSON.stringify(ret('Aftensmad', kcal)[0])])
      await db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,1,$2)', [v, a])
      await db.query("insert into public.kost_oensker_v1(athlete_id,slags,tekst) values ($1,'tekst','Mere fisk')", [a])
      await db.query("insert into public.kost_oensker_v1(athlete_id,slags,varer) values ($1,'vil_ikke','[\"Rosenkål\"]')", [a])
    }
    await run({ db, as, rows })
  } finally { await db.close() }
}

test('4436 RLS: coachen læser kun sine egne atleters valg, retter og ønsker', async () => fixture(async ({ as, rows }) => {
  await as(coach)
  assert.deepEqual(await rows('select athlete_id, alternativ_nr from public.kost_valg_v1_valg'), [{ athlete_id: aA, alternativ_nr: 1 }])
  assert.deepEqual((await rows('select distinct athlete_id from public.kost_oensker_v1')).map(r => r.athlete_id), [aA])
  assert.equal((await rows('select 1 from public.kost_oensker_v1')).length, 2)
  assert.deepEqual((await rows('select distinct version_id from public.kost_valg_v1_alternativer')).map(r => r.version_id), [vA])
  // Spørger coachen direkte efter den anden coachs atlet, kommer intet.
  assert.equal((await rows('select 1 from public.kost_valg_v1_valg where athlete_id = $1', [aC])).length, 0)
  assert.equal((await rows('select 1 from public.kost_oensker_v1 where athlete_id = $1', [aC])).length, 0)
  await as(fremmedCoach)
  assert.deepEqual((await rows('select athlete_id from public.kost_valg_v1_valg')).map(r => r.athlete_id), [aC])
  assert.deepEqual((await rows('select distinct athlete_id from public.kost_oensker_v1')).map(r => r.athlete_id), [aC])
}))

test('4436 RLS: coachen kan ikke ændre atletens valg eller ønsker', async () => fixture(async ({ db, as, rows }) => {
  await as(coach)
  await db.query('update public.kost_valg_v1_valg set alternativ_nr = 0 where version_id = $1', [vA])
  await db.query('delete from public.kost_valg_v1_valg where version_id = $1', [vA])
  await db.query('delete from public.kost_oensker_v1 where athlete_id = $1', [aA])
  await assert.rejects(db.query("insert into public.kost_oensker_v1(athlete_id,slags,tekst) values ($1,'tekst','Coachens ønske')", [aA]), e => e.code === '42501')
  await db.exec('reset role')
  assert.deepEqual(await rows('select alternativ_nr from public.kost_valg_v1_valg where version_id = $1', [vA]), [{ alternativ_nr: 1 }])
  assert.equal((await rows('select 1 from public.kost_oensker_v1 where athlete_id = $1', [aA])).length, 2)
}))
