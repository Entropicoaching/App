import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from './athleteMeetModel.mjs'
import { meetResultRow, plansFromMeetPlan } from './athleteMeetSend.mjs'

// Ordre 3781: "Kun bænkpres" viste "Foreløbig sum ... kræver alle tre løft", mens coachen fik total sendt.
const ROW = { meet_type: 'bench', squat1: 180, squat2: 190, squat3: 200, bench1: 95, bench2: 100, bench3: 105,
  dead1: 220, dead2: 230, dead3: 240 }
const pending = ['pending', 'pending', 'pending']

test('3781: bænk-stævne med afgjorte forsøg viser samme total, som sendes til coachen', () => {
  const plans = plansFromMeetPlan(ROW)
  const results = { squat: pending, bench: ['good', 'good', 'miss'], deadlift: pending }
  assert.deepEqual(summarize(plans, results), { status: 'total', best: { squat: null, bench: 100, deadlift: null }, sum: 100 })
  assert.equal(meetResultRow(plans, results).total, 100)
  assert.equal(summarize(plans, { ...results, bench: ['good', 'pending', 'pending'] }).status, 'provisional-total')
  assert.equal(summarize(plans, { ...results, bench: ['miss', 'miss', 'miss'] }).status, 'no-total')
  assert.equal(summarize(plans, { ...results, bench: pending }).status, 'empty')
})

test('3781: sbd-stævne kræver stadig alle tre løft; ingen plan giver aldrig total', () => {
  const plans = plansFromMeetPlan({ ...ROW, meet_type: 'sbd' })
  const results = { squat: ['good', 'miss', 'miss'], bench: ['good', 'miss', 'miss'], deadlift: ['miss', 'miss', 'miss'] }
  assert.equal(summarize(plans, results).status, 'no-total')
  assert.equal(summarize(plans, { ...results, deadlift: ['good', 'pending', 'pending'] }).status, 'provisional-total')
  assert.equal(summarize(plansFromMeetPlan(null), { squat: pending, bench: pending, deadlift: pending }).status, 'empty')
  const broken = { ...plansFromMeetPlan(ROW), squat: { status: 'error' } }
  assert.equal(summarize(broken, { squat: pending, bench: ['good', 'miss', 'miss'], deadlift: pending }).status, 'partial')
})
