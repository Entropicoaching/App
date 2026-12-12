import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'
import { mountConversation } from './ConversationView.mjs'
import { fixture, find, row } from './accessibilityFixture.mjs'
import { registrerKoe, noterAabnet, efterSvar, gemOgNaesteKlar, nulstilGemOgNaeste } from '../coach/gemOgNaeste.mjs'
import { openCoachRow } from '../coach/coachModel.mjs'

// Ordre 3933: kun syntetiske data. Gem og næste i Entropi 2-tråden og "Se video" uden fold.
const atlet = id => ({ id, name: `Atlet ${id}` })
const besked = (id, createdAt) => ({ key: `message-${id}-besked`, kind: 'message', track: 'besked', athlete: atlet(id), createdAt, count: 1 })
const video = (id, createdAt) => ({ key: `video-v${id}`, kind: 'video', athlete: atlet(id), createdAt, count: 1, video: { id: `v${id}` } })
const noStorage = { getItem: () => null }

test('forsidens besked- og videorække åbnes med indbakke-scope', () => {
  const kald = []
  const callbacks = { openCoachPriorityItem: (item, view) => kald.push([item.key, view]), openProfile: (a, tab, view) => kald.push([a.id, tab, view]) }
  openCoachRow({ item: besked('a', '2026-12-12T08:00:00Z'), athlete: atlet('a') }, callbacks, 'list')
  openCoachRow({ item: video('b', '2026-12-12T09:00:00Z'), athlete: atlet('b') }, callbacks, 'list')
  openCoachRow({ athlete: atlet('c'), tab: 'program' }, callbacks, 'list')
  assert.deepEqual(kald, [['message-a-besked', 'inbox'], ['video-vb', 'inbox'], ['c', 'program', 'list']])
  nulstilGemOgNaeste()
})

test('Gem og næste går til næste atlet og siger til sidst, at der ikke er flere', () => {
  nulstilGemOgNaeste()
  const aabnet = []
  const items = [besked('a', '1'), besked('b', '2'), video('b', '3'), besked('c', '4')]
  registrerKoe({ items, coachId: 'k', openItem: (item, view) => { aabnet.push([item.key, view]) } })
  assert.equal(gemOgNaesteKlar('a'), false, 'intet åbnet endnu')
  noterAabnet(items[0])
  assert.equal(gemOgNaesteKlar('a'), true); assert.equal(gemOgNaesteKlar('b'), false)
  assert.equal(efterSvar('a'), 'aabnet')
  assert.deepEqual(aabnet, [['message-b-besked', 'inbox']])
  assert.equal(efterSvar('b'), 'aabnet', 'b har også en video; den springes over, når b er besvaret')
  assert.deepEqual(aabnet[1], ['message-c-besked', 'inbox'])
  assert.equal(efterSvar('c'), 'ingen')
  assert.equal(aabnet.length, 2)
  assert.equal(gemOgNaesteKlar('c'), false)
  nulstilGemOgNaeste()
})

test('en videorække giver ikke Gem og næste i tråden (modalen har sin egen)', () => {
  nulstilGemOgNaeste()
  registrerKoe({ items: [video('a', '1')], coachId: 'k', openItem: () => {} })
  noterAabnet(video('a', '1'))
  assert.equal(gemOgNaesteKlar('a'), false)
  nulstilGemOgNaeste()
})

async function traad(athleteId, sendt) {
  const f = fixture(), calls = []
  const controller = createConversation({ enabled: true, storage: () => null, adapters: {
    scope: () => ({ role: 'coach', ownerId: 'synthetic-owner', athleteId }),
    load: async () => ({ messages: [{ id: 'm1', athlete_id: athleteId, sender_role: 'athlete', content: 'Syntetisk spørgsmål', created_at: null }],
      analyses: [{ id: 'v1', athlete_id: athleteId, status: 'shared', source_mode: 'athlete_submission', created_at: null, athlete_feedback: { focus: [{ text: 'x' }] } }] }),
    seen: async item => ({ ...item.value, read_by_coach: true, conversationCoachSeenAt: 'seen' }),
    send: async row => { sendt.push(row.content); return { ...row, created_at: null } },
    open: item => calls.push(['open', item.id]),
  } })
  const dispose = mountConversation(f.host, controller, { enabled: true })
  await controller.refresh()
  for (let i = 0; i < 6; i++) await new Promise(resolve => setTimeout(resolve, 0))
  return { f, controller, calls, dispose }
}
const knap = (host, tekst) => find(host, 'button').find(n => n.textContent === tekst)

test('Se video ligger uden for den foldede post og åbner modalen med ét tryk', async () => {
  nulstilGemOgNaeste()
  const { f, calls, dispose } = await traad('synthetic', [])
  try {
    const se = knap(f.host, 'Se video')
    assert.ok(se, 'Se video findes')
    const item = row(f.host, 'video:v1')
    assert.ok(!item.children[1].children.includes(se), 'knappen ligger ikke i den foldede del')
    assert.equal(knap(f.host, 'Åbn videoreview'), undefined)
    await se.click()
    assert.deepEqual(calls, [['open', 'v1']])
  } finally { dispose() }
})

test('Gem og næste sender svaret og åbner næste række; uden åbnet række findes knappen ikke', async () => {
  nulstilGemOgNaeste()
  const sendt = [], aabnet = []
  const items = [besked('synthetic', '1'), besked('naeste', '2')]
  registrerKoe({ items, coachId: 'k', openItem: item => aabnet.push(item.key) })
  const uden = await traad('synthetic', sendt)
  try { assert.equal(knap(uden.f.host, 'Gem og næste'), undefined) } finally { uden.dispose() }
  noterAabnet(items[0])
  const { f, controller, dispose } = await traad('synthetic', sendt)
  try {
    const gem = knap(f.host, 'Gem og næste')
    assert.ok(gem, 'knappen findes')
    assert.equal(gem.disabled, true, 'tom tekst kan ikke gemmes')
    controller.draft('Syntetisk svar')
    for (let i = 0; i < 3; i++) await new Promise(resolve => setTimeout(resolve, 0))
    await knap(f.host, 'Gem og næste').click()
    assert.deepEqual(sendt, ['Syntetisk svar'])
    assert.deepEqual(aabnet, ['message-naeste-besked'])
  } finally { dispose() }
})

test('ved den sidste står der Ingen flere lige nu', async () => {
  nulstilGemOgNaeste()
  const sendt = [], items = [besked('synthetic', '1')]
  registrerKoe({ items, coachId: 'k', openItem: () => { throw Error('ingen næste') } })
  noterAabnet(items[0])
  const { f, controller, dispose } = await traad('synthetic', sendt)
  try {
    const fund = () => find(f.host, 'p').find(n => n.textContent === 'Ingen flere lige nu')
    assert.equal(fund()?.hidden !== false, true, 'skjult før svaret')
    controller.draft('Syntetisk svar')
    for (let i = 0; i < 3; i++) await new Promise(resolve => setTimeout(resolve, 0))
    await knap(f.host, 'Gem og næste').click()
    assert.equal(fund().hidden, false)
  } finally { dispose() }
})
