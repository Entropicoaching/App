// 4239 (KONTROL i 4229): Ugens måltidskort viste planens kcal for et spist måltid med rettede gram, mens dagens sum
// talte de rettede gram (751 af 990 kcal). Kortet og summen skal vise de samme tal; ikke spiste måltider viser planen.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { UgeOverblikView } from './UgeOverblik.mjs'
import { ugeDatoer, bygUge } from './ugeOverblikModel.mjs'
import { dagSum, dagensMaaltider, maaltidsTal } from './UgeDage.mjs'
import { all, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const food = (id, name, grams, kcal100, protein100) => ({ id, name, grams, kcal100, protein100, carb100: 10, fat100: 5 })
const today = '2026-11-05'
const uge = ugeDatoer(today).map(d => ({ date: d, targets: { kcal: 2000, protein: 160 }, meals: [
  { id: d + 'm', name: 'Morgenmad', foods: [food('a', 'Skyr', 200, 60, 11), food('b', 'Havregryn', 50, 370, 13)] },
  { id: d + 'f', name: 'Frokost', foods: [food('c', 'Rugbrød', 100, 210, 6)] }] }))

async function vis(t, spist) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, bred: false, hour: 9, spist })); await tick() })
  const kort = all(dom.host, 'button').filter(n => n.getAttribute('data-maaltid-kort') !== null)
  const tal = (node, navn) => all(node, 'span').find(n => n.getAttribute(navn) !== null).textContent
  const sum = all(dom.host, 'div').find(n => n.getAttribute('data-dag-sum') !== null)
  return { kort, tal, sum }
}

test('4239: et spist måltid med rettede gram viser de spiste tal på kortet, samme som dagens sum', async t => {
  // Morgenmad efter plan er 305 kcal og 28,5 g protein; atleten har rettet til halvdelen.
  const spist = new Map([[today + 'm', { kcal: 152.5, protein: 14.5 }]])
  const { kort, tal, sum } = await vis(t, spist)
  assert.equal(kort.length, 2)
  assert.match(tal(kort[0], 'data-kort-kcal'), /^153\s*kcal$/, 'kortet viser kcal for de rettede gram, ikke planens 305')
  assert.match(tal(kort[0], 'data-kort-protein'), /^15\s*g protein$/)
  assert.match(sum.textContent, /153\s*\/ 2\.000 kcal/)
  // Ikke spist: planens tal som før.
  assert.match(tal(kort[1], 'data-kort-kcal'), /^210\s*kcal$/)
  // Samme beregning: de spiste korts tal lagt sammen er dagens spiste sum.
  const r = bygUge(uge).find(raekke => raekke.date === today)
  const spiste = dagensMaaltider(r).filter(meal => spist.has(meal.id)).map(meal => maaltidsTal(meal, spist))
  assert.equal(spiste.reduce((n, v) => n + v.kcal, 0), dagSum(r, spist).spist.kcal)
  assert.equal(spiste.reduce((n, v) => n + v.protein, 0), dagSum(r, spist).spist.protein)
})

test('4239: uden spist (eller som Set fra ældre kaldere) viser kortene planens tal, og kortene summer til planen', async t => {
  const { kort, tal } = await vis(t, new Set([today + 'm']))
  assert.match(tal(kort[0], 'data-kort-kcal'), /^305\s*kcal$/)
  const r = bygUge(uge).find(raekke => raekke.date === today)
  assert.equal(dagensMaaltider(r).reduce((n, meal) => n + maaltidsTal(meal, null).kcal, 0), dagSum(r).plan.kcal)
})
