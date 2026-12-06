// Ordre 2993: RLS-bevis for coach_mobility_choices_v1. Migrationsfilens SQL køres i PGlite (syntetiske id'er, ingen produktion).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sql = readFileSync(new URL('../../supabase/migrations/20261206_coach_mobility_choices_v1_2953.sql', import.meta.url), 'utf8')
const ids = Array.from({ length: 8 }, (_, i) => `40000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
const [coach, otherCoach, athleteUser, otherAthleteUser, a1, a2] = ids
const choices = { Squat: { need: 'Mere dybde', ids: [] } }
const reject = (promise, code) => assert.rejects(promise, { code })

test('REQUIRED PGlite: coachen skriver, atleten læser sin egen, en anden atlet og anon ser intet', { timeout: 60000 }, async () => {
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
  const upsert = (athlete, by, value = choices) => query(`insert into public.coach_mobility_choices_v1(athlete_id, coach_id, choices, updated_at)
    values ($1,$2,$3,now()) on conflict (athlete_id) do update set coach_id = excluded.coach_id, choices = excluded.choices, updated_at = excluded.updated_at`,
  [athlete, by, JSON.stringify(value)])
  const rows = async () => (await query('select athlete_id, coach_id, choices from public.coach_mobility_choices_v1')).rows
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

    // Coachen skriver og retter samme række (upsert på athlete_id).
    await as(coach)
    await upsert(a1, coach)
    await upsert(a1, coach, { Squat: { need: 'Mere dybde', ids: [] }, Bænkpres: { need: 'Skulderposition', ids: [] } })
    assert.equal((await rows()).length, 1)
    assert.deepEqual(Object.keys((await rows())[0].choices).sort(), ['Squat', 'Bænkpres'].sort())
    // Ikke for en anden coachs atlet, ikke i en anden coachs navn, ikke for stort et felt.
    await reject(upsert(a2, coach), '42501')
    await reject(upsert(a1, otherCoach), '42501')
    await reject(upsert(a1, coach, { x: 'y'.repeat(4100) }), '23514')
    await reject(query(`insert into public.coach_mobility_choices_v1(athlete_id, coach_id, choices) values ($1,$2,'[]')`, [a1, coach]), '23514')

    // Atleten læser sin egen række, men kan ikke skrive.
    await as(athleteUser)
    assert.deepEqual((await rows()).map(row => row.athlete_id), [a1])
    await reject(upsert(a1, athleteUser), '42501')
    await reject(query('delete from public.coach_mobility_choices_v1 where athlete_id = $1', [a1]).then(r => { if (!r.affectedRows) throw Object.assign(Error('ingen'), { code: '42501' }) }), '42501')

    // En anden atlet og en anden coach ser intet.
    await as(otherAthleteUser)
    assert.deepEqual(await rows(), [])
    await as(otherCoach)
    assert.deepEqual(await rows(), [])

    // anon har ingen adgang.
    await as('', 'anon')
    await reject(rows(), '42501')

    // Coachen kan slette sin egen række.
    await as(coach)
    await query('delete from public.coach_mobility_choices_v1 where athlete_id = $1', [a1])
    assert.deepEqual(await rows(), [])
  } finally {
    await db.close()
  }
})
