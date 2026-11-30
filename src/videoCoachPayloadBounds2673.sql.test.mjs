// ORDRE 2673: video-send afvises af video_analyses_v3_payload_bounds. Beviset kører i PGlite med reglen udtrukket ordret fra
// supabase/migrations/20260815123142_videocoach_athlete_draft_idempotency.sql og analysis_state fra 20260905_video_upload_and_go_v1.sql.
// Repoets migrationer opretter ikke tabellen og viser ingen defaults for reps_count, metrics, findings og rep_details; derfor prøves
// både uden defaults (null) og med tomme defaults (0, {}, [], []). Begge afvises af den gamle regel.
// Rækken er den, appen sender: buildAwaitingAnalysisRow. Kun syntetiske personer fra proeveDb.mjs; ingen nøgler, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../scripts/generalproeve/proeveDb.mjs'
import { buildAwaitingAnalysisRow } from './videoCoachUpload.js'

const MIGRATION = 'supabase/migrations/20260815123142_videocoach_athlete_draft_idempotency.sql'
const COACH_POLICY = 'supabase/sql/udkast/20261120190000_video_coach_sender_for_egen_atlet_DRAFT.sql'
const FIX = 'supabase/sql/udkast/20261130_video_payload_bounds_awaiting.sql'
const FIX_ROLLBACK = 'supabase/sql/udkast/20261130_video_payload_bounds_awaiting_rollback.sql'

// Reglens DO-blok, ordret fra migrationen (linje 33 til 70).
const oldRule = () => read(MIGRATION).match(/do \$payload_constraint\$[\s\S]*?\$payload_constraint\$;/)[0]

const schema = defaults => `
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null,
  owner uuid default auth.uid(), unique (bucket_id, name));
alter table storage.objects enable row level security;
grant select, insert on storage.objects to anon, authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create table public.video_analyses (
  id uuid primary key default gen_random_uuid(), client_analysis_id uuid, athlete_id uuid references public.athletes(id),
  athlete_name text, created_by uuid default auth.uid(), schema_version int, schema_v int, source_mode text, status text,
  lift text, variation text, load_kg numeric, rpe numeric, video_path text,
  analysis_state text not null default 'complete', coach_note text, bias_note text, session_context jsonb, bar_path jsonb,
  low_conf_pct numeric, position_quality_pct numeric,
  reps_count int ${defaults ? 'default 0' : ''}, metrics jsonb ${defaults ? "default '{}'::jsonb" : ''},
  findings jsonb ${defaults ? "default '[]'::jsonb" : ''}, rep_details jsonb ${defaults ? "default '[]'::jsonb" : ''},
  created_at timestamptz default now());
alter table public.video_analyses add constraint video_analyses_analysis_state_check
  check (analysis_state in ('awaiting_analysis', 'complete'));
alter table public.video_analyses enable row level security;
revoke all on public.video_analyses from anon, authenticated;
grant select, insert, update on public.video_analyses to authenticated;
create policy entropi_vc3_athlete_insert_own_draft on public.video_analyses for insert to authenticated
with check (
  created_by = (select auth.uid()) and client_analysis_id is not null and schema_version = 3 and schema_v = 3
  and source_mode = 'athlete_submission' and status = 'draft' and coach_note is null and bias_note is null
  and exists (select 1 from public.athletes a where a.id = video_analyses.athlete_id and a.user_id = (select auth.uid())));
`

let counter = 0
const newId = () => `5f000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`
const rep = i => ({ start_s: i, end_s: i + 0.8, valid_ratio: 1, confidence: 0.9 })

async function setup(defaults) {
  const { db } = await createRehearsalDb({ withExtra: false })
  await db.exec(schema(defaults))
  await db.exec(oldRule())
  await db.exec(read(COACH_POLICY))
  const as = async (person, fn) => {
    await db.exec('begin')
    try {
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
        [JSON.stringify({ sub: person.id, role: 'authenticated' }), person.id])
      await db.exec('set local role authenticated')
      const out = await fn()
      await db.exec('commit')
      return { ok: true, out }
    } catch (error) {
      await db.exec('rollback')
      return { ok: false, error: error.message, code: error.code }
    }
  }
  const insert = (person, row) => as(person, () => {
    const keys = Object.keys(row).filter(k => row[k] !== undefined)
    return db.query(`insert into public.video_analyses (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
      keys.map(k => (row[k] !== null && typeof row[k] === 'object' ? JSON.stringify(row[k]) : row[k])))
  })
  const awaiting = athleteId => buildAwaitingAnalysisRow({ athleteId, athleteName: 'Syntetisk', clientAnalysisId: newId(),
    lift: 'squat', variation: 'competition', loadKg: 100, rpe: 8, videoPath: `${athleteId}/x.mp4`, plateCalibration: 'plate:manual:ok' })
  return { db, as, insert, awaiting }
}

const complete = (athleteId, extra = {}) => ({
  client_analysis_id: newId(), athlete_id: athleteId, source_mode: 'athlete_submission', status: 'draft',
  schema_version: 3, schema_v: 3, lift: 'squat', variation: 'competition', load_kg: 100, rpe: 8, analysis_state: 'complete',
  reps_count: 2, metrics: {}, findings: [], rep_details: [rep(0), rep(2)], coach_note: null, bias_note: null, ...extra,
})

for (const defaults of [false, true]) {
  test(`ordre 2673: gammel regel afviser afventende række som atlet og som coach på egen profil (defaults ${defaults})`, { timeout: 180000 }, async () => {
    const { insert, awaiting } = await setup(defaults)
    const a = await insert(PEOPLE.athlete, awaiting(ATHLETES.mine))
    const c = await insert(PEOPLE.coach, awaiting(ATHLETES.coachSelf))
    for (const r of [a, c]) {
      assert.equal(r.ok, false, r.error)
      assert.equal(r.code, '23514')
      assert.match(r.error, /video_analyses_v3_payload_bounds/)
    }
    // Rækken med reps (som lokal sporing giver) er lovlig, så fejlen skyldes alene den manglende analyse.
    assert.equal((await insert(PEOPLE.athlete, complete(ATHLETES.mine))).ok, true)
  })

  test(`ordre 2673: udkastet gør afventende lovlig, fuldført håndhæves som før, rollback genskaber (defaults ${defaults})`, { timeout: 180000 }, async () => {
    const { db, insert, awaiting } = await setup(defaults)
    await db.exec(read(FIX))
    // Afventende: atlet, coach på egen profil og med atletens egen stangbane.
    assert.equal((await insert(PEOPLE.athlete, awaiting(ATHLETES.mine))).ok, true)
    assert.equal((await insert(PEOPLE.coach, awaiting(ATHLETES.coachSelf))).ok, true)
    const withPath = { ...awaiting(ATHLETES.mine), bar_path: { x0: 1, y0: 2, dx: [1, 2], dy: [1, 2] } }
    assert.equal((await insert(PEOPLE.athlete, withPath)).ok, true)
    // Afventende rækker må stadig ikke have forkert skema, urealistisk belastning eller reps.
    const bad = (athleteId, extra) => ({ ...awaiting(athleteId), ...extra })
    assert.equal((await insert(PEOPLE.coach, bad(ATHLETES.coachSelf, { schema_v: 2 }))).ok, false)
    assert.equal((await insert(PEOPLE.coach, bad(ATHLETES.coachSelf, { load_kg: 5000 }))).ok, false)
    assert.equal((await insert(PEOPLE.coach, bad(ATHLETES.coachSelf, { reps_count: 5 }))).ok, false)
    assert.equal((await insert(PEOPLE.coach, bad(ATHLETES.coachSelf, { rep_details: [rep(0)] }))).ok, false)
    // Fuldført: reps 0, forkert længde på rep_details og coach_note afvises; gyldig fuldført række ind.
    assert.equal((await insert(PEOPLE.athlete, complete(ATHLETES.mine, { reps_count: 0, rep_details: [] }))).ok, false)
    assert.equal((await insert(PEOPLE.athlete, complete(ATHLETES.mine, { rep_details: [rep(0)] }))).ok, false)
    assert.equal((await insert(PEOPLE.athlete, complete(ATHLETES.mine, { coach_note: 'x' }))).ok, false)
    assert.equal((await insert(PEOPLE.athlete, complete(ATHLETES.mine))).ok, true)
    // Den afventende række sættes til complete uden reps: afvises. Med reps og rep_details: lovlig (coachens fuldførelse).
    const id = newId()
    assert.equal((await insert(PEOPLE.athlete, { ...awaiting(ATHLETES.mine), client_analysis_id: id })).ok, true)
    await assert.rejects(db.query(`update public.video_analyses set analysis_state = 'complete' where client_analysis_id = $1`, [id]),
      /video_analyses_v3_payload_bounds/)
    await db.query(`update public.video_analyses set analysis_state = 'complete', reps_count = 2, metrics = '{}', findings = '[]',
      rep_details = $2::jsonb where client_analysis_id = $1`, [id, JSON.stringify([rep(0), rep(2)])])
    // Rollback: afventende afvises igen, og reglen er stadig NOT VALID.
    await db.exec(read(FIX_ROLLBACK))
    assert.equal((await insert(PEOPLE.athlete, awaiting(ATHLETES.mine))).ok, false)
    const { rows } = await db.query(`select convalidated from pg_constraint where conname = 'video_analyses_v3_payload_bounds'`)
    assert.deepEqual(rows, [{ convalidated: false }])
  })
}
