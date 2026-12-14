import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'
import { fixture, find } from './accessibilityFixture.mjs'

// Ordre 4151 (H rettelse 6): to klip med samme løft, tid og sæt skelnes i coachens tråd som i Vælg video: "Video (2)". Kun opdigtede data.
const klip = (id, created_at, extra = {}) => ({ id, athlete_id: 'syn', status: 'draft', source_mode: 'athlete_submission', video_path: `syn/${id}.mp4`,
  lift: 'squat', load_kg: 80, reps_count: 3, rpe: 8, created_at, ...extra })

async function mount(t, analyses) {
  const f = fixture()
  const controller = createConversation({ enabled: true, storage: () => null, uuid: () => 'syn-send', adapters: {
    scope: () => ({ role: 'coach', ownerId: 'syn-owner', athleteId: 'syn' }),
    load: async () => ({ messages: [], analyses }),
    seen: async item => item.value, send: async row => row, open: () => true,
  } })
  t.after(mountConversation(f.host, controller, { enabled: true }))
  await controller.refresh()
  return f
}
const videoKnapper = f => find(f.host, 'button').map(n => n.textContent).filter(t => /^Video/.test(t))

test('to ens klip får "Video" og "Video (2)" i tråden', async t => {
  const f = await mount(t, [klip('v1', '2026-12-13T15:25:00Z'), klip('v2', '2026-12-13T15:25:30Z')])
  const labels = videoKnapper(f)
  assert.equal(labels.length, 2)
  assert.match(labels[0], /^Video · /)
  assert.match(labels[1], /^Video \(2\) · /)
})

test('to klip med forskellig tid får ingen tæller', async t => {
  const f = await mount(t, [klip('v1', '2026-12-13T15:25:00Z'), klip('v2', '2026-12-13T16:40:00Z')])
  const labels = videoKnapper(f)
  assert.equal(labels.length, 2)
  assert.ok(labels.every(l => /^Video · /.test(l)), labels.join(' | '))
})
