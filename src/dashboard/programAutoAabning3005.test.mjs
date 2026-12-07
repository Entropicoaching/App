// Ordre 3005: næste uge åbnes, når den aktuelle uge er slut (søndag eller alt logget).
import test from 'node:test'
import assert from 'node:assert/strict'
import { vaelgAutoAabning } from './programAutoAabning3005.mjs'
const uge = (nr, start, sessions) => ({ id: `w${nr}`, week_number: nr, start_date: start, sessions })
const ses = (id, weekday, order = weekday) => ({ id, weekday, session_order: order })
const w1 = () => uge(1, '2026-11-30', [ses('a', 0), ses('b', 2), ses('c', 4)])
const w2 = () => uge(2, '2026-12-07', [ses('d', 3, 1), ses('e', 1, 0)])
const intet = () => false
const alt = () => true
const vaelg = (weeks, iDag, erLogget = intet) => vaelgAutoAabning({ weeks, aktuelNr: 1, iDag, erLogget })

test('søndag med næste uge: næste uge og dens første træning', () => {
  const r = vaelg([w1(), w2()], 6)
  assert.equal(r.week.id, 'w2'); assert.equal(r.session.id, 'e')
})
test('onsdag: aktuel uge og dagens træning', () => {
  const r = vaelg([w1(), w2()], 2)
  assert.equal(r.week.id, 'w1'); assert.equal(r.session.id, 'b')
})
test('alle træninger logget: næste uge åben', () => {
  assert.equal(vaelg([w1(), w2()], 2, alt).week.id, 'w2')
})
test('kun nogle logget: aktuel uge', () => {
  assert.equal(vaelg([w1(), w2()], 2, s => s.id === 'a').week.id, 'w1')
})
test('ingen næste uge: aktuel uge, også søndag og alt logget', () => {
  assert.equal(vaelg([w1()], 6).week.id, 'w1')
  assert.equal(vaelg([w1()], 6, alt).week.id, 'w1')
})
test('uge uden træninger tæller ikke som logget', () => {
  assert.equal(vaelgAutoAabning({ weeks: [uge(1, '2026-11-30', []), w2()], aktuelNr: 1, iDag: 2, erLogget: alt }).week.id, 'w1')
})
test('næste uge uden træninger åbnes uden træning', () => {
  const r = vaelg([w1(), uge(2, '2026-12-07', [])], 6)
  assert.equal(r.week.id, 'w2'); assert.equal(r.session, null)
})
test('ingen aktuel uge: intet', () => {
  assert.equal(vaelgAutoAabning({ weeks: [w2()], aktuelNr: 1, iDag: 6, erLogget: intet }), null)
})
