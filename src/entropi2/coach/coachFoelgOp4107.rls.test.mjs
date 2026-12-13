// Ordre 4107: RLS-bevis for coach_foelg_op_v1. Migrationsfilens SQL køres i PGlite (syntetiske id'er, ingen produktion).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sql = readFileSync(new URL('../../../supabase/migrations/20261213170000_coach_foelg_op.sql', import.meta.url), 'utf8')
const ids = Array.from({ length: 6 }, (_, i) => `41070000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
const [coachA, coachB, athleteUser, a1, a2] = ids
const reject = (promise, code) => assert.rejects(promise, { code })

test('REQUIRED PGlite: coach A ser og skriver kun sine egne rækker, coach B ser intet af dem, atlet og anon ser intet', { timeout: 60000 }, async () => {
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
  // Som PostgREST-upsert: hele rækken i insert og i do update.
  const upsert = (coach, art, noegle, vaerdi) => query(`insert into public.coach_foelg_op_v1(coach_id, art, noegle, vaerdi, opdateret)
    values ($1,$2,$3,$4,now()) on conflict (coach_id, art, noegle) do update set coach_id = excluded.coach_id, art = excluded.art,
    noegle = excluded.noegle, vaerdi = excluded.vaerdi, opdateret = excluded.opdateret`, [coach, art, noegle, JSON.stringify(vaerdi)])
  const rows = async () => (await query('select coach_id, art, noegle, vaerdi from public.coach_foelg_op_v1 order by art, noegle')).rows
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
    await query('insert into auth.users values ($1),($2),($3)', [coachA, coachB, athleteUser])
    await query('insert into public.athletes values ($1,$2,$3),($4,null,$5)', [a1, athleteUser, coachA, a2, coachB])
    await db.exec(sql)

    // Coach A sætter Følg op og "set til", og retter begge (upsert på nøglen).
    await as(coachA)
    await upsert(coachA, 'foelg_op', a1, { note: 'Ring' })
    await upsert(coachA, 'foelg_op', a1, { note: 'Ring om knæet' })
    await upsert(coachA, 'set_til', 'sidst', { since: '2026-12-12T08:00:00.000Z', seenAt: '2026-12-13T08:00:00.000Z' })
    assert.deepEqual((await rows()).map(r => [r.art, r.noegle, r.vaerdi]), [
      ['foelg_op', a1, { note: 'Ring om knæet' }], ['set_til', 'sidst', { since: '2026-12-12T08:00:00.000Z', seenAt: '2026-12-13T08:00:00.000Z' }]])
    // Ikke i en anden coachs navn, ikke på en anden coachs atlet, ikke ukendt art eller nøgle, ikke for stort.
    await reject(upsert(coachB, 'foelg_op', a1, { note: 'x' }), '42501')
    await reject(upsert(coachA, 'foelg_op', a2, { note: 'x' }), '42501')
    await reject(upsert(coachA, 'set_til', 'andet', { since: 'x' }), '42501')
    // Ukendt art stoppes af politikken (som kontrolleres før check-reglen).
    await reject(upsert(coachA, 'andet', a1, { note: 'x' }), '42501')
    await reject(upsert(coachA, 'foelg_op', a1, { note: 'y'.repeat(2100) }), '23514')

    // Coach B ser intet af coach A's rækker og kan ikke rette eller slette dem.
    await as(coachB)
    assert.deepEqual(await rows(), [])
    const ret = await query(`update public.coach_foelg_op_v1 set vaerdi = '{"note":"B"}' where coach_id = $1`, [coachA])
    assert.equal(ret.affectedRows, 0)
    const slet = await query('delete from public.coach_foelg_op_v1 where coach_id = $1', [coachA])
    assert.equal(slet.affectedRows, 0)
    // Coach B har sin egen "set til" uafhængigt af A.
    await upsert(coachB, 'set_til', 'sidst', { since: '2026-12-01T08:00:00.000Z', seenAt: '2026-12-01T08:00:00.000Z' })
    assert.equal((await rows()).length, 1)

    // Atleten ser intet og kan ikke skrive (er ikke coach for nogen atlet).
    await as(athleteUser)
    assert.deepEqual(await rows(), [])
    await reject(upsert(athleteUser, 'set_til', 'sidst', { since: 'x' }), '42501')
    await reject(upsert(athleteUser, 'foelg_op', a1, { note: 'x' }), '42501')

    // anon har ingen adgang.
    await as('', 'anon')
    await reject(rows(), '42501')

    // Coach A's rækker er uændrede, og A kan slette sin egen Følg op.
    await as(coachA)
    assert.equal((await rows()).find(r => r.art === 'foelg_op').vaerdi.note, 'Ring om knæet')
    await query('delete from public.coach_foelg_op_v1 where art = $1 and noegle = $2', ['foelg_op', a1])
    assert.deepEqual((await rows()).map(r => r.art), ['set_til'])
  } finally {
    await db.close()
  }
})
