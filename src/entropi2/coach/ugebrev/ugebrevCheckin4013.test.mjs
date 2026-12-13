import test from 'node:test'
import assert from 'node:assert/strict'
import { readWeeklyLetter } from './readWeeklyLetter.mjs'

// Kun opdigtede data. Ingen readiness_logs, kun ugens check-in og dagsregistreringer.
function fixture({ weekly, daily, hide = [] } = {}) {
  const tables = { readiness_logs: [], weekly_checkin_v1: weekly, tracking_daily_v1: daily }
  const database = { from: table => {
    const q = Object.fromEntries(['select', 'eq', 'gte', 'lte', 'order'].map(m => [m, () => q]))
    const result = hide.includes(table) ? { error: { code: '42P01' } } : { data: tables[table] ?? [] }
    q.range = async () => result; q.limit = async () => result
    return q } }
  return { enabled: true, database, now: () => new Date('2026-12-10T12:00:00Z'),
    getScope: () => ({ role: 'coach', ownerId: 'synthetic-owner', athleteId: 'synthetic-athlete' }) }
}
const weekly = [{ athlete_id: 'synthetic-athlete', week_start: '2026-12-07', sleep_hours: 7.5, energy: 4, stress: 2, pain: 3,
  comment: 'Fin uge, men  lidt stiv i ryggen.', sent_at: '2026-12-09T08:00:00Z' }]
const daily = [{ athlete_id: 'synthetic-athlete', logged_date: '2026-12-09', sleep_quality: 4, pain: 3 }]

test('kun check-in giver et udkast med søvn, energi, stress og kommentar', async () => {
  const m = await readWeeklyLetter(fixture({ weekly, daily }))
  assert.equal(m.state, 'ready')
  assert.match(m.text, /søvn 7,5 t/); assert.match(m.text, /energi 4\/5/); assert.match(m.text, /stress 2\/5/)
  assert.match(m.text, /smerte 3\/10/); assert.match(m.text, /Fin uge, men lidt stiv i ryggen\./)
  assert.match(m.text, /søvnkvalitet 4\/5/); assert.doesNotMatch(m.text, /Ingen kendte registreringer/)
  assert.equal(m.context.find(c => c.id === 'checkin').energy, 4)
})

test('mangler tabellerne, er opførslen som før', async () => {
  const m = await readWeeklyLetter(fixture({ weekly, daily, hide: ['weekly_checkin_v1', 'tracking_daily_v1'] }))
  assert.equal(m.state, 'empty')
  const noDaily = await readWeeklyLetter(fixture({ weekly, hide: ['tracking_daily_v1'] }))
  assert.equal(noDaily.state, 'ready'); assert.match(noDaily.text, /energi 4\/5/)
})

test('check-in for en anden atlet eller med ugyldige tal bruges ikke', async () => {
  assert.equal((await readWeeklyLetter(fixture({ weekly: [{ ...weekly[0], athlete_id: 'other' }] }))).state, 'empty')
  assert.equal((await readWeeklyLetter(fixture({ weekly: [{ ...weekly[0], energy: 9 }] }))).state, 'error')
})
