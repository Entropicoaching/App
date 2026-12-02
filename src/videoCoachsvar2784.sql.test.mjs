// ORDRE 2784: tilføjelsen til talesvar-migrationen (tabel video_coachsvar og bucket video-coachsvar) oven på 2780's fil, prøvet i PGlite med
// produktionens regel video_analyses_v3_payload_bounds (migrationen plus awaiting_analysis-udkastet, kørt 1. dec.).
// Kun syntetiske personer fra proeveDb.mjs; ingen nøgler, intet net. Ingen migration.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../scripts/generalproeve/proeveDb.mjs'
import { buildAwaitingAnalysisRow } from './videoCoachUpload.js'

const MIGRATION = 'supabase/migrations/20260815123142_videocoach_athlete_draft_idempotency.sql'
const AWAITING = 'supabase/sql/udkast/20261130_video_payload_bounds_awaiting.sql'
const TALE = 'supabase/sql/udkast/20261201200000_video_talesvar_DRAFT.sql'
const DRAFT = 'supabase/sql/udkast/20261202100000_video_coachsvar_DRAFT.sql'
const ROLLBACK = 'supabase/sql/udkast/20261202100000_video_coachsvar_DRAFT_ROLLBACK.sql'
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
  await db.exec(read(TALE))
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
  const coachsvar = (person, { id = newId(), analysisId, athleteId, duration = 30000, size = 5e6, focus = 'Brystet op ud af hullet', coachId, mime = 'video/webm', ext = 'webm' } = {}) =>
    as(person, `insert into public.video_coachsvar (id, analysis_id, athlete_id, ${coachId ? 'coach_id, ' : ''}lift, video_path, video_mime, size_bytes, duration_ms, focus)
      values ($1, $2, $3, ${coachId ? `'${coachId}', ` : ''}'squat', $4, $5, $6, $7, $8)`,
    [id, analysisId, athleteId, `${athleteId}/${analysisId}/${id}.${ext}`, mime, size, duration, focus])
  return { db, as, analyse, coachsvar }
}

test('ordre 2784: coach og atlet ser videosvaret, ingen andre; grænser holder', { timeout: 180000 }, async () => {
  const { db, as, analyse, coachsvar } = await setup()
  const mine = await analyse(ATHLETES.mine, PEOPLE.athlete)
  const other = await analyse(ATHLETES.other, PEOPLE.otherAthlete)
  const id = newId()
  assert.equal((await coachsvar(PEOPLE.coach, { id, analysisId: mine, athleteId: ATHLETES.mine })).ok, true)
  assert.equal((await coachsvar(PEOPLE.coach, { analysisId: other, athleteId: ATHLETES.other })).ok, false)
  assert.equal((await coachsvar(PEOPLE.coach, { analysisId: other, athleteId: ATHLETES.mine })).ok, false)
  assert.equal((await coachsvar(PEOPLE.athlete, { analysisId: mine, athleteId: ATHLETES.mine })).ok, false)
  assert.equal((await coachsvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, coachId: PEOPLE.otherCoach.id })).ok, false)
  // Grænser: højst 60 s, højst 15 MB, kun webm og mp4, fokus højst 140 tegn.
  assert.equal((await coachsvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, duration: 60001 })).ok, false)
  assert.equal((await coachsvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, size: 15728641 })).ok, false)
  assert.equal((await coachsvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, mime: 'video/avi' })).ok, false)
  assert.equal((await coachsvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, focus: 'x'.repeat(141) })).ok, false)
  assert.equal((await coachsvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine, duration: 60000, size: 15728640, mime: 'video/mp4', ext: 'mp4' })).ok, true)
  const sel = `select id from public.video_coachsvar where id = '${id}'`
  assert.equal((await as(PEOPLE.athlete, sel)).rows.length, 1)
  assert.equal((await as(PEOPLE.coach, sel)).rows.length, 1)
  assert.equal((await as(PEOPLE.otherAthlete, sel)).rows.length, 0)
  assert.equal((await as(PEOPLE.otherCoach, sel)).rows.length, 0)
  assert.equal((await as(null, sel)).ok, false)
  assert.equal((await as(PEOPLE.athlete, `update public.video_coachsvar set focus = 'x' where id = '${id}'`)).ok, false)
  assert.equal((await as(PEOPLE.otherAthlete, `update public.video_coachsvar set athlete_seen_at = now() where id = '${id}'`)).affected, 0)
  assert.equal((await as(PEOPLE.athlete, `update public.video_coachsvar set athlete_seen_at = now() where id = '${id}'`)).affected, 1)
  assert.equal((await as(PEOPLE.athlete, `delete from public.video_coachsvar where id = '${id}'`)).affected, 0)
  // Regel og talesvar-tabellen står uændret.
  assert.equal((await db.query(`select conname from pg_constraint where conname = 'video_analyses_v3_payload_bounds'`)).rows.length, 1)
  assert.notEqual((await db.query(`select to_regclass('public.video_talesvar') as t`)).rows[0].t, null)
})

test('ordre 2784: bucketen er privat, 15 MB, kun video; lager følger atletens mappe', { timeout: 180000 }, async () => {
  const { db, as } = await setup()
  const b = (await db.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'video-coachsvar'`)).rows[0]
  assert.equal(b.public, false)
  assert.equal(Number(b.file_size_limit), 15728640)
  assert.deepEqual(b.allowed_mime_types, ['video/webm', 'video/mp4'])
  const obj = (bucket, athleteId) => `insert into storage.objects (bucket_id, name) values ('${bucket}', '${athleteId}/${newId()}/${newId()}.webm')`
  assert.equal((await as(PEOPLE.coach, obj('video-coachsvar', ATHLETES.mine))).ok, true)
  assert.equal((await as(PEOPLE.coach, obj('video-coachsvar', ATHLETES.other))).ok, false)
  assert.equal((await as(PEOPLE.athlete, obj('video-coachsvar', ATHLETES.mine))).ok, false)
  const sel = `select name from storage.objects where bucket_id = 'video-coachsvar'`
  assert.equal((await as(PEOPLE.athlete, sel)).rows.length, 1)
  assert.equal((await as(PEOPLE.coach, sel)).rows.length, 1)
  assert.equal((await as(PEOPLE.otherAthlete, sel)).rows.length, 0)
  assert.equal((await as(PEOPLE.otherCoach, sel)).rows.length, 0)
})

test('ordre 2784: udkastet kører to gange; rollback nægter med rækker, virker uden, og rører ikke talesvar', { timeout: 180000 }, async () => {
  const { db, as, analyse, coachsvar } = await setup()
  const antal = async sql => Number((await db.query(sql)).rows[0].n)
  const policies = () => antal(`select count(*) n from pg_policies where tablename = 'video_coachsvar' or policyname like 'coachsvar_%'`)
  const foer = await policies()
  assert.equal(foer, 9)
  const taleFoer = await antal(`select count(*) n from pg_policies where tablename = 'video_talesvar' or policyname like 'talesvar_%'`)
  await db.exec(read(DRAFT))
  assert.equal(await policies(), foer)
  assert.equal(await antal(`select count(*) n from storage.buckets where id = 'video-coachsvar'`), 1)
  const mine = await analyse(ATHLETES.mine, PEOPLE.athlete)
  assert.equal((await coachsvar(PEOPLE.coach, { analysisId: mine, athleteId: ATHLETES.mine })).ok, true)
  await assert.rejects(() => db.exec(read(ROLLBACK)), /Rollback nægtet/)
  await db.exec('rollback')
  assert.equal(await antal(`select count(*) n from public.video_coachsvar`), 1)
  assert.equal(await policies(), foer)
  assert.equal(await antal(`select count(*) n from pg_trigger where tgname = 'a_video_coachsvar_kun_set'`), 1)
  assert.equal((await as(PEOPLE.coach, `select id from public.video_coachsvar`)).rows.length, 1)
  await db.exec(`delete from public.video_coachsvar`)
  await db.exec(read(ROLLBACK))
  assert.equal((await db.query(`select to_regclass('public.video_coachsvar') as t`)).rows[0].t, null)
  assert.equal(await antal(`select count(*) n from pg_policies where policyname like 'coachsvar_%'`), 0)
  assert.equal(await antal(`select count(*) n from pg_policies where tablename = 'video_talesvar' or policyname like 'talesvar_%'`), taleFoer)
  await db.exec(read(ROLLBACK))
  await db.exec(read(DRAFT))
  assert.notEqual((await db.query(`select to_regclass('public.video_coachsvar') as t`)).rows[0].t, null)
})
