// Ordre 2958: sendMeetResults mod PGlite med prods politikker pr. 5. dec. og meet_results_athlete_write_2948
// (samme fixtur og SQL som plan\2948\meet_results_athlete.rls.test.mjs). Kun syntetiske id'er.
// En lille klient oversætter afsenderens kæde (select/insert/update + eq) til SQL under atletens eller coachens rolle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { meetResultRow, plansFromMeetPlan, sendMeetResults } from './athleteMeetSend.mjs'

const ids = Array.from({ length: 6 }, (_, i) => `29580000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
const [ownerA, ownerB, coach1, coach2, athA, athB] = ids
const DAY = '2026-12-05'
const plans = plansFromMeetPlan({ squat1: 140, squat2: 150, squat3: 157.5, bench1: 85, bench2: 90, bench3: 95, dead1: 170, dead2: 180, dead3: 190 })
const results = { squat: ['good', 'good', 'miss'], bench: ['good', 'miss', 'good'], deadlift: ['good', 'good', 'pending'] }

const FIXTURE = `create role authenticated nologin; create role anon nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
  create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid);
  alter table public.athletes enable row level security;
  grant select on public.athletes to authenticated, anon;
  create policy fixture_athletes_read on public.athletes for select to authenticated
    using (user_id = auth.uid() or coach_id = auth.uid());
  create function public.my_athlete_id() returns uuid language sql stable security definer as
    $$ select id from public.athletes where user_id = auth.uid() limit 1 $$;
  grant execute on function public.my_athlete_id() to authenticated, anon;
  create table public.meet_results(
    id uuid primary key default gen_random_uuid(),
    athlete_id uuid not null references public.athletes(id),
    meet_date date not null, meet_name text, meet_type text not null default 'sbd',
    squat numeric, bench numeric, deadlift numeric, total numeric, bodyweight numeric, notes text,
    created_at timestamptz not null default now());
  alter table public.meet_results enable row level security;
  grant select, insert, update, delete on public.meet_results to authenticated, anon;
  create policy meet_results_select on public.meet_results for select using (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid())
    or athlete_id = public.my_athlete_id());
  create policy meet_results_coach_insert on public.meet_results for insert with check (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));
  create policy meet_results_coach_update on public.meet_results for update using (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));
  create policy meet_results_coach_delete on public.meet_results for delete using (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));`

// meet_results_athlete_write_2948 som kørt i prod 5. dec. (plan\2948\MIGRATION-UDKAST.sql).
const MIGRATION = `alter table public.meet_results add column if not exists entered_by text not null default 'coach';
  alter table public.meet_results add constraint meet_results_entered_by_check check (entered_by in ('coach', 'athlete'));
  create policy meet_results_athlete_insert on public.meet_results for insert to authenticated
    with check (athlete_id = public.my_athlete_id() and entered_by = 'athlete');
  create policy meet_results_athlete_update on public.meet_results for update to authenticated
    using (athlete_id = public.my_athlete_id() and entered_by = 'athlete')
    with check (athlete_id = public.my_athlete_id() and entered_by = 'athlete');`

// PostgREST-lignende svar: { data, error } med error.code fra Postgres.
function pgClient(db, uid) {
  const run = async (sql, args) => {
    await db.exec('reset role')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid])
    await db.exec('set role authenticated')
    try { return { data: (await db.query(sql, args)).rows, error: null } }
    catch (e) { return { data: null, error: { code: e.code, message: e.message } } }
    finally { await db.exec('reset role') }
  }
  const ident = name => { assert.match(name, /^[a-z_]+$/); return name }
  return { from(table) {
    assert.equal(table, 'meet_results')
    const call = { op: 'select', columns: '*', filters: [], returning: null }
    const chain = {
      select(columns) { if (call.op === 'select') call.columns = columns; else call.returning = columns; return chain },
      insert(values) { call.op = 'insert'; call.values = values; return chain },
      update(values) { call.op = 'update'; call.values = values; return chain },
      eq(column, value) { call.filters.push([ident(column), value]); return chain },
      then(resolve, reject) {
        const args = []
        const arg = value => { args.push(value); return `$${args.length}` }
        const where = () => call.filters.length ? ' where ' + call.filters.map(([c, v]) => `${c} = ${arg(v)}`).join(' and ') : ''
        const cols = list => list.split(',').map(c => ident(c.trim())).join(', ')
        const ret = call.returning ? ` returning ${cols(call.returning)}` : ''
        let sql
        if (call.op === 'select') sql = `select ${call.columns === '*' ? '*' : cols(call.columns)} from public.meet_results${where()}`
        else if (call.op === 'insert') {
          const keys = Object.keys(call.values).map(ident)
          sql = `insert into public.meet_results (${keys.join(', ')}) values (${keys.map(k => arg(call.values[k])).join(', ')})${ret}`
        } else {
          const set = Object.keys(call.values).map(k => `${ident(k)} = ${arg(call.values[k])}`).join(', ')
          sql = `update public.meet_results set ${set}${where()}${ret}`
        }
        return run(sql, args).then(resolve, reject)
      },
    }
    return chain
  } }
}

test('REQUIRED PGlite 2958: atletens afsendelse under prods RLS rammer kun egne rækker', { timeout: 600000 }, async t => {
  const { PGlite } = await import('@electric-sql/pglite')
  async function fixture(run, { migrate = true } = {}) {
    const db = new PGlite()
    try {
      await db.exec(FIXTURE)
      await db.query('insert into public.athletes values ($1,$2,$3),($4,$5,$6)', [athA, ownerA, coach1, athB, ownerB, coach2])
      if (migrate) await db.exec(MIGRATION)
      await run(db)
    } finally { await db.close() }
  }
  const send = (db, uid, athleteId, extra = {}) => sendMeetResults({ client: pgClient(db, uid), athleteId, meetDate: DAY, plans, results, ...extra })
  const all = async db => (await db.query(`select athlete_id, meet_date::text, meet_type, squat::text, bench::text, deadlift::text, total::text, entered_by
    from public.meet_results order by created_at, entered_by`)).rows

  await t.test('første afsendelse indsætter, anden retter samme række, coachen ser den', () => fixture(async db => {
    assert.deepEqual(await send(db, ownerA, athA), { status: 'sent' })
    const better = { ...results, deadlift: ['good', 'good', 'good'] }
    assert.deepEqual(await send(db, ownerA, athA, { results: better }), { status: 'sent' })
    assert.deepEqual(await all(db), [{ athlete_id: athA, meet_date: DAY, meet_type: 'sbd', squat: '150', bench: '95', deadlift: '190', total: '435', entered_by: 'athlete' }])
    const coachView = await pgClient(db, coach1).from('meet_results').select('*').eq('athlete_id', athA)
    assert.equal(coachView.error, null)
    assert.equal(coachView.data.length, 1)
    assert.equal(Number(coachView.data[0].total), 435)
    assert.deepEqual(meetResultRow(plans, better).total, 435)
  }))

  await t.test('coachens række og en godkendt række røres ikke', () => fixture(async db => {
    await pgClient(db, coach1).from('meet_results').insert({ athlete_id: athA, meet_date: DAY, squat: 160, bench: 100, deadlift: 200, total: 460 })
    assert.deepEqual(await send(db, ownerA, athA), { status: 'coach' })
    assert.deepEqual((await all(db)).map(r => [r.total, r.entered_by]), [['460', 'coach']])
  }))

  await t.test('coachen godkender imellem: rettelsen afvises roligt og rækken er uændret', () => fixture(async db => {
    assert.equal((await send(db, ownerA, athA)).status, 'sent')
    await db.exec(`update public.meet_results set entered_by = 'coach'`)
    assert.deepEqual(await send(db, ownerA, athA, { results: { ...results, deadlift: ['good', 'good', 'good'] } }), { status: 'coach' })
    assert.deepEqual((await all(db)).map(r => [r.total, r.entered_by]), [['425', 'coach']])
  }))

  await t.test('en anden atlet kan ikke skrive for A', () => fixture(async db => {
    assert.equal((await send(db, ownerA, athA)).status, 'sent')
    assert.deepEqual(await send(db, ownerB, athA), { status: 'error' })
    assert.deepEqual((await all(db)).map(r => [r.athlete_id, r.total]), [[athA, '425']])
  }))

  await t.test('uden kolonnen (gammel database) er det ren kladde, intet skrives', () => fixture(async db => {
    assert.deepEqual(await send(db, ownerA, athA), { status: 'unavailable' })
    assert.equal((await db.query('select count(*)::int as n from public.meet_results')).rows[0].n, 0)
  }, { migrate: false }))
})
