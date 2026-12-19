// Ordre 4452: atletens gemValg (supabase-js upsert med onConflict 'version_id,maaltid_nr') under de rigtige
// rettigheder. PostgREST laver upsert som INSERT ... ON CONFLICT DO UPDATE SET <alle kolonner i rækken> =
// excluded.<kolonne>, så atleten skal have UPDATE på alle fire kolonner, også ved det første valg (42501 før).
// Migrationerne 4423, 4424 og 4452 køres i PGlite. Kun syntetiske prøvebrugere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createPlanSnapshot } from './planSnapshot.mjs'

const sti = navn => new URL('../../../supabase/' + navn, import.meta.url)
const fil = navn => readFileSync(sti(navn), 'utf8')
const RETTELSE = 'migrations/20261219210000_kost_valg_rls_4452.sql'
const id = n => `44520000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [coach, fremmedCoach, uA, uB, aA, aB, pA, vA, pA2, vA2, pB, vB, pLaast, vLaast] = Array.from({ length: 14 }, (_, i) => id(i + 1))
const basis = Object.fromEntries(['weight_trend', 'training_volume', 'training_intensity', 'food_log', 'readiness', 'competition_date'].map(k => [k, null]))
const ret = (name, kcal) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0.5, meals: [{ name, portions: [{ grams: 200, food: {
  name: 'Syntetisk vare ' + kcal, nutrientsPer100g: { energyKcal: kcal, proteinG: 10, carbohydrateG: 20, fatG: 5 },
  source: { citation: 'syntetisk prøve', verification: 'synthetic' } } }] }] }).meals
const dag = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)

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
    await db.exec(fil('migrations/20261218220000_kost_valg_4423.sql'))
    await db.exec(fil('migrations/20261219100000_kost_valg_laas_4424.sql'))
    if (existsSync(sti(RETTELSE))) await db.exec(fil(RETTELSE))
    // A har to dage i næste uge (samme dagtype) og en låst dag, der er startet; B har én dag i næste uge.
    for (const [p, v, a, dato] of [[pA, vA, aA, dag(3)], [pA2, vA2, aA, dag(4)], [pB, vB, aB, dag(3)], [pLaast, vLaast, aA, dag(-1)]]) {
      await db.query('insert into public.kostplan_v1_plans(id,athlete_id,valid_from) values ($1,$2,$3)', [p, a, dato])
      await db.query(`insert into public.kostplan_v1_versions(id,plan_id,version_no,effective_from,basis_as_of,calculation_basis,rationale,goal,intensity,meals)
        values ($1,$2,1,$3,'2026-01-01',$4,'Syntetisk uge.','vedligehold',0.5,$5)`, [v, p, dato, JSON.stringify(basis), JSON.stringify(ret('Aftensmad', 150))])
    }
    await as(coach)
    for (const v of [vA, vA2, vB, vLaast]) for (const [nr, kcal] of [[0, 150], [1, 155], [2, 145]]) {
      await db.query('insert into public.kost_valg_v1_alternativer(version_id,dagtype,maaltid_nr,alternativ_nr,meal) values ($1,0,0,$2,$3)', [v, nr, JSON.stringify(ret('Aftensmad', kcal)[0])])
    }
    for (const v of [vA, vA2, vB, vLaast]) await db.query("insert into public.kostplan_v1_approvals(version_id,approval_kind) values ($1,'coach')", [v])
    await run({ db, as, rows })
  } finally { await db.close() }
}

// Samme SQL som PostgREST laver for client.from('kost_valg_v1_valg').upsert(raekker, { onConflict: 'version_id,maaltid_nr' })
// med rækkerne fra valgRaekker: alle kolonner i rækken står i DO UPDATE SET.
const upsert = (db, raekker) => db.query(`insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id)
  select r.version_id, r.maaltid_nr, r.alternativ_nr, r.athlete_id
  from json_to_recordset($1::json) as r(version_id uuid, maaltid_nr smallint, alternativ_nr smallint, athlete_id uuid)
  on conflict (version_id,maaltid_nr) do update set version_id = excluded.version_id, maaltid_nr = excluded.maaltid_nr,
    alternativ_nr = excluded.alternativ_nr, athlete_id = excluded.athlete_id`, [JSON.stringify(raekker)])
const raekker = (versioner, nr, athlete_id) => versioner.map(version_id => ({ version_id, maaltid_nr: 0, alternativ_nr: nr, athlete_id }))
const fejler = async (p, koder = ['42501']) => {
  await assert.rejects(p, e => (assert.ok(koder.includes(e.code), `${e.code} ${e.message}`), true))
}
const valgene = rows => rows('select version_id, alternativ_nr, athlete_id from public.kost_valg_v1_valg order by version_id')

test('4452 RLS: atleten laver første valg og ændrer det med upsert (gemValg)', async () => fixture(async ({ db, as, rows }) => {
  await as(uA)
  await upsert(db, raekker([vA, vA2], 2, aA))
  assert.deepEqual((await valgene(rows)).map(r => r.alternativ_nr), [2, 2])
  await upsert(db, raekker([vA, vA2], 1, aA))
  assert.deepEqual(await valgene(rows), [vA, vA2].map(version_id => ({ version_id, alternativ_nr: 1, athlete_id: aA })))
}))

test('4452 RLS: atleten kan ikke skrive en anden atlets valg', async () => fixture(async ({ db, as, rows }) => {
  await as(uB)
  await fejler(upsert(db, raekker([vA], 1, aA)))
  await fejler(upsert(db, raekker([vA], 1, aB)))
  await upsert(db, raekker([vB], 2, aB))
  await as(uA)
  await upsert(db, raekker([vA], 0, aA))
  // B kan hverken overskrive A's valg med upsert eller flytte sit eget valg over på A.
  await as(uB)
  await fejler(upsert(db, raekker([vA], 2, aB)))
  await fejler(upsert(db, raekker([vA], 2, aA)))
  await db.query('update public.kost_valg_v1_valg set alternativ_nr = 2 where version_id = $1', [vA])
  await fejler(db.query('update public.kost_valg_v1_valg set athlete_id = $1 where version_id = $2', [aA, vB]))
  await fejler(db.query('update public.kost_valg_v1_valg set version_id = $1 where version_id = $2', [vA2, vB]))
  // A kan heller ikke flytte et valg til en anden dag eller et andet måltid med en almindelig update.
  await as(uA)
  await fejler(db.query('update public.kost_valg_v1_valg set version_id = $1 where version_id = $2', [vA2, vA]))
  await fejler(db.query('update public.kost_valg_v1_valg set maaltid_nr = 1 where version_id = $1', [vA]))
  await db.exec('reset role')
  assert.deepEqual(await valgene(rows), [{ version_id: vA, alternativ_nr: 0, athlete_id: aA }, { version_id: vB, alternativ_nr: 2, athlete_id: aB }])
  // Coachen vælger ikke for atleten.
  await as(coach)
  await fejler(upsert(db, raekker([vA2], 1, aA)))
}))

test('4452 RLS: coachen læser sine atleters valg, en fremmed coach ingen', async () => fixture(async ({ db, as, rows }) => {
  await as(uA)
  await upsert(db, raekker([vA, vA2], 1, aA))
  await as(uB)
  await upsert(db, raekker([vB], 2, aB))
  assert.equal((await valgene(rows)).length, 1)
  await as(coach)
  assert.equal((await valgene(rows)).length, 3)
  await as(fremmedCoach)
  assert.equal((await valgene(rows)).length, 0)
}))

test('4452 RLS: en låst dag kan ikke ændres af atleten', async () => fixture(async ({ db, as, rows }) => {
  await as(uA)
  await fejler(upsert(db, raekker([vLaast], 1, aA)))
  await db.exec('reset role')
  await db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,1,$2)', [vLaast, aA])
  await as(uA)
  await fejler(upsert(db, raekker([vLaast], 2, aA)))
  await db.query('update public.kost_valg_v1_valg set alternativ_nr = 2 where version_id = $1', [vLaast])
  await db.query('delete from public.kost_valg_v1_valg where version_id = $1', [vLaast])
  assert.deepEqual(await valgene(rows), [{ version_id: vLaast, alternativ_nr: 1, athlete_id: aA }])
}))
