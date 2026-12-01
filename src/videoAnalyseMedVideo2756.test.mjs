// ORDRE 2756 (Marc 1. dec.): atletens analyse og stangbane følger med videoen. Sporet sæt giver en complete række med reps og
// rep_details; usporet sæt giver stadig awaiting_analysis. Reglen er produktionens video_analyses_v3_payload_bounds efter
// migrationen 1. dec. (udkastet 20261130_video_payload_bounds_awaiting.sql). Kun syntetiske personer og tal.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../scripts/generalproeve/proeveDb.mjs'
import { applyTrackedAnalysis, buildAwaitingAnalysisRow } from './videoCoachUpload.js'

const MIGRATION = 'supabase/migrations/20260815123142_videocoach_athlete_draft_idempotency.sql'
const FIX = 'supabase/sql/udkast/20261130_video_payload_bounds_awaiting.sql'
const oldRule = () => read(MIGRATION).match(/do \$payload_constraint\$[\s\S]*?\$payload_constraint\$;/)[0]

const schema = `
create table public.video_analyses (
  id uuid primary key default gen_random_uuid(), client_analysis_id uuid, athlete_id uuid references public.athletes(id),
  athlete_name text, created_by uuid default auth.uid(), schema_version int, schema_v int, source_mode text, status text,
  lift text, variation text, load_kg numeric, rpe numeric, video_path text,
  analysis_state text not null default 'complete', coach_note text, bias_note text, session_context jsonb, bar_path jsonb,
  low_conf_pct numeric, position_quality_pct numeric, reps_count int default 0, metrics jsonb default '{}'::jsonb,
  findings jsonb default '[]'::jsonb, rep_details jsonb default '[]'::jsonb, reps jsonb, quality_flags jsonb,
  capture_context jsonb, athlete_feedback jsonb, extra jsonb, analyzed_at timestamptz, created_at timestamptz default now());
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

const ID = '5f000000-0000-4000-8000-000000002756'
const ID2 = '5f000000-0000-4000-8000-000000002757'
const reps = n => Array.from({ length: n }, (_, i) => ({ start_s: i * 2, end_s: i * 2 + 1.6, valid_ratio: 1, confidence: 0.9 }))
const analysis = n => ({
  reps_count: n, rep_details: reps(n), reps: Array.from({ length: n }, () => 0.5),
  metrics: { bar_speed: { value: 0.5, method: 'syntetisk', confidence: 0.9 } },
  findings: [{ id: 'f1', kind: 'works', summary: 'Jævn fart', evidence_refs: ['metrics'], confidence: 0.85 }],
  bar_path: { x0: 10, y0: 20, dx: [1, 2, -1], dy: [-3, -4, 2] }, low_conf_pct: 3, position_quality_pct: null,
  analyzed_at: '2026-12-01T10:00:00.000Z',
})
const awaiting = (athleteId = ATHLETES.mine, id = ID) => buildAwaitingAnalysisRow({ athleteId, athleteName: 'Syntetisk',
  clientAnalysisId: id, lift: 'squat', variation: 'competition', loadKg: 100, rpe: 8, videoPath: `${athleteId}/x.mp4` })

test('ordre 2756: sporet sæt med 6 reps giver complete række med reps_count 6, rep_details 6 og samme client_analysis_id', () => {
  const row = applyTrackedAnalysis(awaiting(), analysis(6))
  assert.equal(row.analysis_state, 'complete')
  assert.equal(row.reps_count, 6)
  assert.equal(row.rep_details.length, 6)
  assert.equal(row.client_analysis_id, ID)
  assert.equal(row.video_path, `${ATHLETES.mine}/x.mp4`)
  assert.equal(row.source_mode, 'athlete_submission')
  assert.equal(row.coach_note, null)
  assert.equal(row.bias_note, null)
})

test('ordre 2756: usporet sæt og ugyldig analyse giver stadig awaiting_analysis', () => {
  for (const bad of [undefined, null, [], analysis(0), { ...analysis(6), rep_details: reps(5) }, analysis(21),
    { ...analysis(2), metrics: { x: { value: 'abc', method: 'm', confidence: 1 } } },
    { ...analysis(2), bar_path: { x0: 1, y0: 1, dx: [5000], dy: [1] } }, { ...analysis(2), reps: [NaN, 1] }]) {
    const row = applyTrackedAnalysis(awaiting(), bad)
    assert.deepEqual(row, awaiting())
    assert.equal(row.analysis_state, 'awaiting_analysis')
  }
})

test('ordre 2756: en tom stangbane i analysen overskriver ikke den, beskeden allerede bar', () => {
  const base = { ...awaiting(), bar_path: { x0: 1, y0: 2, dx: [1], dy: [1] } }
  assert.deepEqual(applyTrackedAnalysis(base, { ...analysis(2), bar_path: null }).bar_path, base.bar_path)
})

test('ordre 2756: analysen kan ikke røre identitet, status eller coachfelter', () => {
  const row = applyTrackedAnalysis(awaiting(), { ...analysis(2), athlete_id: 'x', client_analysis_id: 'y', status: 'coach_approved',
    coach_note: 'x', bias_note: 'x', source_mode: 'coach_web', lift: 'bench', session_context: { hack: true } })
  assert.equal(row.athlete_id, ATHLETES.mine)
  assert.equal(row.client_analysis_id, ID)
  assert.equal(row.status, 'draft')
  assert.equal(row.coach_note, null)
  assert.equal(row.lift, 'squat')
  assert.equal(row.session_context.hack, undefined)
})

test('ordre 2756: PGlite med produktionens regel: sporet sæt ind som complete, usporet som awaiting_analysis', { timeout: 180000 }, async () => {
  const { db } = await createRehearsalDb({ withExtra: false })
  await db.exec(schema)
  await db.exec(oldRule())
  await db.exec(read(FIX))
  const insert = async row => {
    await db.exec('begin')
    try {
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
        [JSON.stringify({ sub: PEOPLE.athlete.id, role: 'authenticated' }), PEOPLE.athlete.id])
      await db.exec('set local role authenticated')
      const keys = Object.keys(row)
      await db.query(`insert into public.video_analyses (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
        keys.map(k => (row[k] !== null && typeof row[k] === 'object' ? JSON.stringify(row[k]) : row[k])))
      await db.exec('commit')
    } catch (error) { await db.exec('rollback'); throw error }
  }
  await insert(applyTrackedAnalysis(awaiting(), analysis(6)))
  await insert(awaiting(ATHLETES.mine, ID2))
  const { rows } = await db.query(`select client_analysis_id, analysis_state, reps_count, jsonb_array_length(rep_details) as n, bar_path is not null as bane
    from public.video_analyses order by client_analysis_id`)
  assert.deepEqual(rows.map(r => ({ ...r, reps_count: Number(r.reps_count), n: Number(r.n) })), [
    { client_analysis_id: ID, analysis_state: 'complete', reps_count: 6, n: 6, bane: true },
    { client_analysis_id: ID2, analysis_state: 'awaiting_analysis', reps_count: 0, n: 0, bane: false },
  ])
  // Samme client_analysis_id to gange: videoen gentages ikke som ny række af reglen, kun af appens upsert (uændret vej).
  assert.equal(rows.filter(r => r.client_analysis_id === ID).length, 1)
})

// Videosidens egen funktion, kørt i vm: uden sporing null, med sporing en række i samme form som det gamle Gem-spor.
function htmlTracked({ path }) {
  const html = readFileSync(new URL('../public/videocoach.html', import.meta.url), 'utf8')
  const start = html.indexOf('function vcAthleteTrackedAnalysis(')
  const fn = html.slice(start, html.indexOf('function vcAthleteFileToSend()', start))
  const built = []
  const context = vm.createContext({
    latestCleanPath: () => path, vcV3Lift: v => v, collectMetrics: () => ['m'], lastVals: {},
    document: { getElementById: id => ({ athleteSel: { value: 'Syntetisk' }, variationSel: { value: 'competition' } })[id] },
    vcLegacyAnalysisData: () => ({ athlete_note: null }),
    buildV3AnalysisPayload: args => { built.push(args); return { lift: 'squat', reps_count: path.reps.length } },
    vcV3DatabaseRow: (payload, data) => ({ reps_count: payload.reps_count, note: data.athlete_note, analysis_state: 'complete' }),
  })
  vm.runInContext(fn, context)
  return { run: () => context.vcAthleteTrackedAnalysis('squat', { kg: 100, rpe: 8 }, 'note'), built }
}

test('ordre 2756: videosiden sender analysen kun når sættet er sporet og gyldigt', () => {
  assert.equal(htmlTracked({ path: null }).run(), null)
  assert.equal(htmlTracked({ path: { reps: [], superseded: false } }).run(), null)
  assert.equal(htmlTracked({ path: { reps: [{}], superseded: true } }).run(), null)
  assert.equal(htmlTracked({ path: { reps: [{}], analysis: { lift: 'bench' } } }).run(), null)
  const h = htmlTracked({ path: { reps: [{}, {}, {}, {}, {}, {}] } })
  const row = h.run()
  assert.equal(row.reps_count, 6)
  assert.equal(row.note, 'note')
  assert.equal(h.built[0].sourceMode, 'athlete_submission')
  assert.equal(h.built[0].baselines.length, 0)
})

test('ordre 2756: Send og Gem bruger samme dataopbygning, og analysen følger i upload-and-go-beskeden', () => {
  const html = readFileSync(new URL('../public/videocoach.html', import.meta.url), 'utf8')
  assert.match(html, /const data = vcLegacyAnalysisData\(\{ ath, lift, parsed, path \}\)/)
  assert.match(html, /analysis: vcAthleteTrackedAnalysis\(liftDisplay, parsed, athleteNote\)/)
  assert.match(html, /loadKg, rpe, athleteNote, plateCalibration, barPath, analysis \}, location\.origin/)
})
