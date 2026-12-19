// Ordre 4445: coachens Kost-fane læser atletens tilpassede dage i kost_dag_afvigelser_v1 (migration 4425, ingen ny migration).
// RLS: coachen læser kun sine egne atleters afvigelser og kan ikke skrive eller ændre dem. Kun syntetiske prøvebrugere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const fil = navn => readFileSync(new URL('../../../../supabase/' + navn, import.meta.url), 'utf8')
const id = n => `44450000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [coach, fremmedCoach, uA, uC, aA, aC] = Array.from({ length: 6 }, (_, i) => id(i + 1))
const kbh = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date(Date.now() + n * 86400000))
const handlinger = JSON.stringify([{ type: 'ude', mealId: 'm2', skoen: 'normal', navn: 'Frokost' }, { type: 'spring', mealId: 'm4', navn: 'Mellemmåltid' }])

async function fixture(run) {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  const as = async uid => {
    await db.exec('reset role')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ''])
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(uid ? { sub: uid } : {})])
    await db.exec('set role authenticated')
  }
  const rows = async (sql, args) => (await db.query(sql, args)).rows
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
      create policy fixture_athletes_read on public.athletes for select to authenticated using (user_id = auth.uid() or coach_id = auth.uid());`)
    // A hører til coachen, C til en anden coach.
    await db.query('insert into public.athletes(id,user_id,coach_id,name) values ($1,$2,$3,$4),($5,$6,$7,$8)', [aA, uA, coach, 'Prøve A', aC, uC, fremmedCoach, 'Prøve C'])
    await db.exec(fil('sql/udkast/20261104211000_kostplan_v1_DRAFT.sql'))
    await db.exec(fil('migrations/20261219200000_kost_dag_afvigelser_4425.sql'))
    // Atleterne skriver selv deres dag, som i appen.
    for (const [u, a] of [[uA, aA], [uC, aC]]) {
      await as(u)
      await db.query('insert into public.kost_dag_afvigelser_v1(athlete_id,dato,handlinger) values ($1,$2,$3)', [a, kbh(0), handlinger])
    }
    await run({ db, as, rows })
  } finally { await db.close() }
}

test('4445 RLS: coachen læser kun sine egne atleters tilpassede dage', async () => fixture(async ({ as, rows }) => {
  await as(coach)
  const egne = await rows('select athlete_id, handlinger from public.kost_dag_afvigelser_v1')
  assert.deepEqual(egne.map(r => r.athlete_id), [aA])
  assert.deepEqual(egne[0].handlinger.map(h => h.type), ['ude', 'spring'])
  assert.equal((await rows('select 1 from public.kost_dag_afvigelser_v1 where athlete_id = $1', [aC])).length, 0)
  await as(fremmedCoach)
  assert.deepEqual((await rows('select athlete_id from public.kost_dag_afvigelser_v1')).map(r => r.athlete_id), [aC])
  await as(null)
  assert.equal((await rows('select 1 from public.kost_dag_afvigelser_v1')).length, 0)
}))

// Lille klient oven på PGlite: Kost-fanens egen læsning (laesCoachDag) køres som den indloggede coach.
const pgKlient = db => ({ from: tabel => {
  const kol = [], hvor = [], args = []
  let antal = 1000
  const q = {
    select: k => (kol.push(k), q), limit: n => (antal = n, q),
    eq: (k, v) => (args.push(v), hvor.push(`${k} = $${args.length}`), q),
    gte: (k, v) => (args.push(v), hvor.push(`${k} >= $${args.length}`), q),
    lte: (k, v) => (args.push(v), hvor.push(`${k} <= $${args.length}`), q),
    then: (ok, nej) => db.query(`select ${kol[0].replace(/\bdato\b/, 'dato::text as dato')} from public.${tabel}${hvor.length ? ' where ' + hvor.join(' and ') : ''} limit ${antal}`, args)
      .then(r => ({ data: r.rows, error: null }), e => ({ data: null, error: e })).then(ok, nej),
  }
  return q
} })

test('4445 RLS: Kost-fanens læsning som coach viser kun egen atlets dag', async () => fixture(async ({ db, as }) => {
  const { laesCoachDag } = await import('./KostCoachDag4445.mjs')
  const fra = kbh(-3)
  await as(coach)
  const egen = await laesCoachDag({ client: pgKlient(db), athlete: { id: aA }, fra })
  assert.deepEqual(egen.map(d => d.linjer), [['Frokost: spist ude, normal', 'Mellemmåltid: sprunget over']])
  assert.deepEqual(await laesCoachDag({ client: pgKlient(db), athlete: { id: aC }, fra }), [])
}))

test('4445 RLS: coachen kan ikke skrive, ændre eller slette atletens tilpassede dage', async () => fixture(async ({ db, as, rows }) => {
  await as(coach)
  await assert.rejects(db.query("insert into public.kost_dag_afvigelser_v1(athlete_id,dato,handlinger) values ($1,$2,'[]')", [aA, kbh(-1)]), e => e.code === '42501')
  await db.query("update public.kost_dag_afvigelser_v1 set handlinger = '[]' where athlete_id = $1", [aA])
  await assert.rejects(db.query('delete from public.kost_dag_afvigelser_v1 where athlete_id = $1', [aA]), e => e.code === '42501')
  await db.exec('reset role')
  const r = await rows('select handlinger from public.kost_dag_afvigelser_v1 where athlete_id = $1', [aA])
  assert.equal(r[0].handlinger.length, 2)
}))
