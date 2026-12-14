// Ordre 4191: migrationen 20261214120000_kost_praeferencer_4191.sql i PGlite oven på kostplanens udkast og husstanden
// (4099 og 4150). Atleten og atletens coach læser og skriver kostønskerne; fremmed atlet, fremmed coach og anon ser intet.
// Coachens husstandsoverblik giver kun egne klienter, kun summer om de andre. Kun syntetiske prøvebrugere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lt } from '../lastTimeout.mjs'

const sql = navn => readFileSync(new URL(navn, import.meta.url), 'utf8')
const kostplan = sql('../../../../supabase/sql/udkast/20261104211000_kostplan_v1_DRAFT.sql')
const husstand = sql('../../../../supabase/migrations/20261213130000_kost_husstand.sql')
const familie = sql('../../../../supabase/migrations/20261213170000_kost_husstand_familie.sql')
const praef = sql('../../../../supabase/migrations/20261214120000_kost_praeferencer_4191.sql')
const id = n => `41910000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [uA, uB, uX, coachA, coachX, aA, aB, aX] = Array.from({ length: 8 }, (_, i) => id(i + 1))
const mail = { [uA]: 'a@proeve.test', [uB]: 'b@proeve.test', [uX]: 'x@proeve.test' }

async function fixture(run) {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  const query = (s, args = []) => db.query(s, args)
  const as = async uid => {
    await db.exec('reset role')
    await query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ''])
    await query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(uid ? { sub: uid, email: mail[uid] ?? 'coach@proeve.test' } : {})])
    await db.exec('set role authenticated')
  }
  const rows = async (s, args) => (await query(s, args)).rows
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
    await query('insert into public.athletes values ($1,$2,$3,$4,2400,150),($5,$6,$7,$8,1900,115),($9,$10,$11,$12,2200,140)',
      [aA, uA, coachA, 'Forælder A', aB, uB, coachA, 'Forælder B', aX, uX, coachX, 'Fremmed X'])
    await db.exec(kostplan); await db.exec(husstand); await db.exec(familie); await db.exec(praef)
    await run({ db, query, as, rows })
  } finally { await db.close() }
}

test('PGlite 4191: kostønsker for atlet og coach, husstandsoverblik kun for egen coach', { timeout: lt(120000) }, async t => {
  await t.test('atleten skriver og læser sin egen række; coachen læser og retter den; fremmede ser intet', () => fixture(async f => {
    await f.as(uA)
    await f.query("insert into public.kost_praeferencer_v1 (athlete_id, kan_lide, allergier, budget_uge, tid_pr_dag, maaltider) values ($1, $2, $3, 900, 45, 5)", [aA, ['kylling'], ['fisk']])
    let r = await f.rows('select athlete_id, kan_lide, allergier, budget_uge, maaltider, opdateret_af from public.kost_praeferencer_v1')
    assert.deepEqual(r, [{ athlete_id: aA, kan_lide: ['kylling'], allergier: ['fisk'], budget_uge: 900, maaltider: 5, opdateret_af: uA }])
    // A kan ikke skrive for B.
    await assert.rejects(f.query('insert into public.kost_praeferencer_v1 (athlete_id, allergier) values ($1, $2)', [aB, []]), { code: '42501' })
    // Coachen læser og retter (fra en samtale), og stemplet viser coachen.
    await f.as(coachA)
    assert.equal(Number((await f.rows('select count(*) n from public.kost_praeferencer_v1'))[0].n), 1)
    await f.query('update public.kost_praeferencer_v1 set tid_pr_dag = 30, ikke_lide = $2 where athlete_id = $1', [aA, ['svampe']])
    await f.query('insert into public.kost_praeferencer_v1 (athlete_id, allergier, maaltider) values ($1, $2, 4)', [aB, ['noedder']])
    r = await f.rows('select athlete_id, tid_pr_dag, ikke_lide, opdateret_af from public.kost_praeferencer_v1 order by athlete_id')
    assert.deepEqual(r, [{ athlete_id: aA, tid_pr_dag: 30, ikke_lide: ['svampe'], opdateret_af: coachA }, { athlete_id: aB, tid_pr_dag: null, ikke_lide: [], opdateret_af: coachA }])
    // B ser kun sin egen. Fremmed atlet og fremmed coach ser intet og kan intet.
    await f.as(uB)
    assert.deepEqual((await f.rows('select athlete_id from public.kost_praeferencer_v1')).map(x => x.athlete_id), [aB])
    for (const uid of [uX, coachX]) {
      await f.as(uid)
      assert.equal(Number((await f.rows('select count(*) n from public.kost_praeferencer_v1'))[0].n), 0)
      await assert.rejects(f.query('insert into public.kost_praeferencer_v1 (athlete_id, allergier) values ($1, $2)', [aA, []]), { code: '42501' })
    }
    await f.as(uA)
    await f.query('update public.kost_praeferencer_v1 set budget_uge = 50 where athlete_id = $1', [aA]).then(() => assert.fail('budget 50 skulle afvises'), e => assert.equal(e.code, '23514'))
    await assert.rejects(f.query('update public.kost_praeferencer_v1 set maaltider = 6 where athlete_id = $1', [aA]), { code: '23514' })
    await assert.rejects(f.query('update public.kost_praeferencer_v1 set allergier = $2 where athlete_id = $1', [aA, ['peanuts']]), { code: '23514' })
    await assert.rejects(f.query('delete from public.kost_praeferencer_v1'), { code: '42501' })
    await f.db.exec('reset role'); await f.db.exec('set role anon')
    await assert.rejects(f.query('select * from public.kost_praeferencer_v1'), { code: '42501' })
  }))

  await t.test('coachens husstandsoverblik: egne klienter i samme husstand, antal børn og budget, intet om andres', () => fixture(async f => {
    await f.as(coachA)
    assert.deepEqual(await f.rows('select * from public.kost_husstand_v1_coach_oversigt()'), [])
    await f.as(uA)
    const inv = (await f.rows('select * from public.kost_husstand_v1_inviter(null)'))[0]
    await f.as(uB)
    await f.query('select public.kost_husstand_v1_accepter($1)', [inv.kode])
    await f.query("select public.kost_husstand_v1_profil_gem(null, 'Lille', 6, 0.5, null, null)")
    await f.query("select public.kost_husstand_v1_profil_gem(null, 'Store', 11, 0.75, null, null)")
    await f.query('select public.kost_husstand_v1_saet_budget(1500)')
    await f.as(coachA)
    const r = await f.rows('select athlete_id, navn, antal_medlemmer, antal_boern, budget_kr from public.kost_husstand_v1_coach_oversigt() order by navn')
    assert.deepEqual(r, [{ athlete_id: aA, navn: 'Forælder A', antal_medlemmer: 2, antal_boern: 2, budget_kr: 1500 }, { athlete_id: aB, navn: 'Forælder B', antal_medlemmer: 2, antal_boern: 2, budget_kr: 1500 }])
    assert.equal(Number((await f.rows('select count(distinct husstand_id) n from public.kost_husstand_v1_coach_oversigt()'))[0].n), 1)
    // Coachen læser stadig ikke husstandens tabeller direkte, og den fremmede coach ser intet.
    assert.equal(Number((await f.rows('select count(*) n from public.kost_husstand_profil_v1'))[0].n), 0)
    await f.as(coachX)
    assert.deepEqual(await f.rows('select * from public.kost_husstand_v1_coach_oversigt()'), [])
    await f.db.exec('reset role'); await f.db.exec('set role anon')
    await assert.rejects(f.query('select * from public.kost_husstand_v1_coach_oversigt()'), { code: '42501' })
  }))
})
