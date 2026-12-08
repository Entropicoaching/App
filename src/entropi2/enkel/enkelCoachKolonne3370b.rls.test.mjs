// Ordre 3370b: RLS-bevis for athletes.enkel_visning i PGlite (syntetiske id'er, ingen produktion).
// Politikkerne efterligner prod som set i forhåndstjekket 8. dec. (MARC-SVAR-20261208): athletes_select dækker
// atletens egen række og coachens atleter, athletes_update kun coach_id = auth.uid(); atleten kan ikke opdatere.
import test from 'node:test'
import assert from 'node:assert/strict'

const ids = Array.from({ length: 6 }, (_, i) => `33700000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
const [coachA, coachB, atletBruger, andenAtletBruger, a1, a2] = ids

test('REQUIRED PGlite: coach A sætter egen atlet, coach B kan ikke, atleten læser værdien', { timeout: 60000 }, async () => {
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
  const saet = (id, v) => query('update public.athletes set enkel_visning = $2 where id = $1', [id, v])
  const laes = async id => (await query('select enkel_visning from public.athletes where id = $1', [id])).rows
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema public, auth to authenticated, anon;
      grant execute on function auth.uid() to authenticated, anon;
      create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid, name text);
      alter table public.athletes enable row level security;
      grant select, update on public.athletes to authenticated;
      create policy athletes_select on public.athletes for select to authenticated
        using (user_id = auth.uid() or coach_id = auth.uid());
      create policy athletes_update on public.athletes for update to authenticated
        using (coach_id = auth.uid()) with check (coach_id = auth.uid());`)
    await query('insert into public.athletes values ($1,$2,$3,$4),($5,$6,$7,$8)',
      [a1, atletBruger, coachA, 'Syntetisk A', a2, andenAtletBruger, coachB, 'Syntetisk B'])
    // Migrationen fra plan\3190\MIGRATION.md (kørt i prod 8. dec.).
    await db.exec('alter table public.athletes add column if not exists enkel_visning boolean')

    await as(atletBruger)
    assert.deepEqual(await laes(a1), [{ enkel_visning: null }], 'standard er null = atletens eget valg')

    await as(coachA)
    assert.equal((await saet(a1, true)).affectedRows, 1)
    assert.equal((await saet(a2, true)).affectedRows, 0, 'coach A kan ikke sætte en anden coachs atlet')

    await as(coachB)
    assert.equal((await saet(a1, false)).affectedRows, 0, 'coach B kan ikke sætte coach As atlet')
    assert.deepEqual(await laes(a1), [], 'coach B ser ikke coach As atlet')

    await as(atletBruger)
    assert.deepEqual(await laes(a1), [{ enkel_visning: true }], 'atleten læser coachens valg')
    assert.equal((await saet(a1, false)).affectedRows, 0, 'atleten kan ikke ændre coachens valg')
    assert.deepEqual(await laes(a2), [], 'atleten ser ikke en anden atlet')

    await as(coachA)
    assert.equal((await saet(a1, null)).affectedRows, 1, 'coachen kan give valget tilbage til atleten')
    await as(atletBruger)
    assert.deepEqual(await laes(a1), [{ enkel_visning: null }])

    await as('', 'anon')
    await assert.rejects(laes(a1), { code: '42501' })
  } finally {
    await db.close()
  }
})
