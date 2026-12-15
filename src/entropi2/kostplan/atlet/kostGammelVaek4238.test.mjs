// 4238 (Marc 15. dec.): "for meget fylde på kost siden ... kode det gamle væk så det hele styres fra et sted".
// Den gamle dagsliste Dagens kostplan er væk fra atletens Kost; Ret gram før spist og kontrol af blokerede måltider
// står i Ugens måltid (MaaltidDybde) med samme regler (dagsmodellens controller). Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as rh, isValidElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MaaltidDybde, MaaltidKort } from './UgeDage.mjs'
import MaaltidHandling from './MaaltidHandling.mjs'
import { ugeVersion } from './UgeOverblik.mjs'
import * as gammel from './KostplanAtlet.mjs'
import { setup, source } from './day.fixture.mjs'

// KostDayFrame med syntetiske hooks (samme greb som kostEtSted4233.test.mjs).
let owner
const createElement = (type, props, ...children) => ({ type, props: { ...props, children } })
globalThis.__syntheticDayFrame = { createElement,
  useState(initial) { return [owner.selection ?? initial, value => { owner.selection = value }] },
  useRef(initial) { return owner.ref ||= { current: initial } },
  useSyncExternalStore(_subscribe, snapshot) { return snapshot() } }
const targets = ['./KostDayFrame.mjs', './KostplanAtlet.mjs'].map(path => new URL(path, import.meta.url).href)
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && targets.includes(String(context.parentURL).split('?')[0])) return {
    url: 'data:text/javascript,' + encodeURIComponent('export const { createElement, useRef, useState, useSyncExternalStore } = globalThis.__syntheticDayFrame'), shortCircuit: true }
  return next(specifier, context)
} })
let Frame
try {
  ;({ default: Frame } = await import('./KostDayFrame.mjs?4238'))
} finally { hook.deregister(); delete globalThis.__syntheticDayFrame }
const synth = n => !n || typeof n !== 'object' ? [] : [n, ...[n.props?.children ?? []].flat(Infinity).flatMap(synth)]
const nodes = node => !isValidElement(node) ? [] : [node, ...[node.props.children].flat(Infinity).flatMap(nodes)]

test('4238: Kost tegner ikke længere den gamle dagsliste; Ugen får dagsmodellen (styring)', () => {
  owner = {}
  const s = { mode: 'plan', phase: 'ready', canSave: true, planId: 'p', planRevision: 'r', meals: [{ id: 'a', name: 'Frokost', canSave: true, foods: [] }] }
  const controller = { subscribe: () => () => {}, snapshot: () => s, load() {} }
  let tree
  try { tree = Frame({ controller, tracker: null, athleteId: 'syntetisk', date: '2026-12-15', client: {} }) } finally { owner = null }
  const alle = synth(tree)
  assert.ok(!alle.some(n => n.type?.name === 'KostplanAtletView'), 'den gamle dagsliste er ikke monteret')
  assert.ok(!alle.some(n => n.props?.['aria-label'] === 'Dagens kostplan'))
  assert.equal(tree.props.ugeOverblik.props.styring.snapshot, s)
  assert.equal(tree.props.ugeOverblik.props.styring.controller, controller)
  assert.equal(gammel.KostplanAtletView, undefined, 'ingen død kode: visningen er fjernet')
  assert.equal(gammel.default, undefined)
  assert.equal(typeof gammel.PlanAdvice, 'function', 'Planens råd bruges stadig af UpcomingPlan og coachen')
  assert.doesNotMatch(readFileSync(new URL('./KostDayFrame.mjs', import.meta.url), 'utf8'), /KostplanAtletView/)
})

const ugeMeal = meal => ({ id: meal.id, name: meal.name, foods: meal.foods.map(f => ({ ...f })) })
const styring = model => ({ snapshot: model.snapshot(), controller: model })
const handling = (model, id) => MaaltidHandling({ styring: styring(model), mealId: id })

test('4238: Ugens måltid for i dag har Spist og Ret gram; Ret gram ændrer det, der gemmes', async () => {
  const f = setup(); await f.model.load()
  const meal = f.model.snapshot().meals[0]
  const html = renderToStaticMarkup(rh(MaaltidDybde, { meal: ugeMeal(meal), dato: '2026-11-04', styring: styring(f.model), onTilbage() {} }))
  assert.match(html, /Ret gram: Frokost &lt;test&gt;/)
  assert.match(html, /Spist som planlagt/)
  assert.equal(nodes(handling(f.model, 'lunch')).filter(n => n.type === 'input').length, 3)
  nodes(handling(f.model, 'lunch')).find(n => n.type === 'input').props.onChange({ currentTarget: { value: '125,5' } })
  assert.match(renderToStaticMarkup(handling(f.model, 'lunch')), /Spist med rettede gram/)
  await nodes(handling(f.model, 'lunch')).find(n => n.type === 'button').props.onClick()
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].foods[0].grams, 125.5)
  assert.match(renderToStaticMarkup(handling(f.model, 'lunch')), /role="status">Spist</)
  // Andre dage (ingen styring) er kun læsning som før.
  const anden = renderToStaticMarkup(rh(MaaltidDybde, { meal: ugeMeal(meal), dato: '2026-11-05', onTilbage() {} }))
  assert.doesNotMatch(anden, /Ret gram|Spist som planlagt/)
})

test('4238: blokeret måltid kontrolleres i Ugens måltid: ingen spist, gram låst, lås op virker', async () => {
  const value = source(); value.blockedMeals = ['lunch']
  const f = setup({ value, releaseMeal: async () => { value.blockedMeals = []; return true } }); await f.model.load()
  const html = renderToStaticMarkup(handling(f.model, 'lunch'))
  assert.match(html, /Registreringen er uafklaret eller ændret i kostloggen/)
  const tree = nodes(handling(f.model, 'lunch'))
  assert.ok(tree.filter(n => n.type === 'input').every(n => n.props.disabled === true))
  assert.equal(tree.find(n => n.props['aria-label'] === 'Frokost <test>: Spist som planlagt').props.disabled, true)
  assert.match(renderToStaticMarkup(rh(MaaltidKort, { meal: ugeMeal(f.model.snapshot().meals[0]), blokeret: true, onAabn() {} })), /Kontrollér/)
  await tree.find(n => n.props['aria-label'] === 'Frokost <test>: Måltidet står ikke i kostloggen – lås op').props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.doesNotMatch(renderToStaticMarkup(handling(f.model, 'lunch')), /uafklaret eller ændret/)
})

test('4238: Ugen læser igen ved ny plan eller planversion, ikke mellem to hentninger af samme dag', () => {
  assert.equal(ugeVersion(null, { mode: 'tracker' }), null)
  const v1 = ugeVersion(null, { planId: 'p', planRevision: 'r1' })
  assert.equal(v1, 'p|r1')
  assert.equal(ugeVersion(v1, { phase: 'loading' }), v1, 'en genhentning efter spist læser ikke ugen igen')
  assert.equal(ugeVersion(v1, { planId: 'p', planRevision: 'r1' }), v1)
  assert.notEqual(ugeVersion(v1, { planId: 'p', planRevision: 'r2' }), v1, 'gensendt dag læses igen')
  assert.notEqual(ugeVersion(v1, { planId: 'q', planRevision: 'r1' }), v1, 'ny godkendt plan læses igen')
})
