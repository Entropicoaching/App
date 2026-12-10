// Ordre 3544: RLS-bevis for readiness_logs og meet_results med uge50-nøglerne. Samme scene som 3380a: generalprøvens skema,
// meet_results-grundtabellen, 2948 og pakkens filer 01 til 03 i PGlite. Kun syntetiske personer, intet mod prod.
// Politikkerne på readiness_logs er et KRAV-skema (som i 3380a): de står ikke i repoets kataloguddrag.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb, read } from '../scripts/generalproeve/proeveDb.mjs'
import { listenPgRest } from '../e2e/pglite-postgrest.mjs'

const LIVE = 'scripts/generalproeve/live/'
const PAKKE = ['20261208154300_uge50_01_f1_parathed_en_pr_dag.sql', '20261208154300_uge50_02_f7_genforsoeg_uden_dubletter.sql',
  '20261208154300_uge50_03_f8_staevneresultat_en_pr_dag.sql']
const FIXTUR = `
create policy readiness_athlete_own on public.readiness_logs for all to authenticated
  using (athlete_id in (select id from public.athletes where user_id = (select auth.uid())))
  with check (athlete_id in (select id from public.athletes where user_id = (select auth.uid())));
create policy readiness_coach_read on public.readiness_logs for select to authenticated
  using (athlete_id in (select id from public.athletes where coach_id = (select auth.uid())));
create policy messages_athlete_own on public.messages for all to authenticated
  using (athlete_id in (select id from public.athletes where user_id = (select auth.uid())))
  with check (athlete_id in (select id from public.athletes where user_id = (select auth.uid())));
create function public.my_athlete_id() returns uuid language sql stable security definer as
  $$ select id from public.athletes where user_id = auth.uid() limit 1 $$;
`
const { coach, athlete, otherCoach, otherAthlete } = PEOPLE
const dag = '2026-12-09'
const PRIV = { id: 'ukendt-anon' }

async function scene() {
  const r = await createRehearsalDb()
  await r.db.exec(FIXTUR)
  await r.db.exec(read('scripts/generalproeve/meet-results-grund-3182.sql'))
  await r.db.exec(read(LIVE + '20261205201800_meet_results_athlete_write_2948.sql'))
  for (const fil of PAKKE) await r.db.exec(read(LIVE + fil))
  const server = await listenPgRest(r.rest, 0)
  const klient = person => {
    const rest = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
      headers: { apikey: 'anon-proeve', Authorization: `Bearer tok-${person.id}` } })
    return { from: table => rest.from(table) }
  }
  const rows = async (sql, args) => (await r.db.query(sql, args)).rows
  return { ...r, klient, rows, close: async () => { await server.close(); await r.db.close() } }
}

// anon må få fejl (ingen rettighed) eller en tom liste; aldrig rækker.
const ingenRaekker = res => Boolean(res.error) || (res.data ?? []).length === 0

async function fyld(s) {
  for (const aid of [ATHLETES.mine, ATHLETES.other]) {
    await s.db.query('insert into public.readiness_logs (athlete_id, logged_date, energy) values ($1, $2, 3)', [aid, dag])
    await s.db.query(`insert into public.meet_results (athlete_id, meet_date, squat, entered_by) values ($1, '2026-11-21', 100, 'coach')`, [aid])
  }
}

test('readiness_logs: atleten ser kun egne rækker, coachen kun sine atleters, anon intet', async () => {
  const s = await scene()
  try {
    await fyld(s)
    const ids = async (p, t) => (await s.klient(p).from(t).select('athlete_id')).data?.map(x => x.athlete_id)
    assert.deepEqual(await ids(athlete, 'readiness_logs'), [ATHLETES.mine])
    assert.deepEqual(await ids(otherAthlete, 'readiness_logs'), [ATHLETES.other])
    assert.deepEqual(await ids(coach, 'readiness_logs'), [ATHLETES.mine], 'coach 1 ser kun egne atleter')
    assert.deepEqual(await ids(otherCoach, 'readiness_logs'), [ATHLETES.other])
    assert.ok(ingenRaekker(await s.klient(PRIV).from('readiness_logs').select('*')), 'anon ser intet')
  } finally { await s.close() }
})

test('readiness_logs: atlet A kan ikke skrive, ændre, flytte eller slette B\'s rækker; coachen kan ikke skrive', async () => {
  const s = await scene()
  try {
    await fyld(s)
    const a = s.klient(athlete)
    const ind = await a.from('readiness_logs').insert({ athlete_id: ATHLETES.other, logged_date: '2026-01-02', energy: 1 })
    assert.ok(ind.error, 'insert for B afvises af RLS')
    const ret = await a.from('readiness_logs').update({ energy: 9 }).eq('athlete_id', ATHLETES.other).select()
    assert.deepEqual(ret.data ?? [], [])
    const slet = await a.from('readiness_logs').delete().eq('athlete_id', ATHLETES.other).select()
    assert.deepEqual(slet.data ?? [], [])
    const flyt = await a.from('readiness_logs').update({ athlete_id: ATHLETES.other }).eq('athlete_id', ATHLETES.mine).select()
    assert.ok(flyt.error || (flyt.data ?? []).length === 0, 'egen række kan ikke flyttes til B')
    const coachSkriv = await s.klient(coach).from('readiness_logs').insert({ athlete_id: ATHLETES.mine, logged_date: '2026-01-03', energy: 1 })
    assert.ok(coachSkriv.error, 'coachen har kun læseret (prøvens krav)')
    const rest = await s.rows('select athlete_id, energy from public.readiness_logs')
    assert.equal(rest.length, 2)
    assert.ok(rest.every(r => r.energy === 3), 'alle rækker urørte')
  } finally { await s.close() }
})

test('readiness_logs: to skrivninger samme dag giver 23505; en anden atlet samme dag er ingen dublet', async () => {
  const s = await scene()
  try {
    const a = s.klient(athlete)
    assert.equal((await a.from('readiness_logs').insert({ athlete_id: ATHLETES.mine, logged_date: dag, energy: 4 })).error, null)
    const g = await a.from('readiness_logs').insert({ athlete_id: ATHLETES.mine, logged_date: dag, energy: 5 })
    assert.equal(g.error?.code, '23505')
    const h = await s.klient(otherAthlete).from('readiness_logs').insert({ athlete_id: ATHLETES.other, logged_date: dag, energy: 5 })
    assert.equal(h.error, null)
  } finally { await s.close() }
})

test('meet_results: atleten ser kun egne, coachen kun sine atleters, anon intet', async () => {
  const s = await scene()
  try {
    await fyld(s)
    const ids = async p => (await s.klient(p).from('meet_results').select('athlete_id')).data?.map(x => x.athlete_id)
    assert.deepEqual(await ids(athlete), [ATHLETES.mine])
    assert.deepEqual(await ids(otherAthlete), [ATHLETES.other])
    assert.deepEqual(await ids(coach), [ATHLETES.mine])
    assert.deepEqual(await ids(otherCoach), [ATHLETES.other])
    assert.ok(ingenRaekker(await s.klient(PRIV).from('meet_results').select('*')), 'anon ser intet')
    const anonSkriv = await s.klient(PRIV).from('meet_results').insert({ athlete_id: ATHLETES.mine, meet_date: '2026-12-01', entered_by: 'athlete' })
    assert.ok(anonSkriv.error, 'anon kan ikke skrive')
  } finally { await s.close() }
})

test('meet_results: atlet A skriver kun egne athlete-rækker; B\'s og coachens rækker kan ikke røres', async () => {
  const s = await scene()
  try {
    await fyld(s)
    const a = s.klient(athlete)
    const egen = await a.from('meet_results').insert({ athlete_id: ATHLETES.mine, meet_date: '2026-11-21', squat: 90, entered_by: 'athlete' })
    assert.equal(egen.error, null, 'egen athlete-række ligger ved siden af coachens (nøgle med entered_by)')
    assert.ok((await a.from('meet_results').insert({ athlete_id: ATHLETES.mine, meet_date: '2026-12-02', entered_by: 'coach' })).error, 'ingen coach-rækker fra atleten')
    assert.ok((await a.from('meet_results').insert({ athlete_id: ATHLETES.other, meet_date: '2026-12-03', entered_by: 'athlete' })).error, 'ingen skrivning for B')
    assert.deepEqual((await a.from('meet_results').update({ squat: 1 }).eq('athlete_id', ATHLETES.other).select()).data ?? [], [])
    assert.deepEqual((await a.from('meet_results').update({ squat: 1 }).eq('athlete_id', ATHLETES.mine).eq('entered_by', 'coach').select()).data ?? [], [], 'coachens række er låst')
    const flyt = await a.from('meet_results').update({ athlete_id: ATHLETES.other }).eq('entered_by', 'athlete').select()
    assert.ok(flyt.error || (flyt.data ?? []).length === 0, 'egen række kan ikke flyttes til B')
    assert.deepEqual((await a.from('meet_results').delete().eq('athlete_id', ATHLETES.mine).select()).data ?? [], [], 'ingen delete-politik for atleten')
    const efter = await s.rows('select entered_by, squat::float as squat from public.meet_results')
    assert.equal(efter.length, 3)
    assert.ok(efter.filter(r => r.entered_by === 'coach').every(r => r.squat === 100))
  } finally { await s.close() }
})

test('meet_results: coachen skriver kun for egne atleter; anden skrivning samme dag og afsender giver 23505', async () => {
  const s = await scene()
  try {
    const c = s.klient(coach)
    assert.equal((await c.from('meet_results').insert({ athlete_id: ATHLETES.mine, meet_date: '2026-11-21', squat: 150, entered_by: 'coach' })).error, null)
    const dublet = await c.from('meet_results').insert({ athlete_id: ATHLETES.mine, meet_date: '2026-11-21', squat: 152, entered_by: 'coach' })
    assert.equal(dublet.error?.code, '23505')
    assert.ok((await c.from('meet_results').insert({ athlete_id: ATHLETES.other, meet_date: '2026-11-21', entered_by: 'coach' })).error, 'ikke for en anden coachs atlet')
    assert.deepEqual((await c.from('meet_results').update({ squat: 1 }).eq('athlete_id', ATHLETES.other).select()).data ?? [], [])
    const at = s.klient(athlete)
    assert.equal((await at.from('meet_results').insert({ athlete_id: ATHLETES.mine, meet_date: '2026-11-21', entered_by: 'athlete' })).error, null)
    const a2 = await at.from('meet_results').insert({ athlete_id: ATHLETES.mine, meet_date: '2026-11-21', entered_by: 'athlete' })
    assert.equal(a2.error?.code, '23505')
  } finally { await s.close() }
})
