// Ordre 2596: Indbakken sorterer og aldersmaerker en besked-raekke efter den aeldste ulaeste besked i sporet. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { productionFixture, day } from './coachProductionFixture.mjs'
import { coachHomeModel } from './coachModel.mjs'

test('atlet med flere ulaeste staar efter den aeldste, ikke den nyeste', () => {
  const p = productionFixture(), ids = ['s-a', 's-b']
  p.athletes = ids.map((id, i) => ({ id, name: `Syntetisk ${i}` }))
  p.readContext.athleteIds = ids
  p.calendarWeeks = Object.fromEntries(ids.map(id => [id, []]))
  const m = (id, hhmm, n) => ({ id: `${id}-${n}`, athlete_id: id, sender_role: 'athlete', category: 'besked', read_by_coach: false, content: 'Syntetisk', created_at: `${day}T${hhmm}:00Z` })
  const rows = [m('s-a', '06:00', 1), m('s-a', '12:00', 2), m('s-b', '09:00', 3)]
  p.coachMorningData.messages = { state: 'ready', day, ids, rows }
  p.coachMorningData.videos = { state: 'ready', day, ids, rows: [] }
  p.latestByTrack = { 's-a': { besked: rows[1] }, 's-b': { besked: rows[2] } }
  p.unreadByTrack = { 's-a': { besked: 2 }, 's-b': { besked: 1 } }
  const inbox = coachHomeModel(p, day).inbox
  assert.deepEqual(inbox.map(r => r.athlete.id), ['s-a', 's-b'])
  assert.equal(inbox[0].item.createdAt, `${day}T06:00:00Z`)
})
