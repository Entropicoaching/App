// Ordre 2747: smerte i atletens egen besked giver coachen en advarsel, som kan kvitteres. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { addCalendarDays } from '../../calendarDate.js'
import { attentionCandidates, painFromMessages, RANK } from './coachAttention.mjs'
import { attentionFor, readCoachAttention } from './coachAttentionRead.mjs'
import { erKvitteret, markFor, medKvittering } from './smerteKvittering.mjs'

const day = '2026-12-01'
const athlete = { id: 'a-syntetisk-1', name: 'Testklient' }
const besked = (offset, content = 'Syntetisk: knæet gør ondt i squat', sender_role = 'athlete', tid = '10:00:00') =>
  ({ id: `m-${offset}-${tid}`, athlete_id: athlete.id, sender_role, content, created_at: `${addCalendarDays(day, -offset)}T${tid}Z` })
const kandidater = (messages, kvitteringer = {}, notes = []) =>
  attentionCandidates({ athlete, day, attention: { readiness: [], notes, messages, daily: null }, weeks: [], kvitteringer })
const smerte = list => list.filter(c => c.u3 === 'pain')

test('smerteord i atletens besked giver en smerteadvarsel med dato og kropsdel', () => {
  const found = painFromMessages([besked(1)], day)
  assert.equal(found.reason, 'Smerte nævnt i en besked 30. nov., knæet')
  const [c] = smerte(kandidater([besked(1)]))
  assert.equal(c.rank, RANK.pain)
  assert.equal(c.reason, 'Smerte nævnt i en besked 30. nov., knæet')
  assert.deepEqual(c.smerte, { kind: 'messages', date: besked(1).created_at, level: null })
})

test('coachens egen besked og en besked uden smerteord giver ingen advarsel', () => {
  assert.equal(painFromMessages([besked(1, 'Syntetisk: har du ondt i knæet?', 'coach')], day), null)
  assert.equal(painFromMessages([besked(1, 'Syntetisk: god træning i dag')], day), null)
  assert.deepEqual(smerte(kandidater([besked(1, 'Syntetisk: har du ondt i knæet?', 'coach')])), [])
})

test('en besked ældre end 14 dage giver ingen advarsel; 14 dage giver', () => {
  assert.equal(painFromMessages([besked(15)], day), null)
  assert.ok(painFromMessages([besked(14)], day))
  assert.deepEqual(smerte(kandidater([besked(15)])), [])
  assert.equal(painFromMessages(null, day), null)
})

test('kvitteret besked forsvinder, og en ny besked efter kvitteringen, også samme dag, viser advarslen igen', () => {
  const [foerste] = smerte(kandidater([besked(0, undefined, 'athlete', '08:00:00')]))
  const kvittering = medKvittering({}, athlete.id, foerste.smerte)
  assert.deepEqual(smerte(kandidater([besked(0, undefined, 'athlete', '08:00:00')], kvittering)), [])
  const igen = smerte(kandidater([besked(0, undefined, 'athlete', '08:00:00'), besked(0, 'Syntetisk: stadig ondt i knæet', 'athlete', '12:00:00')], kvittering))
  assert.equal(igen.length, 1)
  assert.equal(igen[0].smerte.date, `${day}T12:00:00Z`)
})

test('note og besked samme dag giver én advarsel, og én kvittering dækker begge', () => {
  const note = { athlete_id: athlete.id, logged_at: `${day}T07:00:00Z`, note: 'Syntetisk: ondt i knæet' }
  const list = smerte(kandidater([besked(0)], {}, [note]))
  assert.equal(list.length, 1)
  assert.equal(list[0].smerte.kind, 'notes')
  assert.deepEqual(list[0].smerte.also, [markFor('messages', painFromMessages([besked(0)], day))])
  const kvittering = medKvittering({}, athlete.id, list[0].smerte)
  assert.equal(erKvitteret(kvittering, athlete.id, markFor('messages', painFromMessages([besked(0)], day))), true)
  assert.deepEqual(smerte(kandidater([besked(0)], kvittering, [note])), [])
})

test('coachAttentionRead henter kun atletens beskeder med de nødvendige kolonner, og en fejl gør ikke L1 ufuldstændig', async () => {
  const kald = []
  const query = (table, data) => {
    const q = { calls: [] }
    for (const m of ['select', 'in', 'eq', 'gte', 'order', 'not']) q[m] = (...args) => { kald.push([table, m, ...args]); return q }
    q.limit = () => Promise.resolve(data)
    return q
  }
  const client = { from: table => table === 'messages' ? query(table, { data: [besked(1)], error: null }) : query(table, { data: [], error: null }) }
  const res = await readCoachAttention(client, [athlete.id], day, { daily: false })
  assert.equal(res.complete, true)
  assert.deepEqual(kald.filter(k => k[0] === 'messages').map(k => k.slice(1)), [
    ['select', 'id, athlete_id, sender_role, content, created_at'], ['in', 'athlete_id', [athlete.id]], ['eq', 'sender_role', 'athlete'],
    ['gte', 'created_at', `${addCalendarDays(day, -15)}T00:00:00Z`], ['order', 'created_at'], ['order', 'id']]) // 3419: id gør siderne stabile
  assert.deepEqual(attentionFor(res, athlete.id, day).messages, [besked(1)])
  const fejl = { from: table => table === 'messages' ? query(table, { data: null, error: { message: 'nej' } }) : query(table, { data: [], error: null }) }
  const uden = await readCoachAttention(fejl, [athlete.id], day, { daily: false })
  assert.equal(uden.complete, true)
  assert.equal(uden.messages, null)
  assert.equal(attentionFor(uden, athlete.id, day).messages, null)
})
