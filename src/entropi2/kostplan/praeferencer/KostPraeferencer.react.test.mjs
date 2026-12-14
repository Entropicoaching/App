// Ordre 4191: skemaet med de seks kostønsker, i rigtig React uden browser. Seks spørgsmål, Gem er låst til allergier
// er svaret, og "Ingen" er et svar. Skrivningen prøves i praefKlient.test.mjs; hele vejen i e2e/familie-start-4191.skaerm.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, isValidElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { kostPraeferencerView, svarFraRaekke, SPOERGSMAAL, allergiSvaret } from './KostPraeferencer.mjs'

const walk = node => !isValidElement(node) ? [] : [node, ...[node.props.children].flat(Infinity).flatMap(walk)]
const ID = '41910000-0000-4000-8000-00000000a001'

test('seks spørgsmål som skillen; Gem er låst, til allergier er svaret', () => {
  const tom = svarFraRaekke(null)
  const html = renderToStaticMarkup(kostPraeferencerView({ svar: tom, status: '', arbejder: false, raekke: null }))
  for (const s of SPOERGSMAAL) assert.ok(html.includes(s.replace(/"/g, '&quot;').replace(/'/g, '&#x27;').replace(/&/g, '&amp;').replace(/&amp;quot;/g, '&quot;')) || html.includes(s), s)
  assert.match(html, /Dine kostønsker/)
  assert.match(html, /Svar på allergier \(spørgsmål 3\) for at kunne gemme/)
  assert.match(html, /Ingen allergier eller intolerancer/)
  const knap = walk(kostPraeferencerView({ svar: tom, status: '', arbejder: false, raekke: null })).find(n => n.type === 'button')
  assert.equal(knap.props.disabled, true)
  assert.equal(allergiSvaret({ ...tom, ingenAllergi: true }), true)
  assert.equal(allergiSvaret({ ...tom, allergier: ['fisk'] }), true)
  assert.equal(allergiSvaret({ ...tom, allergiOrd: 'kiwi' }), true)
  const fri = walk(kostPraeferencerView({ svar: { ...tom, ingenAllergi: true }, status: '', arbejder: false, raekke: null })).find(n => n.type === 'button')
  assert.equal(fri.props.disabled, false)
  // Coachens udgave spørger om atleten, ikke "du".
  const coach = renderToStaticMarkup(kostPraeferencerView({ svar: tom, status: '', arbejder: false, raekke: null, hvem: 'atleten' }))
  assert.match(coach, /Hvad kan atleten lide/); assert.doesNotMatch(coach, /Dine kostønsker/)
})

test('svarFraRaekke udfylder skemaet fra rækken og viser seneste svar', () => {
  const r = { kan_lide: ['kylling', 'dansk'], ikke_lide: ['svampe'], allergier: ['fisk'], allergi_ord: [], budget_uge: 900, tid_pr_dag: 45, maaltider: 4, opdateret: '2026-12-14T10:00:00Z' }
  const svar = svarFraRaekke(r)
  assert.deepEqual(svar, { kanLide: 'kylling, dansk', kanIkkeLide: 'svampe', allergier: ['fisk'], allergiOrd: '', ingenAllergi: false, budgetUge: 900, tidPrDag: 45, maaltider: 4 })
  const html = renderToStaticMarkup(kostPraeferencerView({ svar, status: '', arbejder: false, raekke: r }))
  assert.match(html, /Senest svaret 14\. dec\.: kan lide: kylling, dansk · kan ikke lide: svampe · allergier: fisk · budget: 900 kr\/uge · tid: 45 min\/dag · måltider: 4/)
  assert.ok(svarFraRaekke({ ...r, allergier: [], allergi_ord: [] }).ingenAllergi)
})
