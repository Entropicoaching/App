// Ordre 4423: alternativer, valg og ønsker (supabase/migrations/20261218220000_kost_valg_4423.sql) i PGlite oven på
// kostplanens udkast. Coachen skriver alternativer i forslag og sender ugen som i dag; atleten skriver kun egne valg i
// egne godkendte uger og egne ønsker; coachen læser. Kun syntetiske prøvebrugere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPlanSnapshot } from './planSnapshot.mjs'

const fil = navn => readFileSync(new URL('../../../supabase/' + navn, import.meta.url), 'utf8')
const id = n => `44230000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [coach, fremmedCoach, uA, uB, aA, aB, pA, vA, pB, vB, pForslag, vForslag] = Array.from({ length: 12 }, (_, i) => id(i + 1))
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
    await db.query('insert into public.athletes(id,user_id,coach_id,name) values ($1,$2,$3,$4),($5,$6,$3,$7)', [aA, uA, coach, 'Prøve A', aB, uB, 'Prøve B'])
    await db.exec(fil('sql/udkast/20261104211000_kostplan_v1_DRAFT.sql'))
    await db.exec(fil('migrations/20261218220000_kost_valg_4423.sql'))
    // Tre dagsplaner: A's og B's sendes, A har også et forslag, der ikke er sendt.
    for (const [p, v, a, dato] of [[pA, vA, aA, '2026-12-21'], [pB, vB, aB, '2026-12-21'], [pForslag, vForslag, aA, '2026-12-22']]) {
      await db.query('insert into public.kostplan_v1_plans(id,athlete_id,valid_from) values ($1,$2,$3)', [p, a, dato])
      await db.query(`insert into public.kostplan_v1_versions(id,plan_id,version_no,effective_from,basis_as_of,calculation_basis,rationale,goal,intensity,meals)
        values ($1,$2,1,$3,'2026-12-18',$4,'Syntetisk uge.','vedligehold',0.5,$5)`, [v, p, dato, JSON.stringify(basis), JSON.stringify(ret('Aftensmad', 150))])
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

test('4423 RLS: atleten vælger i egen godkendt uge, kan skifte, og coachen læser valget', async () => fixture(async ({ db, as, rows }) => {
  await as(uA)
  assert.equal((await rows('select alternativ_nr from public.kost_valg_v1_alternativer where version_id = $1 order by 1', [vA])).length, 3)
  await db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,2,$2)', [vA, aA])
  await db.query('update public.kost_valg_v1_valg set alternativ_nr = 1 where version_id = $1 and maaltid_nr = 0', [vA])
  await as(coach)
  assert.deepEqual(await rows('select alternativ_nr, athlete_id from public.kost_valg_v1_valg'), [{ alternativ_nr: 1, athlete_id: aA }])
  // Coachen vælger ikke for atleten.
  await fejler(db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,0,$2)', [vB, aB]))
}))

test('4423 RLS: atleten kan ikke vælge i andres uger, i forslag eller et alternativ, der ikke findes', async () => fixture(async ({ db, as }) => {
  await as(uA)
  await fejler(db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,1,$2)', [vB, aB]))
  await fejler(db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,1,$2)', [vB, aA]))
  await fejler(db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,1,$2)', [vForslag, aA]))
  await fejler(db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,1,0,$2)', [vA, aA]), ['23503', '42501'])
  // Forslaget og andres alternativer kan atleten ikke se; B ser ikke A's valg.
  await tomt(db.query('select 1 from public.kost_valg_v1_alternativer where version_id = $1', [vForslag]))
  await tomt(db.query('select 1 from public.kost_valg_v1_alternativer where version_id = $1', [vB]))
  await db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,0,2,$2)', [vA, aA])
  await as(uB)
  await tomt(db.query('select 1 from public.kost_valg_v1_valg'))
  await db.query('update public.kost_valg_v1_valg set alternativ_nr = 0')
  await as(uA)
  await tomt(db.query('select 1 from public.kost_valg_v1_valg where alternativ_nr = 2'), 1)
}))

test('4423 RLS: alternativerne er låst, når ugen er sendt; kun egen coach skriver dem', async () => fixture(async ({ db, as }) => {
  await as(coach)
  await fejler(db.query('insert into public.kost_valg_v1_alternativer(version_id,dagtype,maaltid_nr,alternativ_nr,meal) values ($1,0,1,0,$2)', [vA, JSON.stringify(ret('Frokost', 120)[0])]))
  await db.query('delete from public.kost_valg_v1_alternativer where version_id = $1', [vA])
  await tomt(db.query('select 1 from public.kost_valg_v1_alternativer where version_id = $1', [vA]), 3)
  await fejler(db.query('update public.kost_valg_v1_alternativer set alternativ_nr = 2 where version_id = $1', [vForslag]))
  await as(fremmedCoach)
  await fejler(db.query('insert into public.kost_valg_v1_alternativer(version_id,dagtype,maaltid_nr,alternativ_nr,meal) values ($1,0,1,0,$2)', [vForslag, JSON.stringify(ret('Frokost', 120)[0])]))
  await tomt(db.query('select 1 from public.kost_valg_v1_alternativer'))
  await as(uA)
  await fejler(db.query('insert into public.kost_valg_v1_alternativer(version_id,dagtype,maaltid_nr,alternativ_nr,meal) values ($1,0,1,0,$2)', [vForslag, JSON.stringify(ret('Frokost', 120)[0])]))
  // Kontrakten: et alternativ uden gyldig snapshot afvises.
  await as(coach)
  await fejler(db.query('insert into public.kost_valg_v1_alternativer(version_id,dagtype,maaltid_nr,alternativ_nr,meal) values ($1,0,1,0,$2)', [vForslag, JSON.stringify({ name: 'Frokost', portions: [] })]), ['23514'])
}))

test('4423 RLS: ønsker; atleten skriver egne, coachen læser, 80 tegn og én vare pr. "vil ikke have"', async () => fixture(async ({ db, as, rows }) => {
  await as(uA)
  await db.query("insert into public.kost_oensker_v1(athlete_id,slags,maaltid,varer) values ($1,'ret','aftensmad',$2)", [aA, JSON.stringify(['Laks fersk', 'Ris kogt'])])
  await db.query("insert into public.kost_oensker_v1(athlete_id,slags,tekst) values ($1,'tekst','Gerne mere fisk')", [aA])
  await db.query("insert into public.kost_oensker_v1(athlete_id,slags,varer) values ($1,'vil_ikke',$2)", [aA, JSON.stringify(['Broccoli'])])
  await fejler(db.query("insert into public.kost_oensker_v1(athlete_id,slags,tekst) values ($1,'tekst',$2)", [aA, 'x'.repeat(81)]), ['23514'])
  await fejler(db.query("insert into public.kost_oensker_v1(athlete_id,slags,varer) values ($1,'vil_ikke',$2)", [aA, JSON.stringify(['Broccoli', 'Tomat'])]), ['23514'])
  await fejler(db.query("insert into public.kost_oensker_v1(athlete_id,slags,tekst) values ($1,'tekst','Andres ønske')", [aB]))
  // KONTROL 4423: varer skal være korte tekster.
  for (const varer of [[42], [{ navn: 'Laks fersk' }], ['x'.repeat(61)], ['']]) {
    await fejler(db.query("insert into public.kost_oensker_v1(athlete_id,slags,maaltid,varer) values ($1,'ret','frokost',$2)", [aA, JSON.stringify(varer)]), ['23514'])
  }
  await as(uB)
  await tomt(db.query('select 1 from public.kost_oensker_v1'))
  await as(coach)
  assert.deepEqual((await rows('select slags from public.kost_oensker_v1 order by slags')).map(r => r.slags), ['ret', 'tekst', 'vil_ikke'])
  await fejler(db.query("insert into public.kost_oensker_v1(athlete_id,slags,tekst) values ($1,'tekst','Coachens ønske')", [aA]))
  await db.query('delete from public.kost_oensker_v1')
  await as(uA)
  await tomt(db.query('select 1 from public.kost_oensker_v1'), 3)
  await db.query("delete from public.kost_oensker_v1 where slags = 'vil_ikke'")
  await tomt(db.query('select 1 from public.kost_oensker_v1'), 2)
}))
