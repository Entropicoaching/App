// Ordre 4394: coachens kobling (kost_husstand_v1_coach_kobl og _coach_fjern) i PGlite oven på kostplanens udkast og
// husstandens migration. Kun coachen kobler, kun egne atleter, også coachen selv som atlet; fjern lukker koblingen.
// Kun syntetiske prøvebrugere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const fil = navn => readFileSync(new URL('../../../../supabase/' + navn, import.meta.url), 'utf8')
const id = n => `43940000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [coach, fremmedCoach, uA, aA, aB, aCoach, aX] = Array.from({ length: 7 }, (_, i) => id(i + 1))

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
      create policy fixture_athletes_read on public.athletes for select to authenticated using (user_id = auth.uid() or coach_id = auth.uid());
      create table public.meal_logs(id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id),
        date date not null default current_date, meal text not null, kcal integer default 0, protein integer default 0);`)
    // A og B er coachens atleter, coachen er også selv atlet (egen række), X hører til en anden coach.
    await db.query('insert into public.athletes(id,user_id,coach_id,name) values ($1,$2,$3,$4),($5,null,$3,$6),($7,$3,$3,$8),($9,null,$10,$11)',
      [aA, uA, coach, 'Prøve A', aB, 'Prøve B', aCoach, 'Coach som atlet', aX, fremmedCoach, 'Prøve X'])
    await db.exec(fil('sql/udkast/20261104211000_kostplan_v1_DRAFT.sql'))
    await db.exec(fil('migrations/20261213130000_kost_husstand.sql'))
    await db.exec(fil('migrations/20261217180000_kost_kobling_coach_4394.sql'))
    const aktive = async () => {
      await db.exec('reset role')
      return rows("select husstand_id, athlete_id from public.kost_husstand_medlem_v1 where status = 'accepteret' order by athlete_id")
    }
    await run({ db, as, rows, aktive })
  } finally { await db.close() }
}
const fejler = async (p, kode) => {
  await assert.rejects(p, e => (assert.equal(e.code, kode), true))
}

test('4394: coachen kobler sin atlet med sig selv som atlet; begge i samme husstand; fjern lukker den', async () => fixture(async ({ db, as, aktive }) => {
  await as(coach)
  const hus = (await db.query('select public.kost_husstand_v1_coach_kobl($1,$2) h', [aA, aCoach])).rows[0].h
  assert.deepEqual((await aktive()).map(r => [r.athlete_id, r.husstand_id]), [[aA, hus], [aCoach, hus]])
  // Tredje kommer med i den samme husstand.
  await as(coach)
  await db.query('select public.kost_husstand_v1_coach_kobl($1,$2)', [aB, aA])
  assert.deepEqual((await aktive()).map(r => r.husstand_id), [hus, hus, hus])
  // Fjern én: de to andre er stadig koblet. Fjern én til: ingen står alene tilbage.
  await as(coach)
  await db.query('select public.kost_husstand_v1_coach_fjern($1)', [aB])
  assert.deepEqual((await aktive()).map(r => r.athlete_id), [aA, aCoach])
  await as(coach)
  await db.query('select public.kost_husstand_v1_coach_fjern($1)', [aA])
  assert.deepEqual(await aktive(), [])
  // Igen efter fjern: samme række vækkes, ingen dublet.
  await as(coach)
  await db.query('select public.kost_husstand_v1_coach_kobl($1,$2)', [aA, aB])
  assert.equal((await aktive()).length, 2)
}))

test('4394: kun egne atleter, ikke samme atlet to gange, ikke atleten selv og ikke anon', async () => fixture(async ({ db, as, aktive }) => {
  await as(coach)
  await fejler(db.query('select public.kost_husstand_v1_coach_kobl($1,$2)', [aA, aX]), '42501')
  await fejler(db.query('select public.kost_husstand_v1_coach_kobl($1,$2)', [aA, aA]), 'P0001')
  await as(fremmedCoach)
  await fejler(db.query('select public.kost_husstand_v1_coach_kobl($1,$2)', [aA, aB]), '42501')
  // Atleten A (uA) er ikke coach for nogen; kan ikke koble sig selv.
  await as(uA)
  await fejler(db.query('select public.kost_husstand_v1_coach_kobl($1,$2)', [aA, aB]), '42501')
  await as(coach)
  await db.query('select public.kost_husstand_v1_coach_kobl($1,$2)', [aA, aB])
  await as(fremmedCoach)
  await fejler(db.query('select public.kost_husstand_v1_coach_fjern($1)', [aA]), '42501')
  assert.equal((await aktive()).length, 2)
  await db.exec('reset role'); await db.exec('set role anon')
  await assert.rejects(db.query('select public.kost_husstand_v1_coach_kobl($1,$2)', [aA, aB]))
}))

test('4394: koblet ser den andens godkendte uge gennem husstandens eksisterende regel (samme læsning som før)', async () => fixture(async ({ db, as, rows }) => {
  await as(coach)
  await db.query('select public.kost_husstand_v1_coach_kobl($1,$2)', [aA, aCoach])
  await as(uA)
  assert.deepEqual((await rows("select athlete_id from public.kost_husstand_medlem_v1 where status = 'accepteret' order by athlete_id")).map(r => r.athlete_id), [aA, aCoach])
}))
