// Ordre 3450: athletes.notes lukkes for atleten med kolonnerettigheder; coachen bruger to funktioner.
// Skemaet er generalprøvens kopi af produktion. Kun syntetiske brugere og tekster, ingen net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../../../scripts/generalproeve/proeveDb.mjs'

const UP = 'supabase/sql/udkast/20261208120000_athletes_notes_coach_only_3450_DRAFT.sql'
const DOWN = 'supabase/sql/udkast/20261208120000_athletes_notes_coach_only_3450_DRAFT_ROLLBACK.sql'
const { coach, athlete, otherCoach, otherAthlete } = PEOPLE
const { mine, other, unclaimed } = ATHLETES
const NOTE = 'Syntetisk coachnote 3450'

async function withDb(run) {
  const { db } = await createRehearsalDb({ withExtra: false })
  try {
    await db.query('update public.athletes set notes = $1 where id in ($2, $3)', [NOTE, mine, other])
    const query = (sql, args = []) => db.query(sql, args)
    const as = async (person, role = 'authenticated') => {
      await db.exec('reset role')
      await query("select set_config('request.jwt.claim.sub', $1, false)", [person?.id || ''])
      await query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(person ? { sub: person.id, email: person.email, role } : { role })])
      await db.exec(`set role ${role}`)
    }
    const columns = (await query(`select string_agg(column_name, ', ' order by ordinal_position) c from information_schema.columns
      where table_schema = 'public' and table_name = 'athletes' and column_name <> 'notes'`)).rows[0].c
    await run({ db, query, as, columns, up: async () => { await db.exec('reset role'); await db.exec(read(UP)) },
      down: async () => { await db.exec('reset role'); await db.exec(read(DOWN)) } })
  } finally { await db.close() }
}
const denied = promise => assert.rejects(promise, error => error?.code === '42501')

test('3450 foer: atleten laeser coachens notes paa egen raekke (hullet fra 3422)', { timeout: 120000 }, () => withDb(async ({ query, as }) => {
  await as(athlete)
  assert.deepEqual((await query('select notes from public.athletes where id = $1', [mine])).rows, [{ notes: NOTE }])
}))

test('3450 efter: atleten ser ikke notes, men alle egne felter; coachen laeser og gemmer via funktion', { timeout: 120000 }, () => withDb(async ({ query, as, up, columns }) => {
  await up()

  await as(athlete)
  await denied(query('select notes from public.athletes where id = $1', [mine]))
  await denied(query('select * from public.athletes where id = $1', [mine]))
  const own = (await query(`select ${columns} from public.athletes where user_id = $1`, [athlete.id])).rows
  assert.equal(own.length, 1, 'atletens egen raekke med alle felter undtagen notes')
  assert.equal(own[0].id, mine)
  assert.equal(own[0].kcal_target, 2800)
  assert.equal('notes' in own[0], false)
  assert.deepEqual((await query(`select ${columns} from public.athletes where id = $1`, [other])).rows, [], 'ikke en andens raekke')
  assert.deepEqual((await query('select * from public.coach_athlete_notes_v1()')).rows, [], 'atleten er ikke coach')
  await assert.rejects(query('select public.set_athlete_notes_v1($1, $2, $3)', [mine, NOTE, 'atlet skriver']), e => e?.code === 'P0002')
  assert.equal((await query('update public.athletes set kcal_target = 1 where id = $1', [mine])).affectedRows, 0)
  // Atletens egne logs bygger paa athletes_select via email; de virker stadig.
  await query("insert into public.meal_logs (athlete_id, meal, kcal) values ($1, 'Syntetisk', 500)", [mine])
  assert.equal((await query('select count(*)::int n from public.meal_logs where athlete_id = $1', [mine])).rows[0].n, 1)

  await as(coach)
  await denied(query('select notes from public.athletes where id = $1', [mine]))
  const notes = (await query('select athlete_id, notes from public.coach_athlete_notes_v1() order by athlete_id')).rows
  assert.deepEqual(notes.map(r => r.athlete_id).sort(), [mine, unclaimed, ATHLETES.coachSelf].sort(), 'kun egne atleter')
  assert.equal(notes.find(r => r.athlete_id === mine).notes, NOTE)
  assert.equal((await query('select public.set_athlete_notes_v1($1, $2, $3) n', [mine, NOTE, NOTE + ' ny'])).rows[0].n, NOTE + ' ny')
  await assert.rejects(query('select public.set_athlete_notes_v1($1, $2, $3)', [mine, NOTE, 'forældet']), e => e?.code === 'P0002', 'sammenligning med gammel tekst')
  assert.equal((await query('select public.set_athlete_notes_v1($1, null, $2) n', [unclaimed, 'foerste'])).rows[0].n, 'foerste')
  await assert.rejects(query('select public.set_athlete_notes_v1($1, $2, $3)', [other, NOTE, 'fremmed']), e => e?.code === 'P0002')
  assert.equal((await query('update public.athletes set kcal_target = 2900 where id = $1', [mine])).affectedRows, 1, 'coachens andre opdateringer uaendrede')
  assert.equal((await query(`select ${columns} from public.athletes order by id`)).rows.length, 3)

  await as(otherCoach)
  assert.deepEqual((await query('select athlete_id from public.coach_athlete_notes_v1()')).rows, [{ athlete_id: other }])
  await as(otherAthlete)
  assert.deepEqual((await query('select * from public.coach_athlete_notes_v1()')).rows, [])
  await as(null, 'anon')
  await denied(query('select notes from public.athletes'))
  await denied(query('select * from public.coach_athlete_notes_v1()'))
  assert.deepEqual((await query('select id from public.athletes')).rows, [])

  await as(coach)
  assert.equal((await query('select notes from public.coach_athlete_notes_v1() where athlete_id = $1', [mine])).rows[0].notes, NOTE + ' ny')
}))

test('3450 rollback: alt som foer, atleten kan igen laese notes', { timeout: 120000 }, () => withDb(async ({ query, as, up, down }) => {
  await up()
  await down()
  await as(athlete)
  assert.deepEqual((await query('select notes from public.athletes where id = $1', [mine])).rows, [{ notes: NOTE }])
  assert.equal((await query('select * from public.athletes where id = $1', [mine])).rows.length, 1)
  await assert.rejects(query('select * from public.coach_athlete_notes_v1()'), e => e?.code === '42883')
}))
