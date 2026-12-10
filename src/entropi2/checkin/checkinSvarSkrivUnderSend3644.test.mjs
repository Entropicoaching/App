import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { CheckinReply } from './CoachWeeklyCheckin.mjs'
import { deferred, find, fixture } from '../conversation/accessibilityFixture.mjs'

// Ordre 3644: feltet er åbent, mens svaret sendes. Skriver coachen videre imens, må den nye tekst ikke slettes,
// når det første svar lander; kun det sendte ryddes.
const row = { athlete_id: 'synthetic-a', week_start: '2026-11-30' }
const props = node => node[Object.keys(node).find(key => key.startsWith('__reactProps$'))]

async function mount(send) {
  const { win, host } = fixture()
  Object.assign(globalThis, { window: win, document: win.document, IS_REACT_ACT_ENVIRONMENT: true })
  const root = createRoot(host)
  await act(async () => root.render(h(CheckinReply, { athleteId: 'synthetic-a', row, client: {}, send })))
  const textarea = () => find(host, 'textarea')[0]
  const type = async value => act(async () => props(textarea()).onChange({ target: { value } }))
  const submit = () => props(find(host, 'form')[0]).onSubmit({ preventDefault() {} })
  return { host, root, textarea, type, submit }
}

test('tekst skrevet under Send svar står tilbage, når svaret er sendt', async () => {
  const gate = deferred()
  const sent = []
  const view = await mount(async ({ text }) => { sent.push(text); await gate.promise })
  await view.type('Flot uge')
  let sending
  await act(async () => { sending = view.submit() })
  await view.type('Flot uge. Husk søvnen')
  await act(async () => { gate.resolve(); await sending })
  assert.deepEqual(sent, ['Flot uge'])
  assert.equal(props(view.textarea()).value, 'Flot uge. Husk søvnen')
  assert.match(view.host.textContent, /Sendt\. Svaret står i Beskeder\./)
  await act(async () => view.root.unmount())
})

test('uden ny tekst ryddes feltet efter Send svar som før', async () => {
  const view = await mount(async () => {})
  await view.type('Godt arbejde')
  await act(async () => view.submit())
  assert.equal(props(view.textarea()).value, '')
  await act(async () => view.root.unmount())
})
