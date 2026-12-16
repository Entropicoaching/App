// 4246 (Marc 15. dec.: "forvent ikke altid brugeren sætter sig og læser alt i kronologisk rækkefølge det skal være iniativt"):
// dybdevisningen af et spist måltid viste planens kcal og gram, mens kortet (4239) viste det spiste. Samme måltid må ikke
// vise to tal. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { UgeOverblikView } from './UgeOverblik.mjs'
import { ugeDatoer, bygUge } from './ugeOverblikModel.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const food = (id, name, grams, kcal100, protein100) => ({ id, name, grams, kcal100, protein100, carb100: 10, fat100: 5 })
const today = '2026-11-05'
const uge = ugeDatoer(today).map(d => ({ date: d, targets: { kcal: 2000, protein: 160 }, meals: [
  { id: d + 'm', name: 'Morgenmad', foods: [food('a', 'Skyr', 200, 60, 11), food('b', 'Havregryn', 50, 370, 13)] },
  { id: d + 'f', name: 'Frokost', foods: [food('c', 'Rugbrød', 100, 210, 6)] }] }))

// Morgenmad efter plan: 305 kcal. Atleten spiste halvdelen: 100 g skyr og 25 g havregryn = 152,5 kcal.
const spisteFoods = [food('a', 'Skyr', 100, 60, 11), food('b', 'Havregryn', 25, 370, 13)]
const spisteTal = { kcal: 152.5, protein: 14.25, carb: 12.5, fat: 6.25 }
const styring = { controller: {}, snapshot: { mode: 'plan', phase: 'ready', canSave: true, pending: false, meals: [
  { id: today + 'm', name: 'Morgenmad', foods: spisteFoods, values: spisteTal, eaten: true, blocked: false, adjusted: true, canSave: false, editing: false },
  { id: today + 'f', name: 'Frokost', foods: uge[0].meals[1].foods, values: { kcal: 210, protein: 6, carb: 10, fat: 5 }, eaten: false, blocked: false, adjusted: false, canSave: true, editing: false }] } }

async function aabn(t, id, spist) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, bred: false, hour: 9, spist, styring })); await tick() })
  const kort = all(dom.host, 'button').find(n => n.getAttribute('data-maaltid-kort') === id)
  const kortTal = kort.textContent
  await act(async () => { propsOf(kort).onClick(); await tick() })
  if (process.env.DBG) console.log(dom.host.textContent.slice(0, 300))
  return { kortTal, dybde: all(dom.host, 'div').find(n => n.getAttribute('data-maaltid-dybde') === id), host: dom.host }
}

test('4246: dybden af et spist måltid viser de spiste gram og spist kcal, samme som kortet', async t => {
  const { kortTal, dybde } = await aabn(t, today + 'm', new Map([[today + 'm', spisteTal]]))
  const tal = all(dybde, '[data-dybde-tal]')[0].textContent
  assert.match(kortTal, /153\s*kcal/, 'kortet viser det spiste')
  assert.match(tal, /^153 kcal/, 'dybden viser samme kcal som kortet, ikke planens 305')
  assert.match(all(dybde, '[data-ingredienser]')[0].textContent, /Skyr\s*100 g/, 'de spiste gram, ikke planens 200')
  assert.match(all(dybde, '[data-ingredienser]')[0].textContent, /Havregryn\s*25 g/)
})

test('4246: et måltid, der ikke er spist, viser planens tal og gram i dybden', async t => {
  const { dybde } = await aabn(t, today + 'f', new Map([[today + 'm', spisteTal]]))
  assert.match(all(dybde, '[data-dybde-tal]')[0].textContent, /^210 kcal/)
  assert.match(all(dybde, '[data-ingredienser]')[0].textContent, /Rugbrød\s*100 g/)
})
