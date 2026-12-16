// Ordre 4256: RLS-bevis for at coachen kan fjerne sit tal (messages.read_by_coach) på egne atleter, ikke på andres,
// og at atleten ikke kan sætte coachens læst-felt. Migrationsfilen køres i PGlite (syntetiske id'er, ingen produktion).
// Grundtabellen messages og dens læse/skrive-politikker ligger ikke i repoet; fixturen nedenfor giver kun det, appen
// beviseligt bruger i dag (coach og atlet læser og sender), og ingen opdateringspolitik for coachen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const migration = readFileSync(new URL('../../../supabase/migrations/20261216120000_messages_coach_laest_4256.sql', import.meta.url), 'utf8')
const briefingSeen = readFileSync(new URL('../../../supabase/sql/coach-briefing-seen-v1.sql', import.meta.url), 'utf8')
  .split('-- entropi_coach_briefing_v1, udvidet')[0]
const ids = Array.from({ length: 12 }, (_, i) => `42560000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
const [coachA, coachB, atletBruger, fremmedBruger, a1, a2, mEgen, mEgenTeknik, mPasnote, mFremmed, mCoach] = ids

test('REQUIRED PGlite: coachen fjerner sit tal på egne atleter, ikke på andres, og atleten kan ikke sætte coachens læst', { timeout: 60000 }, async () => {
  let PGlite
  try { ({ PGlite } = await import('@electric-sql/pglite')) }
  catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    assert.fail('REQUIRED GATE NOT RUN: @electric-sql/pglite unavailable')
  }
  const db = new PGlite()
  const query = (text, args = []) => db.query(text, args)
  const as = async (uid, role = 'authenticated') => {
    await db.exec('reset role')
    await query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ''])
    await db.exec(`set role ${role}`)
  }
  const raekke = async id => { await db.exec('reset role'); return (await query('select * from public.messages where id = $1', [id])).rows[0] }
  const reject = (promise, code) => assert.rejects(promise, { code })
  // Samme opdateringer som koden sender via PostgREST.
  const coachFjern = (athleteId, spor) => query(`update public.messages set read_by_coach = true
    where athlete_id = $1 and sender_role = 'athlete' and read_by_coach = false
    and ${spor === 'teknik' ? "category = 'teknik'" : "(category = 'besked' or category is null)"} returning id`, [athleteId]) // coachFjern.mjs:45, indbakkeHandlinger.js:90, indbakkeSvar4254.mjs:22
  const indbakkeSet = (athleteId, list) => query(`update public.messages set read_by_coach = true
    where athlete_id = $1 and sender_role = 'athlete' and id = any($2::uuid[]) returning id`, [athleteId, list]) // indbakke2Controller.mjs:117
  const samtaleSet = (athleteId, id) => query(`update public.messages set read_by_coach = true
    where athlete_id = $1 and id = $2 and sender_role = 'athlete' returning id`, [athleteId, id]) // conversationAdapters.mjs:153
  const fortryd = list => query('update public.messages set read_by_coach = false where id = any($1::uuid[]) returning id', [list]) // fortrydFjern4104.mjs:41
  const fastgoer = (id, v) => query('update public.messages set pinned = $2 where id = $1 returning id', [id, v]) // indbakkeHandlinger.js:149

  await db.exec(`create role authenticated nologin; create role anon nologin;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to authenticated, anon;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    grant execute on function auth.uid() to authenticated, anon;
    create table auth.users(id uuid primary key);
    create table public.profiles(id uuid primary key);
    create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid);
    alter table public.athletes enable row level security;
    grant select on public.athletes to authenticated;
    create policy fixture_athletes_read on public.athletes for select to authenticated
      using (user_id = auth.uid() or coach_id = auth.uid());
    create table public.messages(id uuid primary key, athlete_id uuid not null references public.athletes(id),
      sender_role text not null, content text, category text not null default 'besked' check (category in ('besked','teknik')),
      read_at timestamptz, read_by_coach boolean not null default false, pinned boolean not null default false,
      created_at timestamptz not null default now());
    alter table public.messages enable row level security;
    create policy fixture_messages_select on public.messages for select to authenticated using (exists (select 1 from public.athletes a
      where a.id = messages.athlete_id and (a.user_id = auth.uid() or a.coach_id = auth.uid())));
    create policy fixture_messages_insert on public.messages for insert to authenticated with check (exists (select 1 from public.athletes a
      where a.id = messages.athlete_id and (a.user_id = auth.uid() or a.coach_id = auth.uid())));
    -- Atletens egen opdatering (read_at) som i prøven 3544: bred politik på egne rækker.
    create policy fixture_messages_athlete_update on public.messages for update to authenticated
      using (exists (select 1 from public.athletes a where a.id = messages.athlete_id and a.user_id = auth.uid()))
      with check (exists (select 1 from public.athletes a where a.id = messages.athlete_id and a.user_id = auth.uid()));`)
  await query('insert into auth.users values ($1),($2),($3),($4)', [coachA, coachB, atletBruger, fremmedBruger])
  await query('insert into public.profiles values ($1),($2)', [coachA, coachB])
  await query('insert into public.athletes values ($1,$2,$3),($4,$5,$6)', [a1, atletBruger, coachA, a2, fremmedBruger, coachB])
  await query(`insert into public.messages(id, athlete_id, sender_role, content, category) values
    ($1,$5,'athlete','Syntetisk besked','besked'), ($2,$5,'athlete','Syntetisk teknik','teknik'),
    ($3,$5,'athlete','Syntetisk pasnote','besked'), ($4,$6,'athlete','Fremmed besked','besked')`, [mEgen, mEgenTeknik, mPasnote, mFremmed, a1, a2])

  // Migrationen køres to gange: den skal kunne køres igen uden fejl.
  await db.exec(migration)
  await db.exec(migration)

  // Coach A: hver opdatering på egen atlet lykkes, og rækken ændres.
  await as(coachA)
  assert.deepEqual((await samtaleSet(a1, mEgen)).rows.map(r => r.id), [mEgen])
  assert.equal((await raekke(mEgen)).read_by_coach, true)
  await as(coachA)
  assert.deepEqual((await fortryd([mEgen])).rows.map(r => r.id), [mEgen])
  assert.equal((await raekke(mEgen)).read_by_coach, false)
  await as(coachA)
  assert.deepEqual((await indbakkeSet(a1, [mEgen])).rows.map(r => r.id), [mEgen])
  await as(coachA)
  assert.deepEqual((await coachFjern(a1, 'teknik')).rows.map(r => r.id), [mEgenTeknik])
  await as(coachA)
  assert.deepEqual((await coachFjern(a1, 'besked')).rows.map(r => r.id), [mPasnote])
  for (const id of [mEgen, mEgenTeknik, mPasnote]) assert.equal((await raekke(id)).read_by_coach, true)
  await as(coachA)
  assert.deepEqual((await fastgoer(mEgen, true)).rows.map(r => r.id), [mEgen])
  assert.equal((await raekke(mEgen)).pinned, true)

  // Tallet er 0 for coach A efter markeringen (samme regel som ulaesteTal.mjs).
  await as(coachA)
  assert.equal((await query("select count(*)::int n from public.messages where sender_role = 'athlete' and not read_by_coach")).rows[0].n, 0)

  // Svar fra Indbakken: coachens egen besked indsættes, derefter markeres læst (indbakkeSvar4254.mjs:17).
  await query("insert into public.messages(id, athlete_id, sender_role, content, category) values ($1,$2,'coach','Syntetisk svar','besked')", [mCoach, a1])

  // Coach A på en fremmed atlet: afvist (0 rækker, rækken uændret).
  await as(coachA)
  assert.equal((await samtaleSet(a2, mFremmed)).rows.length, 0)
  assert.equal((await indbakkeSet(a2, [mFremmed])).rows.length, 0)
  assert.equal((await coachFjern(a2, 'besked')).rows.length, 0)
  assert.equal((await fastgoer(mFremmed, true)).rows.length, 0)
  const fremmed = await raekke(mFremmed)
  assert.equal(fremmed.read_by_coach, false)
  assert.equal(fremmed.pinned, false)

  // Coach A kan ikke bruge politikken til andet: ikke rette tekst, ikke flytte en besked til en anden atlet, ikke sætte atletens read_at.
  await as(coachA)
  await reject(query("update public.messages set content = 'Rettet' where id = $1", [mEgen]), '42501')
  await reject(query("update public.messages set content = 'Rettet' where id = $1", [mCoach]), '42501')
  await reject(query('update public.messages set read_at = now() where id = $1', [mEgen]), '42501')
  await reject(query('update public.messages set athlete_id = $2 where id = $1', [mEgen, a2]), '42501')
  assert.equal((await raekke(mEgen)).content, 'Syntetisk besked')

  // Coach B ser og ændrer intet hos coach A.
  await as(coachB)
  assert.equal((await samtaleSet(a1, mEgen)).rows.length, 0)
  assert.equal((await fortryd([mEgen, mEgenTeknik, mPasnote])).rows.length, 0)
  assert.equal((await raekke(mEgen)).read_by_coach, true)

  // Atleten: kan stadig sætte sin egen read_at, men aldrig coachens læst-felt (hverken til falsk eller sand).
  await as(atletBruger)
  assert.equal((await query('update public.messages set read_at = now() where id = $1 returning id', [mCoach])).rows.length, 1)
  await reject(query('update public.messages set read_by_coach = false where id = $1', [mEgen]), '42501')
  await as(coachA)
  await fortryd([mPasnote])
  await as(atletBruger)
  await reject(query('update public.messages set read_by_coach = true where id = $1', [mPasnote]), '42501')
  assert.equal((await raekke(mEgen)).read_by_coach, true)
  assert.equal((await raekke(mPasnote)).read_by_coach, false)
  // En fremmed atlet når slet ikke rækken.
  await as(fremmedBruger)
  assert.equal((await query('update public.messages set read_by_coach = true where id = $1 returning id', [mPasnote])).rows.length, 0)

  // anon: ingen adgang til at opdatere.
  await as(null, 'anon')
  assert.equal((await query('update public.messages set read_by_coach = true returning id')).rows.length, 0)

  // service_role (ingen auth.uid()) uden RLS i fixturen: triggeren lader den passere som i dag.
  await db.exec('reset role')
  await query("select set_config('request.jwt.claim.sub', '', false)")
  assert.equal((await query('update public.messages set read_by_coach = true where id = $1 returning id', [mPasnote])).rows.length, 1)

  // Video: coachens "Set" (coach_briefing_seen, conversationAdapters.mjs:157) kun i eget navn.
  await db.exec(briefingSeen)
  const seen = (coach, key) => query(`insert into public.coach_briefing_seen(coach_id, point_key, seen_at) values ($1,$2,now())
    on conflict (coach_id, point_key) do update set seen_at = excluded.seen_at returning coach_id`, [coach, key])
  await as(coachA)
  assert.equal((await seen(coachA, 'video:x')).rows.length, 1)
  assert.equal((await seen(coachA, 'video:x')).rows.length, 1)
  await reject(seen(coachB, 'video:y'), '42501')
  await as(coachB)
  assert.equal((await query('select * from public.coach_briefing_seen')).rows.length, 0)
  await as(atletBruger)
  await reject(seen(coachA, 'video:z'), '42501')
  await db.close()
})
