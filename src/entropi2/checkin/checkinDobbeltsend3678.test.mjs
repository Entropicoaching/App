import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { CheckinReply } from './CoachWeeklyCheckin.mjs'
import { deferred, find, fixture } from '../conversation/accessibilityFixture.mjs'

// Ordre 3678: to submit i samme tick (Enter og klik før ny render) må kun sende ét svar.
const row = { athlete_id: 'synthetic-a', week_start: '2026-11-30' }
const props = node => node[Object.keys(node).find(key => key.startsWith('__reactProps$'))]

async function mount(send) {
  const { win, host } = fixture()
  Object.assign(globalThis, { window: win, document: win.document, IS_REACT_ACT_ENVIRONMENT: true })
  const root = createRoot(host)
  await act(async () => root.render(h(CheckinReply, { athleteId: 'synthetic-a', row, client: {}, send })))
  const type = async value => act(async () => props(find(host, 'textarea')[0]).onChange({ target: { value } }))
  const submit = () => props(find(host, 'form')[0]).onSubmit({ preventDefault() {} })
  return { root, type, submit }
}

test('to submit i samme tick giver ét kald', async () => {
  const gate = deferred()
  const sent = []
  const view = await mount(async ({ text }) => { sent.push(text); await gate.promise })
  await view.type('Flot uge')
  let first, second
  await act(async () => { first = view.submit(); second = view.submit() })
  await act(async () => { gate.resolve(); await Promise.all([first, second]) })
  assert.deepEqual(sent, ['Flot uge'])
  await act(async () => view.root.unmount())
})

test('efter en fejl kan svaret sendes igen', async () => {
  let calls = 0
  const view = await mount(async () => { calls += 1; if (calls === 1) throw new Error('syntetisk') })
  await view.type('Godt arbejde')
  await act(async () => view.submit())
  await act(async () => view.submit())
  assert.equal(calls, 2)
  await act(async () => view.root.unmount())
})
