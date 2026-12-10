// Ordre 2958: atletens bekræftede forsøg skrives til meet_results med entered_by 'athlete'. Syntetiske id'er.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { createHost, descendants, memoryStorage, textContent } from '../../checkin/syntheticReact.mjs'
import { meetResultRow, plansFromMeetPlan, sendMeetResults } from './athleteMeetSend.mjs'
import { draftKey, loadDraft } from './athleteMeetDraft.mjs'
import { planFingerprint, readPlans } from './athleteMeetModel.mjs'

const ATHLETE = '29580000-0000-4000-8000-000000000001'
const DAY = '2026-12-05'
const PLAN_ROW = { athlete_id: ATHLETE, meet_type: 'sbd', squat1: 140, squat2: 150, squat3: '157.5',
  bench1: 85, bench2: 90, bench3: 95, dead1: 170, dead2: 180, dead3: 190 }
const plans = plansFromMeetPlan(PLAN_ROW)
const results = { squat: ['good', 'good', 'miss'], bench: ['good', 'miss', 'good'], deadlift: ['good', 'good', 'pending'] }

// Kædeklient, der husker hvert kald og svarer pr. operation.
function fakeClient(answers = {}) {
  const calls = []
  return { calls, from(table) {
    const call = { table, op: 'select', filters: [] }
    calls.push(call)
    const chain = {
      select(columns) { if (call.op === 'select') call.columns = columns; else call.returning = columns; return chain },
      insert(values) { call.op = 'insert'; call.values = values; return chain },
      update(values) { call.op = 'update'; call.values = values; return chain },
      eq(column, value) { call.filters.push([column, value]); return chain },
      then(resolve, reject) {
        const answer = answers[call.op]
        return Promise.resolve(typeof answer === 'function' ? answer(call) : answer ?? { data: [], error: null }).then(resolve, reject)
      },
    }
    return chain
  } }
}

test('2958: coachens meet_plans bliver til planer, og kun godkendte forsøg tæller', () => {
  assert.deepEqual(plans.squat.attempts, [140, 150, 157.5])
  assert.equal(plansFromMeetPlan({ ...PLAN_ROW, dead3: null }).deadlift.status, 'empty')
  assert.deepEqual(meetResultRow(plans, results), { meet_type: 'sbd', squat: 150, bench: 95, deadlift: 180, total: 425 })
  assert.deepEqual(meetResultRow(plans, { ...results, bench: ['miss', 'miss', 'miss'] }),
    { meet_type: 'sbd', squat: 150, bench: null, deadlift: 180, total: null })
  const benchOnly = plansFromMeetPlan({ bench1: 85, bench2: 90, bench3: 95 })
  assert.deepEqual(meetResultRow(benchOnly, { ...results, squat: ['pending', 'pending', 'pending'] }),
    { meet_type: 'bench', squat: null, bench: 95, deadlift: null, total: 95 })
  assert.equal(meetResultRow(plans, { squat: ['miss', 'pending', 'pending'], bench: ['pending', 'pending', 'pending'], deadlift: ['pending', 'pending', 'pending'] }), null)
})

test('3462: Kun bænkpres viser og sender kun bænk, selv med gamle squat- og dead-forsøg i planen', () => {
  const benchMeet = plansFromMeetPlan({ ...PLAN_ROW, meet_type: 'bench' })
  assert.equal(benchMeet.squat.status, 'empty')
  assert.equal(benchMeet.deadlift.status, 'empty')
  assert.deepEqual(benchMeet.bench.attempts, [85, 90, 95])
  assert.deepEqual(meetResultRow(benchMeet, results), { meet_type: 'bench', squat: null, bench: 95, deadlift: null, total: 95 })
})

test('2958: første afsendelse indsætter med entered_by athlete', async () => {
  const client = fakeClient({ insert: { data: [{ id: 'ny' }], error: null } })
  assert.deepEqual(await sendMeetResults({ client, athleteId: ATHLETE, meetDate: DAY, plans, results }), { status: 'sent' })
  const [read, write] = client.calls
  assert.equal(read.columns, 'id, entered_by')
  assert.deepEqual(read.filters, [['athlete_id', ATHLETE], ['meet_date', DAY]])
  assert.equal(write.op, 'insert')
  assert.deepEqual(write.values, { athlete_id: ATHLETE, meet_date: DAY, meet_type: 'sbd', squat: 150, bench: 95, deadlift: 180, total: 425, entered_by: 'athlete' })
})

test('2958: egen række rettes kun på id og entered_by athlete; coachens række røres aldrig', async () => {
  const own = fakeClient({ select: { data: [{ id: 'egen', entered_by: 'athlete' }], error: null }, update: { data: [{ id: 'egen' }], error: null } })
  assert.equal((await sendMeetResults({ client: own, athleteId: ATHLETE, meetDate: DAY, plans, results })).status, 'sent')
  assert.equal(own.calls[1].op, 'update')
  assert.deepEqual(own.calls[1].filters, [['id', 'egen'], ['athlete_id', ATHLETE], ['entered_by', 'athlete']])
  assert.equal(own.calls[1].values.entered_by, undefined)
  for (const rows of [[{ id: 'c', entered_by: 'coach' }], [{ id: 'c' }], [{ id: 'egen', entered_by: 'athlete' }, { id: 'c', entered_by: 'coach' }]]) {
    const client = fakeClient({ select: { data: rows, error: null } })
    assert.equal((await sendMeetResults({ client, athleteId: ATHLETE, meetDate: DAY, plans, results })).status, 'coach')
    assert.equal(client.calls.length, 1)
  }
  // Coachen overtog rækken mellem læsning og rettelse: 0 rækker rettet.
  const taken = fakeClient({ select: { data: [{ id: 'egen', entered_by: 'athlete' }], error: null }, update: { data: [], error: null } })
  assert.equal((await sendMeetResults({ client: taken, athleteId: ATHLETE, meetDate: DAY, plans, results })).status, 'coach')
})

test('2958: mangler kolonnen, er det ren kladde; andre fejl er rolige fejl uden skrivning', async () => {
  for (const error of [{ code: '42703', message: 'column meet_results.entered_by does not exist' }, { code: 'PGRST204', message: "Could not find the 'entered_by' column" }]) {
    assert.equal((await sendMeetResults({ client: fakeClient({ select: { data: null, error } }), athleteId: ATHLETE, meetDate: DAY, plans, results })).status, 'unavailable')
    assert.equal((await sendMeetResults({ client: fakeClient({ insert: { data: null, error } }), athleteId: ATHLETE, meetDate: DAY, plans, results })).status, 'unavailable')
  }
  assert.equal((await sendMeetResults({ client: fakeClient({ insert: { data: null, error: { code: '42501', message: 'rls' } } }), athleteId: ATHLETE, meetDate: DAY, plans, results })).status, 'error')
  assert.equal((await sendMeetResults({ client: fakeClient({ select: () => { throw new Error('net') } }), athleteId: ATHLETE, meetDate: DAY, plans, results })).status, 'error')
  const none = fakeClient()
  assert.equal((await sendMeetResults({ client: none, athleteId: ATHLETE, meetDate: DAY, plans, results: { squat: ['miss', 'miss', 'miss'], bench: ['pending', 'pending', 'pending'], deadlift: ['pending', 'pending', 'pending'] } })).status, 'empty')
  // Ordre 3566: alle markerede forsøg ugyldige slår dagen op for at rette en sendt række; uden række skrives intet.
  assert.deepEqual(none.calls.map(c => c.op), ['select'])
})

const component = new URL('./AthleteMeetDay.mjs', import.meta.url).href
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === component)
    return { url: new URL('../../checkin/syntheticReact.mjs', import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { default: AthleteMeetDay } = await import('./AthleteMeetDay.mjs')

test('2958: Send til coach gemmer kladden først, og en fejl bevarer forsøgene', async () => {
  const storage = memoryStorage()
  const sent = []
  let answer = { status: 'error' }
  const host = createHost(AthleteMeetDay, { enabled: true, athleteId: ATHLETE, meetId: DAY, planRevision: 'p1', plans, storage,
    onSend: async value => { sent.push(structuredClone(value.results)); return answer } })
  const nodes = () => descendants(host.tree)
  const good = index => { nodes().filter(n => n.type === 'fieldset')[index].children.flatMap(descendants)
    .find(n => n.type === 'input' && n.props.value === 'good').props.onChange(); host.render() }
  const sendButton = () => nodes().find(n => n.type === 'button' && textContent(n) === 'Send til coach')
  good(0); good(1)
  assert.ok(sendButton())
  assert.doesNotMatch(textContent(host.tree), /sendes ikke til din coach/)
  await sendButton().props.onClick(); host.render()
  assert.equal(sent.length, 1)
  assert.deepEqual(sent[0].squat, ['good', 'good', 'pending'])
  assert.match(textContent(host.tree), /kunne ikke sendes lige nu\. De er gemt her på telefonen/)
  const draft = loadDraft(draftKey(ATHLETE, DAY, 'p1'), planFingerprint(readPlans(plans)), storage)
  assert.equal(draft.status, 'saved'); assert.deepEqual(draft.results.squat, ['good', 'good', 'pending'])
  assert.equal(nodes().filter(n => n.type === 'input' && n.props.checked && n.props.value === 'good').length, 2)
  answer = { status: 'sent' }
  await sendButton().props.onClick(); host.render()
  assert.match(textContent(host.tree), /Sendt til din coach/)
  good(2)
  assert.doesNotMatch(textContent(host.tree), /Sendt til din coach/)
  // Uden onSend er det kladden som før.
  const plain = createHost(AthleteMeetDay, { enabled: true, athleteId: ATHLETE, meetId: DAY, planRevision: 'p1', plans, storage: memoryStorage() })
  assert.equal(descendants(plain.tree).some(n => n.type === 'button' && textContent(n) === 'Send til coach'), false)
  assert.match(textContent(plain.tree), /sendes ikke til din coach/)
})

function sendHost(onSend) {
  const host = createHost(AthleteMeetDay, { enabled: true, athleteId: ATHLETE, meetId: DAY, planRevision: 'p1', plans, storage: memoryStorage(), onSend })
  const nodes = () => descendants(host.tree)
  const radio = (index, value) => { nodes().filter(n => n.type === 'fieldset')[index].children.flatMap(descendants)
    .find(n => n.type === 'input' && n.props.value === value).props.onChange(); host.render() }
  const button = label => nodes().find(n => n.type === 'button' && textContent(n) === label)
  return { host, radio, button }
}

test('3378: et forsøg ændret mens der sendes, vises ikke som sendt', async () => {
  let release
  const { host, radio, button } = sendHost(() => new Promise(resolve => { release = () => resolve({ status: 'sent' }) }))
  radio(0, 'good')
  const sending = button('Send til coach').props.onClick(); host.render()
  radio(0, 'miss')
  release(); await sending; host.render()
  assert.doesNotMatch(textContent(host.tree), /Sendt til din coach/)
})

test('3378: Slet kladde fjerner gammel Sendt-tekst', async () => {
  const { host, radio, button } = sendHost(async () => ({ status: 'sent' }))
  radio(0, 'good')
  await button('Send til coach').props.onClick(); host.render()
  assert.match(textContent(host.tree), /Sendt til din coach/)
  button('Slet kladde').props.onClick(); host.render()
  assert.doesNotMatch(textContent(host.tree), /Sendt til din coach/)
})
