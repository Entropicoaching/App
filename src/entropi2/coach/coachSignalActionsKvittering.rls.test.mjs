// Ordre 2926: RLS-bevis for smertekvitteringen i den eksisterende coach_signal_actions. Den nøjagtige SQL fra
// supabase/sql/coach-signal-actions-v1.sql køres i PGlite (syntetiske id'er, ingen produktion). Ingen ny tabel eller kolonne.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kvitteringRaekke, medKvittering, SMERTE_DETECTOR } from './smerteKvittering.mjs'

const sql = readFileSync(new URL('../../../supabase/sql/coach-signal-actions-v1.sql', import.meta.url), 'utf8')
const ids = Array.from({ length: 8 }, (_, i) => `30000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
const [coach, otherCoach, athleteUser, otherAthleteUser, a1, a2] = ids
const reject = (promise, code) => assert.rejects(promise, { code })

test('REQUIRED PGlite: coachen skriver og læser kun sin egen kvittering for egne atleter; atlet, anden coach og anon ser intet', { timeout: 60000 }, async () => {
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
  const upsert = row => query(`insert into public.coach_signal_actions(coach_id,athlete_id,detector,signal_fingerprint,acknowledged_at,snoozed_until,updated_at)
    values ($1,$2,$3,$4,$5,$6,$7) on conflict (coach_id,athlete_id,detector) do update set signal_fingerprint = excluded.signal_fingerprint,
    acknowledged_at = excluded.acknowledged_at, snoozed_until = excluded.snoozed_until, updated_at = excluded.updated_at`,
  [row.coach_id, row.athlete_id, row.detector, row.signal_fingerprint, row.acknowledged_at, row.snoozed_until, row.updated_at])
  const rows = async () => (await query('select coach_id, athlete_id, detector, signal_fingerprint from public.coach_signal_actions')).rows
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema public, auth to authenticated, anon;
      alter default privileges in schema public grant all on tables to anon, authenticated;
      grant execute on function auth.uid() to authenticated, anon;
      create table public.profiles(id uuid primary key);
      create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid);
      alter table public.athletes enable row level security;
      grant select on public.athletes to authenticated;
      create policy fixture_athletes_read on public.athletes for select to authenticated
        using (user_id = auth.uid() or coach_id = auth.uid());`)
    await query('insert into public.profiles values ($1),($2),($3),($4)', [coach, otherCoach, athleteUser, otherAthleteUser])
    await query('insert into public.athletes values ($1,$2,$3),($4,$5,$6)', [a1, athleteUser, coach, a2, otherAthleteUser, otherCoach])
    await db.exec(sql)

    const k = medKvittering({}, a1, { kind: 'pain', date: '2026-11-03', level: 5 })
    const egen = kvitteringRaekke(coach, a1, k, new Date('2026-11-04T08:00:00Z'))
    // Coachen skriver og opdaterer sin egen atlets kvittering (samme række, ikke en ny).
    await as(coach)
    await upsert(egen)
    await upsert({ ...egen, signal_fingerprint: JSON.stringify({ pain: { date: '2026-11-05', level: 6 } }) })
    assert.deepEqual(await rows(), [{ coach_id: coach, athlete_id: a1, detector: SMERTE_DETECTOR,
      signal_fingerprint: '{"pain":{"date":"2026-11-05","level":6}}' }])
    // Ikke for en anden coachs atlet, og ikke i en anden coachs navn.
    await reject(upsert(kvitteringRaekke(coach, a2, k)), '42501')
    await reject(upsert(kvitteringRaekke(otherCoach, a1, k)), '42501')

    // Den anden coach ser intet og kan ikke skrive for a1.
    await as(otherCoach)
    assert.deepEqual(await rows(), [])
    await reject(upsert(kvitteringRaekke(otherCoach, a1, k)), '42501')

    // Atleten ser intet og kan ikke skrive.
    await as(athleteUser)
    assert.deepEqual(await rows(), [])
    await reject(upsert(kvitteringRaekke(athleteUser, a1, k)), '42501')

    // anon har ingen adgang til tabellen.
    await as('', 'anon')
    await reject(rows(), '42501')

    // Briefingens kast af signal_fingerprint til jsonb virker på rækken, og pain-signalets opslag rammer den ikke.
    await db.exec('reset role')
    const cast = await query(`select signal_fingerprint::jsonb f from public.coach_signal_actions where detector = $1`, [SMERTE_DETECTOR])
    assert.deepEqual(cast.rows[0].f, { pain: { date: '2026-11-05', level: 6 } })
    const pain = await query(`select count(*)::int n from public.coach_signal_actions where athlete_id = $1 and detector = 'pain'`, [a1])
    assert.equal(pain.rows[0].n, 0)
  } finally {
    await db.close()
  }
})
