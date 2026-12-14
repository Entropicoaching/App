import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'
import { fixture, find } from './accessibilityFixture.mjs'
import { videoSvarId, samleVideoSvar } from './conversationModel.mjs'

// Ordre 4195: videorækken viser hvornår klippet er filmet, og coachens svar på en video står lige under klippet. Kun opdigtede data.
const klip = { id: 'v1', athlete_id: 'syn', status: 'shared', lift: 'squat', load_kg: 80, reps_count: 3,
  created_at: '2026-12-13T06:52:00Z', shared_at: '2026-12-13T18:00:00Z', athlete_feedback: { reply: [{ text: 'Godt sæt.' }] } }
const besked = (id, sender_role, created_at, content, extra = {}) => ({ id, athlete_id: 'syn', sender_role, created_at, content, ...extra })
const messages = [
  besked('m1', 'athlete', '2026-12-13T18:30:00Z', 'Tak, jeg kigger i aften.', { read_by_coach: true }),
  besked('m2', 'coach', '2026-12-13T19:00:00Z', 'Squat · 13. dec. kl. 07.52 · 80 kg × 3 ved 2,5 s\nHofterne først.\nVideo-id: v1', { category: 'teknik' }),
  besked('m3', 'coach', '2026-12-13T19:10:00Z', 'Husk søvn i nat.'),
]

async function mount(t, role) {
  const f = fixture()
  const controller = createConversation({ enabled: true, storage: () => null, uuid: () => 'syn-send', adapters: {
    scope: () => ({ role, ownerId: 'syn-owner', athleteId: 'syn' }),
    load: async () => ({ messages, analyses: [klip] }),
    seen: async item => item.value, send: async row => row, open: () => true, acknowledgeVideo: async () => true,
  } })
  t.after(mountConversation(f.host, controller, { enabled: true, now: () => new Date('2026-12-14T08:00:00Z') }))
  await controller.refresh()
  return f
}
const rows = f => find(f.host, 'li').filter(li => li.dataset.key)

test('videoSvarId finder klippet i coachens tidssvar og atletens kvittering, ellers intet', () => {
  assert.equal(videoSvarId(messages[1]), 'v1')
  assert.equal(videoSvarId(besked('k', 'athlete', 'x', 'Forstået, jeg prøver det\nVideo-id: v1')), 'v1')
  assert.equal(videoSvarId(messages[2]), null)
  assert.equal(videoSvarId(besked('x', 'athlete', 'x', 'Video-id: v1 er med i teksten')), null)
  assert.equal(videoSvarId(null), null)
})

test('samleVideoSvar flytter svaret op under klippet og bevarer resten', () => {
  const thread = [{ kind: 'video', key: 'video:v1', value: klip }, ...messages.map(value => ({ kind: 'message', key: `message:${value.id}`, value }))]
  assert.deepEqual(samleVideoSvar(thread).map(i => i.key), ['video:v1', 'message:m2', 'message:m1', 'message:m3'])
  assert.deepEqual(samleVideoSvar([]), [])
})

test('coachens tidssvar står lige under klippet, indrykket og mærket, også ved 390 px', async t => {
  for (const role of ['athlete', 'coach']) {
    const f = await mount(t, role)
    const keys = rows(f).map(li => li.dataset.key)
    assert.deepEqual(keys.slice(0, 2), ['video:v1', 'message:m2'], role)
    const svar = rows(f)[1]
    assert.equal(svar.dataset.videoSvar, 'video:v1')
    assert.ok(parseInt(svar.style.marginInlineStart, 10) > 0 && parseInt(svar.style.marginInlineStart, 10) <= 24)
    assert.match(svar.textContent, /Svar på videoen/)
  }
})

test('videorækken viser dato og klokkeslæt for selve klippet sammen med øvelse og kg', async t => {
  const f = await mount(t, 'coach')
  const video = rows(f)[0]
  assert.match(video.textContent, /Squat · 80 kg × 3/)
  assert.match(video.textContent, /Filmet 13\. dec\. kl\. 07\.52/)
})

test('atleten ser tydeligt, at et svar under klippet er ulæst', async t => {
  const f = await mount(t, 'athlete')
  const video = rows(f)[0]
  const nyt = find(video, 'p').find(p => p.dataset.nyeSvar)
  assert.ok(nyt, 'videorækken mangler mærket for nye svar')
  assert.equal(nyt.textContent, '1 nyt svar fra coachen ↓')
  assert.equal(rows(f)[1].dataset.unread, 'true')
})
