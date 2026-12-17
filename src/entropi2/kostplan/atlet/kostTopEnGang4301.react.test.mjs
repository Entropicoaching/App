// 4301 (Marc 15. dec.: "når den samme ting opstår 2 gnge"): Kost i dags Næste-knap viser ret, kcal og protein; Ugens kort for
// samme måltid i dag står som én linje (Næste) og åbner det samme måltid. Andre dage og uden Kost i dag over Ugen er uændret.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { UgeOverblikView } from './UgeOverblik.mjs'
import { ugeDatoer, bygUge } from './ugeOverblikModel.mjs'
import { saetNaesteIUgen } from './seUgenSignal.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const food = (id, name, grams, kcal100, protein100) => ({ id, name, grams, kcal100, protein100, carb100: 10, fat100: 5 })
const today = '2026-11-05'
const uge = ugeDatoer(today).map(d => ({ date: d, targets: { kcal: 2000, protein: 160 }, meals: [
  { id: d + 'm', name: 'Morgenmad', foods: [food('a', 'Skyr', 200, 60, 11)] },
  { id: d + 'f', name: 'Frokost', foods: [food('c', 'Rugbrød', 100, 210, 6)] }] }))

async function vis(t, { iDagOverUgen = true, spist = new Map([[today + 'm', { kcal: 120, protein: 22 }]]) } = {}) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); saetNaesteIUgen(null); await tick() }); dom.restore() })
  await act(async () => { root.render(h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, bred: false, hour: 9, spist, iDagOverUgen })); await tick() })
  const kort = () => all(dom.host, 'button').filter(n => n.getAttribute('data-maaltid-kort') !== null)
  return { dom, kort }
}

test('4301: Ugens kort for Kost i dags næste måltid står som én linje uden ret og tal, og åbner måltidet', async t => {
  const r = await vis(t)
  assert.match(r.kort()[1].textContent, /Rugbrød/, 'uden signal står kortet helt')
  await act(async () => { saetNaesteIUgen(today + 'f'); await tick() })
  const [morgen, frokost] = r.kort()
  assert.equal(frokost.getAttribute('data-naeste-over'), '')
  // 4372: "Næste" står kun i Kost i dags knap; kortet nævner kun måltidet.
  assert.match(frokost.textContent.replace(/\s+/g, ' ').trim(), /^Frokost ?›$/)
  assert.ok(!/Rugbrød|kcal|protein/.test(frokost.textContent), frokost.textContent)
  assert.match(frokost.getAttribute('aria-label'), /^Frokost: .*næste måltid, åbn måltidet$/)
  assert.match(morgen.textContent, /Skyr|✓ Spist/, 'det spiste kort er uændret')
  await act(async () => { await propsOf(frokost).onClick(); await tick() })
  assert.equal(all(r.dom.host, 'div').find(n => n.getAttribute('data-maaltid-dybde') !== null)?.getAttribute('data-maaltid-dybde'), today + 'f', 'ét tryk åbner måltidet')
  // Signalet slukkes: kortet står helt igen.
  await act(async () => { saetNaesteIUgen(null); await tick() })
})

test('4301: uden Kost i dag over Ugen foldes intet', async t => {
  const r = await vis(t, { iDagOverUgen: false })
  await act(async () => { saetNaesteIUgen(today + 'f'); await tick() })
  assert.equal(r.kort().filter(n => n.getAttribute('data-naeste-over') !== null).length, 0)
  assert.match(r.kort()[1].textContent, /kcal/)
})
