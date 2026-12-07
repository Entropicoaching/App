import test from 'node:test'
import assert from 'node:assert/strict'
import { fakeBackend } from '../u7/fakeBackend.fixture.mjs'
import { readOwnTracking } from '../tracking/readOwnTracking.mjs'
import { readAthleteU3Shared } from './readAthleteU3.mjs'
import { readDaily } from '../u7/dayData.mjs'
import { hentAlleSider } from '../../fremgangLogs.js'
import { addCalendarDays } from '../../calendarDate.js'

// Ordre 3135: Udvikling (Fremgang) skal ikke læse det samme flere gange. 3134 målte 11 kald ved ét tryk.
const A = 'atlet-syntetisk-3135'
const day = '2026-11-10'
const antal = (f, table) => f.calls.filter(c => c.table === table).length
const tabeller = () => ({
  readiness_logs: [{ id: 'r1', athlete_id: A, logged_date: addCalendarDays(day, -3), readiness_score: 72, sleep_hours: 7, energy: 3, motivation: 3, stress: 2, soreness_level: 2 }],
  meal_logs: [], weeks: [], exercise_logs: [], tracking_daily_v1: [],
})

test('3135 d: readiness_logs læses én gang, selv når Egne tal og ugekortet åbner samtidig', async () => {
  const f = fakeBackend({ tables: tabeller() })
  const [spor, l4] = await Promise.all([
    readOwnTracking({ enabled: true, athleteId: A, day, client: f.client }),
    readAthleteU3Shared(f.client, A, day),
  ])
  assert.equal(antal(f, 'readiness_logs'), 1)
  assert.equal(spor.status, 'ready')
  assert.deepEqual(spor.dailyRows.map(r => r.logged_date), [addCalendarDays(day, -3)])
  assert.deepEqual(l4.readiness.rows.map(r => r.readiness_score), [72])
})

test('3135 a: kendte uger og måltider læses ikke igen', async () => {
  const f = fakeBackend({ tables: tabeller() })
  const weeks = [{ id: 'w1', week_number: 7, start_date: '2026-11-09', block_name: 'Base', athlete_id: A, sessions: [{ id: 's1', exercises: [{ id: 'e1', name: 'Squat', sets: 3 }] }] }]
  const meals = [{ id: 'm1', date: '2026-11-09', meal: 'Frokost', kcal: 800, protein: 50, carb: 80, fat: 20 }]
  const l4 = await readAthleteU3Shared(f.client, A, day, { known: { weeks, meals } })
  assert.equal(antal(f, 'weeks'), 0)
  assert.equal(antal(f, 'meal_logs'), 0)
  assert.deepEqual(l4.weeks.rows.map(w => w.id), ['w1'])
  assert.deepEqual(l4.meals.rows.map(m => m.id), ['m1'])
})

test('3135 c: tracking_daily_v1 læses uden skemaprøve; manglende tabel huskes', async () => {
  const f = fakeBackend({ tables: tabeller() })
  const svar = await readDaily({ client: f.client, athleteId: A, from: addCalendarDays(day, -6), to: day })
  assert.equal(svar.state, 'ready')
  assert.equal(antal(f, 'tracking_daily_v1'), 1)
  const g = fakeBackend({ missing: ['tracking_daily_v1'] })
  assert.deepEqual(await readDaily({ client: g.client, athleteId: A, from: '2026-11-01', to: '2026-11-07' }), { state: 'missing', rows: [] })
  assert.equal(antal(g, 'tracking_daily_v1'), 1)
  assert.deepEqual(await readDaily({ client: g.client, athleteId: A, from: '2026-11-02', to: '2026-11-08' }), { state: 'missing', rows: [] })
  assert.equal(antal(g, 'tracking_daily_v1'), 1)
})

test('3135 b: hentAlleSider stopper stadig kun på en tom side (en kort side kan være serverens Max rows)', async () => {
  let kald = 0
  const svar = await hentAlleSider(async () => { kald++; return { data: kald === 1 ? [{ id: 1 }, { id: 2 }] : [], error: null } }, 1000)
  assert.equal(kald, 2)
  assert.equal(svar.data.length, 2)
})
