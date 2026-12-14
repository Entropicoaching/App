// 4206 (Marc 14. dec. ca. 21:55): "derudover skal vi også have koblet rigtige opskrifter på".
// Marc 13. dec. ca. 21:20: fødevaredata "fortæller meget lidt konkret brugbart".
// Hvert måltid i coachens opskriftsliste har en rigtig opskrift (gram, Frida-tal, portioner, tid, korte trin),
// og atletens måltid finder sin opskrift. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { RECIPES } from './index.mjs'
import * as opslag from './opslag.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import { fridaRaekke } from '../foedevarer/naeringsopslag.mjs'
import * as kobling from '../foedevarer/naeringsdataKobling.mjs'
import { opskriftFor } from '../atlet/MealRecipe.mjs'
import { harOpskrift } from '../atlet/maaltidOpskrift.mjs'
import { OpskriftPlads } from '../atlet/UgeDage.mjs'

const navn = new Map(FOODS.map(food => [food.id, food.name]))
// Sådan ser et måltid ud hos atleten, når coachen har valgt opskriften i kostplanen (ingen opskriftId gemmes).
const maaltid = (recipe, faktor = 1.37) => ({ id: 'm1', name: 'Frokost',
  foods: recipe.ingredients.map((item, i) => ({ id: 'f' + i, name: navn.get(item.foodId), grams: Math.round(item.grams * faktor) })) })

test('4206: coachens opskrifter er rigtige opskrifter med tid, portioner og korte trin', () => {
  assert.ok(RECIPES.length >= 20)
  for (const kategori of ['morgenmad', 'frokost', 'aftensmad', 'mellemmaaltid']) {
    assert.ok(RECIPES.some(r => r.category === kategori), kategori)
  }
  assert.ok(RECIPES.filter(r => r.vegetar === true).length >= 5)
  for (const r of RECIPES) {
    assert.ok(Number.isInteger(r.minutter) && r.minutter > 0, r.id + ' minutter')
    assert.ok(Number.isInteger(r.portioner) && r.portioner >= 1, r.id + ' portioner')
    assert.ok(Array.isArray(r.krydderier), r.id + ' krydderier')
    assert.equal(typeof r.vegetar, 'boolean', r.id + ' vegetar')
    assert.ok(r.steps.length >= 2, r.id + ' mindst to trin')
    for (const step of r.steps) assert.ok(step.length <= 160 && !/[–—]/.test(step), r.id + ': ' + step)
  }
})

test('4206: vegetar passer med ingredienserne', () => {
  const koed = /kylling|okse|svin|laks|tun|torsk|makrel|skinke|kalkun|rejer|bøf/i
  for (const r of RECIPES) {
    const harKoed = r.ingredients.some(item => koed.test(navn.get(item.foodId)))
    assert.equal(r.vegetar, !harKoed, r.id)
  }
})

test('4206: Hummus og Tortilla wrap har nærmeste Frida-række med kilde; Quinoa kogt står som ukendt', () => {
  assert.deepEqual(fridaRaekke({ name: 'Hummus' }) && { foodId: fridaRaekke({ name: 'Hummus' }).foodId, slags: fridaRaekke({ name: 'Hummus' }).slags }, { foodId: 1812, slags: 'naermeste' })
  assert.deepEqual(fridaRaekke({ name: 'Tortilla wrap' }) && { foodId: fridaRaekke({ name: 'Tortilla wrap' }).foodId, slags: fridaRaekke({ name: 'Tortilla wrap' }).slags }, { foodId: 1704, slags: 'naermeste' })
  assert.match(fridaRaekke({ name: 'Hummus' }).navn, /Kikærter/)
  assert.match(fridaRaekke({ name: 'Tortilla wrap' }).navn, /pitabrød/)
  assert.equal(fridaRaekke({ name: 'Quinoa kogt' }), null)
  assert.ok(kobling.MANGLER_I_FRIDA.includes('Quinoa kogt'))
  assert.ok(!kobling.MANGLER_I_FRIDA.includes('Hummus') && !kobling.MANGLER_I_FRIDA.includes('Tortilla wrap'))
  // Hver mangel har en grund, der kan stå i appen.
  for (const n of kobling.MANGLER_I_FRIDA) assert.ok(kobling.MANGLER_GRUND?.[n]?.length > 10, n)
  const tal = opslag.opskriftsTal(RECIPES.find(r => r.id === 'linse-quinoa'))
  const quinoa = tal.ingredienser.find(i => i.navn === 'Quinoa kogt')
  assert.equal(quinoa.kilde, 'Ukendt, mangler data')
  assert.equal(quinoa.kcal, null)
})

test('4206: hver opskrift har Frida-tal for alle ingredienser (eller en navngiven mangel)', () => {
  assert.equal(new Set(opslag.OPSKRIFT_OPSLAG.map(r => r.id)).size, opslag.OPSKRIFT_OPSLAG.length)
  for (const r of opslag.OPSKRIFT_OPSLAG) {
    const tal = opslag.opskriftsTal(r)
    assert.equal(tal.ingredienser.length, r.ingredients.length, r.id)
    for (const i of tal.ingredienser) {
      assert.ok(i.gram > 0, r.id + ' ' + i.navn)
      if (kobling.MANGLER_I_FRIDA.includes(i.navn)) { assert.equal(i.kilde, 'Ukendt, mangler data'); continue }
      assert.ok(i.frida && Number.isInteger(i.frida.foodId), r.id + ': ' + i.navn + ' mangler Frida-række')
      assert.match(i.kilde, /^Frida 5\.5: /)
      for (const key of ['kcal', 'protein', 'kulhydrat', 'fedt']) assert.ok(Number.isFinite(i[key]) && i[key] >= 0, r.id + ' ' + i.navn + ' ' + key)
    }
    assert.ok(tal.pr_portion.protein > 0, r.id)
  }
  // Coachens liste: kun Quinoa kogt må mangle.
  const mangler = RECIPES.flatMap(r => r.ingredients.map(item => navn.get(item.foodId))).filter(n => !fridaRaekke({ name: n }))
  assert.deepEqual([...new Set(mangler)], ['Quinoa kogt'])
})

test('4206: hvert måltid i coachens liste finder sin opskrift, også uden opskriftId', () => {
  const saet = RECIPES.map(r => r.ingredients.map(item => item.foodId).sort().join('|'))
  assert.equal(new Set(saet).size, RECIPES.length, 'to opskrifter med samme fødevarer kan ikke skelnes')
  for (const r of RECIPES) {
    assert.equal(opskriftFor({ opskriftId: r.id })?.id, r.id, r.id + ' via id')
    assert.equal(opskriftFor(maaltid(r))?.id, r.id, r.id + ' via fødevarer')
    assert.equal(harOpskrift(maaltid(r)), true, r.id)
    const html = renderToStaticMarkup(h(OpskriftPlads, { meal: maaltid(r) }))
    assert.match(html, new RegExp(`data-opskrift-plads="${r.id}"`))
    for (const step of r.steps) assert.ok(html.includes(step.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')), r.id)
  }
})

test('4206: et måltid med andre fødevarer får ingen opskrift; opskriftId vinder over fødevarerne', () => {
  const r = RECIPES[0]
  const andet = maaltid(r); andet.foods = andet.foods.slice(1)
  assert.equal(opskriftFor(andet), null)
  const ekstra = maaltid(r); ekstra.foods.push({ id: 'x', name: 'Smør', grams: 5 })
  assert.equal(opskriftFor(ekstra), null)
  const medId = { ...maaltid(RECIPES[1]), opskriftId: r.id }
  assert.equal(opskriftFor(medId).id, r.id)
  assert.equal(opskriftFor({ opskriftId: 'findes-ikke', foods: [] }), null)
})
