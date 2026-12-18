// Ordre 4408: migrationen 20261218170000_fremgangsrapport_4408.sql i PGlite. Coachen skriver og læser egne atleters
// rapporter; atleten læser kun sine egne sendte; kladder og andres rapporter ses ikke. Kun syntetiske prøvebrugere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lt } from '../kostplan/lastTimeout.mjs'

const migration = readFileSync(new URL('../../../supabase/migrations/20261218170000_fremgangsrapport_4408.sql', import.meta.url), 'utf8')
const id = n => `44080000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [uA, uB, uX, coachA, coachX, aA, aB, aX] = Array.from({ length: 8 }, (_, i) => id(i + 1))
const data = JSON.stringify({ periode: { fra: '2026-11-01', til: '2026-11-30', label: 'november 2026' }, hoejdepunkter: [] })
const ny = 'insert into public.fremgangsrapport_v1 (athlete_id, periode_fra, periode_til, label, data, kommentar, sendt_at) values ($1, $2, $3, $4, $5, $6, $7) returning id, coach_id'

async function fixture(run) {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  const query = (s, args = []) => db.query(s, args)
  const as = async uid => {
    await db.exec('reset role')
    await query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ''])
    await db.exec('set role authenticated')
  }
  const rows = async (s, args) => (await query(s, args)).rows
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema public, auth to authenticated, anon;
      grant execute on function auth.uid() to authenticated, anon;
      create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid, name text not null);
      alter table public.athletes enable row level security;
      grant select on public.athletes to authenticated;
      create policy fixture_athletes_read on public.athletes for select to authenticated
        using (user_id = auth.uid() or coach_id = auth.uid());`)
    await query('insert into public.athletes values ($1,$2,$3,$4),($5,$6,$7,$8),($9,$10,$11,$12)',
      [aA, uA, coachA, 'Prøveatlet A', aB, uB, coachA, 'Prøveatlet B', aX, uX, coachX, 'Prøveatlet X'])
    await db.exec(migration)
    await run({ db, query, as, rows })
  } finally { await db.close() }
}

test('PGlite 4408: fremgangsrapporten, kun sendte rapporter ses af atleten', { timeout: lt(120000) }, async t => {
  await t.test('coachen sender og gemmer kladde; atleten ser kun sin sendte; fremmede ser intet', () => fixture(async f => {
    await f.as(coachA)
    const [sendt] = await f.rows(ny, [aA, '2026-11-01', '2026-11-30', 'november 2026', data, 'Flot måned.', new Date('2030-01-01').toISOString()])
    assert.equal(sendt.coach_id, coachA, 'coachens id sættes af databasen')
    const [kladde] = await f.rows(ny, [aA, '2026-10-01', '2026-10-31', 'oktober 2026', data, 'Kladde', null])
    await f.rows(ny, [aB, '2026-11-01', '2026-11-30', 'november 2026', data, '', new Date().toISOString()])
    assert.equal((await f.rows('select id from public.fremgangsrapport_v1')).length, 3)
    const [{ fremtid }] = await f.rows('select sendt_at > now() + interval \'1 day\' as fremtid from public.fremgangsrapport_v1 where id = $1', [sendt.id])
    assert.equal(fremtid, false, 'sendt_at sættes til nu, ikke til en fremtidig dato')
    // Kladden kan rettes; den sendte kan ikke.
    await f.query("update public.fremgangsrapport_v1 set kommentar = 'Rettet' where id = $1", [kladde.id])
    await f.query("update public.fremgangsrapport_v1 set kommentar = 'Ændret' where id = $1", [sendt.id])
    assert.deepEqual((await f.rows('select kommentar from public.fremgangsrapport_v1 where athlete_id = $1 order by periode_fra', [aA])).map(r => r.kommentar), ['Rettet', 'Flot måned.'])

    await f.as(uA)
    const a = await f.rows('select id, kommentar, data from public.fremgangsrapport_v1')
    assert.deepEqual(a.map(r => [r.id, r.kommentar]), [[sendt.id, 'Flot måned.']], 'atleten ser kun sin sendte rapport, ikke kladden eller B')
    assert.equal(a[0].data.periode.label, 'november 2026')
    await assert.rejects(f.query(ny, [aA, '2026-11-01', '2026-11-30', 'x', data, '', null]), { code: '42501' })
    await f.query("update public.fremgangsrapport_v1 set kommentar = 'atlet' where id = $1", [kladde.id])
    await f.as(coachA)
    assert.equal((await f.rows('select kommentar from public.fremgangsrapport_v1 where id = $1', [kladde.id]))[0].kommentar, 'Rettet')

    for (const uid of [uX, coachX]) {
      await f.as(uid)
      assert.equal((await f.rows('select id from public.fremgangsrapport_v1')).length, 0)
      await assert.rejects(f.query(ny, [aA, '2026-11-01', '2026-11-30', 'x', data, '', null]), { code: '42501' })
    }
    await f.as(coachA)
    await assert.rejects(f.query('delete from public.fremgangsrapport_v1'), { code: '42501' })
    await f.db.exec('reset role'); await f.db.exec('set role anon')
    await assert.rejects(f.query('select * from public.fremgangsrapport_v1'), { code: '42501' })
  }))

  await t.test('kommentaren er højst 500 tegn, og perioden skal hænge sammen', () => fixture(async f => {
    await f.as(coachA)
    await f.rows(ny, [aA, '2026-11-01', '2026-11-30', 'november 2026', data, 'x'.repeat(500), null])
    await assert.rejects(f.query(ny, [aA, '2026-11-01', '2026-11-30', 'november 2026', data, 'x'.repeat(501), null]), { code: '23514' })
    await assert.rejects(f.query(ny, [aA, '2026-11-30', '2026-11-01', 'november 2026', data, '', null]), { code: '23514' })
    await assert.rejects(f.query(ny, [aA, '2026-11-01', '2026-11-30', 'november 2026', '[]', '', null]), { code: '23514' })
  }))
})
