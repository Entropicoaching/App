// 4163 (Marc 13. dec.): måltidets fødevaredata er en tabel med tal, og dagens og ugens vitaminer og
// mineraler har tal og procent af NNR 2023. Plan med lokale navne uden snapshot, som skillens uger.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import MealFoodData from './MealFoodData.mjs'
import { plannedMicronutrientsView } from './plannedMicronutrients.mjs'
import { UgeOverblikView } from './UgeOverblik.mjs'

const food = (id, name, grams, kcal100, protein100, carb100, fat100) => ({ id, name, grams, kcal100, protein100, carb100, fat100 })
const morgen = { id: 'm1', name: 'Morgenmad', foods: [
  food('f1', 'Æg helt', 120, 143, 13, 1, 10), food('f2', 'Rugbrød', 100, 220, 8, 40, 3), food('f3', 'Tomat', 100, 18, 1, 4, 0)] }
// 4206: Hummus har nu en nærmeste Frida-række; Quinoa kogt er fødevaren uden række.
const frokost = { id: 'm2', name: 'Frokost', foods: [food('f4', 'Quinoa kogt', 60, 120, 4, 21, 2), food('f5', 'Rugbrød', 100, 220, 8, 40, 3)] }
const tekst = html => html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|')

test('måltidets fødevaredata: gram, kcal, protein, kulhydrat, fedt og fibre pr. ingrediens og i alt', () => {
  const t = tekst(renderToStaticMarkup(h(MealFoodData, { meal: morgen })))
  assert.match(t, /Fødevare\|g\|kcal\|Prot\.\|Kulh\.\|Fedt\|Fibre/)
  assert.match(t, /Æg helt\|120\|172\|16\|1,2\|12\|0\|/)
  assert.match(t, /Rugbrød\|100\|220\|8\|40\|3\|8,5\|/)
  assert.match(t, /I alt\|320\|410\|25\|45\|15\|9,9\|/)
  assert.match(t, /D-vitamin\|2,6 µg · 26 % af dagens anbefaling/)
  assert.doesNotMatch(t, /Ukendt – mangler data|ukendt/i)
  assert.match(t, /Frida version 5\.5/)
})

test('en fødevare uden Frida-række nævnes ved navn, resten regnes', () => {
  const t = tekst(renderToStaticMarkup(h(MealFoodData, { meal: frokost })))
  assert.match(t, /† Quinoa kogt findes ikke i Frida/)
  assert.match(t, /Jern\|mindst 1,6 mg · mindst \d+ %/)
  // 4206: hummus vises med den nærmeste række og kilden ved tallet.
  const t3 = tekst(renderToStaticMarkup(h(MealFoodData, { meal: { ...frokost, foods: [food('f6', 'Hummus', 60, 166, 8, 14, 10)] } })))
  assert.match(t3, /\* Hummus findes ikke i Frida; tallene er den nærmeste række: Kikærter, lyse, kogte, konserves\./)
})

test('dagens vitaminer: tal, anbefaling, procent og lav markering', () => {
  const html = renderToStaticMarkup(plannedMicronutrientsView(h, morgen.foods, { koen: 'f' }))
  const t = tekst(html)
  assert.match(t, /Vitaminer og mineraler i dag/)
  assert.match(t, /Jern ▼ lavt\|4 mg\|15 mg\|26 %/)
  assert.match(t, /A-vitamin ▼ lavt\|403 µg RE\|700 µg RE\|58 %/)
  assert.ok((html.match(/data-lav/g) ?? []).length >= 3)
  assert.match(t, /nord2023-003/)
  assert.doesNotMatch(t, /Køn er ikke oplyst|mindst/)
  // Mangler en fødevare tallet, er summen "mindst" og markeres ikke som lav; fødevaren nævnes.
  const html2 = renderToStaticMarkup(plannedMicronutrientsView(h, [...morgen.foods, ...frokost.foods], { koen: 'f' }))
  const t2 = tekst(html2)
  assert.match(t2, /Jern\|mindst 5,5 mg\|15 mg\|≥ 37 %/)
  assert.equal((html2.match(/data-lav/g) ?? []).length, 0)
  assert.match(t2, /Mangler data i Frida: Quinoa kogt \(alle stoffer\)/)
})

test('ugens vitaminer i ugeoverblikket er et snit pr. plandag', () => {
  const raekker = ['2026-12-14', '2026-12-15'].map(date => ({ date, celler: { morgen: [{ meal: morgen, navn: 'Æg' }], frokost: [], aften: [], mellem: [] } }))
  const t = tekst(renderToStaticMarkup(h(UgeOverblikView, { raekker, today: '2026-12-14', bred: true })))
  assert.match(t, /Ugens vitaminer og mineraler/)
  assert.match(t, /Snit pr\. dag af planens 2 dage/)
  assert.match(t, /D-vitamin ▼ lavt\|2,6 µg\|10 µg\|26 %/)
  // Kønnet fra atletens række vælger kvindernes NNR-værdi for jern i ugen (KONTROL-forslag 1).
  const kvinde = tekst(renderToStaticMarkup(h(UgeOverblikView, { raekker, today: '2026-12-14', bred: true, koen: 'f' })))
  assert.match(kvinde, /Jern ▼ lavt\|4 mg\|15 mg\|26 %/)
  assert.doesNotMatch(kvinde, /Køn er ikke oplyst/)
})
