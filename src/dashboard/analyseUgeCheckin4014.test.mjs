import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AnalyseWeekContent } from './AnalyseUgeevaluering.mjs'
import { readAnalyseWeek, extraLines } from './analyseUgeData.mjs'

const athleteId = 'synthetic-athlete', asOf = '2026-12-06'
const source = rows => ({ athleteId, state: 'ready', complete: true, rows })
const batch = extras => ({ coachId: 'synthetic-coach', athleteId, asOf, extras,
  sources: Object.fromEntries(['training', 'nutrition', 'weight', 'readiness'].map(key => [key, source([])])) })
const render = b => renderToStaticMarkup(h(AnalyseWeekContent, { enabled: true, athleteId, asOf, batch: b }))
const checkin = { athlete_id: athleteId, week_start: '2026-11-30', sleep_hours: 7.5, energy: 4, stress: 2, pain: 1, sent_at: '2026-12-05T08:00:00Z' }
const daily = [{ athlete_id: athleteId, logged_date: '2026-12-04', sleep_quality: 4, pain: null },
  { athlete_id: athleteId, logged_date: '2026-12-05', sleep_quality: 3, pain: 2 }]

const clientWith = respond => ({ from: table => {
  const q = { select: () => q, eq: () => q, gte: () => q, lt: () => q, lte: () => q, order: () => q, limit: () => q,
    then: res => res(respond(table)) }
  return q } })

test('kun check-in giver check-in-linjen og ikke tom-teksten', () => {
  const html = render(batch({ checkin, daily: [] }))
  assert.match(html, /Check-in uge 49: søvn 7,5 t, energi 4\/5, stress 2\/5, smerte 1\/10/)
  assert.doesNotMatch(html, /Ingen registreringer i perioden/)
  assert.doesNotMatch(html, /Dagstjek/)
})
test('kun dagstjek giver dagstjek-linjen', () => {
  const html = render(batch({ checkin: null, daily }))
  assert.match(html, /Dagstjek: 2 dage med søvnkvalitet, 1 med smerte/)
  assert.doesNotMatch(html, /Ingen registreringer i perioden/)
})
test('alle tre kilder tomme viser tom-teksten', () => {
  for (const extras of [undefined, { checkin: null, daily: [] }]) {
    const html = render(batch(extras))
    assert.match(html, /Ingen registreringer i perioden/); assert.doesNotMatch(html, /Check-in uge|Dagstjek/)
  }
})
test('manglende tabel er tom kilde, ikke fejl', async () => {
  const client = clientWith(table => ['weekly_checkin_v1', 'tracking_daily_v1'].includes(table)
    ? { data: null, error: { code: 'PGRST205', message: 'could not find the table' } } : { data: [], error: null })
  const result = await readAnalyseWeek(client, { coachId: 'c', athleteId, asOf })
  assert.deepEqual(result.extras, { checkin: null, daily: [] })
  assert.ok(Object.values(result.sources).every(s => s.state === 'ready'))
  assert.deepEqual(extraLines(result.extras), [])
})
test('usendt check-in og fremmede rækker ignoreres', async () => {
  const rows = { weekly_checkin_v1: [{ ...checkin, sent_at: null }, { ...checkin, athlete_id: 'other' }], tracking_daily_v1: [{ ...daily[0], athlete_id: 'other' }] }
  const result = await readAnalyseWeek(clientWith(table => ({ data: rows[table] ?? [], error: null })), { coachId: 'c', athleteId, asOf })
  assert.deepEqual(result.extras, { checkin: null, daily: [] })
})
