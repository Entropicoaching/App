// Ordre 3466: RLS for beskeder og videoer prøvet i PGlite. Skemaet er generalprøvens kopi af prod plus
// de video-migrationer og -filer, der ligger i repoet (supabase/migrations og supabase/sql). Kun syntetiske
// brugere (to coacher, to atleter med login og en atlet uden login). Intet net, ingen nøgler, ingen politikker ændret.
// Vigtigt: messages har i repoet kun tabel og "RLS til" (prod-ekstra-proeve.sql), ingen versioneret politik.
// Beskedprøven viser derfor kun, at tabellen er lukket, når ingen politik findes (se plan\3466\TJEK.md).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../../../scripts/generalproeve/proeveDb.mjs'

const V = {
  mine: 'a1000000-0000-4000-8000-000000000001',
  mineDraft: 'a1000000-0000-4000-8000-000000000002',
  other: 'a1000000-0000-4000-8000-000000000003',
}
const path = (athlete, v) => `${athlete}/${v}.mp4`

async function build() {
  const r = await createRehearsalDb()
  const { db } = r
  await db.exec(`
    create table public.video_analyses (
      id uuid primary key default gen_random_uuid(),
      athlete_id uuid references public.athletes(id) on delete cascade,
      created_by uuid, client_analysis_id uuid, schema_version integer, schema_v integer,
      source_mode text, status text not null default 'draft', coach_note text, bias_note text,
      reps_count integer, load_kg numeric, rpe numeric, low_conf_pct numeric, position_quality_pct numeric,
      metrics jsonb, findings jsonb, rep_details jsonb, bar_path jsonb, athlete_feedback jsonb,
      lift text, variation text, analyzed_at timestamptz default now(), created_at timestamptz default now(),
      updated_at timestamptz default now(), athlete_seen_at timestamptz, approved_at timestamptz, shared_at timestamptz,
      video_path text
    );
    create schema storage;
    grant usage on schema storage to anon, authenticated, service_role;
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
    create function storage.foldername(name text) returns text[] language sql immutable
      as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
    -- Politikkerne findes live fra 20260905; her som pladsholdere, som den versionerede rettelse ændrer.
    create policy "vc_upload_athlete_insert_own" on storage.objects for insert to authenticated with check (false);
    create policy "vc_upload_athlete_select_own" on storage.objects for select to authenticated using (false);
    create policy "vc_upload_coach_select" on storage.objects for select to authenticated using (false);
    create policy "vc_upload_coach_delete" on storage.objects for delete to authenticated using (false);
  `)
  for (const f of [
    'supabase/migrations/20260815123142_videocoach_athlete_draft_idempotency.sql',
    'supabase/migrations/20260815123241_videocoach_review_lifecycle.sql',
    'supabase/sql/message-tracks-and-athlete-seen.sql',
    'supabase/migrations/20260923120000_video_upload_policy_name_fix_v1.sql',
    'supabase/migrations/20261202210000_video_atlet_afspilning_2820.sql',
    'supabase/migrations/20261203173500_video_atlet_afspilning_coach_approved.sql',
  ]) await db.exec(read(f))
  const { mine, other } = ATHLETES
  const va = (id, athlete, by, status) => db.query(`insert into public.video_analyses
    (id, athlete_id, created_by, client_analysis_id, schema_version, schema_v, source_mode, status, video_path,
    reps_count, metrics, findings, rep_details)
    values ($1,$2,$3,gen_random_uuid(),3,3,'athlete_submission',$4,$5,1,'{}','[]','[{}]')`, [id, athlete, by, status, path(athlete, id)])
  await va(V.mine, mine, PEOPLE.athlete.id, 'shared')
  await va(V.mineDraft, mine, PEOPLE.athlete.id, 'draft')
  await va(V.other, other, PEOPLE.otherAthlete.id, 'shared')
  for (const [a, from, text] of [[mine, 'athlete', 'syntetisk 1'], [mine, 'coach', 'syntetisk 2'], [other, 'athlete', 'syntetisk 3']]) {
    await db.query(`insert into public.messages (athlete_id, sender_role, content, category) values ($1,$2,$3,'besked')`, [a, from, text])
  }
  await db.query(`insert into storage.objects (bucket_id, name) values ('videocoach-uploads',$1), ('videocoach-uploads',$2)`,
    [path(mine, V.mine), path(other, V.other)])
  return r
}

const who = { coach: PEOPLE.coach, athlete: PEOPLE.athlete, otherCoach: PEOPLE.otherCoach, otherAthlete: PEOPLE.otherAthlete, anon: null }

function runner(db) {
  // Én transaktion pr. kald, så hver prøve rulles tilbage; role og claims sættes som PostgREST gør.
  return async (name, sql, { keep = false } = {}) => {
    const p = who[name]
    await db.exec('begin')
    try {
      await db.query(`select set_config('request.jwt.claims', $1, true)`,
        [JSON.stringify(p ? { sub: p.id, email: p.email, role: 'authenticated' } : { role: 'anon' })])
      await db.exec(`set local role ${p ? 'authenticated' : 'anon'}`)
      const res = await db.query(sql)
      return { ok: true, rows: res.rows, affected: res.affectedRows ?? res.rows.length }
    } catch (e) {
      return { ok: false, error: e.message }
    } finally {
      await db.exec(keep ? 'commit' : 'rollback').catch(() => db.exec('rollback'))
    }
  }
}

test('RLS: beskeder og video i PGlite', { timeout: 120000 }, async t => {
  const { db } = await build()
  const as = runner(db)
  const { mine, other, unclaimed } = ATHLETES
  const draft = (athlete, by, status = 'draft') => `insert into public.video_analyses
    (athlete_id, created_by, client_analysis_id, schema_version, schema_v, source_mode, status, reps_count, metrics, findings, rep_details)
    values ('${athlete}', '${by}', gen_random_uuid(), 3, 3, 'athlete_submission', '${status}', 1, '{}', '[]', '[{}]')`

  await t.test('beskeder: lukket når ingen politik er versioneret (fund)', async () => {
    const pol = (await db.query(`select count(*)::int n from pg_policies where tablename = 'messages'`)).rows[0].n
    assert.equal(pol, 0, 'repoet har ingen messages-politik; hvis den kommer, skal denne prøve skrives om til rigtig adgang')
    for (const name of ['athlete', 'otherAthlete', 'coach', 'otherCoach', 'anon']) {
      assert.equal((await as(name, 'select * from public.messages')).rows.length, 0, `${name} ser ingen beskeder`)
    }
    const w = await as('athlete', `insert into public.messages (athlete_id, sender_role, content) values ('${mine}','athlete','x')`)
    assert.equal(w.ok, false)
    const forged = await as('coach', `insert into public.messages (athlete_id, sender_role, content) values ('${other}','athlete','x')`)
    assert.equal(forged.ok, false)
    assert.equal((await db.query('select count(*)::int n from public.messages')).rows[0].n, 3)
  })

  await t.test('video: læsning går gennem funktionerne', async () => {
    const own = await as('athlete', `select id from public.get_my_shared_video_analyses_v3()`)
    assert.deepEqual(own.rows.map(r => r.id), [V.mine])
    const theirs = await as('otherAthlete', `select id from public.get_my_shared_video_analyses_v3()`)
    assert.deepEqual(theirs.rows.map(r => r.id), [V.other])
    assert.equal((await as('anon', `select * from public.get_my_shared_video_analyses_v3()`)).ok, false)
    assert.equal((await as('athlete', `select * from public.get_my_video_playback_v1('${V.mine}')`)).rows.length, 1)
    assert.equal((await as('athlete', `select * from public.get_my_video_playback_v1('${V.other}')`)).rows.length, 0)
    assert.equal((await as('athlete', `select * from public.get_my_video_playback_v1('${V.mineDraft}')`)).rows.length, 0)
    assert.equal((await as('coach', `select * from public.get_my_video_playback_v1('${V.mine}')`)).rows.length, 0)
    assert.equal((await as('athlete', `select public.may_play_my_video_v1('${path(mine, V.mine)}') ok`)).rows[0].ok, true)
    assert.equal((await as('athlete', `select public.may_play_my_video_v1('${path(other, V.other)}') ok`)).rows[0].ok, false)
    assert.equal((await as('otherCoach', `select public.may_play_my_video_v1('${path(other, V.other)}') ok`)).rows[0].ok, false)
    assert.equal((await as('anon', `select public.may_play_my_video_v1('${path(mine, V.mine)}') ok`)).ok, false)
  })

  await t.test('video: tabellen kan ikke læses direkte uden versioneret select-politik (fund)', async () => {
    const pol = (await db.query(`select cmd from pg_policies where tablename = 'video_analyses' order by 1`)).rows.map(r => r.cmd)
    assert.deepEqual(pol, ['INSERT', 'UPDATE', 'UPDATE'])
    for (const name of ['athlete', 'coach', 'otherAthlete', 'otherCoach', 'anon']) {
      assert.equal((await as(name, 'select id from public.video_analyses')).rows?.length ?? 0, 0)
    }
  })

  await t.test('video: skrivning som en anden afvises', async () => {
    assert.equal((await as('athlete', draft(mine, PEOPLE.athlete.id))).ok, true)
    assert.equal((await as('athlete', draft(other, PEOPLE.athlete.id))).ok, false, 'fremmed atlet')
    assert.equal((await as('athlete', draft(mine, PEOPLE.otherAthlete.id))).ok, false, 'falsk created_by')
    assert.equal((await as('athlete', draft(mine, PEOPLE.athlete.id, 'shared'))).ok, false, 'atleten opretter ikke delt')
    assert.equal((await as('otherAthlete', draft(mine, PEOPLE.otherAthlete.id))).ok, false)
    assert.equal((await as('coach', draft(mine, PEOPLE.coach.id))).ok, false, 'coach har ingen insert-politik')
    assert.equal((await as('anon', draft(mine, PEOPLE.athlete.id))).ok, false)
    assert.equal((await as('athlete', draft(unclaimed, PEOPLE.athlete.id))).ok, false, 'atlet uden login')
  })

  await t.test('video: opdatering', async () => {
    // Uden where, så en manglende select-politik ikke forfalsker tallet: USING afgør rækkerne.
    const cu = await as('coach', `update public.video_analyses set lift = 'x'`); assert.equal(cu.affected ?? cu.error, 2, 'coach: egne atleters rækker')
    assert.equal((await as('otherCoach', `update public.video_analyses set lift = 'x'`)).affected, 1, 'anden coach: kun sin egen')
    assert.equal((await as('anon', `update public.video_analyses set lift = 'x'`)).affected, 0)
    const note = await as('athlete', `update public.video_analyses set lift = 'x'`)
    assert.equal(note.ok, false, 'atleten må kun sætte athlete_seen_at')
    const seen = await as('athlete', `update public.video_analyses set athlete_seen_at = now()`, { keep: true })
    assert.equal(seen.affected, 1, 'kun egen delte række')
    const rows = (await db.query(`select id from public.video_analyses where athlete_seen_at is not null`)).rows
    assert.deepEqual(rows.map(r => r.id), [V.mine])
    const move = await as('athlete', `update public.video_analyses set athlete_id = '${other}'`)
    assert.equal(move.ok, false, 'atleten flytter ikke en video til en anden atlet')
    assert.equal((await as('athlete', `delete from public.video_analyses`)).affected, 0, 'ingen delete-politik')
  })

  await t.test('lager: kun egen mappe', async () => {
    const put = (n) => `insert into storage.objects (bucket_id, name) values ('videocoach-uploads', '${n}')`
    const nyt = 'a2000000-0000-4000-8000-000000000009.mp4'
    assert.equal((await as('athlete', put(`${mine}/${nyt}`))).ok, true)
    assert.equal((await as('athlete', put(`${other}/${nyt}`))).ok, false, 'ikke i en andens mappe')
    assert.equal((await as('coach', put(`${mine}/${nyt}`))).ok, false, 'coachen uploader ikke her')
    assert.equal((await as('anon', put(`${mine}/${nyt}`))).ok, false)
    const list = n => `select name from storage.objects where bucket_id = 'videocoach-uploads' order by name`
    assert.deepEqual((await as('athlete', list())).rows.map(r => r.name), [path(mine, V.mine)])
    assert.deepEqual((await as('otherAthlete', list())).rows.map(r => r.name), [path(other, V.other)])
    assert.deepEqual((await as('coach', list())).rows.map(r => r.name), [path(mine, V.mine)])
    assert.deepEqual((await as('otherCoach', list())).rows.map(r => r.name), [path(other, V.other)])
    assert.equal((await as('anon', list())).rows?.length ?? 0, 0)
    assert.equal((await as('coach', `delete from storage.objects`)).affected, 1, 'coach sletter kun egen atlets klip')
    assert.equal((await as('athlete', `delete from storage.objects`)).affected, 0, 'atleten sletter ikke')
  })

  await t.test('lager: prøven er følsom over for den gamle fejl', async () => {
    // Den gamle form (a.name i stedet for objects.name) matcher athletes.name og slipper ingen igennem.
    await db.exec(`alter policy "vc_upload_athlete_select_own" on storage.objects using (true)`)
    assert.equal((await as('otherAthlete', `select name from storage.objects`)).rows.length, 2, 'en for åben politik ville ses')
  })
})
