// Ordre 2925 (2916 fund 4): Indbakken samler en atlets opgaver i én række med alle grunde i klar tekst. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { productionFixture, day } from './coachProductionFixture.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { groupInboxByAthlete, inboxOpenLabel, inboxReasonLine } from './coachAttention.mjs'

function fixture() {
  const p = productionFixture(), ids = ['s-a', 's-b']
  p.athletes = ids.map((id, i) => ({ id, name: `Syntetisk ${i}` }))
  p.readContext.athleteIds = ids
  p.calendarWeeks = Object.fromEntries(ids.map(id => [id, []]))
  const m = (id, hhmm, n) => ({ id: `${id}-${n}`, athlete_id: id, sender_role: 'athlete', category: 'besked', read_by_coach: false, content: 'Syntetisk', created_at: `${day}T${hhmm}:00Z` })
  const rows = [m('s-a', '06:00', 1), m('s-b', '09:00', 2)]
  p.coachMorningData.messages = { state: 'ready', day, ids, rows }
  p.coachMorningData.videos = { state: 'ready', day, ids, rows: [{ id: 'v-1', athlete_id: 's-a', status: 'draft', source_mode: 'athlete_submission', created_at: `${day}T08:00:00Z` }] }
  p.latestByTrack = { 's-a': { besked: rows[0] }, 's-b': { besked: rows[1] } }
  p.unreadByTrack = { 's-a': { besked: 1 }, 's-b': { besked: 1 } }
  return p
}

test('en atlet med besked og video bliver til én række med begge grunde synlige', () => {
  const flat = coachHomeModel(fixture(), day).inbox
  assert.equal(flat.length, 3)
  const rows = groupInboxByAthlete(flat)
  assert.deepEqual(rows.map(r => r.athlete.id), ['s-a', 's-b'])
  assert.equal(rows[0].reason, '1 ulæst besked · video venter på feedback')
  assert.equal(rows[0].item.kind, 'message')
  assert.deepEqual(rows[0].andre.map(a => a.item.kind), ['video'])
  assert.equal(inboxOpenLabel(rows[0].andre[0]), 'Åbn video')
  assert.equal(rows[1].andre, undefined)
  assert.equal(rows[1].reason, '1 ulæst besked')
})

test('rækken åbner den mest presserende opgave, og tællerne bruger de flade opgaver', () => {
  const flat = coachHomeModel(fixture(), day).inbox
  assert.equal(groupInboxByAthlete(flat)[0].key, flat[0].key)
  assert.equal(flat.length, 3)
  assert.equal(inboxReasonLine(['2 ulæste beskeder', 'Video venter']), '2 ulæste beskeder · video venter')
})
