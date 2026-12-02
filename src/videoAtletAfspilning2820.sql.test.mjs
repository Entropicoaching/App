// ORDRE 2820: atleten henter sin egen delte video med stangbane og analyse. Beviset kører udkastet
// supabase/migrations/20261202210000_video_atlet_afspilning_2820.sql i PGlite: atleten får sin egen delte række,
// en anden atlet og coachen får intet gennem funktionerne, kladder vises ikke, og udkastet kan køres to gange.
// Kun syntetiske personer fra proeveDb.mjs; ingen nøgler, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../scripts/generalproeve/proeveDb.mjs'

const FIX = 'supabase/migrations/20261202210000_video_atlet_afspilning_2820.sql'
const ROLLBACK = 'supabase/sql/udkast/20261202_video_atlet_afspilning_2820_rollback.sql'

const schema = `
create table public.video_analyses (
  id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id), status text,
  lift text, variation text, load_kg numeric, rpe numeric, reps_count int, rep_details jsonb, metrics jsonb,
  findings jsonb, bar_path jsonb, athlete_feedback jsonb, analyzed_at timestamptz default now(), video_path text);
alter table public.video_analyses enable row level security;
revoke all on public.video_analyses from anon, authenticated;
grant select on public.video_analyses to authenticated;
create policy coach_select_own_athletes on public.video_analyses for select to authenticated
using (exists (select 1 from public.athletes a where a.id = video_analyses.athlete_id and a.coach_id = (select auth.uid())));
`

const SHARED = 'a2820000-0000-4000-8000-000000000001'
const DRAFT = 'a2820000-0000-4000-8000-000000000002'
const OTHER = 'a2820000-0000-4000-8000-000000000003'
const pathOf = (athleteId, id) => `${athleteId}/${id}.mp4`

async function setup() {
  const { db } = await createRehearsalDb({ withExtra: false })
  await db.exec(schema)
  const row = (id, athleteId, status) => db.query(
    `insert into public.video_analyses (id, athlete_id, status, lift, variation, reps_count, rep_details, metrics, findings, bar_path, video_path)
     values ($1, $2, $3, 'squat', 'competition', 2, $4, '{}', $5, $6, $7)`,
    [id, athleteId, status, JSON.stringify([{ index: 1, start_s: 0.4, end_s: 1.9 }, { index: 2, start_s: 2.1, end_s: 3.6 }]),
      JSON.stringify([{ kind: 'works', summary: 'OK: stabil bane' }]),
      JSON.stringify({ x0: 10, y0: 20, dx: [1, 2], dy: [3, 4], t0_s: 0, dt_s: 0.1, width_px: 360, height_px: 640 }),
      pathOf(athleteId, id)])
  await row(SHARED, ATHLETES.mine, 'shared')
  await row(DRAFT, ATHLETES.mine, 'draft')
  await row(OTHER, ATHLETES.other, 'shared')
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
  const playback = (person, id) => as(person, 'select * from public.get_my_video_playback_v1($1)', [id])
  const may = (person, key) => as(person, 'select public.may_play_my_video_v1($1) as ok', [key])
  return { db, playback, may }
}

test('ordre 2820: atleten får sin egen delte video med reps, fund og stangbane, kun gennem udkastet', { timeout: 180000 }, async () => {
  const { db, playback, may } = await setup()
  const before = await playback(PEOPLE.athlete, SHARED)
  assert.equal(before.ok, false, 'før udkastet findes funktionen ikke')
  await db.exec(read(FIX))
  const mine = await playback(PEOPLE.athlete, SHARED)
  assert.equal(mine.ok, true, mine.error)
  assert.equal(mine.rows.length, 1)
  assert.equal(mine.rows[0].video_path, pathOf(ATHLETES.mine, SHARED))
  assert.equal(mine.rows[0].rep_details.length, 2)
  assert.equal(mine.rows[0].findings[0].kind, 'works')
  assert.equal(mine.rows[0].bar_path.width_px, 360)
  assert.equal((await may(PEOPLE.athlete, pathOf(ATHLETES.mine, SHARED))).rows[0].ok, true)
})

test('ordre 2820: kladder, anden atlet, coach og anon får intet', { timeout: 180000 }, async () => {
  const { db, playback, may } = await setup()
  await db.exec(read(FIX))
  assert.equal((await playback(PEOPLE.athlete, DRAFT)).rows.length, 0, 'kladden er ikke coachens svar endnu')
  assert.equal((await may(PEOPLE.athlete, pathOf(ATHLETES.mine, DRAFT))).rows[0].ok, false)
  assert.equal((await playback(PEOPLE.athlete, OTHER)).rows.length, 0, 'en andens video')
  assert.equal((await may(PEOPLE.athlete, pathOf(ATHLETES.other, OTHER))).rows[0].ok, false)
  assert.equal((await playback(PEOPLE.otherAthlete, SHARED)).rows.length, 0, 'anden atlet nægtes')
  assert.equal((await may(PEOPLE.otherAthlete, pathOf(ATHLETES.mine, SHARED))).rows[0].ok, false)
  assert.equal((await playback(PEOPLE.coach, SHARED)).rows.length, 0, 'coachen bruger sin egen vej, ikke atletens funktion')
  assert.equal((await may(PEOPLE.coach, pathOf(ATHLETES.mine, SHARED))).rows[0].ok, false)
  const anon = await playback({ ...PEOPLE.athlete, anon: true }, SHARED)
  assert.equal(anon.ok, false, 'anon har ingen adgang til funktionen')
  // Coachens egen vej er uændret: politikken viser rækken, så workerens første opslag virker for coachen.
  await db.exec('begin')
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: PEOPLE.coach.id, role: 'authenticated' })])
  await db.exec('set local role authenticated')
  const coachRows = await db.query('select id from public.video_analyses where id = $1', [SHARED])
  await db.exec('rollback')
  assert.equal(coachRows.rows.length, 1)
})

test('ordre 2820: grænser på stien og direkte læsning er stadig lukket for atleten', { timeout: 180000 }, async () => {
  const { db, may } = await setup()
  await db.exec(read(FIX))
  assert.equal((await may(PEOPLE.athlete, '')).rows[0].ok, false)
  assert.equal((await may(PEOPLE.athlete, null)).rows[0].ok, false)
  assert.equal((await may(PEOPLE.athlete, 'x'.repeat(500))).rows[0].ok, false)
  await db.exec('begin')
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: PEOPLE.athlete.id, role: 'authenticated' })])
  await db.exec('set local role authenticated')
  const direct = await db.query('select id from public.video_analyses')
  await db.exec('rollback')
  assert.equal(direct.rows.length, 0, 'udkastet åbner ikke tabellen for atleten')
})

test('ordre 2820: udkastet kan køres to gange, og rollback fjerner funktionerne', { timeout: 180000 }, async () => {
  const { db, playback } = await setup()
  await db.exec(read(FIX))
  await db.exec(read(FIX))
  assert.equal((await playback(PEOPLE.athlete, SHARED)).rows.length, 1)
  await db.exec(read(ROLLBACK))
  await db.exec(read(ROLLBACK))
  assert.equal((await playback(PEOPLE.athlete, SHARED)).ok, false)
})
