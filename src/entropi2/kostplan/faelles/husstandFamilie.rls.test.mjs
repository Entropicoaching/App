// Ordre 4150: familiens migration i PGlite oven på kostplanens udkast og 4099's husstand. Kun syntetiske prøvebrugere.
// Medlemmer ser og skriver husstandens børn, fælles måltid, kryds og budget gennem funktionerne; fremmed, coach, anon
// og den forladte ser intet og kan intet. Direkte skrivninger afvises.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lt } from '../lastTimeout.mjs'

const kostplan = readFileSync(new URL('../../../../supabase/sql/udkast/20261104211000_kostplan_v1_DRAFT.sql', import.meta.url), 'utf8')
const husstand = readFileSync(new URL('../../../../supabase/migrations/20261213130000_kost_husstand.sql', import.meta.url), 'utf8')
const familie = readFileSync(new URL('../../../../supabase/migrations/20261213170000_kost_husstand_familie.sql', import.meta.url), 'utf8')
const id = n => `41500000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [uA, uB, uX, coachA, aA, aB, aX] = Array.from({ length: 7 }, (_, i) => id(i + 1))
const mail = { [uA]: 'a@proeve.test', [uB]: 'b@proeve.test', [uX]: 'x@proeve.test' }
const NYE = ['kost_husstand_profil_v1', 'kost_husstand_maaltid_v1', 'kost_husstand_kryds_v1']

async function fixture(run) {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  const query = (sql, args = []) => db.query(sql, args)
  const as = async uid => {
    await db.exec('reset role')
    await query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ''])
    await query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(uid ? { sub: uid, email: mail[uid] ?? 'coach@proeve.test' } : {})])
    await db.exec('set role authenticated')
  }
  const rows = async (sql, args) => (await query(sql, args)).rows
  const count = async table => Number((await rows(`select count(*) n from public.${table}`))[0].n)
  const fn = async (sql, args) => Object.values((await rows(sql, args))[0])[0]
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as
        $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
      grant usage on schema public, auth to authenticated, anon;
      grant execute on function auth.uid(), auth.jwt() to authenticated, anon;
      create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid, name text not null, kcal_target integer, protein_target integer);
      alter table public.athletes enable row level security;
      grant select on public.athletes to authenticated;
      create policy fixture_athletes_read on public.athletes for select to authenticated
        using (user_id = auth.uid() or coach_id = auth.uid());
      create table public.meal_logs(id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id),
        date date not null default current_date, meal text not null, kcal integer default 0, protein integer default 0);
      alter table public.meal_logs enable row level security;
      grant select on public.meal_logs to authenticated;`)
    await query('insert into public.athletes values ($1,$2,$3,$4,2600,160),($5,$6,$7,$8,2000,120),($9,$10,$11,$12,2200,140)',
      [aA, uA, coachA, 'Prøvebruger A', aB, uB, coachA, 'Prøvebruger B', aX, uX, coachA, 'Prøvebruger X'])
    await db.exec(kostplan)
    await db.exec(husstand)
    await db.exec(familie)
    // A og B er en husstand (4099).
    await as(uA)
    const inv = (await rows('select * from public.kost_husstand_v1_inviter(null)'))[0]
    await as(uB)
    await query('select public.kost_husstand_v1_accepter($1)', [inv.kode])
    await run({ db, query, as, rows, count, fn })
  } finally { await db.close() }
}

const mandag = "date_trunc('week', current_date)::date"

test('PGlite 4150: husstandens familie, kun for accepterede medlemmer', { timeout: lt(120000) }, async t => {
  await t.test('mål, børn, fælles måltid, kryds og budget deles i husstanden; fremmed og coach ser intet', () => fixture(async f => {
    // Mål null kopierer coachens mål fra min egen athletes-række.
    await f.as(uA)
    assert.equal(await f.fn('select public.kost_husstand_v1_saet_medlem(null, null, $1, $2)', [['maelk'], ['svampe']]), true)
    await f.as(uB)
    assert.equal(await f.fn('select public.kost_husstand_v1_saet_medlem(1900, 110, $1, $2)', [[], []]), true)
    assert.deepEqual(await f.rows('select navn, kcal_maal, protein_maal, allergier, ikke_lide from public.kost_husstand_medlem_v1 order by navn'), [
      { navn: 'Prøvebruger A', kcal_maal: 2600, protein_maal: 160, allergier: ['maelk'], ikke_lide: ['svampe'] },
      { navn: 'Prøvebruger B', kcal_maal: 1900, protein_maal: 110, allergier: [], ikke_lide: [] }])
    // B retter kun sin egen række, aldrig A's.
    assert.equal((await f.rows('select kcal_maal from public.kost_husstand_medlem_v1 where athlete_id = $1', [aA]))[0].kcal_maal, 2600)
    // Barn: A opretter, B ser og retter.
    await f.as(uA)
    const barn = await f.fn("select public.kost_husstand_v1_profil_gem(null, '  Lille  ', 6, 0.5, null, null, $1, $2)", [['noedder'], []])
    await f.as(uB)
    assert.deepEqual(await f.rows('select navn, alder, andel, kcal_maal, allergier from public.kost_husstand_profil_v1'), [{ navn: 'Lille', alder: 6, andel: '0.50', kcal_maal: null, allergier: ['noedder'] }])
    assert.equal(await f.fn("select public.kost_husstand_v1_profil_gem($1, 'Lille', 7, null, 1400, 60, '{}', '{}')", [barn]), barn)
    assert.deepEqual(await f.rows('select alder, andel, kcal_maal, protein_maal from public.kost_husstand_profil_v1'), [{ alder: 7, andel: null, kcal_maal: 1400, protein_maal: 60 }])
    // Fælles aftensmad: A vælger, B ser, B skifter, A fjerner.
    await f.as(uA)
    await f.fn("select public.kost_husstand_v1_vaelg_maaltid(current_date, 'hh-bolognese')")
    await f.as(uB)
    assert.deepEqual(await f.rows('select opskrift_id, slot, valgt_af from public.kost_husstand_maaltid_v1'), [{ opskrift_id: 'hh-bolognese', slot: 'aftensmad', valgt_af: aA }])
    await f.fn("select public.kost_husstand_v1_vaelg_maaltid(current_date, 'hh-hakkeboef')")
    assert.deepEqual(await f.rows('select opskrift_id, valgt_af from public.kost_husstand_maaltid_v1'), [{ opskrift_id: 'hh-hakkeboef', valgt_af: aB }])
    await f.fn("select public.kost_husstand_v1_vaelg_maaltid(current_date + 1, 'hh-ovnlaks')")
    await f.as(uA)
    await f.fn('select public.kost_husstand_v1_vaelg_maaltid(current_date, null)')
    assert.deepEqual((await f.rows('select opskrift_id from public.kost_husstand_maaltid_v1')).map(r => r.opskrift_id), ['hh-ovnlaks'])
    // Kryds og pris: A krydser, B ser og retter prisen. Budget: B sætter, A ser.
    assert.equal(await f.fn(`select public.kost_husstand_v1_kryds(${mandag}, 'pk:Skyr naturel', true, 22)`), true)
    await f.as(uB)
    assert.deepEqual(await f.rows('select noegle, kryds, pris_kr, af from public.kost_husstand_kryds_v1'), [{ noegle: 'pk:Skyr naturel', kryds: true, pris_kr: '22.00', af: aA }])
    await f.fn(`select public.kost_husstand_v1_kryds(${mandag}, 'pk:Skyr naturel', true, 19.95)`)
    await f.fn(`select public.kost_husstand_v1_kryds(${mandag}, 'g:Linser', false, null)`)
    assert.equal(await f.fn('select public.kost_husstand_v1_saet_budget(1500)'), true)
    await f.as(uA)
    assert.deepEqual(await f.rows('select noegle, kryds, pris_kr from public.kost_husstand_kryds_v1 order by noegle'), [
      { noegle: 'g:Linser', kryds: false, pris_kr: null }, { noegle: 'pk:Skyr naturel', kryds: true, pris_kr: '19.95' }])
    assert.deepEqual(await f.rows('select budget_kr from public.kost_husstand_v1'), [{ budget_kr: 1500 }])
    // Fremmed og coach ser intet og kan intet.
    for (const uid of [uX, coachA]) {
      await f.as(uid)
      for (const tabel of NYE) assert.equal(await f.count(tabel), 0, `${tabel} for ${uid === uX ? 'fremmed' : 'coach'}`)
      assert.equal(await f.count('kost_husstand_v1'), 0)
      await assert.rejects(f.fn("select public.kost_husstand_v1_profil_gem(null, 'Fremmed', 5, 0.5, null, null)"), { code: '42501' })
      await assert.rejects(f.fn("select public.kost_husstand_v1_vaelg_maaltid(current_date, 'hh-bolognese')"), { code: '42501' })
      await assert.rejects(f.fn(`select public.kost_husstand_v1_kryds(${mandag}, 'x', true)`), { code: '42501' })
      await assert.rejects(f.fn('select public.kost_husstand_v1_saet_budget(1)'), { code: '42501' })
      await assert.rejects(f.fn('select public.kost_husstand_v1_saet_medlem(null, null, null, null)'), { code: '42501' })
    }
    // Anon kan intet.
    await f.db.exec('reset role'); await f.db.exec('set role anon')
    for (const tabel of NYE) await assert.rejects(f.query(`select * from public.${tabel}`), { code: '42501' })
    await assert.rejects(f.query('select public.kost_husstand_v1_saet_budget(1)'), { code: '42501' })
  }))

  await t.test('direkte skrivninger afvises; grænser i databasen; forladt ser intet og kan intet', () => fixture(async f => {
    await f.as(uA)
    const barn = await f.fn("select public.kost_husstand_v1_profil_gem(null, 'Lille', 6, 0.5, null, null)")
    const hus = (await f.rows('select id from public.kost_husstand_v1'))[0].id
    await assert.rejects(f.query("insert into public.kost_husstand_profil_v1(husstand_id, navn, alder, andel) values ($1, 'Direkte', 3, 0.5)", [hus]), { code: '42501' })
    await assert.rejects(f.query("update public.kost_husstand_profil_v1 set navn = 'Hacket'"), { code: '42501' })
    await assert.rejects(f.query('delete from public.kost_husstand_profil_v1'), { code: '42501' })
    await assert.rejects(f.query("insert into public.kost_husstand_maaltid_v1(husstand_id, dato, opskrift_id) values ($1, current_date, 'hh-bolognese')", [hus]), { code: '42501' })
    await assert.rejects(f.query(`insert into public.kost_husstand_kryds_v1(husstand_id, uge, noegle) values ($1, ${mandag}, 'x')`, [hus]), { code: '42501' })
    await assert.rejects(f.query('update public.kost_husstand_v1 set budget_kr = 1'), { code: '42501' })
    await assert.rejects(f.query('update public.kost_husstand_medlem_v1 set kcal_maal = 1000'), { code: '42501' })
    await assert.rejects(f.query('select public.kost_husstand_v1_kraev_medlem()'), { code: '42501' })
    // Grænser: ukendt allergi, for langt ord, alder, andel, uge der ikke er mandag, dato for langt væk, tomt navn, dårligt opskrift-id.
    await assert.rejects(f.fn('select public.kost_husstand_v1_saet_medlem(null, null, $1, null)', [['peanuts']]), { code: '23514' })
    await assert.rejects(f.fn('select public.kost_husstand_v1_saet_medlem(null, null, null, $1)', [['x'.repeat(41)]]), { code: '23514' })
    await assert.rejects(f.fn('select public.kost_husstand_v1_saet_medlem(100, 160, null, null)'), { code: '23514' })
    await assert.rejects(f.fn("select public.kost_husstand_v1_profil_gem(null, 'Stor', 20, 0.5, null, null)"), { code: '23514' })
    await assert.rejects(f.fn("select public.kost_husstand_v1_profil_gem(null, 'Stor', 18, 0.5, null, null)"), { code: '23514' })
    const baby = await f.fn("select public.kost_husstand_v1_profil_gem(null, 'Baby', 0, 0.1, null, null)")
    assert.equal(await f.fn('select public.kost_husstand_v1_profil_slet($1)', [baby]), true)
    await assert.rejects(f.fn('select public.kost_husstand_v1_saet_budget(100001)'), { code: '23514' })
    assert.equal(await f.fn('select public.kost_husstand_v1_saet_budget(100000)'), true)
    await assert.rejects(f.fn("select public.kost_husstand_v1_profil_gem(null, 'Lille', 6, 3, null, null)"), { code: '23514' })
    await assert.rejects(f.fn("select public.kost_husstand_v1_profil_gem(null, 'Lille', 6, null, null, null)"), { code: '23514' })
    await assert.rejects(f.fn("select public.kost_husstand_v1_profil_gem(null, '   ', 6, 0.5, null, null)"), { code: 'P0001' })
    await assert.rejects(f.fn("select public.kost_husstand_v1_kryds('2026-12-15', 'x', true)"), { code: '23514' })
    await assert.rejects(f.fn("select public.kost_husstand_v1_vaelg_maaltid(current_date + 61, 'hh-bolognese')"), { code: 'P0001' })
    await assert.rejects(f.fn("select public.kost_husstand_v1_vaelg_maaltid(current_date, 'Ikke Et Id')"), { code: '23514' })
    await assert.rejects(f.fn("select public.kost_husstand_v1_vaelg_maaltid(current_date, 'hh-bolognese', 'brunch')"), { code: '23514' })
    await assert.rejects(f.fn('select public.kost_husstand_v1_saet_budget(-1)'), { code: '23514' })
    // X's eget fællesskab kan ikke rette A's barn.
    await f.as(uX)
    await f.rows('select * from public.kost_husstand_v1_inviter(null)')
    await assert.rejects(f.fn("select public.kost_husstand_v1_profil_gem($1, 'Stjålet', 6, 0.5, null, null)", [barn]), { code: 'P0002' })
    assert.equal(await f.fn('select public.kost_husstand_v1_profil_slet($1)', [barn]), false)
    await f.as(uA)
    assert.equal(await f.count('kost_husstand_profil_v1'), 1)
    // B forlader: ser intet, kan intet. A ser stadig barnet.
    await f.as(uB)
    assert.equal(await f.count('kost_husstand_profil_v1'), 1)
    await f.fn('select public.kost_husstand_v1_forlad()')
    for (const tabel of NYE) assert.equal(await f.count(tabel), 0)
    await assert.rejects(f.fn("select public.kost_husstand_v1_vaelg_maaltid(current_date, 'hh-bolognese')"), { code: '42501' })
    await f.as(uA)
    assert.equal(await f.count('kost_husstand_profil_v1'), 1)
    assert.equal(await f.fn('select public.kost_husstand_v1_profil_slet($1)', [barn]), true)
    assert.equal(await f.count('kost_husstand_profil_v1'), 0)
  }))
})
