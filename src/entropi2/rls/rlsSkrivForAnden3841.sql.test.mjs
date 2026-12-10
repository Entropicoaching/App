// Ordre 3841: RLS-bevis for udkastet supabase/sql/udkast/20261210210000_rls_3841_DRAFT.sql (og ROLLBACK).
// Scene: generalprøvens skema (prod 8. nov. plus kostplanen) i PGlite, og en LIVE-fixtur, der genskaber det, som
// plan/3647/RLS-LIVE-20261210.md fandt 10. dec.: insert-politikker med kun auth.role() = 'authenticated',
// select-politikker der lader enhver coach se alt, fulde tabelrettigheder (inkl. truncate) og handle_new_user, der
// sluger fejl. Ordlyden er rekonstrueret efter fundene (ikke kopieret fra prod); udkastet gemmer selv den ægte tekst.
// Appens kald går gennem generalprøvens PostgREST med rigtige roller. Kun syntetiske personer, intet mod prod.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb, read } from '../../../scripts/generalproeve/proeveDb.mjs'
import { listenPgRest } from '../../../e2e/pglite-postgrest.mjs'

const UP = 'supabase/sql/udkast/20261210210000_rls_3841_DRAFT.sql'
const DOWN = 'supabase/sql/udkast/20261210210000_rls_3841_DRAFT_ROLLBACK.sql'
const TABELLER = ['athletes', 'custom_foods', 'meal_logs', 'meal_templates', 'messages', 'readiness_logs', 'weight_logs', 'profiles']
const TRE = ['readiness_logs', 'custom_foods', 'meal_templates']

const egen = t => `(${t}.athlete_id in (select id from public.athletes where user_id = auth.uid()
    or email = (auth.jwt() ->> 'email')) or ${t}.athlete_id in (select id from public.athletes where coach_id = auth.uid()))`
const enhverCoach = `exists (select 1 from public.profiles where id = auth.uid() and role = 'coach')`
const LIVE = `
create function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')) $$;
create function public.my_athlete_id() returns uuid language sql stable security definer as
  $$ select id from public.athletes where user_id = auth.uid() limit 1 $$;
alter table public.readiness_logs add column sleep_hours numeric, add column motivation integer, add column stress integer,
  add column sore_zones text[], add column readiness_score integer, add column hunger integer;
alter table public.readiness_logs add constraint readiness_logs_en_pr_dag unique (athlete_id, logged_date);
create table public.custom_foods (id uuid primary key default gen_random_uuid(),
  athlete_id uuid references public.athletes(id) on delete cascade, name text not null, kcal100 numeric, protein100 numeric,
  carb100 numeric, fat100 numeric, unit_label text, unit_grams numeric, is_shared boolean not null default false,
  created_at timestamptz default now());
create table public.meal_templates (id uuid primary key default gen_random_uuid(),
  athlete_id uuid references public.athletes(id) on delete cascade, name text not null, items jsonb not null default '[]',
  created_at timestamptz default now());
alter table public.custom_foods enable row level security;
alter table public.meal_templates enable row level security;
create policy readiness_select on public.readiness_logs for select using (${egen('readiness_logs')} or ${enhverCoach});
create policy readiness_insert on public.readiness_logs for insert with check (auth.role() = 'authenticated');
create policy readiness_update on public.readiness_logs for update using ${egen('readiness_logs')} with check ${egen('readiness_logs')};
create policy readiness_delete on public.readiness_logs for delete using ${egen('readiness_logs')};
create policy custom_foods_select on public.custom_foods for select using (is_shared = true or ${egen('custom_foods')} or ${enhverCoach});
create policy custom_foods_insert on public.custom_foods for insert with check (auth.role() = 'authenticated');
create policy custom_foods_update on public.custom_foods for update using ${egen('custom_foods')} with check ${egen('custom_foods')};
create policy custom_foods_delete on public.custom_foods for delete using ${egen('custom_foods')};
create policy meal_templates_select on public.meal_templates for select using (${egen('meal_templates')} or ${enhverCoach});
create policy meal_templates_insert on public.meal_templates for insert with check (auth.role() = 'authenticated');
create policy meal_templates_delete on public.meal_templates for delete using ${egen('meal_templates')};
grant select, insert, update, delete, truncate, references, trigger on public.weight_logs, public.messages, public.readiness_logs,
  public.custom_foods, public.meal_templates, public.meal_logs to anon, authenticated;
grant truncate, references, trigger on public.athletes to anon, authenticated;
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, email) values (new.id, 'athlete', new.email);
  return new;
exception when others then
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
-- Kun til prøven: en profil med denne e-mail fejler, så handle_new_user skal sluge en fejl.
alter table public.profiles add constraint proeve_fejlende_profil check (email is distinct from 'fejl@proeve.test');
`
const { coach, athlete, otherCoach, otherAthlete } = PEOPLE
const dag = '2026-12-10'

async function scene({ migrer = false } = {}) {
  const r = await createRehearsalDb()
  await r.db.exec(LIVE)
  for (const aid of [ATHLETES.mine, ATHLETES.other]) {
    await r.db.query('insert into public.readiness_logs (athlete_id, logged_date, energy) values ($1, $2, 3)', [aid, '2026-12-01'])
    await r.db.query(`insert into public.custom_foods (athlete_id, name, kcal100) values ($1, 'privat', 100)`, [aid])
    await r.db.query(`insert into public.meal_templates (athlete_id, name) values ($1, 'skabelon')`, [aid])
  }
  await r.db.query(`insert into public.custom_foods (athlete_id, name, kcal100, is_shared) values ($1, 'delt', 50, true)`, [ATHLETES.other])
  if (migrer) await r.db.exec(read(UP))
  const server = await listenPgRest(r.rest, 0)
  const tokens = new Map()
  const klient = person => {
    const rest = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
      headers: { apikey: 'anon-proeve', Authorization: `Bearer ${tokens.get(person.id) ?? `tok-${person.id}`}` } })
    return { from: table => rest.from(table) }
  }
  const nyBruger = (id, email) => { r.claims.set(`tok-${id}`, { sub: id, email, role: 'authenticated', aud: 'authenticated' }) }
  const rows = async (sql, args) => (await r.db.query(sql, args)).rows
  return { ...r, klient, nyBruger, rows, close: async () => { await server.close(); await r.db.close() } }
}

const ids = async (k, t) => ((await k.from(t).select('athlete_id')).data ?? []).map(x => x.athlete_id).sort()
const sorter = a => [...a].sort()

test('før (som live 10. dec.): atlet A kan skrive på B, og enhver coach ser alle atleter', async () => {
  const s = await scene()
  try {
    const a = s.klient(athlete)
    assert.equal((await a.from('readiness_logs').insert({ athlete_id: ATHLETES.other, logged_date: dag, energy: 1 })).error, null, 'hullet findes')
    assert.equal((await a.from('custom_foods').insert({ athlete_id: ATHLETES.other, name: 'falsk' })).error, null)
    assert.equal((await a.from('meal_templates').insert({ athlete_id: ATHLETES.other, name: 'falsk' })).error, null)
    for (const t of TRE) assert.ok((await ids(s.klient(otherCoach), t)).includes(ATHLETES.mine), `coach 2 ser coach 1's atlet i ${t}`)
    assert.ok((await s.rows(`select has_table_privilege('anon', 'public.readiness_logs', 'TRUNCATE') as t`))[0].t)
  } finally { await s.close() }
})

test('efter: atlet A kan ikke skrive dagsform, fødevarer eller skabeloner på B (42501); intet nyt i tabellerne', async () => {
  const s = await scene({ migrer: true })
  try {
    const før = Number((await s.rows('select (select count(*) from public.readiness_logs) + (select count(*) from public.custom_foods) + (select count(*) from public.meal_templates) as n'))[0].n)
    for (const [t, row] of [['readiness_logs', { athlete_id: ATHLETES.other, logged_date: dag, energy: 1 }],
      ['custom_foods', { athlete_id: ATHLETES.other, name: 'falsk' }], ['meal_templates', { athlete_id: ATHLETES.other, name: 'falsk' }]]) {
      const res = await s.klient(athlete).from(t).insert(row)
      assert.equal(res.error?.code, '42501', `${t}: atlet A for B`)
      const coach2 = await s.klient(otherCoach).from(t).insert({ ...row, athlete_id: ATHLETES.mine })
      assert.equal(coach2.error?.code, '42501', `${t}: coach 2 for coach 1's atlet`)
      const udenAtlet = await s.klient(athlete).from(t).insert({ ...row, athlete_id: null })
      assert.ok(udenAtlet.error, `${t}: uden athlete_id afvises`)
    }
    const efter = Number((await s.rows('select (select count(*) from public.readiness_logs) + (select count(*) from public.custom_foods) + (select count(*) from public.meal_templates) as n'))[0].n)
    assert.equal(efter, før)
  } finally { await s.close() }
})

test('efter: coachen ser kun egne atleter; atleten kun sig selv; delte fødevarer ses af alle', async () => {
  const s = await scene({ migrer: true })
  try {
    for (const t of TRE) {
      // custom_foods: B's delte fødevare ses af alle loggede ind (is_shared bevaret); B's private ses ikke.
      const plusDelt = t === 'custom_foods' ? sorter([ATHLETES.mine, ATHLETES.other]) : [ATHLETES.mine]
      assert.deepEqual(await ids(s.klient(coach), t), plusDelt, `coach 1 i ${t}`)
      assert.deepEqual(await ids(s.klient(athlete), t), plusDelt, `atlet A i ${t}`)
      assert.deepEqual(sorter(await ids(s.klient(otherAthlete), t)), sorter(t === 'custom_foods' ? [ATHLETES.other, ATHLETES.other] : [ATHLETES.other]))
    }
    assert.deepEqual(await ids(s.klient(otherCoach), 'readiness_logs'), [ATHLETES.other], 'coach 2 kun egne')
    const delt = (await s.klient(athlete).from('custom_foods').select('*').order('name')).data
    assert.deepEqual(delt.map(f => f.name), ['delt', 'privat'], 'atlet A ser den delte fødevare fra B og sin egen')
    const coachFoods = (await s.klient(coach).from('custom_foods').select('name, athlete_id')).data
    assert.deepEqual(coachFoods.map(f => f.name).sort(), ['delt', 'privat'], 'coach 1 ser delt plus sin atlets egen, ikke B\'s private')
    for (const t of TRE) assert.deepEqual((await s.klient({ id: 'ukendt' }).from(t).select('*')).data ?? [], [], `anon ser intet i ${t}`)
  } finally { await s.close() }
})

test('efter: appens kald virker som i dag (atlet, coach i atletvisning, coachens læsninger, eksport)', async () => {
  const s = await scene({ migrer: true })
  try {
    const a = s.klient(athlete)
    // athlete/laesninger.js: dagens dagsform (insert, så update på id, fallback update på athlete_id+dato, fortryd).
    const fuld = { athlete_id: ATHLETES.mine, logged_date: dag, sleep_hours: 7.5, energy: 4, motivation: 3, stress: 2,
      soreness_level: 1, sore_zones: ['knae'], readiness_score: 72, hunger: 3 }
    assert.equal((await a.from('readiness_logs').insert(fuld)).error, null)
    const idag = (await a.from('readiness_logs').select('id').eq('athlete_id', ATHLETES.mine).eq('logged_date', dag)).data
    assert.equal(idag.length, 1)
    assert.equal((await a.from('readiness_logs').update({ energy: 5 }).eq('id', idag[0].id)).error, null)
    const dublet = await a.from('readiness_logs').insert(fuld)
    assert.equal(dublet.error?.code, '23505', 'dubletten giver stadig 23505, så appens fallback kører')
    assert.equal((await a.from('readiness_logs').update({ energy: 2 }).eq('athlete_id', ATHLETES.mine).eq('logged_date', dag)).error, null)
    assert.equal((await a.from('readiness_logs').select('logged_date, readiness_score, sleep_hours, sore_zones, energy')
      .eq('athlete_id', ATHLETES.mine).lt('logged_date', dag).order('logged_date', { ascending: false }).limit(1)).data.length, 1)
    const fortryd = await a.from('readiness_logs').delete({ count: 'exact' }).eq('athlete_id', ATHLETES.mine).eq('logged_date', dag)
    assert.equal(fortryd.error, null)
    assert.equal((await s.rows('select count(*)::int n from public.readiness_logs where logged_date = $1', [dag]))[0].n, 0)
    // athlete/kostHandlinger.js: egen fødevare med .select().maybeSingle(), liste, skabelon gem, læs og slet.
    const mad = await a.from('custom_foods').insert({ athlete_id: ATHLETES.mine, name: 'havregryn', kcal100: 370, protein100: 13,
      carb100: 60, fat100: 7, unit_label: 'dl', unit_grams: 40, is_shared: true }).select().maybeSingle()
    assert.equal(mad.error, null)
    assert.equal(mad.data.name, 'havregryn')
    assert.ok((await a.from('custom_foods').select('*').order('name')).data.some(f => f.name === 'havregryn'))
    const sk = await a.from('meal_templates').insert({ athlete_id: ATHLETES.mine, name: 'morgen', items: [{ name: 'havregryn', g: 80 }] })
    assert.equal(sk.error, null)
    const mine = (await a.from('meal_templates').select('*').eq('athlete_id', ATHLETES.mine).order('created_at', { ascending: false })).data
    assert.equal(mine.length, 2)
    const morgen = mine.find(m => m.name === 'morgen')
    assert.equal((await a.from('meal_templates').delete().eq('id', morgen.id)).error, null)
    assert.equal((await s.rows(`select count(*)::int n from public.meal_templates where name = 'morgen'`))[0].n, 0)
    // Coachens atletvisning (coachAthleteId): coachen skriver på egen atlet og på sin egen atletrække.
    const c = s.klient(coach)
    for (const aid of [ATHLETES.mine, ATHLETES.coachSelf]) {
      assert.equal((await c.from('readiness_logs').insert({ athlete_id: aid, logged_date: '2026-12-11', energy: 3 })).error, null)
      assert.equal((await c.from('custom_foods').insert({ athlete_id: aid, name: 'coach-mad' }).select().maybeSingle()).error, null)
      assert.equal((await c.from('meal_templates').insert({ athlete_id: aid, name: 'coach-skabelon', items: [] })).error, null)
    }
    // Coachens læsninger: pr. atlet, hele holdet (coachAttentionRead) og eksportløkken.
    assert.equal((await c.from('readiness_logs').select('*').eq('athlete_id', ATHLETES.mine).limit(90)).data.length, 2)
    assert.deepEqual(sorter(new Set((await c.from('readiness_logs').select('athlete_id, logged_date, readiness_score, soreness_level')).data.map(r => r.athlete_id))),
      sorter([ATHLETES.mine, ATHLETES.coachSelf]))
    for (const t of TRE) assert.ok((await c.from(t).select('*')).data.every(r => r.athlete_id !== ATHLETES.other || r.is_shared === true), `eksport ${t}`)
    // Andre tabeller, appen bruger, er urørte: atletens måltidslog.
    assert.equal((await a.from('meal_logs').insert({ athlete_id: ATHLETES.mine, meal: 'frokost', kcal: 600 })).error, null)
    assert.equal((await a.from('meal_logs').select('meal')).data.length, 1)
  } finally { await s.close() }
})

test('efter: truncate, references og trigger er væk; anon har intet på profiles; authenticated beholder det, appen bruger', async () => {
  const s = await scene({ migrer: true })
  try {
    for (const t of TABELLER) for (const rolle of ['anon', 'authenticated']) for (const ret of ['TRUNCATE', 'REFERENCES', 'TRIGGER']) {
      assert.equal((await s.rows('select has_table_privilege($1, $2, $3) as ok', [rolle, `public.${t}`, ret]))[0].ok, false, `${rolle} ${ret} ${t}`)
    }
    for (const ret of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
      assert.equal((await s.rows(`select has_table_privilege('anon', 'public.profiles', $1) as ok`, [ret]))[0].ok, false, `anon ${ret} profiles`)
    }
    assert.ok((await s.rows(`select has_table_privilege('authenticated', 'public.profiles', 'SELECT') as ok`))[0].ok)
    assert.ok((await s.rows(`select has_column_privilege('authenticated', 'public.profiles', 'last_seen', 'UPDATE') as ok`))[0].ok)
    const prof = await s.klient(athlete).from('profiles').select('id, role')
    assert.deepEqual(prof.data, [{ id: athlete.id, role: 'athlete' }])
    assert.equal((await s.klient(athlete).from('profiles').update({ last_seen: '2026-12-10T12:00:00Z' }).eq('id', athlete.id)).error, null)
    assert.equal((await s.rows('select count(*)::int n from rls3841_backup.policies'))[0].n, 6)
    assert.equal((await s.rows(`select has_schema_privilege('authenticated', 'rls3841_backup', 'USAGE') as ok`))[0].ok, false)
  } finally { await s.close() }
})

test('handle_new_user: før kan en bruger uden profil gøre sig til coach; efter stopper oprettelsen, og normal oprettelse virker', async () => {
  const før = await scene()
  try {
    const id = 'a3841000-0000-4000-8000-000000000001'
    await før.db.query(`insert into auth.users (id, email) values ($1, 'fejl@proeve.test')`, [id])
    assert.equal((await før.rows('select count(*)::int n from public.profiles where id = $1', [id]))[0].n, 0, 'fejlen blev slugt')
    før.nyBruger(id, 'fejl@proeve.test')
    const coachSelv = await før.klient({ id }).from('profiles').insert({ id, role: 'coach' })
    assert.equal(coachSelv.error, null, 'hullet: brugeren indsætter selv role=coach')
  } finally { await før.close() }
  const s = await scene({ migrer: true })
  try {
    const id = 'a3841000-0000-4000-8000-000000000002'
    await assert.rejects(s.db.query(`insert into auth.users (id, email) values ($1, 'fejl@proeve.test')`, [id]), /Profilen blev ikke oprettet/)
    assert.equal((await s.rows('select count(*)::int n from auth.users where id = $1', [id]))[0].n, 0)
    const ok = 'a3841000-0000-4000-8000-000000000003'
    await s.db.query(`insert into auth.users (id, email) values ($1, 'ny-atlet@proeve.test')`, [ok])
    assert.deepEqual(await s.rows('select role from public.profiles where id = $1', [ok]), [{ role: 'athlete' }])
    s.nyBruger(ok, 'ny-atlet@proeve.test')
    assert.ok((await s.klient({ id: ok }).from('profiles').insert({ id: ok, role: 'coach' })).error, 'kan ikke lave en profil mere')
  } finally { await s.close() }
})

const SNAPSHOT = `
select 'pol' k, tablename || '.' || policyname || '|' || permissive || '|' || roles::text || '|' || cmd || '|' ||
  coalesce(qual, '-') || '|' || coalesce(with_check, '-') v from pg_policies where schemaname = 'public'
union all
select 'acl', c.relname || '|' || a.grantee::regrole::text || '|' || a.privilege_type || '|' || a.is_grantable
  from pg_class c cross join lateral aclexplode(c.relacl) a where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
union all
select 'kol', c.relname || '.' || att.attname || '|' || att.attacl::text from pg_attribute att join pg_class c on c.oid = att.attrelid
  where c.relnamespace = 'public'::regnamespace and att.attacl is not null
union all
select 'trg', tgrelid::regclass::text || '|' || tgname from pg_trigger where not tgisinternal
union all
select 'fn', p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace
union all
select 'ns', nspname from pg_namespace
order by 1, 2`

test('rollback: alt er ordret som før (politikker, rettigheder, triggere, funktioner), og hullet er tilbage', async () => {
  const s = await scene()
  try {
    const før = await s.rows(SNAPSHOT)
    await s.rest.exec(read(UP))
    assert.notDeepEqual(await s.rows(SNAPSHOT), før)
    await assert.rejects(s.db.exec(read(UP)), /rls3841_backup findes allerede/, 'udkastet kan ikke køres to gange')
    await s.db.exec('rollback').catch(() => {})
    await s.rest.exec(read(DOWN))
    assert.deepEqual(await s.rows(SNAPSHOT), før)
    assert.equal((await s.klient(athlete).from('readiness_logs').insert({ athlete_id: ATHLETES.other, logged_date: dag, energy: 1 })).error, null)
    await assert.rejects(s.db.exec(read(DOWN)), /rls3841_backup mangler/, 'rollback uden udkast stopper')
    await s.db.exec('rollback').catch(() => {})
    await s.rest.exec(read(UP))
    assert.equal((await s.klient(athlete).from('readiness_logs').insert({ athlete_id: ATHLETES.other, logged_date: '2026-12-12', energy: 1 })).error?.code, '42501', 'udkastet kan køres igen efter rollback')
  } finally { await s.close() }
})

test('forhåndstjek: udkastet stopper uden ændring, hvis en bruger mangler profil eller en politik ikke findes', async () => {
  const s = await scene()
  try {
    await s.db.query(`insert into auth.users (id, email) values ('a3841000-0000-4000-8000-000000000009', 'fejl@proeve.test')`)
    const før = await s.rows(SNAPSHOT)
    await assert.rejects(s.db.exec(read(UP)), /brugere uden profil/)
    await s.db.exec('rollback').catch(() => {})
    assert.deepEqual(await s.rows(SNAPSHOT), før)
    await s.db.query(`delete from auth.users where id = 'a3841000-0000-4000-8000-000000000009'`)
    await s.db.exec('drop policy meal_templates_select on public.meal_templates')
    await assert.rejects(s.db.exec(read(UP)), /meal_templates_select/)
    await s.db.exec('rollback').catch(() => {})
    assert.equal((await s.rows(`select to_regnamespace('rls3841_backup') is null as ok`))[0].ok, true)
  } finally { await s.close() }
})
