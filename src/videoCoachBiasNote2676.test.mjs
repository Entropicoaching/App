// ORDRE 2676: coachens fuldfoerelse af en atletvideo beholdt legacy.bias_note. Reglen video_analyses_v3_payload_bounds
// (gammel og udkastets) kraever bias_note is null paa athlete_submission, saa en udfyldt biasInput afviste gemningen.
// Prøven henter vcV3DatabaseRow ordret fra public/videocoach.html og koerer dens raekke mod reglen i PGlite.
// Kun syntetiske personer fra proeveDb.mjs; ingen noegler, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../scripts/generalproeve/proeveDb.mjs'
import { buildAwaitingAnalysisRow } from './videoCoachUpload.js'

const HTML = read('public/videocoach.html')
const MIGRATION = 'supabase/migrations/20260815123142_videocoach_athlete_draft_idempotency.sql'
const COACH_POLICY = 'supabase/sql/udkast/20261120190000_video_coach_sender_for_egen_atlet_DRAFT.sql'
const FIX = 'supabase/sql/udkast/20261130_video_payload_bounds_awaiting.sql'
const oldRule = () => read(MIGRATION).match(/do \$payload_constraint\$[\s\S]*?\$payload_constraint\$;/)[0]

const databaseRow = (() => {
  const start = HTML.indexOf('function vcV3DatabaseRow(')
  const end = HTML.indexOf('\n}\n', start)
  assert.ok(start > 0 && end > start, 'vcV3DatabaseRow findes i videocoach.html')
  return new Function(`${HTML.slice(start, end + 2)}\nreturn vcV3DatabaseRow`)()
})()

const rep = i => ({ start_s: i, end_s: i + 0.8, valid_ratio: 1, confidence: 0.9 })
const payload = sourceMode => ({
  client_analysis_id: '5f000000-0000-4000-8000-000000002676', athlete_id: ATHLETES.mine, athlete_display_name: 'Syntetisk',
  source_mode: sourceMode, status: 'draft', lift: 'squat', variation: 'competition', load_kg: 100, rpe: 8, reps_count: 2,
  reps: [rep(0), rep(2)], session_context: {}, capture_context: {}, versions: {}, quality: { low_conf_pct: 5, position_quality_pct: 90, flags: [] },
  metrics: {}, skeleton: null, findings: [], coach_note: null, athlete_feedback: null, ai_draft: null, bar_path: null,
  analyzed_at: '2026-11-30T10:00:00Z',
})
const legacy = { bias_note: 'roterer i squat', reps: [], load_note: null }

test('ordre 2676: coachens fuldfoerelse af en atletvideo sender bias_note null, teksten bliver i coach-noten', () => {
  const row = databaseRow(payload('athlete_submission'), legacy, true)
  assert.equal(row.bias_note, null)
  assert.equal(row.analysis_state, 'complete')
})

test('ordre 2676: coachens egne analyser beholder bias_note', () => {
  assert.equal(databaseRow(payload('coach_upload'), legacy, false).bias_note, 'roterer i squat')
  assert.equal(databaseRow(payload('athlete_submission'), legacy, false).bias_note, null)
})

for (const fixed of [false, true]) {
  test(`ordre 2676: coachens fuldfoerelse af afventende atletvideo gemmes med udfyldt biasInput (${fixed ? 'udkastets regel' : 'gammel regel'})`, { timeout: 180000 }, async () => {
    const { db } = await createRehearsalDb({ withExtra: false })
    await db.exec(`create schema storage;
      grant usage on schema storage to anon, authenticated, service_role;
      create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null,
        owner uuid default auth.uid(), unique (bucket_id, name));
      alter table storage.objects enable row level security;
      grant select, insert on storage.objects to anon, authenticated;
      create function storage.foldername(name text) returns text[] language sql immutable as $$
        select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
      create table public.video_analyses (id uuid primary key default gen_random_uuid(), client_analysis_id uuid, athlete_id uuid references public.athletes(id),
        athlete_name text, created_by uuid default auth.uid(), schema_version int, schema_v int, source_mode text, status text, lift text, variation text,
        load_kg numeric, rpe numeric, video_path text, analysis_state text not null default 'complete', coach_note text, bias_note text, session_context jsonb,
        bar_path jsonb, low_conf_pct numeric, position_quality_pct numeric, reps_count int default 0, metrics jsonb default '{}'::jsonb,
        findings jsonb default '[]'::jsonb, rep_details jsonb default '[]'::jsonb, created_at timestamptz default now());
      alter table public.video_analyses enable row level security;
      revoke all on public.video_analyses from anon, authenticated;
      grant select, insert, update on public.video_analyses to authenticated;`)
    await db.exec(oldRule())
    await db.exec(read(COACH_POLICY))
    await db.exec(read(MIGRATION).match(/create policy entropi_vc3_coach_update[\s\S]*$/)[0])
    await db.exec(`create policy test_coach_select on public.video_analyses for select to authenticated
      using (exists (select 1 from public.athletes a where a.id = video_analyses.athlete_id and a.coach_id = (select auth.uid())))`)
    if (fixed) await db.exec(read(FIX))
    const as = async (person, fn) => {
      await db.exec('begin')
      try {
        await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
          [JSON.stringify({ sub: person.id, role: 'authenticated' }), person.id])
        await db.exec('set local role authenticated')
        const out = await fn()
        await db.exec('commit')
        return { ok: true, out }
      } catch (error) { await db.exec('rollback'); return { ok: false, error: error.message, code: error.code } }
    }
    const pending = buildAwaitingAnalysisRow({ athleteId: ATHLETES.coachSelf, athleteName: 'Syntetisk', clientAnalysisId: payload('x').client_analysis_id,
      lift: 'squat', variation: 'competition', loadKg: 100, rpe: 8, videoPath: `${ATHLETES.coachSelf}/x.mp4`, plateCalibration: 'plate:manual:ok' })
    if (!fixed) {
      // Gammel regel afviser selve den afventende raekke; en kendt tilstand, som udkastet loeser. Der prøves derfor kun fuldfoerelsen paa en fuld raekke.
      pending.analysis_state = 'complete'; pending.reps_count = 1; pending.rep_details = [rep(0)]; pending.metrics = {}; pending.findings = []
    }
    const keys = Object.keys(pending)
    const ins = await as(PEOPLE.coach, () => db.query(`insert into public.video_analyses (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
      keys.map(k => (pending[k] !== null && typeof pending[k] === 'object' ? JSON.stringify(pending[k]) : pending[k]))))
    assert.equal(ins.ok, true, ins.error)
    const p = payload('athlete_submission'); p.athlete_id = ATHLETES.coachSelf
    const row = databaseRow(p, legacy, true)
    const upd = async bias => as(PEOPLE.coach, () => db.query(
      `update public.video_analyses set analysis_state = 'complete', reps_count = $1, rep_details = $2, metrics = '{}', findings = '[]',
         coach_note = null, bias_note = $3, schema_version = 3, schema_v = 3 where client_analysis_id = $4`,
      [row.reps_count, JSON.stringify(row.rep_details), bias, row.client_analysis_id]))
    // Den gamle adfærd (bias_note fra biasInput) afvises af reglen; rettelsens række går igennem.
    const old = await upd('roterer i squat')
    assert.equal(old.ok, false, 'gammel bias_note skal afvises'); assert.equal(old.code, '23514'); assert.match(old.error, /video_analyses_v3_payload_bounds/)
    const ok = await upd(row.bias_note)
    assert.equal(ok.ok, true, ok.error)
    assert.equal(ok.out.affectedRows, 1)
  })
}
