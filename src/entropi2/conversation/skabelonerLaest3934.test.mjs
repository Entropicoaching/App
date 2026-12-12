import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'
import { fixture, find } from './accessibilityFixture.mjs'
import { STARTER_COACH_TEMPLATES, withStarterTemplates } from '../../dashboard/coachTemplateMessages.mjs'

// Ordre 3934: startsvar, ét ord for læst, coachens eget svar viser status, og ulæst-tælleren følger Send.
const cmsg = (id, at, readAt) => ({ id, athlete_id: 'synthetic-athlete', sender_role: 'coach', content: `Syntetisk ${id}`,
  category: 'generelt', created_at: at, read_by_coach: true, read_at: readAt ?? null })
const amsg = (id, at, readByCoach = false) => ({ id, athlete_id: 'synthetic-athlete', sender_role: 'athlete', content: `Syntetisk ${id}`,
  category: 'generelt', created_at: at, read_by_coach: readByCoach, read_at: '2026-11-03T08:00:00Z' })
async function mount(messages, templates = () => []) {
  const f = fixture()
  const controller = createConversation({ enabled: true, storage: () => null, uuid: () => 'synthetic-u', adapters: {
    scope: () => ({ role: 'coach', ownerId: 'synthetic-owner', athleteId: 'synthetic-athlete' }),
    async load() { return { messages, analyses: [] } }, send: async () => {}, templates } })
  const stop = mountConversation(f.host, controller, { enabled: true })
  await controller.refresh()
  return { f, stop }
}
const labelsOf = f => find(f.host, 'li').map(li => li.children[0]?.textContent ?? '')

test('fem startsvar på dansk, uden navne, og egne svar står først', () => {
  assert.equal(STARTER_COACH_TEMPLATES.length, 5)
  assert.ok(STARTER_COACH_TEMPLATES.every(t => t.name && t.text.length < 140 && t.text.includes('{atlet}')))
  const own = [{ name: 'Godt gået', text: 'Mit eget' }, { name: 'Andet', text: 'x' }]
  const merged = withStarterTemplates(own)
  assert.deepEqual(merged.map(r => r.name).slice(0, 2), ['Godt gået', 'Andet'])
  assert.equal(merged.length, 6, 'startsvar med samme navn som et gemt svar skjules')
  assert.equal(withStarterTemplates([]).length, 5)
})

test('coachens seneste eget svar viser Ikke læst endnu, og Læst når atleten har læst det', async () => {
  const a = await mount([amsg('a1', '2026-11-01T08:00:00Z', true), cmsg('c1', '2026-11-02T08:00:00Z')])
  assert.ok(labelsOf(a.f)[1].split(' · ').includes('Ikke læst endnu')); a.stop()
  const b = await mount([cmsg('c1', '2026-11-02T08:00:00Z', '2026-11-03T08:00:00Z')])
  const label = labelsOf(b.f)[0].split(' · ')
  assert.ok(label.includes('Læst') && !label.includes('Ikke læst endnu')); b.stop()
})

test('efter et coachsvar står ulæst-knappen ikke, når intet er ubesvaret', async () => {
  const before = await mount([amsg('a1', '2026-11-01T08:00:00Z'), amsg('a2', '2026-11-01T09:00:00Z')])
  const jump = f => find(f.host, 'button').find(b => /Spring til første ulæste/.test(b.textContent))
  assert.equal(jump(before.f).hidden, false); before.stop()
  const after = await mount([amsg('a1', '2026-11-01T08:00:00Z'), amsg('a2', '2026-11-01T09:00:00Z'), cmsg('c1', '2026-11-01T10:00:00Z')])
  assert.equal(jump(after.f).hidden, true); after.stop()
})
