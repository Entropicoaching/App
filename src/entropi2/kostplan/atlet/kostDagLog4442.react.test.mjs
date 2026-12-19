// Ordre 4442: på Kost "I dag" logges et måltid, der er spist ude, med ét tryk på måltidet (samme knap som et almindeligt
// måltid). Rækken lander i meal_logs under planmåltidets navn, måltidet står som spist, og dagstallet tæller det med.
// Coachens plan er uændret. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const skjult = n => n.hidden === true || n.getAttribute?.('hidden') != null || /display:\s*none/.test(n.getAttribute?.('style') ?? '')
const synlig = (node, host) => { for (let n = node; n && n !== host; n = n.parentElement) if (skjult(n)) return false; return true }

test('4442: spist ude logges med ét tryk; meal_logs har rækken, måltidet er spist, og dagstallet tæller det', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T10:00:00+01:00') })
  const f = fixture({ lunchName: 'Kl. 20:00 · Aftensnack', tredjeMaaltid: true }); f.approve()
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 10; i++) await tick() })
  const synlige = sel => all(dom.host, sel).filter(n => synlig(n, dom.host))
  const tryk = async node => act(async () => { propsOf(node).onClick(); for (let i = 0; i < 12; i++) await tick() })
  const planFoer = JSON.stringify(f.plan.data.kostplan_v1_versions)
  const talFoer = synlige('[data-i-dag-tal]')[0].textContent

  await tryk(synlige('[data-tilpas-knap]')[0])
  await tryk(synlige('[data-tilpas="ude-normal"]')[0])
  const raekke = synlige('[data-i-dag-maaltid]')[0]
  assert.match(raekke.textContent, /Log som spist/, 'måltidet kan logges (4449: før Log ○)')
  assert.equal(propsOf(raekke).disabled, false)
  const ca = Number(raekke.textContent.match(/ca\. ([\d.]+) kcal/)[1].replace('.', ''))
  const navn = raekke.getAttribute('data-i-dag-maaltid')
  const foer = f.rows.length

  // Ét tryk på måltidet.
  await tryk(raekke)
  assert.equal(f.rows.length, foer + 1, 'én række i meal_logs')
  const row = f.rows.at(-1)
  assert.equal(row.kcal, ca)
  for (const k of ['kcal', 'protein', 'carb', 'fat']) assert.ok(Number.isInteger(row[k]), k)
  assert.ok(navn)
  const efter = synlige('[data-i-dag-maaltid]').find(n => n.getAttribute('data-i-dag-maaltid') === navn)
  assert.match(efter.textContent, /✓ Spist/)
  assert.match(efter.textContent, /Spist ude \(normal\)/)
  assert.match(efter.textContent, new RegExp(`${ca} kcal`))
  const tal = s => Number((s.match(/^([\d.]+)/)?.[1] ?? '0').replace('.', ''))
  assert.equal(tal(synlige('[data-i-dag-tal]')[0].textContent), tal(talFoer) + ca, 'dagstallet tæller spist ude med')
  assert.equal(JSON.stringify(f.plan.data.kostplan_v1_versions), planFoer, 'coachens plan er uændret')
})
