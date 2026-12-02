// ORDRE 2764: udkastet til coachens talesvar (tabel video_talesvar og bucket video-talesvar) prøvet i PGlite med
// produktionens regel video_analyses_v3_payload_bounds (migrationen plus awaiting_analysis-udkastet, kørt 1. dec.).
// Kun syntetiske personer fra proeveDb.mjs; ingen nøgler, intet net. Ingen migration.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../scripts/generalproeve/proeveDb.mjs'
import { buildAwaitingAnalysisRow } from './videoCoachUpload.js'

const MIGRATION = 'supabase/migrations/20260815123142_videocoach_athlete_draft_idempotency.sql'
const AWAITING = 'supabase/sql/udkast/20261130_video_payload_bounds_awaiting.sql'
const DRAFT = 'supabase/sql/udkast/20261202200000_video_svar_samlet_DRAFT.sql'
const ROLLBACK = 'supabase/sql/udkast/20261202200000_video_svar_samlet_DRAFT_ROLLBACK.sql'
const oldRule = () => read(MIGRATION).match(/do \$payload_constraint\$[\s\S]*?\$payload_constraint\$;/)[0]

const schema = `
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null,
  owner uuid default auth.uid(), unique (bucket_id, name));
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to anon, authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create table public.video_analyses (
  id uuid primary key default gen_random_uuid(), client_analysis_id uuid, athlete_id uuid references public.athletes(id),
  athlete_name text, created_by uuid default auth.uid(), schema_version int, schema_v int, source_mode text, status text,
  lift text, variation text, load_kg numeric, rpe numeric, video_path text,
  analysis_state text not null default 'complete', coach_note text, bias_note text, session_context jsonb, bar_path jsonb,
  low_conf_pct numeric, position_quality_pct numeric, reps_count int, metrics jsonb, findings jsonb, rep_details jsonb,
  athlete_feedback jsonb, created_at timestamptz default now());
alter table public.video_analyses enable row level security;
grant select, insert, update on public.video_analyses to authenticated;
create policy va_select on public.video_analyses for select to authenticated using (exists (select 1 from public.athletes a
  where a.id = video_analyses.athlete_id and (a.user_id = (select auth.uid()) or a.coach_id = (select auth.uid()))));
create policy va_athlete_insert on public.video_analyses for insert to authenticated with check (exists (select 1 from public.athletes a
  where a.id = video_analyses.athlete_id and a.user_id = (select auth.uid())));
`

let counter = 0
const newId = () => `6f000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`

async function setup() {
  const { db } = await createRehearsalDb({ withExtra: false })
  await db.exec(schema)
  await db.exec(oldRule())
  await db.exec(read(AWAITING))
  await db.exec(read(DRAFT))
  const as = async (person, sql, params = []) => {
    await db.exec('begin')
    try {
      const sub = person?.id || ''
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
        [JSON.stringify({ sub, role: person ? 'authenticated' : 'anon' }), sub])
      await db.exec(`set local role ${person ? 'authenticated' : 'anon'}`)
      const r = await db.query(sql, params)
      await db.exec('commit')
      return { ok: true, rows: r.rows, affected: r.affectedRows }
    } catch (error) {
      await db.exec('rollback')
      return { ok: false, error: error.message, code: error.code }
    }
  }
  const analyse = async (athleteId, person) => {
    const row = buildAwaitingAnalysisRow({ athleteId, athleteName: 'Syntetisk', clientAnalysisId: newId(), lift: 'squat',
      variation: 'competition', loadKg: 100, rpe: 8, videoPath: `${athleteId}/x.mp4`, plateCalibration: 'plate:manual:ok' })
    const keys = Object.keys(row).filter(k => row[k] !== undefined)
    const r = await as(person, `insert into public.video_analyses (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      keys.map(k => (row[k] !== null && typeof row[k] === 'object' ? JSON.stringify(row[k]) : row[k])))
    assert.equal(r.ok, true, r.error)
    return r.rows[0].id
  }
  const talesvar = (person, { id = newId(), analysisId, athleteId, duration = 60000, events = [{ t: 0, k: 'spil', v: 0 }], focus = 'Brystet op ud af hullet', coachId, videoPath = `${athleteId}/x.mp4` } = {}) =>
    as(person, `insert into public.video_talesvar (id, analysis_id, athlete_id, ${coachId ? 'coach_id, ' : ''}lift, video_path, audio_path, audio_mime, duration_ms, events, focus)
      values ($1, $2, $3, ${coachId ? `'${coachId}', ` : ''}'squat', $8, $4, 'audio/webm', $5, $6, $7)`,
    [id, analysisId, athleteId, `${athleteId}/${analysisId}/${id}.webm`, duration, JSON.stringify(events), focus, videoPath])
  return { db, as, analyse, talesvar }
}

test('ordre 2764: coach og atlet ser talesvaret, ingen andre; atleten kan kun sætte set', { timeout: 180000 }, async () => {
  const { db, as, analyse, talesvar } = await setup()
  const mine = await analyse(ATHLETES.mine, PEOPLE.athlete)
  const other = await analyse(ATHLETES.other, PEOPLE.otherAthlete)
  const id = newId()
  assert.equal((await talesvar(PEOPLE.coach, { id, analysisId: mine, athleteId: ATHLETES.mine })).ok, true)
  // Fremmed atlet, analyse fra en anden atlet, atleten selv, falsk coach_id: nej.
  assert.equal((await talesvar(PEOPLE.coach, { analysisId: other, athleteId: ATHLETES.other })).ok, false)
  assert.equal((await talesvar(PEOPLE.coach, { analysisId: other, athleteId: ATHLETES.mine })).ok, false)
  assert.equal((await talesvar(PEOPLE.athlete, { analysisId: mine, athleteId: ATHLETES.mine })).ok, false)
  assert.equal((await talesvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, coachId: PEOPLE.otherCoach.id })).ok, false)
  // video_path skal være netop denne videos sti, så atleten ikke får en anden atlets klip at se.
  assert.equal((await talesvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, videoPath: `${ATHLETES.mine}/andet.mp4` })).ok, false)
  // Atleten kan læse stien fra sin egen række uden at læse video_analyses.
  assert.equal((await as(PEOPLE.athlete, `select video_path from public.video_talesvar where id = '${id}'`)).rows[0]?.video_path, `${ATHLETES.mine}/x.mp4`)
  // Grænser: højst 5 min, højst 4000 hændelser, fokus højst 140 tegn.
  assert.equal((await talesvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, duration: 300001 })).ok, false)
  assert.equal((await talesvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, events: Array.from({ length: 4001 }, (_, t) => ({ t, k: 'ryd' })) })).ok, false)
  assert.equal((await talesvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, focus: 'x'.repeat(141) })).ok, false)
  const sel = `select id from public.video_talesvar where id = '${id}'`
  assert.equal((await as(PEOPLE.athlete, sel)).rows.length, 1)
  assert.equal((await as(PEOPLE.coach, sel)).rows.length, 1)
  assert.equal((await as(PEOPLE.otherAthlete, sel)).rows.length, 0)
  assert.equal((await as(PEOPLE.otherCoach, sel)).rows.length, 0)
  assert.equal((await as(null, sel)).ok, false)
  assert.equal((await as(PEOPLE.athlete, `update public.video_talesvar set focus = 'x' where id = '${id}'`)).ok, false)
  assert.equal((await as(PEOPLE.otherAthlete, `update public.video_talesvar set athlete_seen_at = now() where id = '${id}'`)).affected, 0)
  assert.equal((await as(PEOPLE.athlete, `update public.video_talesvar set athlete_seen_at = now() where id = '${id}'`)).affected, 1)
  assert.equal((await as(PEOPLE.athlete, `delete from public.video_talesvar where id = '${id}'`)).affected, 0)
  // video_analyses er uændret og reglen står der stadig.
  const regel = await db.query(`select conname from pg_constraint where conname = 'video_analyses_v3_payload_bounds'`)
  assert.equal(regel.rows.length, 1)
  assert.equal((await db.query(`select analysis_state from public.video_analyses where id = '${mine}'`)).rows[0].analysis_state, 'awaiting_analysis')
})

test('ordre 2764: lyden ligger i egen privat bucket med loft og kun lydtyper; rollback fjerner det hele', { timeout: 180000 }, async () => {
  const { db, as } = await setup()
  const b = (await db.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'video-talesvar'`)).rows[0]
  assert.equal(b.public, false)
  assert.equal(Number(b.file_size_limit), 10485760)
  assert.deepEqual(b.allowed_mime_types, ['audio/webm', 'audio/ogg', 'audio/mp4'])
  const obj = (bucket, athleteId) => `insert into storage.objects (bucket_id, name) values ('${bucket}', '${athleteId}/${newId()}/${newId()}.webm')`
  assert.equal((await as(PEOPLE.coach, obj('video-talesvar', ATHLETES.mine))).ok, true)
  assert.equal((await as(PEOPLE.coach, obj('video-talesvar', ATHLETES.other))).ok, false)
  assert.equal((await as(PEOPLE.athlete, obj('video-talesvar', ATHLETES.mine))).ok, false)
  const sel = `select name from storage.objects where bucket_id = 'video-talesvar'`
  assert.equal((await as(PEOPLE.athlete, sel)).rows.length, 1)
  assert.equal((await as(PEOPLE.coach, sel)).rows.length, 1)
  assert.equal((await as(PEOPLE.otherAthlete, sel)).rows.length, 0)
  assert.equal((await as(PEOPLE.otherCoach, sel)).rows.length, 0)
  await db.exec(read(ROLLBACK))
  assert.equal((await db.query(`select to_regclass('public.video_talesvar') as t`)).rows[0].t, null)
  assert.equal((await db.query(`select count(*) n from pg_policies where policyname like 'talesvar_%'`)).rows[0].n, 0)
  // Bucketen bliver stående (Supabase sletter ikke lager med SQL); uden policies kan ingen bruger læse den.
  assert.equal((await as(PEOPLE.athlete, `select name from storage.objects where bucket_id = 'video-talesvar'`)).rows.length, 0)
  assert.equal((await db.query(`select conname from pg_constraint where conname = 'video_analyses_v3_payload_bounds'`)).rows.length, 1)
  // Udkastet kan køres igen efter rollback.
  await db.exec(read(DRAFT))
  assert.notEqual((await db.query(`select to_regclass('public.video_talesvar') as t`)).rows[0].t, null)
})

// ORDRE 2780: udkastet kan køres to gange, og rollback nægter, når der findes talesvar (Marc 3. nov. 17:50: ingen sletning).
test('ordre 2780: udkastet kører to gange uden fejl; rollback nægter med rækker og virker uden', { timeout: 180000 }, async () => {
  const { db, as, analyse, talesvar } = await setup()
  const antal = async sql => Number((await db.query(sql)).rows[0].n)
  const policies = () => antal(`select count(*) n from pg_policies where tablename = 'video_talesvar' or policyname like 'talesvar_%'`)
  const foer = await policies()
  assert.equal(foer, 9)
  await db.exec(read(DRAFT)) // anden kørsel (setup kørte den første)
  assert.equal(await policies(), foer)
  assert.equal(await antal(`select count(*) n from storage.buckets where id = 'video-talesvar'`), 1)
  const mine = await analyse(ATHLETES.mine, PEOPLE.athlete)
  assert.equal((await talesvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine })).ok, true)
  // Med en række: rollback nægter, og intet er fjernet.
  await assert.rejects(() => db.exec(read(ROLLBACK)), /Rollback nægtet/)
  await db.exec('rollback') // som Supabases SQL-kørsel: fejlen afbryder hele scriptet, så begin; rulles tilbage
  assert.equal(await antal(`select count(*) n from public.video_talesvar`), 1)
  assert.equal(await policies(), foer)
  assert.equal(await antal(`select count(*) n from pg_trigger where tgname = 'a_video_talesvar_kun_set'`), 1)
  // Efter fejlen er databasen ikke i en åben transaktion, og coachen kan stadig læse sit talesvar.
  assert.equal((await as(PEOPLE.coach, `select id from public.video_talesvar`)).rows.length, 1)
  // Uden rækker kører rollback.
  await db.exec(`delete from public.video_talesvar`)
  await db.exec(read(ROLLBACK))
  assert.equal((await db.query(`select to_regclass('public.video_talesvar') as t`)).rows[0].t, null)
  assert.equal(await antal(`select count(*) n from pg_policies where policyname like 'talesvar_%'`), 0)
  // Rollback er også sikker at køre, når tabellen allerede er væk.
  await db.exec(read(ROLLBACK))
})
