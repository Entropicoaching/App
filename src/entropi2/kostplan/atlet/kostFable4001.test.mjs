// 4001: fund fra gennemgangen af kostdelen ende til ende i mock før testugen (13. dec. 2026).
// Hver prøve var rød før sin rettelse og grøn efter.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { manglerLinje, statusLinje, andenMaengdeAfPlan, andreRetterEndPlan, kanRetteNogen } from './kostIDagModel.mjs'
import { ugeLinje } from './kostvaneModel.mjs'
import MealRecipe from './MealRecipe.mjs'
import { ALLE_OPSKRIFTER } from '../husstand/opskrifter.mjs'

const snap = (kcal, protein, targets) => ({ loaded: true, date: '2026-12-13', logs: [], totals: { kcal, protein }, targets })

test('4001 fund 1: "2.285 af 2.285 kcal" i statuslinjen giver aldrig "1 kcal mangler" lige under', () => {
  // Alt som planlagt: hvert måltid afrundes for sig, så summen ligger lige under planens uafrundede mål.
  const s = snap(2284.6, 170.6, { kcal: 2285.1, protein: 171.1 })
  assert.equal(statusLinje(s), 'I dag 2.285 af 2.285 kcal · 171 af 171 g protein')
  assert.equal(manglerLinje(s), 'Dagens kcal og protein er nået.')
  // En rest, der også ses i statuslinjen, vises stadig.
  const t = snap(2284.4, 169.4, { kcal: 2285.1, protein: 171.1 })
  assert.equal(statusLinje(t), 'I dag 2.284 af 2.285 kcal · 169 af 171 g protein')
  assert.equal(manglerLinje(t), '1 kcal og 2 g protein mangler.')
})

test('4001 fund 2: opskrift på ét minut skriver "1 minut", ikke "1 minutter"', () => {
  const recipe = ALLE_OPSKRIFTER.find(r => r.minutter === 1)
  assert.ok(recipe, 'fixture: en opskrift på 1 minut findes i kataloget')
  const meal = { name: 'Før træning', opskriftId: recipe.id, foods: [{ id: 'f1', name: 'Proteinmælk', grams: 330 }] }
  const html = renderToStaticMarkup(h(MealRecipe, { meal }))
  assert.match(html, /1 minut · 1 portion/)
  assert.doesNotMatch(html, /1 minutter/)
  const flere = ALLE_OPSKRIFTER.find(r => r.minutter > 1)
  assert.match(renderToStaticMarkup(h(MealRecipe, { meal: { ...meal, opskriftId: flere.id } })), new RegExp(`${flere.minutter} minutter · 1 portion`))
})

test('4001 fund 4: en søndag med 0 af 7 lover ikke "7 dage mere"; sidst på ugen siges det, at målet starter forfra mandag', () => {
  assert.equal(ugeLinje([], '2026-12-13', 7), '0 af 7 kostdage i denne uge. I dag tæller med, når du logger et måltid. Ugen slutter søndag, og målet starter forfra mandag.')
  // Mandag er der plads til alle 7; fredag med 5 logget er der plads til de 2, der mangler.
  assert.equal(ugeLinje([], '2026-12-14', 7), '0 af 7 kostdage i denne uge. I dag tæller med, når du logger et måltid. 7 dage mere til ugens mål.')
  assert.equal(ugeLinje(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'], '2026-12-18', 7), '5 af 7 kostdage i denne uge. 2 dage mere til ugens mål.')
  // Lørdag med 4 af 7: kun 2 dage tilbage, så målet kan ikke nås.
  assert.match(ugeLinje(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-19'], '2026-12-19', 7), /^4 af 7 kostdage i denne uge\. Ugen slutter søndag/)
})

test('4001 fund 5: en rettet portion set fra en anden telefon er "anden mængde", ikke "andre retter"', () => {
  // Morgenmad 566 g (495,8 kcal · 38,9 g) rettet til 400 g på telefon 1; telefon 2 ser kun rækken 351 kcal · 27 g.
  const meal = { name: 'Morgenmad', values: { kcal: 495.8, protein: 38.9 } }
  const raekke = { meal: 'Morgenmad', kcal: 351, protein: 27 }
  assert.equal(andreRetterEndPlan(raekke, meal), true, 'uden for 10 % af planen')
  assert.equal(andenMaengdeAfPlan(raekke, meal), true)
  // Andre retter: 350 kcal, men næsten intet protein, er ikke en skaleret portion.
  assert.equal(andenMaengdeAfPlan({ meal: 'Morgenmad', kcal: 350, protein: 8 }, meal), false)
  // Uden tal afgøres intet.
  assert.equal(andenMaengdeAfPlan({ meal: 'Morgenmad', kcal: null, protein: 27 }, meal), false)
  assert.equal(andenMaengdeAfPlan(raekke, { name: 'Morgenmad' }), false)
})

test('4001 fund 6: "tryk på navnet for at rette mængden" kun når en vist række kan rettes', () => {
  const listen = [{ id: 'a' }, { id: 'b' }]
  assert.equal(kanRetteNogen(listen, new Set(['b'])), true)
  assert.equal(kanRetteNogen(listen, new Set(['x'])), false, 'planrækker fra en anden telefon kan ikke rettes')
  assert.equal(kanRetteNogen([], new Set(['a'])), false)
  assert.equal(kanRetteNogen(listen, undefined), false)
})
