// Ordre 3433 (F7): forhåndsteksten under en ulæst række er atletens ulæste besked, aldrig coachens egen nyere besked.
import test from 'node:test'
import assert from 'node:assert/strict'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { summarizeCoachMessages } from '../../coachInboxState.js'

test('F7: coachens egen seneste besked vises ikke som forhåndstekst under atletens ulæste', () => {
  const p = productionFixture()
  const rows = [
    { id: 'm-2', athlete_id: athleteId, sender_role: 'coach', category: 'besked', read_by_coach: true, content: 'Coachens svar', created_at: `${day}T08:00:00Z` },
    { id: 'm-1', athlete_id: athleteId, sender_role: 'athlete', category: 'besked', read_by_coach: false, content: 'Atletens spoergsmaal', created_at: `${day}T06:00:00Z` },
  ]
  p.coachMorningData.messages = { state: 'ready', day, ids: [athleteId], rows }
  Object.assign(p, summarizeCoachMessages(rows))
  // Ordre 3993: coachens svar står efter atletens besked, så den er besvaret og rækken er væk.
  assert.equal(coachHomeModel(p, day).inbox[0], undefined)
  // Står atletens besked efter coachens svar, er den ulæst, og forhåndsteksten er atletens egen.
  const senere = [rows[0], { ...rows[1], created_at: `${day}T09:00:00Z` }]
  p.coachMorningData.messages = { state: 'ready', day, ids: [athleteId], rows: senere }
  Object.assign(p, summarizeCoachMessages(senere))
  const item = coachHomeModel(p, day).inbox[0]
  assert.ok(item, 'rækken findes')
  assert.equal(item.item?.detail ?? item.detail, 'Atletens spoergsmaal')
})
