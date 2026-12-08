// Ordre 3454: coachens laeseret til weekly_checkin_v1 proevet i PGlite med appens egne kald
// (sendWeekly, hentCheckinSignaler, gemCheckinSet) mod PostgREST-kopien. Skema: generalproevens kopi af prod
// plus migrationen 2944 (kopi i scripts/generalproeve/live). Kun syntetiske data, intet net, ingen produktion.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PostgrestClient } from '@supabase/postgrest-js'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../../../scripts/generalproeve/proeveDb.mjs'
import { listenPgRest } from '../../../e2e/pglite-postgrest.mjs'
import { sendWeekly } from '../checkin/weeklySend.mjs'
import { hentCheckinSignaler, gemCheckinSet, CHECKIN_DETECTOR } from '../coach/checkinSignal.mjs'

const { coach, athlete, otherCoach, otherAthlete } = PEOPLE
const mine = ATHLETES.mine
const other = ATHLETES.other
const WEEK = '2026-12-07'
const NEXT = '2026-12-14'
const draft = (extra = {}) => ({ sleep: '7.5', energy: '4', stress: '2', pain: '6', comment: 'Syntetisk kommentar', ...extra })

// coach_signal_actions findes ikke i generalproevens kopi; minimal syntetisk form med coachens egen markoer.
const SIGNAL_SQL = `create table public.coach_signal_actions (
  coach_id uuid not null, athlete_id uuid not null, detector text not null, signal_fingerprint text,
  acknowledged_at timestamptz, snoozed_until timestamptz, updated_at timestamptz,
  primary key (coach_id, athlete_id, detector));
  alter table public.coach_signal_actions enable row level security;
  grant select, insert, update on public.coach_signal_actions to authenticated;
  create policy egen on public.coach_signal_actions for all to authenticated
    using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));`

async function withApp(run) {
  const { db, rest } = await createRehearsalDb({ withExtra: false })
  const server = await listenPgRest(rest, 0)
  try {
    await db.exec(read('scripts/generalproeve/live/20261205171921_weekly_checkin_v1_2944.sql'))
    await db.exec(SIGNAL_SQL)
    const clientFor = person => {
      const headers = { apikey: 'anon-proeve', ...(person ? { Authorization: `Bearer tok-${person.id}` } : {}) }
      const c = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public', headers })
      return { from: table => c.from(table) }
    }
    await run({ db, clientFor })
  } finally { await server.close(); await db.close() }
}

test('weekly_checkin_v1 3454: coachen laeser egne atleters check-in via appens kald, ikke andres', { timeout: 120000 }, () => withApp(async ({ clientFor }) => {
  const sent = await sendWeekly({ client: clientFor(athlete), athleteId: mine, weekStart: WEEK, draft: draft() })
  assert.equal(sent.state, 'sent')
  const theirs = await sendWeekly({ client: clientFor(otherAthlete), athleteId: other, weekStart: WEEK, draft: draft({ pain: '1' }) })
  assert.equal(theirs.state, 'sent')

  const now = new Date()
  assert.deepEqual(Object.keys(await hentCheckinSignaler(clientFor(coach), coach.id, [mine, other], now)), [mine], 'coachen ser kun egen atlet')
  assert.deepEqual(Object.keys(await hentCheckinSignaler(clientFor(otherCoach), otherCoach.id, [mine, other], now)), [other])
  const signal = (await hentCheckinSignaler(clientFor(coach), coach.id, [mine], now))[mine]
  assert.equal(signal.week_start, WEEK)
  assert.equal(signal.pain, 6)
  assert.equal(signal.sent_at, sent.sentAt, 'signalets sendt-tid er den, atleten fik tilbage')

  const raw = await clientFor(coach).from('weekly_checkin_v1').select('athlete_id, sleep_hours, energy, stress, pain, comment').in('athlete_id', [mine, other])
  assert.equal(raw.error, null)
  assert.equal(raw.data.length, 1)
  assert.equal(raw.data[0].comment, 'Syntetisk kommentar')
  assert.equal(raw.data[0].sleep_hours, 7.5)

  // Anon og en atlet uden raekken ser intet; coachen kan ikke skrive eller slette i atletens check-in.
  const anon = await clientFor(null).from('weekly_checkin_v1').select('athlete_id')
  assert.deepEqual(anon.data ?? [], [])
  assert.equal((await hentCheckinSignaler(clientFor(null), coach.id, [mine], now))?.[mine], undefined)
  const coachWrite = await clientFor(coach).from('weekly_checkin_v1').update({ energy: 1 }).eq('athlete_id', mine).select('energy')
  assert.deepEqual(coachWrite.data ?? [], [], 'coachen kan ikke rette atletens svar')
  assert.equal((await sendWeekly({ client: clientFor(coach), athleteId: mine, weekStart: NEXT, draft: draft() })).state, 'error', 'coachen kan ikke oprette for atleten')
  const coachDelete = await clientFor(coach).from('weekly_checkin_v1').delete().eq('athlete_id', mine).select('athlete_id')
  assert.deepEqual(coachDelete.data ?? [], [])
  assert.equal((await clientFor(athlete).from('weekly_checkin_v1').select('energy').eq('athlete_id', mine)).data[0].energy, 4, 'svaret er uaendret')
}))

test('weekly_checkin_v1 3454: atleten laeser og skriver kun egen; sendt-tid saettes af serveren ved hver rettelse', { timeout: 120000 }, () => withApp(async ({ db, clientFor }) => {
  const me = clientFor(athlete)
  const first = await sendWeekly({ client: me, athleteId: mine, weekStart: WEEK, draft: draft() })
  assert.equal(first.state, 'sent')
  // Triggeren overstyrer sent_at ved hver rettelse, saa den gamle tid saettes med triggeren slaaet fra (kun i proeven).
  await db.exec(`alter table public.weekly_checkin_v1 disable trigger weekly_checkin_v1_touch;
    update public.weekly_checkin_v1 set sent_at = now() - interval '3 days', updated_at = now() - interval '3 days';
    alter table public.weekly_checkin_v1 enable trigger weekly_checkin_v1_touch;`)
  const old = Date.parse((await db.query('select sent_at from public.weekly_checkin_v1')).rows[0].sent_at)

  const again = await sendWeekly({ client: me, athleteId: mine, weekStart: WEEK, draft: draft({ energy: '5' }) })
  assert.equal(again.state, 'sent')
  assert.ok(Date.parse(again.sentAt) > old + 2 * 86400000, 'rettelse giver ny sendt-tid fra triggeren')
  const rows = (await db.query('select energy, sent_at, updated_at from public.weekly_checkin_v1')).rows
  assert.equal(rows.length, 1, 'en raekke pr. uge')
  assert.equal(rows[0].energy, 5)
  assert.ok(Date.parse(rows[0].sent_at) > old + 2 * 86400000)

  // Sendt-tid i selve kaldet ignoreres: serveren vinder.
  const forged = await me.from('weekly_checkin_v1').update({ energy: 2, sent_at: '2020-01-01T00:00:00Z' }).eq('athlete_id', mine).eq('week_start', WEEK).select('sent_at')
  assert.ok(Date.parse(forged.data[0].sent_at) > Date.parse('2026-01-01'))

  // Atleten kan ikke skrive for andre eller flytte raekken.
  assert.equal((await sendWeekly({ client: me, athleteId: other, weekStart: WEEK, draft: draft() })).state, 'error', 'ikke for en andens atlet')
  const move = await me.from('weekly_checkin_v1').update({ week_start: NEXT }).eq('athlete_id', mine).eq('week_start', WEEK)
  assert.ok(move.error, 'uge kan ikke flyttes')
  assert.equal(move.error.code, '42501')
  const del = await me.from('weekly_checkin_v1').delete().eq('athlete_id', mine).select('athlete_id')
  assert.deepEqual(del.data ?? [], [], 'ingen sletning for atleten')

  // Den anden atlet ser ikke min raekke og har sin egen.
  assert.equal((await sendWeekly({ client: clientFor(otherAthlete), athleteId: other, weekStart: WEEK, draft: draft() })).state, 'sent')
  assert.deepEqual((await clientFor(otherAthlete).from('weekly_checkin_v1').select('athlete_id')).data.map(r => r.athlete_id), [other])
  assert.deepEqual((await me.from('weekly_checkin_v1').select('athlete_id')).data.map(r => r.athlete_id), [mine])
}))

test('weekly_checkin_v1 3454: coachens laest-markoer virker mod sendt-tid, og kun coachens egen', { timeout: 120000 }, () => withApp(async ({ db, clientFor }) => {
  await sendWeekly({ client: clientFor(athlete), athleteId: mine, weekStart: WEEK, draft: draft() })
  const c = clientFor(coach)
  const t0 = new Date()
  assert.ok((await hentCheckinSignaler(c, coach.id, [mine], t0))[mine])
  assert.equal(await gemCheckinSet(c, coach.id, mine, new Date(Date.now() + 1000)), true)
  assert.deepEqual(await hentCheckinSignaler(c, coach.id, [mine], t0), {}, 'set efter afsendelsen skjuler signalet')
  await db.exec(`update public.coach_signal_actions set acknowledged_at = now() - interval '1 hour'`)
  assert.equal((await sendWeekly({ client: clientFor(athlete), athleteId: mine, weekStart: WEEK, draft: draft({ energy: '3' }) })).state, 'sent')
  assert.ok((await hentCheckinSignaler(c, coach.id, [mine], new Date()))[mine], 'rettelse goer signalet nyt')
  assert.equal(await gemCheckinSet(clientFor(otherCoach), coach.id, mine, new Date()), false)
  assert.equal(CHECKIN_DETECTOR, 'entropi2_checkin_set')
}))
