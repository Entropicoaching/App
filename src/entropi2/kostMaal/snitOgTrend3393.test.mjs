import test from 'node:test'
import assert from 'node:assert/strict'
import { nutritionWeek } from './nutritionWeek.mjs'
import { weekText } from '../nutrition/weekText.mjs'
import { MIN_AVERAGE_DAYS } from '../nutrition/weekSummary.mjs'
import { nutritionTrend } from '../tracking/nutritionTrend.mjs'

// 3393: syntetiske data. Samme antal loggede dage giver samme svar i
// kostMaal/nutritionWeek og weekText, og gamle logdage giver ingen trend.
const today = '2026-11-02'
const day = (end, i) => new Date(Date.parse(end + 'T00:00:00Z') - i * 86400000).toISOString().slice(0, 10)
const rows = count => Array.from({ length: count }, (_, i) => ({ id: `meal-${i}`, athlete_id: 'synthetic-1',
  date: day(today, i), meal: 'Synthetic meal', kcal: 2430, protein: 152 }))
const props = count => ({ enabled: true, athlete: { id: 'synthetic-1', kcal_target: 2400, protein_target: 160 }, today,
  session: { user: { id: 'synthetic-coach' } },
  readContext: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-1'] },
  coachNutrition: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-1'],
    from: day(today, 6), through: today, state: 'ready', complete: true, targets: [], rows: rows(count) } })

test('3393: one shared average threshold in nutritionWeek and weekText', () => {
  assert.equal(MIN_AVERAGE_DAYS, 2)
  for (let count = 0; count <= 7; count++) {
    const week = nutritionWeek(props(count))
    const text = weekText(rows(count), { kcal: 2400, protein: 160 }, today, { compact: true })
    const textAverage = !text.includes('for få dage til et gennemsnit')
    assert.equal(week !== null, textAverage, `${count} dage: ${text}`)
    assert.equal(textAverage, count >= MIN_AVERAGE_DAYS)
    if (week) assert.equal(week.days, count)
  }
})

test('3393: logged days older than 14 days give no protein trend', () => {
  const goals = { kcal_target: 2400, protein_target: 160 }
  const low = end => Array.from({ length: 7 }, (_, i) => ({ date: day(end, i), meal: 'Synthetic meal', kcal: 2000, protein: 50, carb: 250, fat: 70 }))
  assert.equal(nutritionTrend(low(today), goals, today).signal, 'lavt protein')
  // Newest log 14 days back: none of the seven is inside the window.
  const stale = nutritionTrend(low(day(today, 14)), goals, today)
  assert.equal(stale.signal, null)
  assert.equal(stale.recent.loggedDays, 0)
  assert.deepEqual(stale.recent.dates, [])
  // Window edge: the 14th day back (today - 13) still counts, today - 14 does not.
  const edge = nutritionTrend(low(day(today, 7)), goals, today)
  assert.deepEqual(edge.recent.dates, [day(today, 13), day(today, 12), day(today, 11), day(today, 10), day(today, 9), day(today, 8), day(today, 7)])
  assert.equal(edge.signal, 'lavt protein')
  const outside = nutritionTrend(low(day(today, 8)), goals, today)
  assert.equal(outside.recent.loggedDays, 6)
  assert.equal(outside.signal, null)
})
