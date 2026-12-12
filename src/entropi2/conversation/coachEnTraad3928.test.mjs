import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'
import { fixture, find } from './accessibilityFixture.mjs'

// Ordre 3928: coachens Entropi 2-samtale viser Besked eller Teknik pr. indlæg; kun Ctrl/Cmd+Enter sender.
const msg = (id, at, category, sender_role = 'athlete') => ({ id, athlete_id: 'syn', sender_role, content: 'Syntetisk ' + id,
  created_at: at, read_at: '2026-12-01T00:00:00Z', read_by_coach: true, category })

async function mount(t, role) {
  const f = fixture(), calls = []
  const controller = createConversation({ enabled: true, storage: () => null, uuid: () => 'syn-send', adapters: {
    scope: () => ({ role, ownerId: 'syn-owner', athleteId: 'syn' }),
    load: async () => ({ messages: [msg('b', '2026-12-02T10:00:00Z', 'teknik'), msg('a', '2026-12-01T10:00:00Z', 'besked', 'coach'),
      msg('c', '2026-12-03T10:00:00Z', null)], analyses: [] }),
    seen: async item => item.value,
    send: async row => { calls.push(row); return row },
  } })
  t.after(mountConversation(f.host, controller, { enabled: true }))
  await controller.refresh()
  return { ...f, controller, calls, input: find(f.host, 'textarea')[0] }
}
const key = (extra = {}) => ({ key: 'Enter', preventDefault() { this.stopped = true }, ...extra })

test('coachen ser et spormærke pr. indlæg i tidsorden', async t => {
  const f = await mount(t, 'coach')
  const marks = find(f.host, 'span').filter(n => n.dataset.sporMaerke)
  assert.deepEqual(marks.map(n => n.dataset.sporMaerke), ['besked', 'teknik', 'besked'])
  assert.deepEqual(marks.map(n => n.textContent), ['Besked', 'Teknik', 'Besked'])
})

test('atletens samtale mærker kun coachens beskeder og sender ikke på Ctrl+Enter', async t => {
  const f = await mount(t, 'athlete')
  // Ordre 3939: atleten ser mærket på coachens besked, ikke på sine egne.
  assert.deepEqual(find(f.host, 'span').filter(n => n.dataset.sporMaerke).map(n => n.dataset.sporMaerke), ['besked'])
  f.controller.draft('Syntetisk svar')
  const ctrl = key({ ctrlKey: true }); await f.input.events.get('keydown')(ctrl)
  assert.equal(ctrl.stopped, undefined); assert.equal(f.calls.length, 0)
})

test('Enter sender ikke; Ctrl eller Cmd med Enter sender coachens kladde', async t => {
  const f = await mount(t, 'coach')
  f.controller.draft('Syntetisk svar')
  const enter = key(); await f.input.events.get('keydown')(enter)
  assert.equal(enter.stopped, undefined); assert.equal(f.calls.length, 0)
  const ctrl = key({ ctrlKey: true }); await f.input.events.get('keydown')(ctrl)
  assert.equal(ctrl.stopped, true); assert.equal(f.calls.length, 1)
})
