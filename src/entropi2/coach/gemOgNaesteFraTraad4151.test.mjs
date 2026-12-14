import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registrerKoe, noterAabnet, efterVideoSvar, gemOgNaesteVideoKlar, harNaesteVideo, aabenRaekkeArt, nulstilGemOgNaeste } from './gemOgNaeste.mjs'

// Ordre 4151 (H rettelse 1, Marc 12. dec.: "vi skal udvikle på coach og feedback siden af det"): coachen åbner en beskedrække fra
// Kræver dig, trykker Se video i tråden og svarer på klippet med Gem og næste. Næste atlet skal åbnes, selv om den åbnede række var en besked.
const atlet = id => ({ id, name: `Atlet ${id}` })
const besked = (id, createdAt) => ({ key: `message-${id}-besked`, kind: 'message', track: 'besked', athlete: atlet(id), createdAt, count: 1 })
const video = (id, createdAt) => ({ key: `video-v${id}`, kind: 'video', athlete: atlet(id), createdAt, count: 1, video: { id: `v${id}` } })

test('4151: video åbnet fra tråden efter en beskedrække får næste-vejen', () => {
  nulstilGemOgNaeste()
  const aabnet = []
  const items = [besked('a', '2026-12-13T19:00:00Z'), video('b', '2026-12-13T19:10:00Z'), besked('c', '2026-12-13T19:20:00Z')]
  registrerKoe({ items, coachId: 'k', openItem: (item, view) => { aabnet.push([item.key, view]) } })
  noterAabnet(items[0])
  assert.equal(aabenRaekkeArt('a'), 'message')
  assert.equal(aabenRaekkeArt('b'), null, 'kun den åbnede atlet')
  assert.equal(gemOgNaesteVideoKlar('a'), true, 'modalen må vise Gem og næste, når rækken fra Kræver dig var en besked')
  assert.equal(harNaesteVideo('a'), true)
  assert.equal(efterVideoSvar('a'), 'aabnet')
  assert.deepEqual(aabnet, [['video-vb', 'inbox']])
  assert.equal(aabenRaekkeArt('b'), 'video')
  assert.equal(efterVideoSvar('b'), 'aabnet')
  assert.deepEqual(aabnet.at(-1), ['message-c-besked', 'inbox'])
  assert.equal(efterVideoSvar('c'), 'ingen', 'sidste atlet melder tom kø')
  nulstilGemOgNaeste()
})

test('4151: køen beholdes, når forsiden registrerer en tom kø midt i gennemgangen', () => {
  nulstilGemOgNaeste()
  const aabnet = []
  const items = [besked('a', '1'), besked('b', '2')]
  registrerKoe({ items, coachId: 'k', openItem: item => aabnet.push(item.key) })
  noterAabnet(items[0])
  // Forsiden gengives en sidste gang med tom kø, når visningen skifter til atleten (useCoachPrioritet giver [] uden for listen).
  registrerKoe({ items: [], coachId: 'k', openItem: item => aabnet.push('ny:' + item.key) })
  assert.equal(harNaesteVideo('a'), true, 'køen er stadig kendt')
  assert.equal(efterVideoSvar('a'), 'aabnet')
  assert.deepEqual(aabnet, ['ny:message-b-besked'], 'den nyeste åbn-funktion bruges')
  nulstilGemOgNaeste()
  // Uden åben række tømmer en tom kø som før.
  registrerKoe({ items, coachId: 'k', openItem: () => {} })
  registrerKoe({ items: [], coachId: 'k', openItem: () => {} })
  noterAabnet(items[0])
  assert.equal(harNaesteVideo('a'), false)
  nulstilGemOgNaeste()
})

test('4151: forsidens kø er dens egne besked- og videorækker, når Dashboards kø er tom', async () => {
  const { koeFraForsiden } = await import('./CoachScreen.mjs')
  const model = { inbox: [{ key: 'message-a-besked', item: besked('a', '1') }, { key: 'program-a', athlete: atlet('a') }, { key: 'video-vb', item: video('b', '2') }] }
  assert.deepEqual(koeFraForsiden({ coachPriorityItems: [] }, model).map(i => i.key), ['message-a-besked', 'video-vb'])
  assert.deepEqual(koeFraForsiden({ coachPriorityItems: [besked('c', '3')] }, model).map(i => i.key), ['message-c-besked'], 'Dashboards kø vinder, når den har noget')
  assert.deepEqual(koeFraForsiden({}, {}), [])
})

test('4151: uden åbnet række er der stadig ingen næste-vej', () => {
  nulstilGemOgNaeste()
  registrerKoe({ items: [besked('a', '1')], coachId: 'k', openItem: () => {} })
  assert.equal(aabenRaekkeArt('a'), null)
  assert.equal(gemOgNaesteVideoKlar('a'), false)
  assert.equal(efterVideoSvar('a'), null)
  nulstilGemOgNaeste()
})

test('4151: modalen bruger ikke indbakkens Gem og næste, når rækken fra Kræver dig var en besked', () => {
  const kilde = readFileSync(new URL('../../dashboard/VideoReviewModal.jsx', import.meta.url), 'utf8')
  // Indbakkens vej (saveVideoAndNext) kræver video-scope og gør intet for en beskedrække; så deles svaret her, og gemOgNaeste åbner næste.
  assert.match(kilde, /saveNextAvailable && !replyOnly && !traadEfterBesked\) return saveVideoAndNext\(\)/)
  assert.match(kilde, /aabenRaekkeArt\(analysis\.athlete_id\) === 'message'/)
})
