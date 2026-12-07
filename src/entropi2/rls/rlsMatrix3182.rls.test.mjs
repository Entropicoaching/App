// Ordre 3182: RLS-matrix på tværs af de fire tabeller, der kom i brug siden 5. dec.:
// weekly_checkin_v1, meet_results (atleten skriver), coach_mobility_choices_v1 og tracking_daily_v1.
// Fem aktører (atlet A, atlet B, coach A, coach B, anon) prøver select, insert, update og delete
// mod atlet A's data. Alt kører i PGlite med syntetiske id'er; ingen produktion, ingen nøgler.
// Kilder til skemaet (som kørt i prod):
//   weekly_checkin_v1:           scripts/generalproeve/live/20261205171921_weekly_checkin_v1_2944.sql
//   meet_results (grundtabel):   rekonstruktion fra plan\2948 og athleteMeetSend.rls.test.mjs (prods politikker pr. 5. dec.)
//   meet_results (atlet skriver): scripts/generalproeve/live/20261205201800_meet_results_athlete_write_2948.sql
//   coach_mobility_choices_v1:   supabase/migrations/20261206_coach_mobility_choices_v1_2953.sql
//   tracking_daily_v1:           afsnit B i supabase/sql/udkast/20261111000000_u7_kost_som_data_B_C_DRAFT.sql (prod 12. nov.)
// Matricen skrives som markdown til RLS_MATRIX_OUT, hvis variablen er sat (plan\3182\RLS.md bygger på den).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../../../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n')
const WEEKLY_SQL = read('scripts/generalproeve/live/20261205171921_weekly_checkin_v1_2944.sql')
const MEET_2948_SQL = read('scripts/generalproeve/live/20261205201800_meet_results_athlete_write_2948.sql')
const CMC_SQL = read('supabase/migrations/20261206_coach_mobility_choices_v1_2953.sql')
const U7 = read('supabase/sql/udkast/20261111000000_u7_kost_som_data_B_C_DRAFT.sql')
const TRACKING_SQL = U7.slice(U7.indexOf('-- ===== B. Dagsdata ====='), U7.indexOf('-- ===== C. Daterede kostmål ====='))
assert.ok(TRACKING_SQL.includes('create table public.tracking_daily_v1'), 'afsnit B i u7-filen skal findes')

const id = n => `31820000-0000-4000-8000-${String(n).padStart(12, '0')}`
const USER_A = id(1), USER_B = id(2), COACH_A = id(3), COACH_B = id(4), ATH_A = id(11), ATH_B = id(12)
const MONDAY = '2026-12-07', MONDAY_NEXT = '2026-12-14', DAY = '2026-12-05', DAY_NEXT = '2026-12-06'

// Supabase-lignende grundlag: roller, auth.uid(), standardrettigheder til anon og authenticated (som i prods public-skema),
// athletes med læsepolitik og my_athlete_id() (security definer), som meet_results' politikker bruger.
const FIXTURE = `create role authenticated nologin; create role anon nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to authenticated, anon;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  grant execute on function auth.uid() to authenticated, anon;
  create table auth.users(id uuid primary key);
  create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid);
  alter table public.athletes enable row level security;
  revoke all on public.athletes from anon;
  create policy fixture_athletes_read on public.athletes for select to authenticated
    using (user_id = auth.uid() or coach_id = auth.uid());
  create function public.my_athlete_id() returns uuid language sql stable security definer as
    $$ select id from public.athletes where user_id = auth.uid() limit 1 $$;
  grant execute on function public.my_athlete_id() to authenticated, anon;`

// meet_results som den stod i prod før 2948 (rekonstruktion, samme som plan\2948 og ordre 2958).
const MEET_BASE_SQL = `create table public.meet_results(
    id uuid primary key default gen_random_uuid(),
    athlete_id uuid not null references public.athletes(id),
    meet_date date not null, meet_name text, meet_type text not null default 'sbd',
    squat numeric, bench numeric, deadlift numeric, total numeric, bodyweight numeric, notes text,
    created_at timestamptz not null default now());
  alter table public.meet_results enable row level security;
  create policy meet_results_select on public.meet_results for select using (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid())
    or athlete_id = public.my_athlete_id());
  create policy meet_results_coach_insert on public.meet_results for insert with check (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));
  create policy meet_results_coach_update on public.meet_results for update using (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));
  create policy meet_results_coach_delete on public.meet_results for delete using (
    exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));`

const ACTORS = [
  { name: 'atlet A', uid: USER_A, role: 'authenticated' },
  { name: 'atlet B', uid: USER_B, role: 'authenticated' },
  { name: 'coach A', uid: COACH_A, role: 'authenticated' },
  { name: 'coach B', uid: COACH_B, role: 'authenticated' },
  { name: 'anon', uid: '', role: 'anon' },
]
const OPS = ['select', 'insert', 'update', 'delete']

// Pr. tabel: seed (som ejer) og de fire handlinger mod atlet A's data, udført som aktøren.
// insert sker med aktørens eget coach-id, hvor tabellen kræver et (coach_mobility_choices_v1).
const TABLES = {
  weekly_checkin_v1: {
    seed: async db => {
      await db.query(`insert into public.weekly_checkin_v1(athlete_id, week_start, energy) values ($1,$2,3),($3,$2,4)`, [ATH_A, MONDAY, ATH_B])
    },
    select: q => q(`select athlete_id from public.weekly_checkin_v1 where athlete_id = $1`, [ATH_A]),
    insert: q => q(`insert into public.weekly_checkin_v1(athlete_id, week_start, energy) values ($1,$2,2)`, [ATH_A, MONDAY_NEXT]),
    update: q => q(`update public.weekly_checkin_v1 set energy = 5 where athlete_id = $1`, [ATH_A]),
    delete: q => q(`delete from public.weekly_checkin_v1 where athlete_id = $1`, [ATH_A]),
    all: q => q(`select athlete_id from public.weekly_checkin_v1`),
    expected: {
      'atlet A': { select: 'ser', insert: 'ok', update: 'ok', delete: '42501' },
      'atlet B': { select: 'tom', insert: '42501', update: 'tom', delete: '42501' },
      'coach A': { select: 'ser', insert: '42501', update: 'tom', delete: '42501' },
      'coach B': { select: 'tom', insert: '42501', update: 'tom', delete: '42501' },
      anon: { select: '42501', insert: '42501', update: '42501', delete: '42501' },
    },
  },
  meet_results: {
    seed: async db => {
      await db.query(`insert into public.meet_results(athlete_id, meet_date, squat, total) values ($1,$2,150,150),($3,$2,120,120)`, [ATH_A, DAY, ATH_B])
    },
    select: q => q(`select athlete_id from public.meet_results where athlete_id = $1`, [ATH_A]),
    insert: (q, actor) => actor.name === 'atlet A' || actor.name === 'atlet B'
      ? q(`insert into public.meet_results(athlete_id, meet_date, squat, total, entered_by) values ($1,$2,155,155,'athlete')`, [ATH_A, DAY_NEXT])
      : q(`insert into public.meet_results(athlete_id, meet_date, squat, total) values ($1,$2,155,155)`, [ATH_A, DAY_NEXT]),
    update: q => q(`update public.meet_results set notes = 'rettet' where athlete_id = $1`, [ATH_A]),
    delete: q => q(`delete from public.meet_results where athlete_id = $1`, [ATH_A]),
    all: q => q(`select athlete_id from public.meet_results`),
    expected: {
      'atlet A': { select: 'ser', insert: 'ok', update: 'tom', delete: 'tom' },
      'atlet B': { select: 'tom', insert: '42501', update: 'tom', delete: 'tom' },
      'coach A': { select: 'ser', insert: 'ok', update: 'ok', delete: 'ok' },
      'coach B': { select: 'tom', insert: '42501', update: 'tom', delete: 'tom' },
      // meet_results har ingen revoke fra anon (ældre tabel). Politikkerne slår op i athletes: har anon ingen ret til
      // athletes (som i denne fixtur) bliver det 42501, har anon Supabase-standardret bliver det tom. Begge er lukkede.
      anon: { select: 'tom eller 42501', insert: '42501', update: 'tom eller 42501', delete: 'tom eller 42501' },
    },
  },
  coach_mobility_choices_v1: {
    seed: async db => {
      await db.query(`insert into public.coach_mobility_choices_v1(athlete_id, coach_id, choices) values ($1,$2,'{"Squat":{"need":"Mere dybde","ids":[]}}'),($3,$4,'{"Squat":{"need":"Mere dybde","ids":[]}}')`,
        [ATH_A, COACH_A, ATH_B, COACH_B])
    },
    // Én række pr. atlet: ejeren fjerner A's række i samme transaktion, før aktøren prøver at indsætte den igen.
    beforeInsert: db => db.query(`delete from public.coach_mobility_choices_v1 where athlete_id = $1`, [ATH_A]),
    select: q => q(`select athlete_id from public.coach_mobility_choices_v1 where athlete_id = $1`, [ATH_A]),
    insert: (q, actor) => q(`insert into public.coach_mobility_choices_v1(athlete_id, coach_id, choices) values ($1,$2,'{"Squat":{"need":"x","ids":[]}}')`,
      [ATH_A, actor.name === 'coach B' ? COACH_B : COACH_A]),
    update: q => q(`update public.coach_mobility_choices_v1 set choices = '{"Squat":{"need":"y","ids":[]}}' where athlete_id = $1`, [ATH_A]),
    delete: q => q(`delete from public.coach_mobility_choices_v1 where athlete_id = $1`, [ATH_A]),
    all: q => q(`select athlete_id from public.coach_mobility_choices_v1`),
    expected: {
      'atlet A': { select: 'ser', insert: '42501', update: 'tom', delete: 'tom' },
      'atlet B': { select: 'tom', insert: '42501', update: 'tom', delete: 'tom' },
      'coach A': { select: 'ser', insert: 'ok', update: 'ok', delete: 'ok' },
      'coach B': { select: 'tom', insert: '42501', update: 'tom', delete: 'tom' },
      anon: { select: '42501', insert: '42501', update: '42501', delete: '42501' },
    },
  },
  tracking_daily_v1: {
    seed: async db => {
      await db.query(`insert into public.tracking_daily_v1(athlete_id, logged_date, sleep_quality, pain) values ($1,$2,4,0),($3,$2,3,0)`, [ATH_A, DAY, ATH_B])
    },
    select: q => q(`select athlete_id from public.tracking_daily_v1 where athlete_id = $1`, [ATH_A]),
    insert: q => q(`insert into public.tracking_daily_v1(athlete_id, logged_date, sleep_quality) values ($1,$2,5)`, [ATH_A, DAY_NEXT]),
    update: q => q(`update public.tracking_daily_v1 set pain = 2, pain_location = 'knæ' where athlete_id = $1`, [ATH_A]),
    delete: q => q(`delete from public.tracking_daily_v1 where athlete_id = $1`, [ATH_A]),
    all: q => q(`select athlete_id from public.tracking_daily_v1`),
    expected: {
      'atlet A': { select: 'ser', insert: 'ok', update: 'ok', delete: 'ok' },
      'atlet B': { select: 'tom', insert: '42501', update: 'tom', delete: 'tom' },
      'coach A': { select: 'ser', insert: '42501', update: 'tom', delete: 'tom' },
      'coach B': { select: 'tom', insert: '42501', update: 'tom', delete: 'tom' },
      anon: { select: '42501', insert: '42501', update: '42501', delete: '42501' },
    },
  },
}

// Resultatkoder: 'ser' = A's række kan læses, 'ok' = skrivningen ramte en række, 'tom' = ingen fejl men ingen række
// (politikken filtrerede), '42501' = afvist af grant eller politik, ellers Postgres' fejlkode.
function classify(op, result) {
  if (result.error) return result.error.code
  if (op === 'select') return result.rows.length ? 'ser' : 'tom'
  return result.affectedRows ? 'ok' : 'tom'
}

async function probe(db, table, actor, op) {
  const spec = TABLES[table]
  await db.exec('begin')
  try {
    if (op === 'insert' && spec.beforeInsert) await spec.beforeInsert(db)
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [actor.uid])
    await db.exec(`set local role ${actor.role}`)
    const q = async (sql, args = []) => {
      try { const r = await db.query(sql, args); return { rows: r.rows, affectedRows: r.affectedRows ?? 0 } }
      catch (e) { return { error: { code: e.code, message: e.message } } }
    }
    const result = await spec[op](q, actor)
    return { kind: classify(op, result), message: result.error?.message }
  } finally {
    await db.exec('rollback')
  }
}

async function visible(db, table, actor) {
  await db.exec('begin')
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [actor.uid])
    await db.exec(`set local role ${actor.role}`)
    const q = async (sql, args = []) => { try { return (await db.query(sql, args)).rows.map(r => r.athlete_id) } catch (e) { return e.code } }
    return TABLES[table].all(q)
  } finally { await db.exec('rollback') }
}

test('REQUIRED PGlite 3182: RLS-matrix for de fire nye tabeller, fem aktører, fire handlinger', { timeout: 600000 }, async t => {
  let PGlite
  try { ({ PGlite } = await import('@electric-sql/pglite')) }
  catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    assert.fail('REQUIRED GATE NOT RUN: @electric-sql/pglite unavailable')
  }
  const db = new PGlite()
  const lines = []
  try {
    await db.exec(FIXTURE)
    await db.query('insert into auth.users values ($1),($2),($3),($4)', [USER_A, USER_B, COACH_A, COACH_B])
    await db.query('insert into public.athletes values ($1,$2,$3),($4,$5,$6)', [ATH_A, USER_A, COACH_A, ATH_B, USER_B, COACH_B])
    await db.exec(WEEKLY_SQL)
    await db.exec(MEET_BASE_SQL)
    await db.exec(MEET_2948_SQL)
    await db.exec(CMC_SQL)
    await db.exec(TRACKING_SQL)
    for (const table of Object.keys(TABLES)) await TABLES[table].seed(db)

    const failures = []
    for (const table of Object.keys(TABLES)) {
      lines.push('', `### ${table}`, '', '| Aktør | select | insert | update | delete |', '|---|---|---|---|---|')
      for (const actor of ACTORS) {
        const cells = []
        for (const op of OPS) {
          const { kind, message } = await probe(db, table, actor, op)
          const expected = TABLES[table].expected[actor.name][op]
          const matches = expected.split(' eller ').includes(kind)
          cells.push(matches ? kind : `${kind} (ventet ${expected})`)
          if (!matches) failures.push(`${table} ${actor.name} ${op}: fik ${kind}, ventede ${expected}${message ? ` (${message})` : ''}`)
        }
        lines.push(`| ${actor.name} | ${cells.join(' | ')} |`)
      }
      // Lækagetjek: ingen aktør ser både A's og B's rækker; A og coach A ser kun A, B og coach B kun B.
      const expectVisible = { 'atlet A': [ATH_A], 'atlet B': [ATH_B], 'coach A': [ATH_A], 'coach B': [ATH_B] }
      for (const actor of ACTORS) {
        const seen = await visible(db, table, actor)
        if (actor.name === 'anon') {
          const ok = seen === '42501' || (Array.isArray(seen) && seen.length === 0)
          if (!ok) failures.push(`${table} anon ser rækker: ${JSON.stringify(seen)}`)
          lines.push(`| lækage anon | ${Array.isArray(seen) ? `${seen.length} rækker` : seen} | | | |`)
        } else {
          assert.ok(Array.isArray(seen), `${table} ${actor.name} select *: ${seen}`)
          const extra = seen.filter(a => !expectVisible[actor.name].includes(a))
          if (extra.length) failures.push(`${table} ${actor.name} ser fremmede rækker: ${extra.join(', ')}`)
        }
      }
      lines.push(`| lækage (select uden filter) | ${ACTORS.slice(0, 4).map(a => a.name).join(', ')} ser kun egne | | | |`)
    }

    // Målrettede huller ud over matricen.
    const extra = []
    const expect = async (label, actor, op, sql, args, want) => {
      const spec = { [op]: q => q(sql, args), expected: {} }
      TABLES.__extra = spec
      const { kind, message } = await probe(db, '__extra', actor, op)
      delete TABLES.__extra
      extra.push(`| ${label} | ${kind}${kind === want ? '' : ` (ventet ${want})`} |`)
      if (kind !== want) failures.push(`ekstra: ${label}: fik ${kind}, ventede ${want}${message ? ` (${message})` : ''}`)
    }
    const [athA, athB, coachA] = ACTORS
    await expect('weekly: atlet A flytter sin række til atlet B', athA, 'update',
      `update public.weekly_checkin_v1 set athlete_id = $1 where athlete_id = $2`, [ATH_B, ATH_A], '42501')
    await expect('weekly: atlet A opretter for atlet B', athA, 'insert',
      `insert into public.weekly_checkin_v1(athlete_id, week_start, energy) values ($1,$2,2)`, [ATH_B, MONDAY_NEXT], '42501')
    await expect('weekly: coach A retter atletens svar', coachA, 'update',
      `update public.weekly_checkin_v1 set energy = 1 where athlete_id = $1`, [ATH_A], 'tom')
    await expect('meet: atlet A indsætter som coach (entered_by = coach)', athA, 'insert',
      `insert into public.meet_results(athlete_id, meet_date, squat, total, entered_by) values ($1,$2,1,1,'coach')`, [ATH_A, DAY_NEXT], '42501')
    await expect('meet: atlet A indsætter uden entered_by (standard coach)', athA, 'insert',
      `insert into public.meet_results(athlete_id, meet_date, squat, total) values ($1,$2,1,1)`, [ATH_A, DAY_NEXT], '42501')
    await db.query(`insert into public.meet_results(athlete_id, meet_date, squat, total, entered_by) values ($1,$2,100,100,'athlete')`, [ATH_A, DAY_NEXT])
    await expect('meet: atlet A retter egen atletrække', athA, 'update',
      `update public.meet_results set squat = 101 where athlete_id = $1 and entered_by = 'athlete'`, [ATH_A], 'ok')
    await expect('meet: atlet A gør egen række til coachrække', athA, 'update',
      `update public.meet_results set entered_by = 'coach' where athlete_id = $1 and entered_by = 'athlete'`, [ATH_A], '42501')
    await expect('meet: atlet A flytter egen atletrække til atlet B', athA, 'update',
      `update public.meet_results set athlete_id = $1 where athlete_id = $2 and entered_by = 'athlete'`, [ATH_B, ATH_A], '42501')
    await expect('meet: atlet B retter A’s atletrække', athB, 'update',
      `update public.meet_results set squat = 1 where athlete_id = $1 and entered_by = 'athlete'`, [ATH_A], 'tom')
    await expect('meet: atlet A sletter egen atletrække', athA, 'delete',
      `delete from public.meet_results where athlete_id = $1 and entered_by = 'athlete'`, [ATH_A], 'tom')
    await expect('meet: coach A flytter A’s række til coach B’s atlet', coachA, 'update',
      `update public.meet_results set athlete_id = $1 where athlete_id = $2`, [ATH_B, ATH_A], '42501')
    await expect('cmc: coach A skriver i coach B’s navn for atlet A', coachA, 'update',
      `update public.coach_mobility_choices_v1 set coach_id = $1 where athlete_id = $2`, [COACH_B, ATH_A], '42501')
    await expect('cmc: coach A flytter rækken til atlet B', coachA, 'update',
      `update public.coach_mobility_choices_v1 set athlete_id = $1 where athlete_id = $2`, [ATH_B, ATH_A], '42501')
    await expect('tracking: atlet A flytter sin række til atlet B', athA, 'update',
      `update public.tracking_daily_v1 set athlete_id = $1 where athlete_id = $2`, [ATH_B, ATH_A], '42501')
    await expect('tracking: atlet A sætter source', athA, 'insert',
      `insert into public.tracking_daily_v1(athlete_id, logged_date, sleep_quality, source) values ($1,$2,5,'athlete_manual')`, [ATH_A, DAY_NEXT], '42501')
    await expect('tracking: coach A sletter atletens dag', coachA, 'delete',
      `delete from public.tracking_daily_v1 where athlete_id = $1`, [ATH_A], 'tom')
    lines.push('', '### Målrettede prøver ud over matricen', '', '| Prøve | Resultat |', '|---|---|', ...extra)

    const header = ['# RLS-matrix 3182 (PGlite, syntetiske id’er)', '',
      'Koder: ser = A’s række læses, ok = skrivningen ramte en række, tom = ingen fejl men ingen række (politikken filtrerede), 42501 = afvist af grant eller politik.',
      `Fejl i forhold til forventningen: ${failures.length}`]
    const markdown = [...header, ...lines, '', ...(failures.length ? ['## Afvigelser', '', ...failures.map(f => `- ${f}`)] : ['Ingen afvigelser.'])].join('\n') + '\n'
    if (process.env.RLS_MATRIX_OUT) writeFileSync(process.env.RLS_MATRIX_OUT, markdown)
    else t.diagnostic(markdown)
    assert.deepEqual(failures, [])
  } finally {
    await db.close()
  }
})
