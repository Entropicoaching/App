import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'

// Ordre 3433 (F6): en fejlet "set"-kvittering må ikke gøre videokvitteringsknappen død. Kun syntetiske data.
const ID = '11111111-1111-4111-8111-111111111111'
const VIDEO = '22222222-2222-4222-8222-222222222222'
const video = { id: VIDEO, athlete_id: ID, status: 'shared', created_at: '2026-11-04T12:00:00Z', athlete_feedback: { summary: 'Fint' } }

function fixture({ seenFails = true } = {}) {
  const sent = []
  let n = 0
  const adapters = {
    scope: () => ({ enabled: true, role: 'athlete', ownerId: 'owner', athleteId: ID }),
    load: async () => ({ messages: sent.slice(), analyses: [video] }),
    send: async row => { sent.push({ ...row, created_at: '2026-11-04T12:05:00Z' }); return sent.at(-1) },
    seen: async () => { if (seenFails) throw Error('net'); return video },
    templates: () => [],
  }
  const c = createConversation({ enabled: true, adapters, storage: { getItem() { return null }, setItem() {} }, uuid: () => `33333333-3333-4333-8333-${String(++n).padStart(12, '0')}` })
  return { c, sent }
}

test('F6: kvittering sendes, selv om en tidligere set-markering fejlede', async () => {
  const { c, sent } = fixture()
  await c.refresh()
  const key = c.snapshot().thread.find(item => item.kind === 'video').key
  assert.equal(await c.seen(key), false)
  assert.ok(c.snapshot().error, 'fejlen vises')
  assert.equal(await c.acknowledgeVideo(key), true)
  assert.equal(sent.length, 1)
  assert.match(sent[0].content, /Forstået/)
})
