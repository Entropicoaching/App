// Ordre 4108: RLS-bevis for athlete_goals_v1. Migrationsfilens SQL køres i PGlite (syntetiske id'er, ingen produktion).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sql = readFileSync(new URL('../../../supabase/migrations/20261213171000_atlet_maal.sql', import.meta.url), 'utf8')
const ids = Array.from({ length: 6 }, (_, i) => `41080000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
const [coach, otherCoach, athleteUser, otherAthleteUser, a1, a2] = ids
const reject = (promise, code) => assert.rejects(promise, { code })

test('REQUIRED PGlite: atleten skriver og læser egne mål, coachen læser, anden atlet og fremmed coach ser intet', { timeout: 60000 }, async () => {
  let PGlite
  try { ({ PGlite } = await import('@electric-sql/pglite')) }
  catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    assert.fail('REQUIRED GATE NOT RUN: @electric-sql/pglite unavailable')
  }
  const db = new PGlite()
  const query = (text, args = []) => db.query(text, args)
  const as = async (uid, role = 'authenticated') => {
    await db.exec('reset role')
    await query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ''])
    await db.exec(`set role ${role}`)
  }
  const upsert = (athlete, goal = 'cut', date = '2027-03-14') => query(`insert into public.athlete_goals_v1(athlete_id, goal, weight_class, competition_date, target_weight, updated_at)
    values ($1,$2,83,$3,82.5,now()) on conflict (athlete_id) do update set goal = excluded.goal, competition_date = excluded.competition_date, updated_at = excluded.updated_at`,
  [athlete, goal, date])
  const rows = async () => (await query("select athlete_id, goal, to_char(competition_date, 'YYYY-MM-DD') as competition_date from public.athlete_goals_v1")).rows
  const affected = promise => promise.then(r => { if (!r.affectedRows) throw Object.assign(Error('ingen'), { code: '42501' }) })
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema public, auth to authenticated, anon;
      alter default privileges in schema public grant all on tables to anon, authenticated;
      grant execute on function auth.uid() to authenticated, anon;
      create table auth.users(id uuid primary key);
      create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid);
      alter table public.athletes enable row level security;
      grant select on public.athletes to authenticated;
      create policy fixture_athletes_read on public.athletes for select to authenticated
        using (user_id = auth.uid() or coach_id = auth.uid());`)
    await query('insert into auth.users values ($1),($2),($3),($4)', [coach, otherCoach, athleteUser, otherAthleteUser])
    await query('insert into public.athletes values ($1,$2,$3),($4,$5,$6)', [a1, athleteUser, coach, a2, otherAthleteUser, otherCoach])
    await db.exec(sql)

    // Atleten skriver og retter sin egen række (upsert på athlete_id) og læser den.
    await as(athleteUser)
    await upsert(a1, 'bulk')
    await upsert(a1, 'cut', '2027-03-14')
    assert.deepEqual(await rows(), [{ athlete_id: a1, goal: 'cut', competition_date: '2027-03-14' }])
    // Ikke for en anden atlet, ikke ugyldige værdier.
    await reject(upsert(a2), '42501')
    await reject(query('insert into public.athlete_goals_v1(athlete_id, weight_class) values ($1, 0)', [a1]), '23514')
    await reject(query("update public.athlete_goals_v1 set goal = ' cut' where athlete_id = $1", [a1]), '23514')

    // Coachen læser sin atlets række, men kan ikke skrive eller slette.
    await as(coach)
    assert.deepEqual(await rows(), [{ athlete_id: a1, goal: 'cut', competition_date: '2027-03-14' }])
    await reject(upsert(a1, 'bulk'), '42501')
    await reject(affected(query("update public.athlete_goals_v1 set goal = 'bulk' where athlete_id = $1", [a1])), '42501')
    await reject(affected(query('delete from public.athlete_goals_v1 where athlete_id = $1', [a1])), '42501')

    // En anden atlet og en fremmed coach ser intet og kan intet ændre.
    await as(otherAthleteUser)
    assert.deepEqual(await rows(), [])
    await reject(affected(query("update public.athlete_goals_v1 set goal = 'bulk' where athlete_id = $1", [a1])), '42501')
    await as(otherCoach)
    assert.deepEqual(await rows(), [])
    await reject(upsert(a1, 'bulk'), '42501')

    // anon har ingen adgang.
    await as('', 'anon')
    await reject(rows(), '42501')

    // Atleten kan slette sin egen række.
    await as(athleteUser)
    await query('delete from public.athlete_goals_v1 where athlete_id = $1', [a1])
    assert.deepEqual(await rows(), [])
  } finally {
    await db.close()
  }
})
