import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversationAdapters, enPrKlip } from './conversationAdapters.mjs'
import { threadFor } from './conversationModel.mjs'

// Ordre 3985: én videorække pr. klip i tråden. Kun opdigtede data.
const ATHLETE = 'syn-atlet'
const row = (id, path, at) => ({ id, athlete_id: ATHLETE, status: 'shared', source_mode: 'coach_review',
  video_path: path, shared_at: at, content: 'Syntetisk ' + id })

test('to analyser af samme klip giver én række med den nyeste analyse', () => {
  const out = enPrKlip([row('a1', 'syn/klip1.mp4', '2026-12-01T10:00:00Z'), row('a2', 'syn/klip1.mp4', '2026-12-02T10:00:00Z')])
  assert.deepEqual(out.map(r => r.id), ['a2'])
})

test('to forskellige klip giver to rækker', () => {
  const out = enPrKlip([row('a1', 'syn/klip1.mp4', '2026-12-01T10:00:00Z'), row('a2', 'syn/klip2.mp4', '2026-12-02T10:00:00Z')])
  assert.deepEqual(out.map(r => r.id).sort(), ['a1', 'a2'])
})

test('client_analysis_id samler klip uden sti; rækker uden nøgle står alene', () => {
  const out = enPrKlip([{ ...row('b1', null, '2026-12-01T10:00:00Z'), client_analysis_id: 'syn-c' },
    { ...row('b2', null, '2026-12-02T10:00:00Z'), client_analysis_id: 'syn-c' }, row('c1', null, 'x'), row('c2', null, 'y')])
  assert.deepEqual(out.map(r => r.id).sort(), ['b2', 'c1', 'c2'])
})

test('samtalens load giver én videorække pr. klip i tråden', async () => {
  const tables = { messages: [], video_analyses: [row('a1', 'syn/k.mp4', '2026-12-01T10:00:00Z'),
    row('a2', 'syn/k.mp4', '2026-12-02T10:00:00Z'), row('a3', 'syn/andet.mp4', '2026-12-03T10:00:00Z')] }
  const database = { from: table => ({ select: () => ({ eq: () => ({ order: () => ({ order: () => ({
    range: async () => ({ data: tables[table] }) }) }) }) }) }) }
  const adapters = createConversationAdapters({ enabled: true, database, storage: () => null,
    getScope: () => ({ enabled: true, role: 'coach', ownerId: 'syn-owner', athleteId: ATHLETE, athletes: [{ id: ATHLETE }] }) })
  const { messages, analyses } = await adapters.load()
  const videos = threadFor(ATHLETE, messages, analyses).filter(i => i.kind === 'video')
  assert.deepEqual(videos.map(i => i.value.id), ['a2', 'a3'])
})
