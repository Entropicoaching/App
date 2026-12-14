// Ordre 4190: RLS-bevis for coach_push_v1, coach_push_enheder_v1 og coach_push_log_v1. Migrationsfilens SQL køres i PGlite
// (syntetiske id'er, ingen produktion, intet net). Prøven springer aldrig over.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sql = readFileSync(new URL('../../../supabase/migrations/20261214150000_coach_push.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const ids = Array.from({ length: 6 }, (_, i) => `41900000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
const [coachA, coachB, athleteUser, a1, a2, udenAtleter] = ids
const reject = (promise, code) => assert.rejects(promise, { code })
const p256dh = 'B' + 'a'.repeat(86)
const auth = 'c'.repeat(22)
const TABLES = ['coach_push_enheder_v1', 'coach_push_log_v1', 'coach_push_v1']

test('4190 SQL: ingen eksisterende tabel oprettes eller ændres, kun de tre nye, alle med force row level security', () => {
  const code = sql.replace(/--[^\n]*/g, '')
  const oprettet = [...code.matchAll(/create table public\.([a-z_0-9]+)/g)].map(m => m[1]).sort()
  assert.deepEqual(oprettet, TABLES)
  const aendret = [...code.matchAll(/alter table public\.([a-z_0-9]+)/g)].map(m => m[1])
  assert.deepEqual([...new Set(aendret)].sort(), TABLES)
  for (const t of TABLES) assert.match(code, new RegExp(`alter table public\\.${t} force row level security`))
  assert.doesNotMatch(code, /\bdrop\b/i)
})

test('REQUIRED PGlite 4190: kontakten er fra som standard; coach A ser og skriver kun sit eget, B, atlet og anon intet; loggen kun for service_role', { timeout: 120000 }, async () => {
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
  // Som PostgREST-upsert: hele rækken i insert og i do update.
  const upsertValg = (coach, patch) => query(`insert into public.coach_push_v1 (coach_id, aktiv, video, besked, checkin_smerte, smerte_graense, stille_fra, stille_til, opdateret)
    values ($1,$2,$3,$4,$5,$6,$7,$8,now()) on conflict (coach_id) do update set coach_id = excluded.coach_id, aktiv = excluded.aktiv, video = excluded.video,
    besked = excluded.besked, checkin_smerte = excluded.checkin_smerte, smerte_graense = excluded.smerte_graense, stille_fra = excluded.stille_fra,
    stille_til = excluded.stille_til, opdateret = excluded.opdateret`,
  [coach, patch.aktiv ?? false, patch.video ?? true, patch.besked ?? true, patch.checkin_smerte ?? true, patch.smerte_graense ?? 6, patch.stille_fra ?? '22:00', patch.stille_til ?? '07:00'])
  const valg = async () => (await query('select coach_id, aktiv, video, besked, checkin_smerte, smerte_graense, stille_fra::text, stille_til::text from public.coach_push_v1 order by coach_id')).rows
  const tilmeld = (endpoint = 'https://push.example.test/coach-a') => query(
    'insert into public.coach_push_enheder_v1 (endpoint, p256dh, auth, user_agent) values ($1,$2,$3,$4) returning coach_id', [endpoint, p256dh, auth, 'syntetisk'])
  const enheder = async () => (await query('select coach_id, endpoint from public.coach_push_enheder_v1 order by endpoint')).rows
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin; create role service_role nologin bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema public, auth to authenticated, anon, service_role;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
      grant execute on function auth.uid() to authenticated, anon, service_role;
      create table auth.users(id uuid primary key);
      create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid);
      alter table public.athletes enable row level security;
      grant select on public.athletes to authenticated;
      create policy fixture_athletes_read on public.athletes for select to authenticated
        using (user_id = auth.uid() or coach_id = auth.uid());`)
    await query('insert into auth.users values ($1),($2),($3),($4)', [coachA, coachB, athleteUser, udenAtleter])
    await query('insert into public.athletes values ($1,$2,$3),($4,null,$5)', [a1, athleteUser, coachA, a2, coachB])
    await db.exec(sql)

    // Kontakten: standardrækken er FRA med alle hændelser til, grænse 6 og stille 22 til 07. Kun egen række; coach_id sættes af databasen.
    await as(coachA)
    await query('insert into public.coach_push_v1 default values')
    assert.deepEqual(await valg(), [{ coach_id: coachA, aktiv: false, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00:00', stille_til: '07:00:00' }])
    await upsertValg(coachA, { aktiv: true, video: false, smerte_graense: 7, stille_fra: '21:00', stille_til: '08:00' })
    assert.deepEqual((await valg()).map(r => [r.aktiv, r.video, r.smerte_graense, r.stille_fra, r.stille_til]), [[true, false, 7, '21:00:00', '08:00:00']])
    // Ikke i en anden coachs navn; grænsen 5 til 8; stille timer kun hele timer.
    await reject(upsertValg(coachB, { aktiv: true }), '42501')
    await reject(query('update public.coach_push_v1 set smerte_graense = 4'), '23514')
    await reject(query('update public.coach_push_v1 set smerte_graense = 9'), '23514')
    await reject(query(`update public.coach_push_v1 set stille_fra = '21:30'`), '23514')
    await reject(query('update public.coach_push_v1 set coach_id = $1', [coachB]), '42501')

    // Enheder: coach_id er altid den indloggede; samme adresse må kun stå én gang pr. coach.
    assert.equal((await tilmeld()).rows[0].coach_id, coachA)
    await reject(tilmeld(), '23505')
    await reject(query(`insert into public.coach_push_enheder_v1 (coach_id, endpoint, p256dh, auth) values ($1,'https://x.test/1',$2,$3)`, [coachB, p256dh, auth]), '42501')
    await reject(tilmeld('http://push.example.test/usikker'), '23514')
    await reject(query(`insert into public.coach_push_enheder_v1 (endpoint, p256dh, auth) values ('https://x.test/2','kort',$1)`, [auth]), '23514')
    assert.deepEqual((await enheder()).map(r => r.endpoint), ['https://push.example.test/coach-a'])

    // Coach B ser intet af A's rækker og kan ikke rette eller slette dem; B's egen kontakt er uafhængig af A's.
    await as(coachB)
    assert.deepEqual(await valg(), [])
    assert.deepEqual(await enheder(), [])
    assert.equal((await query('update public.coach_push_v1 set aktiv = false where coach_id = $1', [coachA])).affectedRows, 0)
    assert.equal((await query('delete from public.coach_push_enheder_v1 where coach_id = $1', [coachA])).affectedRows, 0)
    await upsertValg(coachB, {})
    assert.deepEqual((await valg()).map(r => [r.coach_id, r.aktiv]), [[coachB, false]])
    // Samme telefon kan bære coach B også.
    await tilmeld()
    assert.deepEqual((await enheder()).map(r => r.coach_id), [coachB])

    // En bruger uden atleter er ikke coach: ingen kontakt og ingen enheder. Atleten ligeså.
    for (const uid of [udenAtleter, athleteUser]) {
      await as(uid)
      assert.deepEqual(await valg(), [])
      await reject(query('insert into public.coach_push_v1 default values'), '42501')
      await reject(tilmeld('https://push.example.test/ikke-coach'), '42501')
    }

    // Loggen: ingen bruger kan læse eller skrive; kun service_role. Én række pr. hændelse, kun kendte arter.
    await as(coachA)
    await reject(query('select * from public.coach_push_log_v1'), '42501')
    await reject(query(`insert into public.coach_push_log_v1 (coach_id, kind, ref) values ($1,'besked','m1')`, [coachA]), '42501')
    await as(null, 'anon')
    for (const t of TABLES) await reject(query(`select * from public.${t}`), '42501')
    await as(null, 'service_role')
    const first = await query(`insert into public.coach_push_log_v1 (coach_id, kind, ref) values ($1,'besked','m1') on conflict do nothing returning id`, [coachA])
    const again = await query(`insert into public.coach_push_log_v1 (coach_id, kind, ref) values ($1,'besked','m1') on conflict do nothing returning id`, [coachA])
    assert.equal(first.rows.length, 1)
    assert.equal(again.rows.length, 0)
    await reject(query(`insert into public.coach_push_log_v1 (coach_id, kind, ref) values ($1,'andet','x')`, [coachA]), '23514')
    // service_role ser alle coaches' kontakter og enheder (edge-funktionen sender kun til aktiv = true).
    assert.deepEqual((await valg()).map(r => [r.coach_id, r.aktiv]), [[coachA, true], [coachB, false]])
    assert.equal((await enheder()).length, 2)

    // Coach A kan slette sin egen enhed og slå kontakten fra igen.
    await as(coachA)
    assert.equal((await query('delete from public.coach_push_enheder_v1 where endpoint = $1', ['https://push.example.test/coach-a'])).affectedRows, 1)
    await query('update public.coach_push_v1 set aktiv = false')
    assert.deepEqual((await valg()).map(r => r.aktiv), [false])
  } finally {
    await db.close()
  }
})
