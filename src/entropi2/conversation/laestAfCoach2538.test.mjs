import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'
import { fixture, find } from './accessibilityFixture.mjs'

const msg = (id, at, role, read) => ({ id, athlete_id: 'synthetic-athlete', sender_role: role, content: `Syntetisk ${id}`,
  category: 'generelt', created_at: at, read_by_coach: read, read_by_athlete: true })
async function labels(role, messages) {
  const f = fixture()
  const controller = createConversation({ enabled: true, storage: () => null, uuid: () => 'synthetic-u', adapters: {
    scope: () => ({ role, ownerId: 'synthetic-owner', athleteId: 'synthetic-athlete' }),
    async load() { return { messages, analyses: [] } }, send: async () => {} } })
  const stop = mountConversation(f.host, controller, { enabled: true })
  await controller.refresh()
  const out = find(f.host, 'li').map(li => li.children[0]?.textContent ?? '')
  stop(); return out
}
const count = list => list.filter(t => t.includes('Læst')).length

test('atlet: nyeste egne besked læst af coach viser Læst én gang', async () => {
  const list = await labels('athlete', [msg('a1', '2026-11-01T08:00:00Z', 'athlete', true), msg('a2', '2026-11-02T08:00:00Z', 'athlete', true)])
  assert.equal(count(list), 1)
  assert.ok(list.find(t => t.startsWith('Atlet') && t.includes('Læst')))
  assert.ok(list[1].includes('Læst') && !list[0].includes('Læst'))
})
test('atlet: ulæst nyeste har ingen markering', async () => {
  assert.equal(count(await labels('athlete', [msg('a1', '2026-11-01T08:00:00Z', 'athlete', false)])), 0)
})
test('atlet: ældre læst under nyere ulæst har ingen markering', async () => {
  assert.equal(count(await labels('athlete', [msg('a1', '2026-11-01T08:00:00Z', 'athlete', true), msg('a2', '2026-11-02T08:00:00Z', 'athlete', false)])), 0)
})
// Ordre 2554: omskrevet bevidst. Coachen ser nu atletens læsning af egne beskeder, men aldrig en markering på atletens beskeder.
test('coach: atletbeskeder har ingen Læst-markering', async () => {
  assert.equal(count(await labels('coach', [msg('a1', '2026-11-01T08:00:00Z', 'athlete', true)])), 0)
})
