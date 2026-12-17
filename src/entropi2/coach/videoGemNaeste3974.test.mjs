import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registrerKoe, noterAabnet, efterSvar, efterVideoSvar, gemOgNaesteKlar, gemOgNaesteVideoKlar, nulstilGemOgNaeste } from './gemOgNaeste.mjs'

// Ordre 3974: kun syntetiske data. Videorækker åbnet fra tråden får samme næste-vej som beskedrækker.
const atlet = id => ({ id, name: `Atlet ${id}` })
const besked = (id, createdAt) => ({ key: `message-${id}-besked`, kind: 'message', track: 'besked', athlete: atlet(id), createdAt, count: 1 })
const video = (id, createdAt) => ({ key: `video-v${id}`, kind: 'video', athlete: atlet(id), createdAt, count: 1, video: { id: `v${id}` } })

test('efter et videosvar åbnes næste atlet, og til sidst meldes tom kø', () => {
  nulstilGemOgNaeste()
  const aabnet = []
  const items = [video('a', '2026-12-13T19:00:00Z'), besked('b', '2026-12-13T19:10:00Z'), besked('c', '2026-12-13T19:20:00Z')]
  registrerKoe({ items, coachId: 'k', openItem: (item, view) => { aabnet.push([item.key, view]) } })
  noterAabnet(items[0])
  assert.equal(gemOgNaesteVideoKlar('a'), true)
  assert.equal(gemOgNaesteKlar('a'), false, 'tråden viser stadig ikke knappen for en videorække')
  assert.equal(efterSvar('a'), null, 'beskedvejen rører ikke en videorække')
  assert.equal(efterVideoSvar('a'), 'aabnet')
  assert.deepEqual(aabnet, [['message-b-besked', 'inbox']])
  // Ordre 4151: et videosvar fra tråden går videre, også når den åbnede række var en besked (før: null).
  assert.equal(efterVideoSvar('b'), 'aabnet', 'videosvar fra tråden efter en beskedrække åbner næste atlet')
  assert.deepEqual(aabnet.at(-1), ['message-c-besked', 'inbox'])
  assert.equal(efterSvar('c'), 'ingen')
  nulstilGemOgNaeste()
})

test('videosvar for en anden atlet end den åbnede gør intet', () => {
  nulstilGemOgNaeste()
  const aabnet = []
  const items = [video('a', '1'), besked('b', '2')]
  registrerKoe({ items, coachId: 'k', openItem: item => aabnet.push(item.key) })
  noterAabnet(items[0])
  assert.equal(efterVideoSvar('b'), null)
  assert.deepEqual(aabnet, [])
  nulstilGemOgNaeste()
})

test('modalen kalder efterVideoSvar kun efter bekræftet svar og lægger detaljerne bag én knap', () => {
  const kilde = readFileSync(new URL('../../dashboard/VideoReviewModal.jsx', import.meta.url), 'utf8')
  // Ordre 4392: kun Gem og næste går videre (efterVideoSvar); Send fører tilbage, hvor videoen blev åbnet fra.
  assert.match(kilde, /ok && analysis\.athlete_id\) import\('\.\.\/entropi2\/coach\/gemOgNaeste\.mjs'\)\.then\(m => naeste \? m\.efterVideoSvar\(analysis\.athlete_id\) : m\.tilbageEfterVideoSvar\?\.\(analysis\.athlete_id\)\)/)
  assert.match(kilde, /naeste && saveNextAvailable && !replyOnly && !traadEfterBesked\) return saveVideoAndNext\(\)/, 'indbakkens egen vej dobbeltkøres ikke')
  // Ordre 4392: målingen står synlig i trin 2; analysepakke og grundlag bag én knap.
  assert.match(kilde, /<summary[^>]*>Mere om målingen<\/summary>\r?\n\s*\{packageReview\}\{evidence\}/)
  const sendBlocked = kilde.match(/const sendBlocked = ([^\n]+)/)[1]
  assert.match(sendBlocked, /replyOnly \? false/, 'Send er aktiv, så snart der er svartekst')
})
