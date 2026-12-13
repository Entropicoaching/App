import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import CoachQuickReplies from './CoachQuickReplies.mjs'
import FavoritsvarRet, { createFavoritsvarStore, FAVORIT_MAX } from './FavoritsvarRet.mjs'
import { readCoachTemplates } from './coachTemplateMessages.mjs'

// Ordre 3951: coachen opretter, retter, fjerner og flytter egne favoritsvar lokalt.
const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, v) } }
const texts = s => readCoachTemplates(s, 'coach-x').map(r => r.text)

test('tilføj, ret og fjern gemmer under samme nøgle som 3920', () => {
  const s = store(), f = createFavoritsvarStore(s, 'coach-x')
  f.add('  Flot uge, {atlet}  ')
  f.add('Husk søvn')
  assert.deepEqual(texts(s), ['Flot uge, {atlet}', 'Husk søvn'])
  f.update(1, 'Husk søvn og mad')
  assert.deepEqual(texts(s), ['Flot uge, {atlet}', 'Husk søvn og mad'])
  f.remove(0)
  assert.deepEqual(texts(s), ['Husk søvn og mad'])
})

test('tom tekst og mere end 300 tegn afvises uden at ændre noget', () => {
  const s = store(), f = createFavoritsvarStore(s, 'coach-x')
  f.add('Ét')
  assert.throws(() => f.add('   '))
  assert.throws(() => f.add('x'.repeat(FAVORIT_MAX + 1)))
  assert.throws(() => f.update(0, ''))
  assert.doesNotThrow(() => f.add('x'.repeat(FAVORIT_MAX)))
  assert.equal(texts(s).length, 2)
})

test('rækkefølge: op og ned, og kanterne flytter intet', () => {
  const s = store(), f = createFavoritsvarStore(s, 'coach-x')
  ;['A', 'B', 'C'].forEach(t => f.add(t))
  f.move(2, -1); assert.deepEqual(texts(s), ['A', 'C', 'B'])
  f.move(0, -1); f.move(2, 1); assert.deepEqual(texts(s), ['A', 'C', 'B'])
  f.move(0, 1); assert.deepEqual(texts(s), ['C', 'A', 'B'])
})

test('genindlæs: et nyt lager-opslag og begge favoritrækker viser de rettede svar', () => {
  const s = store(), f = createFavoritsvarStore(s, 'coach-x')
  f.add('Mit eget svar')
  assert.deepEqual(createFavoritsvarStore(s, 'coach-x').list().map(r => r.text), ['Mit eget svar'])
  const row = () => renderToStaticMarkup(h(CoachQuickReplies, { coachId: 'coach-x', onPick() {}, storage: () => s }))
  for (const html of [row(), row()]) {
    assert.match(html, />Mit eget svar</)
    assert.match(html, /Godt gået/) // 3979: egne svar plus startsvar
    assert.equal((html.match(/<button/g) || []).length, 7)
  }
  f.remove(0)
  assert.equal((row().match(/<button/g) || []).length, 6)
  assert.match(row(), /Godt gået/)
})

test('fladen har Ret, ingen vandret rulning ved 390 px og sender intet', () => {
  const s = store()
  createFavoritsvarStore(s, 'coach-x').add('Svar')
  const html = renderToStaticMarkup(h(FavoritsvarRet, { coachId: 'coach-x', storage: () => s }))
  assert.match(html, /maxLength="300"|maxlength="300"/)
  assert.match(html, /max-width:100%/)
  assert.match(html, />Fjern</); assert.match(html, />Tilføj</)
  assert.doesNotMatch(html, /width:\d{3,}px/)
})
