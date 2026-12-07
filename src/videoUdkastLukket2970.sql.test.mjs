// ORDRE 2970 (Marc 4. dec.: "det var som i det skulle atleten ikke se"): bevis i PGlite for, hvad atleten kan læse
// af en udelt og en delt videoanalyse. Kører de live funktioner og regler (2820, coach_approved 3. dec., deling og
// "set af atlet", tale og kort video) og derefter udkastet 20261206120000. Kun syntetiske personer fra proeveDb.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../scripts/generalproeve/proeveDb.mjs'

const AFSPIL_2820 = 'supabase/migrations/20261202210000_video_atlet_afspilning_2820.sql'
const AFSPIL_LIVE = 'supabase/migrations/20261203173500_video_atlet_afspilning_coach_approved.sql'
const LIVSLOEB = 'supabase/migrations/20260815123241_videocoach_review_lifecycle.sql'
const KLADDE = 'supabase/migrations/20260815123142_videocoach_athlete_draft_idempotency.sql'
const SET = 'supabase/sql/message-tracks-and-athlete-seen.sql'
const SVAR = 'supabase/sql/udkast/20261202200000_video_svar_samlet_DRAFT.sql'
const UDKAST = 'supabase/sql/udkast/20261206120000_video_udkast_lukket_2970_DRAFT.sql'
const ROLLBACK = 'supabase/sql/udkast/20261206120000_video_udkast_lukket_2970_DRAFT_ROLLBACK.sql'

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
  created_by uuid default auth.uid(), schema_version int, schema_v int, source_mode text, status text,
  lift text, variation text, load_kg numeric, rpe numeric, reps_count int, rep_details jsonb, metrics jsonb,
  findings jsonb, bar_path jsonb, athlete_feedback jsonb, ai_draft text, coach_note text, bias_note text,
  approved_at timestamptz, shared_at timestamptz, analyzed_at timestamptz default now(), video_path text,
  created_at timestamptz default now(), updated_at timestamptz);
alter table public.video_analyses enable row level security;
revoke all on public.video_analyses from anon, authenticated;
grant select, insert, update on public.video_analyses to authenticated;
create policy coach_select_own_athletes on public.video_analyses for select to authenticated
using (exists (select 1 from public.athletes a where a.id = video_analyses.athlete_id and a.coach_id = (select auth.uid())));
`
// Fra migrationerne: coachens opdateringsregel og atletens indsættelse af egen kladde, uden resten af filen.
const regel = (file, name) => read(file).match(new RegExp(`create policy ${name}[\\s\\S]*?\\);\\n`))[0]

const UDKASTTEKST = { works: [{ text: 'UDKAST: sættet er målt' }], focus: [{ text: 'UDKAST fokus' }] }
const DELT = { reply: [{ text: 'Flot sæt, brystet op' }], talesvar: null }
const FUND = [{ kind: 'focus', summary: 'FLAG: fartfald 24% - maskinens fund' }]
let n = 0
const nyt = () => `a2970000-0000-4000-8000-${String(++n).padStart(12, '0')}`

async function setup() {
  const { db } = await createRehearsalDb({ withExtra: false })
  await db.exec(schema)
  await db.exec(read(LIVSLOEB))
  await db.exec(regel(KLADDE, 'entropi_vc3_athlete_insert_own_draft'))
  await db.exec(regel(KLADDE, 'entropi_vc3_coach_update'))
  await db.exec(read(SET).slice(read(SET).indexOf('-- 2)')))
  await db.exec(read(AFSPIL_2820))
  await db.exec(read(AFSPIL_LIVE))
  await db.exec(read(SVAR))
  const as = async (person, sql, params = []) => {
    await db.exec('begin')
    try {
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
        [JSON.stringify({ sub: person.id, role: 'authenticated' }), person.id])
      await db.exec('set local role authenticated')
      const out = await db.query(sql, params)
      await db.exec('commit')
      return { ok: true, rows: out.rows, affected: out.affectedRows }
    } catch (error) {
      await db.exec('rollback')
      return { ok: false, error: error.message }
    }
  }
  // Én analyse pr. status; coachens tale- og videosvar ligger på hver af dem, som om delingen bagefter fejlede.
  const analyse = async status => {
    const id = nyt()
    await db.query(`insert into public.video_analyses (id, athlete_id, source_mode, status, lift, reps_count, rep_details,
      findings, athlete_feedback, bar_path, video_path) values ($1, $2, 'athlete_submission', $3, 'squat', 2, '[]', $4, $5, '{}', $6)`,
    [id, ATHLETES.mine, status, JSON.stringify(FUND), JSON.stringify(status === 'shared' ? DELT : UDKASTTEKST), `${ATHLETES.mine}/${id}.mp4`])
    const tale = nyt(), klip = nyt()
    await db.query(`insert into public.video_talesvar (id, analysis_id, athlete_id, coach_id, lift, video_path, audio_path, audio_mime, duration_ms, focus)
      values ($1, $2, $3, $4, 'squat', $5, $6, 'audio/webm', 60000, 'Coachens fokus')`,
    [tale, id, ATHLETES.mine, PEOPLE.coach.id, `${ATHLETES.mine}/${id}.mp4`, `${ATHLETES.mine}/${id}/${tale}.webm`])
    await db.query(`insert into public.video_coachsvar (id, analysis_id, athlete_id, coach_id, lift, video_path, video_mime, size_bytes, duration_ms, focus)
      values ($1, $2, $3, $4, 'squat', $5, 'video/webm', 1000, 20000, 'Coachens fokus')`,
    [klip, id, ATHLETES.mine, PEOPLE.coach.id, `${ATHLETES.mine}/${id}/${klip}.webm`])
    for (const [bucket, name] of [['video-talesvar', `${ATHLETES.mine}/${id}/${tale}.webm`], ['video-coachsvar', `${ATHLETES.mine}/${id}/${klip}.webm`]]) {
      await db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name])
    }
    return { id, tale, klip }
  }
  const rows = { draft: await analyse('draft'), coach_approved: await analyse('coach_approved'), shared: await analyse('shared') }
  const afspil = id => as(PEOPLE.athlete, 'select * from public.get_my_video_playback_v1($1)', [id])
  const svar = async id => ({
    tale: (await as(PEOPLE.athlete, 'select focus from public.video_talesvar where analysis_id = $1', [id])).rows.length,
    klip: (await as(PEOPLE.athlete, 'select focus from public.video_coachsvar where analysis_id = $1', [id])).rows.length,
    lager: (await as(PEOPLE.athlete, `select name from storage.objects where split_part(name, '/', 2) = $1`, [id])).rows.length,
  })
  return { db, as, rows, afspil, svar }
}

test('ordre 2970: delt kan kun sættes af coachen; atleten kan ikke dele sin egen kladde', { timeout: 180000 }, async () => {
  const { db, as, rows } = await setup()
  // Værste fald: selv hvis atleten kunne se sine egne rækker direkte, kan hun ikke dele eller skrive feedback.
  await db.exec(`create policy proeve_atlet_ser_egne on public.video_analyses for select to authenticated
    using (exists (select 1 from public.athletes a where a.id = video_analyses.athlete_id and a.user_id = (select auth.uid())))`)
  const egen = await as(PEOPLE.athlete, `insert into public.video_analyses (client_analysis_id, athlete_id, created_by, schema_version, schema_v,
    source_mode, status) values (gen_random_uuid(), $1, $2, 3, 3, 'athlete_submission', 'shared')`, [ATHLETES.mine, PEOPLE.athlete.id])
  assert.equal(egen.ok, false, 'atleten kan ikke lægge en delt række')
  await as(PEOPLE.athlete, `update public.video_analyses set status = 'shared' where id = $1`, [rows.draft.id])
  const ret = await as(PEOPLE.athlete, `update public.video_analyses set athlete_feedback = '{}' where id = $1`, [rows.shared.id])
  assert.equal(ret.ok, false, 'atleten kan ikke skrive athlete_feedback, heller ikke på en delt række')
  const efter = Object.fromEntries((await db.query('select id, status, athlete_feedback from public.video_analyses')).rows.map(r => [r.id, r]))
  assert.equal(efter[rows.draft.id].status, 'draft', 'atleten kan ikke dele sin kladde')
  assert.deepEqual(efter[rows.shared.id].athlete_feedback, DELT)
  assert.equal((await as(PEOPLE.athlete, `update public.video_analyses set athlete_seen_at = now() where id = $1`, [rows.shared.id])).affected, 1,
    'atleten kan stadig markere delt feedback som set')
  const coach = await as(PEOPLE.coach, `update public.video_analyses set status = 'shared' where id = $1 returning shared_at`, [rows.coach_approved.id])
  assert.equal(coach.ok, true, coach.error)
  assert.ok(coach.rows[0].shared_at, 'coachens deling sætter shared_at')
})

test('ordre 2970: live afspilning i dag giver athlete_feedback kun ved shared, men maskinens fund ved coach_approved', { timeout: 180000 }, async () => {
  const { rows, afspil } = await setup()
  assert.equal((await afspil(rows.draft.id)).rows.length, 0, 'kladden gives slet ikke')
  const godkendt = (await afspil(rows.coach_approved.id)).rows[0]
  assert.equal(godkendt.athlete_feedback, null, 'udelt: athlete_feedback er null')
  assert.deepEqual(godkendt.findings, FUND, 'MÅLT ÅBENT: udelt coach_approved giver maskinens fund til atleten')
  assert.equal('status' in godkendt, false, 'MÅLT: rækken har ikke coachens delingsfelt')
  const delt = (await afspil(rows.shared.id)).rows[0]
  assert.deepEqual(delt.athlete_feedback, DELT)
})

test('ordre 2970: live tale og kort video i dag kan læses af atleten, før coachen har delt', { timeout: 180000 }, async () => {
  const { rows, svar } = await setup()
  assert.deepEqual(await svar(rows.draft.id), { tale: 1, klip: 1, lager: 2 }, 'MÅLT ÅBENT: kladde')
  assert.deepEqual(await svar(rows.coach_approved.id), { tale: 1, klip: 1, lager: 2 }, 'MÅLT ÅBENT: coach_approved')
  assert.deepEqual(await svar(rows.shared.id), { tale: 1, klip: 1, lager: 2 })
})

test('ordre 2970: udkastet lukker data; status og shared_at følger med, kan køres to gange og rulles tilbage', { timeout: 180000 }, async () => {
  const { db, as, rows, afspil, svar } = await setup()
  await db.exec(read(UDKAST))
  await db.exec(read(UDKAST))
  assert.equal((await afspil(rows.draft.id)).rows.length, 0)
  const godkendt = (await afspil(rows.coach_approved.id)).rows[0]
  assert.equal(godkendt.status, 'coach_approved')
  assert.equal(godkendt.findings, null, 'udelt: ingen fund')
  assert.equal(godkendt.athlete_feedback, null)
  assert.equal(godkendt.shared_at, null)
  assert.equal(godkendt.rep_details.length, 0, 'reps og bane følger stadig med')
  const delt = (await afspil(rows.shared.id)).rows[0]
  assert.equal(delt.status, 'shared')
  assert.deepEqual(delt.findings, FUND)
  assert.deepEqual(delt.athlete_feedback, DELT)
  assert.deepEqual(await svar(rows.draft.id), { tale: 0, klip: 0, lager: 0 })
  assert.deepEqual(await svar(rows.coach_approved.id), { tale: 0, klip: 0, lager: 0 })
  assert.deepEqual(await svar(rows.shared.id), { tale: 1, klip: 1, lager: 2 })
  // Coachen ser stadig alt, en anden atlet intet.
  assert.equal((await as(PEOPLE.coach, 'select id from public.video_talesvar')).rows.length, 3)
  assert.equal((await as(PEOPLE.otherAthlete, 'select * from public.get_my_video_playback_v1($1)', [rows.shared.id])).rows.length, 0)
  assert.equal((await as(PEOPLE.otherAthlete, 'select id from public.video_talesvar')).rows.length, 0)
  // Atleten kan stadig markere et delt talesvar som set.
  assert.equal((await as(PEOPLE.athlete, 'update public.video_talesvar set athlete_seen_at = now() where id = $1', [rows.shared.tale])).affected, 1)
  await db.exec(read(ROLLBACK))
  assert.deepEqual((await afspil(rows.coach_approved.id)).rows[0].findings, FUND, 'rollback giver det live igen')
  assert.deepEqual(await svar(rows.coach_approved.id), { tale: 1, klip: 1, lager: 2 })
  assert.equal((await db.query(`select to_regprocedure('public.video_svar_delt_v1(text)') as f`)).rows[0].f, null)
})
