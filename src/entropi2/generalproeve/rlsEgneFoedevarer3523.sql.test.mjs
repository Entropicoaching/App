// Ordre 3523: RLS-krav for custom_foods og meal_templates i PGlite. Tabellerne og deres politikker er IKKE versioneret
// i repoet (kun brugt af appen), så skemaet her er KRAVET ud fra appens kode (kostHandlinger.js:187, contracts.mjs:41),
// ikke et udtræk af produktion. Prøven viser, hvad live-politikkerne skal opfylde. Kun syntetiske data, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, PEOPLE, ATHLETES } from '../../../scripts/generalproeve/proeveDb.mjs'

const { coach, athlete, otherCoach, otherAthlete } = PEOPLE
const mine = ATHLETES.mine
const other = ATHLETES.other
const f = n => `3523a000-0000-4000-8000-${String(n).padStart(12, '0')}`
const owns = `athlete_id in (select id from public.athletes a where a.user_id = (select auth.uid()))`
const coaches = `athlete_id in (select id from public.athletes a where a.coach_id = (select auth.uid()))`

const KRAV = (foodsSelect = `${owns} or is_shared or ${coaches}`) => `
create table public.custom_foods (id uuid primary key, athlete_id uuid not null references public.athletes(id),
  name text not null, kcal numeric, unit_label text, unit_grams numeric, is_shared boolean not null default false);
create table public.meal_templates (id uuid primary key, athlete_id uuid not null references public.athletes(id),
  name text not null, items jsonb not null default '[]', created_at timestamptz default now());
alter table public.custom_foods enable row level security;
alter table public.meal_templates enable row level security;
create policy cf_select on public.custom_foods for select to authenticated using (${foodsSelect});
create policy cf_write on public.custom_foods for insert with check (${owns});
create policy cf_update on public.custom_foods for update using (${owns}) with check (${owns});
create policy cf_delete on public.custom_foods for delete using (${owns});
create policy mt_all on public.meal_templates to authenticated using (${owns} or ${coaches}) with check (${owns} or ${coaches});
grant select, insert, update, delete on public.custom_foods, public.meal_templates to authenticated;
`

async function withDb(foodsSelect, run) {
  const { db } = await createRehearsalDb({ withExtra: false })
  try {
    await db.exec(KRAV(foodsSelect))
    const query = (sql, args = []) => db.query(sql, args)
    const as = async (person, role = 'authenticated') => {
      await db.exec('reset role')
      await query("select set_config('request.jwt.claim.sub', $1, false)", [person?.id || ''])
      await query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(person ? { sub: person.id, email: person.email, role } : { role })])
      await db.exec(`set role ${role}`)
    }
    await db.exec('reset role')
    // A (mine) har en privat og en delt fødevare, B (other) har en privat og en delt; skabeloner ligger hos begge.
    const food = (id, aid, name, shared) => query('insert into public.custom_foods(id,athlete_id,name,is_shared) values ($1,$2,$3,$4)', [id, aid, name, shared])
    await food(f(1), mine, 'A privat', false); await food(f(2), mine, 'A delt', true)
    await food(f(3), other, 'B privat', false); await food(f(4), other, 'B delt', true)
    await query("insert into public.meal_templates(id,athlete_id,name) values ($1,$2,'A skabelon'), ($3,$4,'B skabelon')", [f(11), mine, f(12), other])
    await run({ query, as })
  } finally { await db.close() }
}
const names = async (query, table) => (await query(`select name from public.${table} order by name`)).rows.map(r => r.name)

test('RLS 3523: atleten laeser egne og delte fødevarer, aldrig en andens private; skabeloner kun egne', { timeout: 120000 }, () => withDb(undefined, async ({ query, as }) => {
  await as(athlete)
  assert.deepEqual(await names(query, 'custom_foods'), ['A delt', 'A privat', 'B delt'], 'egne + delte, ikke B privat')
  assert.deepEqual(await names(query, 'meal_templates'), ['A skabelon'], 'kun egne skabeloner')
  await as(otherAthlete)
  assert.deepEqual(await names(query, 'custom_foods'), ['A delt', 'B delt', 'B privat'], 'B ser ikke A privat')
  assert.deepEqual(await names(query, 'meal_templates'), ['B skabelon'])
}))

test('RLS 3523: atleten kan ikke skrive, aendre eller slette en andens raekker', { timeout: 120000 }, () => withDb(undefined, async ({ query, as }) => {
  await as(athlete)
  await assert.rejects(query("insert into public.custom_foods(id,athlete_id,name) values ($1,$2,'indsmuglet')", [f(21), other]), /row-level security/)
  await assert.rejects(query("insert into public.meal_templates(id,athlete_id,name) values ($1,$2,'indsmuglet')", [f(22), other]), /row-level security/)
  assert.equal((await query("update public.custom_foods set name = 'kapret' where id in ($1,$2)", [f(3), f(4)])).affectedRows, 0, 'ikke B privat eller B delt')
  assert.equal((await query('delete from public.custom_foods where id in ($1,$2)', [f(3), f(4)])).affectedRows, 0)
  assert.equal((await query("update public.meal_templates set name = 'kapret' where id = $1", [f(12)])).affectedRows, 0)
  assert.equal((await query('delete from public.meal_templates where id = $1', [f(12)])).affectedRows, 0)
  // kan ikke goere egen raekke til en andens
  await assert.rejects(query('update public.custom_foods set athlete_id = $2 where id = $1', [f(1), other]), /row-level security/)
  // egne raekker kan aendres
  assert.equal((await query("update public.custom_foods set name = 'A privat 2' where id = $1", [f(1)])).affectedRows, 1)
  assert.equal((await query('delete from public.meal_templates where id = $1', [f(11)])).affectedRows, 1)
  await as(coach)
  assert.deepEqual(await names(query, 'custom_foods'), ['A delt', 'A privat 2', 'B delt'], 'B og A er uaendrede af afviste forsoeg')
}))

test('RLS 3523: coach ser kun egne atleters skabeloner; anden coach og anon ser ingen private', { timeout: 120000 }, () => withDb(undefined, async ({ query, as }) => {
  await as(coach)
  assert.deepEqual(await names(query, 'meal_templates'), ['A skabelon'])
  await as(otherCoach)
  assert.deepEqual(await names(query, 'meal_templates'), ['B skabelon'])
  assert.deepEqual(await names(query, 'custom_foods'), ['A delt', 'B delt', 'B privat'])
  await as(null, 'anon')
  for (const table of ['custom_foods', 'meal_templates']) {
    const rows = await query(`select * from public.${table}`).then(r => r.rows, () => [])
    assert.deepEqual(rows, [], `anon ser intet i ${table}`)
  }
}))

test('RLS 3523: proeven er foelsom, en for aaben select-politik lader B laese A privat', { timeout: 120000 }, () => withDb('true', async ({ query, as }) => {
  await as(otherAthlete)
  assert.ok((await names(query, 'custom_foods')).includes('A privat'), 'en aaben politik laekker, og proeven ville fejle')
}))
