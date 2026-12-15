// 4233 (Marc 15. dec.): "for meget fylde på kost ... kode det gamle væk så det hele styres fra et sted, indkøbslisten er nice
// men ... vi skal have minimeret det så det er noget man kan hente efter behov". Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { createElement as rh } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ApprovedPlanShopping, { indkoebKnapTekst } from './ApprovedPlanShopping.mjs'
import { kostPraeferencerView, svarFraRaekke } from '../praeferencer/KostPraeferencer.mjs'

// KostDayFrame med syntetiske hooks (samme greb som frame.synthetic.test.mjs).
let owner
const createElement = (type, props, ...children) => ({ type, props: { ...props, children } })
globalThis.__syntheticDayFrame = { createElement,
  useState(initial) { return [owner.selection ?? initial, value => { owner.selection = value }] },
  useRef(initial) { return owner.ref ||= { current: initial } },
  useSyncExternalStore(_subscribe, snapshot) { return snapshot() } }
const targets = ['./KostDayFrame.mjs', './KostplanAtlet.mjs'].map(path => new URL(path, import.meta.url).href)
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && targets.includes(context.parentURL)) return {
    url: 'data:text/javascript,' + encodeURIComponent('export const { createElement, useRef, useState, useSyncExternalStore } = globalThis.__syntheticDayFrame'), shortCircuit: true }
  return next(specifier, context)
} })
let Frame
try {
  ;({ default: Frame } = await import('./KostDayFrame.mjs'))
} finally { hook.deregister(); delete globalThis.__syntheticDayFrame }
const nodes = n => !n || typeof n !== 'object' ? [] : [n, ...(n.props?.children ?? []).flat(Infinity).flatMap(nodes)]
const frame = (snapshot, props = {}) => {
  owner = {}
  try { return Frame({ controller: { subscribe: () => () => {}, snapshot: () => snapshot, load() {} }, tracker: null, ...props }) } finally { owner = null }
}
const meal = id => ({ id, name: 'Måltid ' + id, canSave: true })

test('4233: indkøb står ikke i laget, men som egen indgang (indkoeb) uden for det', () => {
  const shopping = createElement('section', { key: 'shopping', 'data-syntetisk-indkoeb': '' })
  const tree = frame({ mode: 'plan', phase: 'ready', canSave: true, meals: [meal('a')] }, { shopping })
  assert.equal(tree.props.indkoeb, shopping)
  assert.ok(!tree.props.children.flat(Infinity).includes(shopping))
})

test('4233: indkøbsknappen siger antal varer', () => {
  assert.equal(indkoebKnapTekst({ complete: true, result: { items: [1, 2, 3] } }), 'Indkøb (3 varer)')
  assert.equal(indkoebKnapTekst({ complete: true, result: { items: [1] } }), 'Indkøb (1 vare)')
  assert.equal(indkoebKnapTekst({ complete: false, phase: 'loading' }), 'Indkøb (henter…)')
  assert.equal(indkoebKnapTekst(null), 'Indkøb')
})

test('4233: foldet indkøb tegner kun knappen, ikke listen', () => {
  const html = renderToStaticMarkup(rh(ApprovedPlanShopping, { enabled: true, athleteId: 'a', today: '2026-12-14', client: null, foldet: true }))
  assert.match(html, /<button[^>]*aria-expanded="false"[^>]*>Indkøb/)
  assert.doesNotMatch(html, /Indkøb fra kostplanen|Hele ugen|Print indkøbsliste/)
  // Uden foldet (andre steder) er listen uændret.
  assert.match(renderToStaticMarkup(rh(ApprovedPlanShopping, { enabled: true, athleteId: 'a', today: '2026-12-14', client: null })), /Indkøb fra kostplanen/)
})

test('4233: atletens kostønsker er én lukket knap; coachens skema er uændret åbent', () => {
  const state = { svar: svarFraRaekke(null), status: '', arbejder: false, raekke: null, hvem: 'du' }
  const lukket = renderToStaticMarkup(kostPraeferencerView({ ...state, foldet: true, aaben: false }, { skift: () => {} }))
  assert.match(lukket, /aria-expanded="false"[^>]*>Dine kostønsker \(mangler svar\)/)
  assert.doesNotMatch(lukket, /Hvad kan du lide/)
  assert.match(renderToStaticMarkup(kostPraeferencerView({ ...state, raekke: { allergier: [] }, foldet: true, aaben: false }, { skift: () => {} })), /Dine kostønsker \(svaret\)/)
  assert.match(renderToStaticMarkup(kostPraeferencerView({ ...state, foldet: true, aaben: true }, { skift: () => {} })), /Hvad kan du lide/)
  assert.match(renderToStaticMarkup(kostPraeferencerView({ ...state, hvem: 'atleten' })), /Hvad kan atleten lide/)
})
