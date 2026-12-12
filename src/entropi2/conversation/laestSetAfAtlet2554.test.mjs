import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'
import { fixture, find } from './accessibilityFixture.mjs'

const cmsg = (id, at, readAt) => ({ id, athlete_id: 'synthetic-athlete', sender_role: 'coach', content: `Syntetisk ${id}`,
  category: 'generelt', created_at: at, read_by_coach: true, read_at: readAt ?? null })
const amsg = (id, at) => ({ id, athlete_id: 'synthetic-athlete', sender_role: 'athlete', content: `Syntetisk ${id}`,
  category: 'generelt', created_at: at, read_by_coach: true, read_at: '2026-11-03T08:00:00Z' })
const video = (id, at, seen) => ({ id, athlete_id: 'synthetic-athlete', status: 'shared', source_mode: 'coach_upload',
  created_at: at, athlete_seen_at: seen ?? null, athlete_feedback: { works: [{ text: 'Syntetisk' }] } })
async function labels(role, messages, analyses = []) {
  const f = fixture()
  const controller = createConversation({ enabled: true, storage: () => null, uuid: () => 'synthetic-u', adapters: {
    scope: () => ({ role, ownerId: 'synthetic-owner', athleteId: 'synthetic-athlete' }),
    async load() { return { messages, analyses } }, send: async () => {} } })
  const stop = mountConversation(f.host, controller, { enabled: true })
  await controller.refresh()
  const out = find(f.host, 'li').map(li => li.children[0]?.textContent ?? '')
  stop(); return out
}
const count = (list, word) => list.filter(t => t.split(' · ').includes(word)).length
const T = '2026-11-03T08:00:00Z'

test('coach: alle coachbeskeder læst af atleten viser Læst (ordre 3917)', async () => {
  const list = await labels('coach', [cmsg('c1', '2026-11-01T08:00:00Z', T), cmsg('c2', '2026-11-02T08:00:00Z', T)])
  assert.equal(count(list, 'Læst'), 2)
})
test('coach: nyeste coachbesked ikke læst viser intet', async () => {
  assert.equal(count(await labels('coach', [cmsg('c1', '2026-11-01T08:00:00Z')]), 'Læst'), 0)
})
test('coach: ældre læst men nyeste ikke læst viser Læst kun på den ældre (ordre 3917)', async () => {
  const list = await labels('coach', [cmsg('c1', '2026-11-01T08:00:00Z', T), cmsg('c2', '2026-11-02T08:00:00Z')])
  assert.equal(count(list, 'Læst'), 1)
  assert.ok(list[0].includes('Læst') && !list[1].includes('Læst'))
})
test('coach: alle delte videosvar læst viser Læst (ordre 3917, 3934)', async () => {
  const list = await labels('coach', [], [video('v1', '2026-11-01T08:00:00Z', T), video('v2', '2026-11-02T08:00:00Z', T), video('v3', '2026-11-03T08:00:00Z')])
  assert.equal(count(list, 'Læst'), 2)
  assert.ok(!list[2].includes('Læst'))
})
test('coach: videosvar ikke læst viser ikke Læst', async () => {
  assert.equal(count(await labels('coach', [], [video('v1', '2026-11-01T08:00:00Z')]), 'Læst'), 0)
})
test('coach: kun atletbeskeder viser hverken Læst eller Set', async () => {
  const list = await labels('coach', [amsg('a1', '2026-11-01T08:00:00Z')])
  assert.equal(count(list, 'Læst') + count(list, 'Set'), 0)
})
test('atlet: ser ikke Set eller Læst på coachens beskeder og video', async () => {
  const list = await labels('athlete', [cmsg('c1', '2026-11-01T08:00:00Z', T)], [video('v1', '2026-11-02T08:00:00Z', T)])
  assert.equal(count(list, 'Læst') + count(list, 'Set'), 0)
})
