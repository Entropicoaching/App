import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'
import { fixture, find } from './accessibilityFixture.mjs'
import { afsenderNavn } from './afsenderNavn4258.mjs'

// Ordre 4258 (4255 FUND punkt 6): coachens åbne samtale viser atletens navn som afsender, ligesom Indbakkens række.
const msg = (id, at, sender_role) => ({ id, athlete_id: 'syn', sender_role, content: 'Syntetisk ' + id,
  created_at: at, read_at: '2026-12-01T00:00:00Z', read_by_coach: true, category: 'besked' })

async function samtale(t, role, navn) {
  const f = fixture()
  const controller = createConversation({ enabled: true, storage: () => null, uuid: () => 'syn-send', adapters: {
    scope: () => ({ role, ownerId: 'syn-owner', athleteId: 'syn' }),
    load: async () => ({ messages: [msg('a', '2026-12-01T10:00:00Z', 'athlete'), msg('c', '2026-12-02T10:00:00Z', 'coach')], analyses: [] }),
    seen: async item => item.value, send: async row => row,
  } })
  if (navn !== undefined) controller.afsenderNavn = () => navn
  t.after(mountConversation(f.host, controller, { enabled: true }))
  await controller.refresh()
  return find(f.host, 'button').map(n => n.textContent)
}

test('navnekilden er Indbakkens: trimmet navn, ellers Atlet', () => {
  assert.equal(afsenderNavn({ name: '  Syntetisk Atlet ' }), 'Syntetisk Atlet')
  assert.equal(afsenderNavn({ name: '   ' }), 'Atlet')
  assert.equal(afsenderNavn(null), 'Atlet')
  assert.equal(afsenderNavn({}), 'Atlet')
})

test('coachen ser atletens navn på atletens besked, Coach på sin egen', async t => {
  const labels = await samtale(t, 'coach', 'Syntetisk Atlet')
  assert.ok(labels.some(l => l.startsWith('Syntetisk Atlet · ')), labels.join('|'))
  assert.ok(labels.some(l => l.startsWith('Coach · ')))
  assert.ok(!labels.some(l => l.startsWith('Atlet · ')))
})

test('mangler navnet, står der Atlet; atletens egen visning er uændret', async t => {
  assert.ok((await samtale(t, 'coach', 'Atlet')).some(l => l.startsWith('Atlet · ')))
  assert.ok((await samtale(t, 'athlete', 'Syntetisk Atlet')).some(l => l.startsWith('Atlet · ')))
})
