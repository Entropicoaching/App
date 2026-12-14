// 4205 (Marc 14. dec.): "kostdelen ... lidt or meget tekstvæg ... nemt kan overskue ugens måltider og dykke ned i det enkelte måltid".
// Ugen som 7 dagknapper, dagens måltider som kort med store tal, sum som bjælker, måltidet i dybden med plads til opskrift.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { UgeOverblikView } from './UgeOverblik.mjs'
import { ugeDatoer, bygUge, readUge } from './ugeOverblikModel.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { ALLE_OPSKRIFTER } from '../husstand/opskrifter.mjs'

const recipe = ALLE_OPSKRIFTER.find(r => r.steps?.length)
const food = (id, name, grams, kcal100, protein100, carb100 = 10, fat100 = 5) => ({ id, name, grams, kcal100, protein100, carb100, fat100 })
const dag = (d, i) => ({ date: d, targets: { kcal: 2000, protein: 160 }, meals: [
  { id: d + 'm', name: 'Kl. 07:30 · Morgenmad', foods: [food('a', 'Skyr', 200, 60, 11), food('b', 'Havregryn', 50, 370, 13)] },
  { id: d + 'f', name: 'Frokost', foods: [food('c', 'Rugbrød', 100, 210, 6)] },
  { id: d + 'a', name: 'Kl. 18:30 · Aftensmad', ...(i === 3 ? { opskriftId: recipe.id } : {}), foods: [food('d', 'Ret ' + (i + 1), 300, 150, 10)] }] })
const today = '2026-11-05'
const uge = ugeDatoer(today).map(dag)

async function mount(t, el) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(el); await tick() })
  return dom
}
const click = node => act(async () => { await propsOf(node).onClick(); await tick() })
const dage = host => all(host, 'button').filter(n => n.getAttribute('data-uge-dag') !== null)
const kort = host => all(host, 'button').filter(n => n.getAttribute('data-maaltid-kort') !== null)
const dybde = host => all(host, 'div').find(n => n.getAttribute('data-maaltid-dybde') !== null)
const tilbage = host => all(host, 'button').find(n => n.getAttribute('data-tilbage') !== null)
// Prøve-DOM'en kan ikke klone; afsnit i en fold sorteres fra, og foldenes tekst trækkes fra.
const iFold = (host, node) => all(host, 'details').some(d => d.textContent.includes(node.textContent))
const afsnitUdenFold = host => all(host, 'p').filter(p => !iFold(host, p))
const tekstUdenFold = host => all(host, 'details').reduce((s, d) => s.replace(d.textContent, ''), host.textContent)

test('4205: ugen på ét blik: 7 dage med i dag fremhævet og valgt, ét kort pr. måltid med kcal og protein i store tal', async t => {
  const ui = await mount(t, h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, bred: false, hour: 16 }))
  const d = dage(ui.host)
  assert.equal(d.length, 7)
  assert.deepEqual(d.map(n => n.getAttribute('aria-pressed')), ['false', 'false', 'false', 'true', 'false', 'false', 'false'])
  assert.equal(d[3].getAttribute('aria-current'), 'date')
  assert.match(d[3].textContent, /I dag/)
  const k = kort(ui.host)
  assert.deepEqual(k.map(n => n.getAttribute('data-maaltid-kort')), [today + 'm', today + 'f', today + 'a'])
  // Skyr 200 g (120 kcal, 22 g) + havregryn 50 g (185 kcal, 6,5 g), protein i hele gram
  assert.match(k[0].textContent, /Morgenmad/)
  assert.match(all(k[0], 'span').find(n => n.getAttribute('data-kort-kcal') !== null).textContent, /^305\s+kcal$/)
  assert.match(all(k[0], 'span').find(n => n.getAttribute('data-kort-protein') !== null).textContent, /^29\s+g protein$/)
  assert.match(k[2].textContent, new RegExp(recipe.name))
  // Ingen lange tekstafsnit uden for folderne.
  const lange = afsnitUdenFold(ui.host).map(n => n.textContent).filter(s => s.length > 80)
  assert.deepEqual(lange, [])
})

test('4205: dagens sum er bjælker mod målet øverst; i dag med spist, andre dage planen', async t => {
  const spist = new Set([today + 'm'])
  const ui = await mount(t, h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, bred: false, hour: 16, spist }))
  const sum = all(ui.host, 'div').find(n => n.getAttribute('data-dag-sum') !== null)
  assert.equal(sum.getAttribute('data-dag-sum'), 'spist')
  const meters = all(sum, '[role="meter"]')
  assert.equal(meters.length, 2)
  assert.match(sum.textContent, /305\s*\/ 2\.000 kcal/)
  assert.equal(meters[0].getAttribute('aria-valuenow'), '15')
  assert.match(all(kort(ui.host)[0], 'span').find(n => n.getAttribute('data-spist') !== null).textContent, /Spist/)
  await click(dage(ui.host)[0])
  const plan = all(ui.host, 'div').find(n => n.getAttribute('data-dag-sum') !== null)
  assert.equal(plan.getAttribute('data-dag-sum'), 'plan')
  // 305 + 210 + 450 kcal
  assert.match(plan.textContent, /965\s*\/ 2\.000 kcal/)
  assert.deepEqual(kort(ui.host).map(n => n.getAttribute('data-maaltid-kort')), [uge[0].date + 'm', uge[0].date + 'f', uge[0].date + 'a'])
})

test('4205: tryk på et måltid åbner det i dybden med ingredienser, foldet fødevaredata og opskriftens fremgangsmåde; Tilbage fører til samme dag', async t => {
  const ui = await mount(t, h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, bred: false, hour: 16 }))
  await click(dage(ui.host)[1])
  await click(kort(ui.host)[0])
  const d = dybde(ui.host)
  assert.equal(d.getAttribute('data-maaltid-dybde'), uge[1].date + 'm')
  assert.equal(kort(ui.host).length, 0)
  const ingr = all(d, 'li').map(n => n.textContent)
  assert.match(ingr[0], /Skyr.*200 g.*120 kcal.*22 g protein/)
  assert.match(ingr[1], /Havregryn.*50 g.*185 kcal/)
  const fd = all(d, 'details').find(n => n.getAttribute('data-foedevaredata') !== null)
  assert.ok(fd); assert.equal(fd.getAttribute('open'), null)
  // Uden opskrift: ingen plads, ingen tekst.
  assert.equal(all(d, 'section').filter(n => n.getAttribute('data-opskrift-plads') !== null).length, 0)
  assert.doesNotMatch(tekstUdenFold(d), /Opskrift/)
  await click(tilbage(ui.host))
  assert.equal(dybde(ui.host), undefined)
  assert.equal(dage(ui.host)[1].getAttribute('aria-pressed'), 'true')
  assert.equal(kort(ui.host)[0].getAttribute('data-maaltid-kort'), uge[1].date + 'm')
  // Med opskrift: fremgangsmåden står i pladsen.
  await click(dage(ui.host)[3])
  await click(kort(ui.host)[2])
  const plads = all(dybde(ui.host), 'section').find(n => n.getAttribute('data-opskrift-plads') !== null)
  assert.equal(plads.getAttribute('data-opskrift-plads'), recipe.id)
  assert.equal(all(plads, 'ol li').length, recipe.steps.length)
  assert.equal(all(plads, 'h4')[0].textContent, 'Opskrift')
})

test('4205: ugen pr. måltidstype (4101) er bevaret, men foldet væk', async t => {
  const ui = await mount(t, h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, bred: false, hour: 16 }))
  const fold = all(ui.host, 'details').find(n => n.getAttribute('data-uge-tabel') !== null)
  assert.ok(fold); assert.equal(fold.getAttribute('open'), null)
  assert.equal(all(fold, 'tbody tr').filter(r => r.getAttribute('data-mikro-del') === null).length, 7)
})

test('4205: readUge giver dagens mål og måltider i planens rækkefølge', async () => {
  const f = fixture({ tredjeMaaltid: true }); f.approve()
  const raekker = await readUge({ client: f.client, athleteId, today: date })
  const r = raekker.find(x => x.date === date)
  assert.ok(Array.isArray(r.maaltider) && r.maaltider.length > 0)
  assert.ok(r.maal && 'kcal' in r.maal)
})

test('4205: Kost kobler spiste planmåltider ind i Ugen, og coachens filer bruger ikke den nye visning', () => {
  const frame = readFileSync(new URL('./KostDayFrame.mjs', import.meta.url), 'utf8')
  assert.match(frame, /UgeOverblik, \{[^}]*spist/)
  assert.match(frame, /UgeOverblik, \{[^}]*dage: true/)
  // Coachens visning af kostugen er uændret: PortalPlan slår ikke dage til, og uden dage er visningen den gamle tabel.
  const portal = readFileSync(new URL('../coach/PortalPlan.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(portal, /UgeDage|dage: true/)
  assert.ok(renderToStaticMarkup(h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, bred: true })).includes('data-uge-dage'))
  const coach = renderToStaticMarkup(h(UgeOverblikView, { raekker: bygUge(uge), today, bred: true }))
  assert.ok(!coach.includes('data-uge-dage') && !coach.includes('data-uge-tabel') && coach.includes('<thead>'))
})
