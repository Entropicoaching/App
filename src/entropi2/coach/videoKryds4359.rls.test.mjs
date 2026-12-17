// Ordre 4359: coachens × på en video gemmes i video_analyses.coach_dismissed_at. Beviset kører migrationen
// supabase/migrations/20261217120000_video_coach_kryds_4359.sql i PGlite oven på coachens rigtige
// opdateringspolitik (entropi_vc3_coach_update fra 20260815123142). Kun coachen for atleten kan sætte feltet;
// anden coach, atleten og anon kan ikke. Kun syntetiske personer fra proeveDb.mjs; ingen nøgler, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../../../scripts/generalproeve/proeveDb.mjs'

const FIX = 'supabase/migrations/20261217120000_video_coach_kryds_4359.sql'
const ROLLBACK = 'supabase/sql/udkast/20261217120000_video_coach_kryds_4359_ROLLBACK.sql'
const coachUpdate = read('supabase/migrations/20260815123142_videocoach_athlete_draft_idempotency.sql')
  .match(/create policy entropi_vc3_coach_update[\s\S]*?\n\);/)[0]

const schema = `
create table public.video_analyses (
  id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id), status text,
  source_mode text, lift text, athlete_seen_at timestamptz, created_at timestamptz default now());
alter table public.video_analyses enable row level security;
revoke all on public.video_analyses from anon, authenticated;
grant select, insert, update on public.video_analyses to authenticated;
create policy coach_select_own_athletes on public.video_analyses for select to authenticated
using (exists (select 1 from public.athletes a where a.id = video_analyses.athlete_id and a.coach_id = (select auth.uid())));
${coachUpdate}
create policy athlete_select_own on public.video_analyses for select to authenticated
using (exists (select 1 from public.athletes a where a.id = video_analyses.athlete_id and a.user_id = (select auth.uid())));
create policy entropi_vc3_athlete_mark_seen on public.video_analyses for update to authenticated
using (exists (select 1 from public.athletes a where a.id = video_analyses.athlete_id and a.user_id = (select auth.uid())))
with check (exists (select 1 from public.athletes a where a.id = video_analyses.athlete_id and a.user_id = (select auth.uid())));
create policy athlete_insert_own on public.video_analyses for insert to authenticated
with check (exists (select 1 from public.athletes a where a.id = video_analyses.athlete_id and a.user_id = (select auth.uid())));
`

const MINE = 'a4359000-0000-4000-8000-000000000001'
const OTHER = 'a4359000-0000-4000-8000-000000000002'

async function setup() {
  const { db } = await createRehearsalDb({ withExtra: false })
  await db.exec(schema)
  const row = (id, athleteId) => db.query(`insert into public.video_analyses (id, athlete_id, status, source_mode, lift)
    values ($1, $2, 'draft', 'athlete_submission', 'squat')`, [id, athleteId])
  await row(MINE, ATHLETES.mine)
  await row(OTHER, ATHLETES.other)
  const as = async (person, sql, params) => {
    await db.exec('begin')
    try {
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
        [JSON.stringify({ sub: person.id, role: 'authenticated' }), person.id])
      await db.exec(person.anon ? 'set local role anon' : 'set local role authenticated')
      const out = await db.query(sql, params)
      await db.exec('commit')
      return { ok: true, rows: out.rows }
    } catch (error) {
      await db.exec('rollback')
      return { ok: false, error: error.message }
    }
  }
  const kryds = (person, id, value = new Date().toISOString()) =>
    as(person, 'update public.video_analyses set coach_dismissed_at = $2 where id = $1 returning id', [id, value])
  const felt = async id => (await db.query('select coach_dismissed_at from public.video_analyses where id = $1', [id])).rows[0]?.coach_dismissed_at
  return { db, as, kryds, felt }
}

test('ordre 4359: før migrationen findes feltet ikke, efter sætter coachen × på sin atlets video', { timeout: 180000 }, async () => {
  const { db, kryds, felt } = await setup()
  const foer = await kryds(PEOPLE.coach, MINE)
  assert.equal(foer.ok, false, 'før: kolonnen findes ikke')
  await db.exec(read(FIX))
  const efter = await kryds(PEOPLE.coach, MINE)
  assert.equal(efter.ok, true, efter.error)
  assert.equal(efter.rows.length, 1)
  assert.ok(await felt(MINE), 'coach_dismissed_at er sat')
  const ryd = await kryds(PEOPLE.coach, MINE, null)
  assert.equal(ryd.ok, true, ryd.error)
  assert.equal(await felt(MINE), null, 'Fortryd rydder feltet')
})

test('ordre 4359: anden coach, atleten og anon kan ikke sætte feltet', { timeout: 180000 }, async () => {
  const { db, as, kryds, felt } = await setup()
  await db.exec(read(FIX))
  const anden = await kryds(PEOPLE.otherCoach, MINE)
  assert.ok(!anden.ok || anden.rows.length === 0, 'anden coach rammer ingen række')
  assert.equal(await felt(MINE), null)
  const atlet = await kryds(PEOPLE.athlete, MINE)
  assert.equal(atlet.ok, false, 'atleten afvises')
  assert.match(atlet.error, /Kun coachen/)
  assert.equal(await felt(MINE), null)
  const anon = await kryds({ ...PEOPLE.athlete, anon: true }, MINE)
  assert.ok(!anon.ok || anon.rows.length === 0, 'anon rammer intet')
  const coachAndenAtlet = await kryds(PEOPLE.coach, OTHER)
  assert.ok(!coachAndenAtlet.ok || coachAndenAtlet.rows.length === 0, 'coachen kan ikke røre en andens atlet')
  assert.equal(await felt(OTHER), null)
  const indsat = await as(PEOPLE.athlete, `insert into public.video_analyses (athlete_id, status, source_mode, coach_dismissed_at)
    values ($1, 'draft', 'athlete_submission', now()) returning id`, [ATHLETES.mine])
  assert.equal(indsat.ok, false, 'atleten kan ikke sende en video, der allerede er fjernet')
  const almindelig = await as(PEOPLE.athlete, `insert into public.video_analyses (athlete_id, status, source_mode)
    values ($1, 'draft', 'athlete_submission') returning id`, [ATHLETES.mine])
  assert.equal(almindelig.ok, true, almindelig.error)
  const set = await as(PEOPLE.athlete, 'update public.video_analyses set athlete_seen_at = now() where id = $1 returning id', [MINE])
  assert.equal(set.ok, true, 'atletens egne felter virker stadig: ' + set.error)
  assert.equal(set.rows.length, 1)
})

test('ordre 4359: ny status rydder feltet, og migrationen og rollback kan køres to gange', { timeout: 180000 }, async () => {
  const { db, kryds, felt } = await setup()
  await db.exec(read(FIX))
  await db.exec(read(FIX))
  assert.equal((await kryds(PEOPLE.coach, MINE)).ok, true)
  await db.query(`update public.video_analyses set status = 'invalid' where id = $1`, [MINE])
  assert.equal(await felt(MINE), null, 'ny status er en ny sag')
  await db.query('update public.video_analyses set coach_dismissed_at = now() where id = $1', [OTHER])
  assert.ok(await felt(OTHER), 'service-rollen må sætte feltet')
  await db.exec(read(ROLLBACK))
  await db.exec(read(ROLLBACK))
  const cols = await db.query(`select 1 from information_schema.columns where table_name = 'video_analyses' and column_name = 'coach_dismissed_at'`)
  assert.equal(cols.rows.length, 0)
})
