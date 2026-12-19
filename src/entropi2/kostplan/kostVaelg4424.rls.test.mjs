// Ordre 4424: atleten kan ændre sine valg (kost_valg_v1_valg), indtil dagen starter; derefter ikke
// (supabase/migrations/20261219100000_kost_valg_laas_4424.sql oven på 4423). Kun syntetiske prøvebrugere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPlanSnapshot } from './planSnapshot.mjs'

const fil = navn => readFileSync(new URL('../../../supabase/' + navn, import.meta.url), 'utf8')
const id = n => `44240000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [coach, fremmedCoach, uA, uB, aA, aB, pA, vA, pB, vB, pForslag, vForslag] = Array.from({ length: 12 }, (_, i) => id(i + 1))
const basis = Object.fromEntries(['weight_trend', 'training_volume', 'training_intensity', 'food_log', 'readiness', 'competition_date'].map(k => [k, null]))
const ret = (name, kcal) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0.5, meals: [{ name, portions: [{ grams: 200, food: {
  name: 'Syntetisk vare ' + kcal, nutrientsPer100g: { energyKcal: kcal, proteinG: 10, carbohydrateG: 20, fatG: 5 },
  source: { citation: 'syntetisk prøve', verification: 'synthetic' } } }] }] }).meals

async function fixture(run, datoA = dag(3)) {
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
    await db.exec(fil('migrations/20261218220000_kost_valg_4423.sql'))
    await db.exec(fil('migrations/20261219100000_kost_valg_laas_4424.sql'))
    // Tre dagsplaner: A's og B's sendes, A har også et forslag, der ikke er sendt.
    for (const [p, v, a, dato] of [[pA, vA, aA, datoA], [pB, vB, aB, dag(3)], [pForslag, vForslag, aA, dag(4)]]) {
      await db.query('insert into public.kostplan_v1_plans(id,athlete_id,valid_from) values ($1,$2,$3)', [p, a, dato])
      await db.query(`insert into public.kostplan_v1_versions(id,plan_id,version_no,effective_from,basis_as_of,calculation_basis,rationale,goal,intensity,meals)
        values ($1,$2,1,$3,'2026-01-01',$4,'Syntetisk uge.','vedligehold',0.5,$5)`, [v, p, dato, JSON.stringify(basis), JSON.stringify(ret('Aftensmad', 150))])
    }
    // Coachen skriver alternativerne, mens planerne er forslag, og sender så A's og B's første dag.
    await as(coach)
    for (const v of [vA, vB, vForslag]) for (const [nr, kcal] of [[0, 150], [1, 155], [2, 145]]) {
      await db.query('insert into public.kost_valg_v1_alternativer(version_id,dagtype,maaltid_nr,alternativ_nr,meal) values ($1,0,0,$2,$3)', [v, nr, JSON.stringify(ret('Aftensmad', kcal)[0])])
    }
    for (const v of [vA, vB]) await db.query("insert into public.kostplan_v1_approvals(version_id,approval_kind) values ($1,'coach')", [v])
    await run({ db, as, rows })
  } finally { await db.close() }
}
const fejler = async (p, koder = ['42501']) => {
  await assert.rejects(p, e => (assert.ok(koder.includes(e.code), `${e.code} ${e.message}`), true))
}
const tomt = async (p, n = 0) => assert.equal((await p).rows.length, n)
const dag = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)

test('4424 RLS: atleten vælger og ændrer i næste uge, før dagen starter', async () => fixture(async ({ db, as, rows }) => {
  await as(uA)
  await db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,2,$2)', [vA, aA])
  await db.query('update public.kost_valg_v1_valg set alternativ_nr = 1 where version_id = $1 and maaltid_nr = 0', [vA])
  assert.deepEqual(await rows('select alternativ_nr from public.kost_valg_v1_valg'), [{ alternativ_nr: 1 }])
  await db.query('delete from public.kost_valg_v1_valg where version_id = $1', [vA])
  await tomt(db.query('select 1 from public.kost_valg_v1_valg'))
  // B kan stadig ikke vælge i A's uge, og coachen vælger ikke for atleten.
  await as(uB)
  await fejler(db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,1,$2)', [vA, aA]))
  await as(coach)
  await fejler(db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,1,$2)', [vA, aA]))
}))

test('4424 RLS: når dagen er startet, kan atleten ikke vælge, ændre eller slette valget', async () => fixture(async ({ db, as, rows }) => {
  // Valget blev lagt, før dagen startede (som ejer uden RLS), og dagen er nu i går.
  await db.exec('reset role')
  await db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,1,$2)', [vA, aA])
  await as(uA)
  await fejler(db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,2,$2) on conflict (version_id,maaltid_nr) do update set alternativ_nr = 2', [vA, aA]))
  await db.query('update public.kost_valg_v1_valg set alternativ_nr = 2 where version_id = $1', [vA])
  await db.query('delete from public.kost_valg_v1_valg where version_id = $1', [vA])
  assert.deepEqual(await rows('select alternativ_nr from public.kost_valg_v1_valg'), [{ alternativ_nr: 1 }])
}, dag(-2)))
