import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'
import { fixture, find } from './accessibilityFixture.mjs'

// Ordre 3939: atleten ser coachens Besked/Teknik-mærke i Beskeder-fanens samtale.
const msg = (id, at, category, sender_role) => ({ id, athlete_id: 'syn', sender_role, content: 'Syntetisk ' + id,
  created_at: at, read_at: '2026-12-01T00:00:00Z', read_by_coach: true, category })

test('atleten ser Teknik på coachens besked og intet på egne', async t => {
  const f = fixture()
  const controller = createConversation({ enabled: true, storage: () => null, uuid: () => 'syn-send', adapters: {
    scope: () => ({ role: 'athlete', ownerId: 'syn-owner', athleteId: 'syn' }),
    load: async () => ({ messages: [msg('c', '2026-12-01T10:00:00Z', 'teknik', 'coach'),
      msg('a', '2026-12-02T10:00:00Z', 'teknik', 'athlete')], analyses: [] }),
    seen: async item => item.value, send: async row => row,
  } })
  t.after(mountConversation(f.host, controller, { enabled: true }))
  await controller.refresh()
  const marks = find(f.host, 'span').filter(n => n.dataset.sporMaerke)
  assert.deepEqual(marks.map(n => n.textContent), ['Teknik'])
  assert.equal(marks[0].dataset.sporMaerke, 'teknik')
})
