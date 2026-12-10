// Ordre 3566 (3462 TJEK fund 5 og 7): alle forsøg ugyldige efter afsendelse retter atletens række til uden tal,
// og kun en manglende kolonne giver 'unavailable'. Syntetiske id'er; PGlite med prods politikker og 2948-migrationen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { plansFromMeetPlan, sendMeetResults } from './athleteMeetSend.mjs'

const ids = Array.from({ length: 3 }, (_, i) => `35660000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
const [owner, coach, ath] = ids
const DAY = '2026-12-05'
const plans = plansFromMeetPlan({ squat1: 140, squat2: 150, squat3: 157.5, bench1: 85, bench2: 90, bench3: 95, dead1: 170, dead2: 180, dead3: 190 })
const results = { squat: ['good', 'good', 'miss'], bench: ['good', 'miss', 'good'], deadlift: ['good', 'good', 'pending'] }
const allMiss = { squat: ['miss', 'miss', 'miss'], bench: ['miss', 'miss', 'miss'], deadlift: ['miss', 'pending', 'pending'] }
const untouched = { squat: ['pending', 'pending', 'pending'], bench: ['pending', 'pending', 'pending'], deadlift: ['pending', 'pending', 'pending'] }

function fakeClient(answers = {}) {
  const calls = []
  return { calls, from(table) {
    const call = { table, op: 'select', filters: [] }
    calls.push(call)
    const chain = {
      select(columns) { if (call.op === 'select') call.columns = columns; else call.returning = columns; return chain },
      insert(values) { call.op = 'insert'; call.values = values; return chain },
      update(values) { call.op = 'update'; call.values = values; return chain },
      eq(column, value) { call.filters.push([column, value]); return chain },
      then(resolve, reject) {
        const answer = answers[call.op]
        return Promise.resolve(typeof answer === 'function' ? answer(call) : answer ?? { data: [], error: null }).then(resolve, reject)
      },
    }
    return chain
  } }
}

test('3566 fund 5: alle forsøg ugyldige efter afsendelse retter egen række til uden tal', async () => {
  const own = fakeClient({ select: { data: [{ id: 'egen', entered_by: 'athlete' }], error: null }, update: { data: [{ id: 'egen' }], error: null } })
  assert.deepEqual(await sendMeetResults({ client: own, athleteId: ath, meetDate: DAY, plans, results: allMiss }), { status: 'sent' })
  const update = own.calls.find(c => c.op === 'update')
  assert.ok(update, 'rækken rettes')
  assert.deepEqual(update.values, { meet_type: 'sbd', squat: null, bench: null, deadlift: null, total: null })
  assert.deepEqual(update.filters, [['id', 'egen'], ['athlete_id', ath], ['entered_by', 'athlete']])

  // Ingen egen række: intet at rette, ingen ny række uden tal.
  const none = fakeClient()
  assert.deepEqual(await sendMeetResults({ client: none, athleteId: ath, meetDate: DAY, plans, results: allMiss }), { status: 'empty' })
  assert.deepEqual(none.calls.map(c => c.op), ['select'])

  // Coachens række røres ikke.
  const coachRow = fakeClient({ select: { data: [{ id: 'c', entered_by: 'coach' }], error: null } })
  assert.deepEqual(await sendMeetResults({ client: coachRow, athleteId: ath, meetDate: DAY, plans, results: allMiss }), { status: 'coach' })
  assert.deepEqual(coachRow.calls.map(c => c.op), ['select'])

  // En urørt kladde (ingen forsøg markeret) sletter aldrig de sendte tal.
  const fresh = fakeClient({ select: { data: [{ id: 'egen', entered_by: 'athlete' }], error: null } })
  assert.deepEqual(await sendMeetResults({ client: fresh, athleteId: ath, meetDate: DAY, plans, results: untouched }), { status: 'empty' })
  assert.equal(fresh.calls.length, 0)
})

test('3566 fund 7: kun 42703, PGRST204 eller manglende kolonne giver unavailable', async () => {
  const send = error => sendMeetResults({ client: fakeClient({ insert: { data: null, error } }), athleteId: ath, meetDate: DAY, plans, results })
  for (const error of [
    { code: '42703', message: 'column meet_results.entered_by does not exist' },
    { code: 'PGRST204', message: "Could not find the 'entered_by' column of 'meet_results' in the schema cache" },
    { message: 'column "entered_by" of relation "meet_results" does not exist' },
  ]) assert.equal((await send(error)).status, 'unavailable', error.message)
  for (const error of [
    { code: '23514', message: 'new row for relation "meet_results" violates check constraint "meet_results_entered_by_check"' },
    { code: '42501', message: 'new row violates row-level security policy (entered_by)' },
    { code: '23502', message: 'null value in column "entered_by" violates not-null constraint' },
  ]) assert.equal((await send(error)).status, 'error', error.message)
})

test('REQUIRED PGlite 3566: alle ugyldige efter afsendelse giver en række uden tal under prods RLS', { timeout: 600000 }, async () => {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  try {
    await db.exec(`create role authenticated nologin; create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema public, auth to authenticated; grant execute on function auth.uid() to authenticated;
      create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid);
      alter table public.athletes enable row level security; grant select on public.athletes to authenticated;
      create policy fixture_athletes_read on public.athletes for select to authenticated using (user_id = auth.uid() or coach_id = auth.uid());
      create function public.my_athlete_id() returns uuid language sql stable security definer as
        $$ select id from public.athletes where user_id = auth.uid() limit 1 $$;
      grant execute on function public.my_athlete_id() to authenticated;
      create table public.meet_results(id uuid primary key default gen_random_uuid(), athlete_id uuid not null references public.athletes(id),
        meet_date date not null, meet_name text, meet_type text not null default 'sbd',
        squat numeric, bench numeric, deadlift numeric, total numeric, bodyweight numeric, notes text, created_at timestamptz not null default now());
      alter table public.meet_results enable row level security;
      grant select, insert, update, delete on public.meet_results to authenticated;
      create policy meet_results_select on public.meet_results for select using (
        exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()) or athlete_id = public.my_athlete_id());
      alter table public.meet_results add column entered_by text not null default 'coach';
      alter table public.meet_results add constraint meet_results_entered_by_check check (entered_by in ('coach', 'athlete'));
      create policy meet_results_athlete_insert on public.meet_results for insert to authenticated
        with check (athlete_id = public.my_athlete_id() and entered_by = 'athlete');
      create policy meet_results_athlete_update on public.meet_results for update to authenticated
        using (athlete_id = public.my_athlete_id() and entered_by = 'athlete')
        with check (athlete_id = public.my_athlete_id() and entered_by = 'athlete');`)
    await db.query('insert into public.athletes values ($1,$2,$3)', [ath, owner, coach])
    const client = uid => ({ from: () => {
      const call = { op: 'select', filters: [] }
      const chain = {
        select(columns) { if (call.op === 'select') call.columns = columns; else call.returning = columns; return chain },
        insert(values) { call.op = 'insert'; call.values = values; return chain },
        update(values) { call.op = 'update'; call.values = values; return chain },
        eq(column, value) { assert.match(column, /^[a-z_]+$/); call.filters.push([column, value]); return chain },
        async then(resolve) {
          const args = []
          const arg = v => { args.push(v); return `$${args.length}` }
          const where = call.filters.length ? ' where ' + call.filters.map(([c, v]) => `${c} = ${arg(v)}`).join(' and ') : ''
          const cols = list => list.split(',').map(c => c.trim()).join(', ')
          const ret = call.returning ? ` returning ${cols(call.returning)}` : ''
          const keys = Object.keys(call.values ?? {})
          const sql = call.op === 'select' ? `select ${cols(call.columns)} from public.meet_results${where}`
            : call.op === 'insert' ? `insert into public.meet_results (${keys.join(', ')}) values (${keys.map(k => arg(call.values[k])).join(', ')})${ret}`
              : `update public.meet_results set ${keys.map(k => `${k} = ${arg(call.values[k])}`).join(', ')}${where}${ret}`
          await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid])
          await db.exec('set role authenticated')
          try { resolve({ data: (await db.query(sql, args)).rows, error: null }) }
          catch (e) { resolve({ data: null, error: { code: e.code, message: e.message } }) }
          finally { await db.exec('reset role') }
        },
      }
      return chain
    } })
    assert.deepEqual(await sendMeetResults({ client: client(owner), athleteId: ath, meetDate: DAY, plans, results }), { status: 'sent' })
    assert.deepEqual(await sendMeetResults({ client: client(owner), athleteId: ath, meetDate: DAY, plans, results: allMiss }), { status: 'sent' })
    const coachView = await db.query(`select squat::text, bench::text, deadlift::text, total::text, entered_by from public.meet_results where athlete_id = $1`, [ath])
    assert.deepEqual(coachView.rows, [{ squat: null, bench: null, deadlift: null, total: null, entered_by: 'athlete' }], 'coachen ser ikke de gamle tal')
    // Ny afsendelse med godkendte forsøg fylder rækken igen.
    assert.deepEqual(await sendMeetResults({ client: client(owner), athleteId: ath, meetDate: DAY, plans, results }), { status: 'sent' })
    assert.equal((await db.query('select total::text from public.meet_results')).rows[0].total, '425')
  } finally { await db.close() }
})
