// Ordre 3539: en handlingsfejl (upload, åbn video, læst) står, til den næste handling lykkes.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversation } from './conversationController.mjs'

function fixture() {
  const state = { uploadFails: true, sendFails: false, uploadGate: null }
  const adapters = {
    scope: () => ({ role: 'athlete', ownerId: 'syntetisk-ejer', athleteId: 'syntetisk-atlet' }),
    async upload() { await state.uploadGate; if (state.uploadFails) throw Error('Samme tekst.'); return true },
    async send() { if (state.sendFails) throw Error('Samme tekst.'); return { id: 'syntetisk-besked' } },
    async load() { return { messages: [], analyses: [] } },
  }
  return { state, conversation: createConversation({ enabled: true, adapters, storage: null, uuid: () => 'syntetisk-besked' }) }
}

test('fejlen fra en upload står, mens en ny handling kører, og ryddes først ved succes', async () => {
  const { state, conversation } = fixture()
  assert.equal(await conversation.upload(), false)
  assert.equal(conversation.snapshot().error, 'Samme tekst.')
  state.uploadFails = false
  let release
  state.uploadGate = new Promise(resolve => { release = resolve })
  const pending = conversation.upload()
  assert.equal(conversation.snapshot().error, 'Samme tekst.')
  release()
  assert.equal(await pending, true)
  assert.equal(conversation.snapshot().error, '')
})

test('en ny handlingsfejl afløser den gamle', async () => {
  const { conversation } = fixture()
  await conversation.upload()
  assert.equal(await conversation.open('findes-ikke'), false)
  assert.equal(conversation.snapshot().error, 'Videoen findes ikke i denne samtale.')
})

test('en sendefejl med samme tekst overlever en lykket handling', async () => {
  const { state, conversation } = fixture()
  await conversation.upload()
  state.uploadFails = false
  state.sendFails = true
  conversation.draft('syntetisk tekst')
  assert.equal(await conversation.send(), false)
  assert.equal(conversation.snapshot().error, 'Samme tekst.')
  assert.equal(await conversation.upload(), true)
  assert.equal(conversation.snapshot().error, 'Samme tekst.')
})
