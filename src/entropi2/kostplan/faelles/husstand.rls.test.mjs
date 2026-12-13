// Ordre 4099: husstandens migration i PGlite oven på kostplanens udkast. Kun syntetiske prøvebrugere.
// Accepteret ser, åben invitation ser intet, forladt ser intet, fremmed ser intet, coachen er uændret.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lt } from '../lastTimeout.mjs'
import { createPlanSnapshot } from '../planSnapshot.mjs'

const kostplan = readFileSync(new URL('../../../../supabase/sql/udkast/20261104211000_kostplan_v1_DRAFT.sql', import.meta.url), 'utf8')
const husstand = readFileSync(new URL('../../../../supabase/migrations/20261213130000_kost_husstand.sql', import.meta.url), 'utf8')
const id = n => `40990000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [uA, uB, uX, coachA, coachB, aA, aB, aX, pA, pB, vA, vB, pAforslag, vAforslag] = Array.from({ length: 14 }, (_, i) => id(i + 1))
const basis = Object.fromEntries(['weight_trend', 'training_volume', 'training_intensity', 'food_log', 'readiness', 'competition_date'].map(k => [k, null]))
const snapshot = () => createPlanSnapshot({ goal: 'bulk', intensity: 0.5, meals: [
  { name: 'Syntetisk måltid', portions: [{ grams: 150, food: {
    name: 'Syntetisk vare', nutrientsPer100g: { energyKcal: 200, proteinG: 10, carbohydrateG: 25, fatG: 6 },
    source: { citation: 'syntetisk fixture', verification: 'synthetic' } } }] }] })
const mail = { [uA]: 'a@proeve.test', [uB]: 'b@proeve.test', [uX]: 'x@proeve.test' }

async function fixture(run) {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  const query = (sql, args = []) => db.query(sql, args)
  const as = async uid => {
    await db.exec('reset role')
    await query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ''])
    await query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(uid ? { sub: uid, email: mail[uid] ?? 'coach@proeve.test' } : {})])
    await db.exec('set role authenticated')
  }
  const rows = async (sql, args) => (await query(sql, args)).rows
  const count = async table => Number((await rows(`select count(*) n from public.${table}`))[0].n)
  const plan = (pid, athlete) => query("insert into public.kostplan_v1_plans(id,athlete_id,valid_from) values ($1,$2,current_date)", [pid, athlete])
  const version = (vid, pid) => {
    const data = { id: vid, plan_id: pid, version_no: 1, basis_as_of: '2026-12-01', calculation_basis: basis, rationale: 'Syntetisk', ...snapshot() }
    const keys = Object.keys(data)
    return query(`insert into public.kostplan_v1_versions(${keys.join(',')},effective_from) values (${keys.map((_, i) => '$' + (i + 1)).join(',')},current_date)`,
      keys.map(k => ['calculation_basis', 'meals'].includes(k) ? JSON.stringify(data[k]) : data[k]))
  }
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as
        $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
      grant usage on schema public, auth to authenticated, anon;
      grant execute on function auth.uid(), auth.jwt() to authenticated, anon;
      create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid, name text not null, notes text, bodyweight numeric);
      alter table public.athletes enable row level security;
      grant select on public.athletes to authenticated;
      create policy fixture_athletes_read on public.athletes for select to authenticated
        using (user_id = auth.uid() or coach_id = auth.uid());
      create table public.meal_logs(id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id),
        date date not null default current_date, meal text not null, kcal integer default 0, protein integer default 0);
      alter table public.meal_logs enable row level security;
      grant select on public.meal_logs to authenticated;
      create policy fixture_meal_logs_read on public.meal_logs for select to authenticated
        using (exists (select 1 from public.athletes a where a.id = athlete_id and (a.user_id = auth.uid() or a.coach_id = auth.uid())));`)
    await query('insert into public.athletes values ($1,$2,$3,$4,$5,$6),($7,$8,$9,$10,$11,$12),($13,$14,$15,$16,$17,$18)',
      [aA, uA, coachA, 'Prøvebruger A', 'note A', 90, aB, uB, coachB, 'Prøvebruger B', 'note B', 60, aX, uX, coachB, 'Prøvebruger X', 'note X', 70])
    await query(`insert into public.meal_logs(athlete_id,meal,kcal,protein,date) values
      ($1,'morgen',500,40,current_date),($1,'frokost',700,50,current_date),($2,'morgen',400,30,current_date),
      ($1,'gammel',999,99,current_date-10),($3,'morgen',300,20,current_date)`, [aA, aB, aX])
    await db.exec(kostplan)
    await db.exec(husstand)
    // Coachene sender hver én godkendt uge og ét forslag (A).
    await as(coachA); await plan(pA, aA); await version(vA, pA)
    await query("insert into public.kostplan_v1_approvals(version_id,approval_kind) values ($1,'coach')", [vA])
    await plan(pAforslag, aA); await version(vAforslag, pAforslag)
    await as(coachB); await plan(pB, aB); await version(vB, pB)
    await query("insert into public.kostplan_v1_approvals(version_id,approval_kind) values ($1,'coach')", [vB])
    await run({ db, query, as, rows, count })
  } finally { await db.close() }
}

const ser = async (f, uid) => {
  await f.as(uid)
  const planer = (await f.rows('select id, athlete_id from public.kostplan_v1_plans order by id')).map(r => r.id)
  const versioner = (await f.rows('select id from public.kostplan_v1_versions order by id')).map(r => r.id)
  const godk = (await f.rows('select version_id from public.kostplan_v1_approvals order by version_id')).map(r => r.version_id)
  const dag = await f.rows('select athlete_id, kcal, protein from public.kost_husstand_v1_dagstal(current_date) order by athlete_id')
  return { planer, versioner, godk, dag }
}
const inviter = async (f, uid, email = null) => { await f.as(uid); return (await f.rows('select * from public.kost_husstand_v1_inviter($1)', [email]))[0] }
const accepter = async (f, uid, kode) => { await f.as(uid); return (await f.rows('select public.kost_husstand_v1_accepter($1) h', [kode]))[0].h }

test('PGlite 4099: kun accepterede medlemmer ser hinandens godkendte uger og dagens sum', { timeout: lt(90000) }, async t => {
  await t.test('accepteret ser; åben invitation ser intet; forladt ser intet', () => fixture(async f => {
    // Før noget: kun egne godkendte uger.
    assert.deepEqual((await ser(f, uA)).planer, [pA])
    assert.deepEqual((await ser(f, uB)).planer, [pB])
    const inv = await inviter(f, uA)
    assert.match(inv.kode, /^[A-HJ-NP-Z2-9]{8}$/)
    // Åben invitation: ingen deling i nogen retning.
    let a = await ser(f, uA), b = await ser(f, uB)
    assert.deepEqual(a.planer, [pA]); assert.deepEqual(b.planer, [pB])
    assert.deepEqual(a.dag, [{ athlete_id: aA, kcal: 1200, protein: 90 }])
    assert.deepEqual(b.dag, [])
    assert.equal(await f.count('kost_husstand_medlem_v1'), 0)
    await accepter(f, uB, inv.kode.toLowerCase())
    a = await ser(f, uA); b = await ser(f, uB)
    assert.deepEqual(a.planer, [pA, pB]); assert.deepEqual(a.versioner, [vA, vB]); assert.deepEqual(a.godk, [vA, vB])
    assert.deepEqual(b.planer, [pA, pB]); assert.deepEqual(b.versioner, [vA, vB]); assert.deepEqual(b.godk, [vA, vB])
    assert.ok(!b.planer.includes(pAforslag) && !b.versioner.includes(vAforslag), 'forslag deles ikke')
    assert.deepEqual(b.dag, [{ athlete_id: aA, kcal: 1200, protein: 90 }, { athlete_id: aB, kcal: 400, protein: 30 }])
    // Kun dagens sum: ingen enkelte måltider, ingen athletes-række, ingen gamle dage.
    await f.as(uB)
    assert.equal(await f.count('meal_logs'), 1)
    assert.deepEqual((await f.rows('select id from public.athletes')).map(r => r.id), [aB])
    assert.deepEqual(await f.rows("select * from public.kost_husstand_v1_dagstal(current_date - 10)"), [])
    assert.deepEqual((await f.rows('select navn, status from public.kost_husstand_medlem_v1 order by navn')),
      [{ navn: 'Prøvebruger A', status: 'accepteret' }, { navn: 'Prøvebruger B', status: 'accepteret' }])
    // Koden er brugt.
    await assert.rejects(accepter(f, uX, inv.kode), { code: 'P0002' })
    // B forlader: ingen ser den anden.
    await f.as(uB); assert.equal((await f.rows('select public.kost_husstand_v1_forlad() ok'))[0].ok, true)
    a = await ser(f, uA); b = await ser(f, uB)
    assert.deepEqual(a.planer, [pA]); assert.deepEqual(a.versioner, [vA])
    assert.deepEqual(b.planer, [pB]); assert.deepEqual(b.versioner, [vB]); assert.deepEqual(b.dag, [])
    assert.deepEqual(a.dag, [{ athlete_id: aA, kcal: 1200, protein: 90 }])
    await f.as(uB)
    assert.equal(await f.count('kost_husstand_medlem_v1'), 0)
    assert.equal(await f.count('kost_husstand_invitation_v1'), 0)
  }))

  await t.test('fremmed ser intet og kan ikke skrive direkte; e-mail-invitation kun til den e-mail', () => fixture(async f => {
    const inv = await inviter(f, uA, ' B@Proeve.test ')
    // X kan ikke se invitationen og ikke bruge den.
    await f.as(uX)
    for (const tabel of ['kost_husstand_v1', 'kost_husstand_medlem_v1', 'kost_husstand_invitation_v1']) assert.equal(await f.count(tabel), 0)
    await assert.rejects(accepter(f, uX, inv.kode), { code: '42501' })
    // B ser invitationen til sin e-mail, men ingen data før accept.
    await f.as(uB)
    assert.deepEqual((await f.rows('select fra_navn, email from public.kost_husstand_invitation_v1')), [{ fra_navn: 'Prøvebruger A', email: 'b@proeve.test' }])
    assert.equal(await f.count('kost_husstand_medlem_v1'), 0)
    await accepter(f, uB, inv.kode)
    // X ser stadig intet, heller ikke kostplaner.
    const x = await ser(f, uX)
    assert.deepEqual(x.planer, []); assert.deepEqual(x.dag, [])
    for (const tabel of ['kost_husstand_v1', 'kost_husstand_medlem_v1', 'kost_husstand_invitation_v1']) assert.equal(await f.count(tabel), 0)
    // Direkte skrivninger afvises; alt går gennem funktionerne.
    await assert.rejects(f.query('insert into public.kost_husstand_medlem_v1(husstand_id,athlete_id,navn) select husstand_id,$1,$2 from public.kost_husstand_medlem_v1 limit 1', [aX, 'X']), { code: '42501' })
    await f.as(uA)
    await assert.rejects(f.query("update public.kost_husstand_medlem_v1 set status='forladt', left_at=now()"), { code: '42501' })
    await assert.rejects(f.query('select public.kost_husstand_v1_ny_kode()'), { code: '42501' })
    // Anon kan intet.
    await f.db.exec('reset role'); await f.db.exec('set role anon')
    await assert.rejects(f.query('select * from public.kost_husstand_medlem_v1'), { code: '42501' })
    await assert.rejects(f.query("select * from public.kost_husstand_v1_inviter(null)"), { code: '42501' })
  }))

  await t.test('coachen er uændret; afvis og egen invitation', () => fixture(async f => {
    const inv = await inviter(f, uA)
    await accepter(f, uB, inv.kode)
    await f.as(coachA)
    assert.deepEqual((await f.rows('select id from public.kostplan_v1_plans order by id')).map(r => r.id), [pA, pAforslag])
    assert.equal(await f.count('kost_husstand_medlem_v1'), 0)
    await f.as(coachB)
    assert.deepEqual((await f.rows('select id from public.kostplan_v1_plans order by id')).map(r => r.id), [pB])
    // Egen invitation kan ikke accepteres; aktivt medlem kan ikke gå ind i et andet fællesskab.
    const egen = await inviter(f, uA)
    await assert.rejects(accepter(f, uA, egen.kode), { code: 'P0001' })
    const xInv = await inviter(f, uX, 'b@proeve.test')
    await assert.rejects(accepter(f, uB, xInv.kode), { code: 'P0001' })
    await f.as(uB)
    assert.equal((await f.rows('select public.kost_husstand_v1_afvis($1) ok', [xInv.invitation_id]))[0].ok, true)
    await assert.rejects(accepter(f, uB, xInv.kode), { code: 'P0002' })
    // X's eget fællesskab deler intet med B.
    assert.deepEqual((await ser(f, uX)).planer, [])
  }))
})
