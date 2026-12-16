// Ordre 3002 (Marc 6. dec.): i det åbne lag står Din uge før kostvanekortet og før Vælg plandato.
// 4294: knappen Log mad (den gamle formular) er væk; nyt måltid logges i Kost i dag, så intet food-entry følger efter plandatoen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { calendarDay } from '../../../calendarDate.js'

let owner
const createElement = (type, props, ...children) => ({ type, props: { ...props, children } })
globalThis.__syntheticDinUge = { createElement,
  useState(initial) { return [owner.selection ?? initial, value => { owner.selection = value }] },
  useRef(initial) { return owner.ref ||= { current: initial } },
  useSyncExternalStore(_subscribe, snapshot) { return snapshot() } }
const targets = ['./KostDayFrame.mjs', './KostplanAtlet.mjs'].map(path => new URL(path, import.meta.url).href)
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && targets.includes(context.parentURL)) return {
    url: 'data:text/javascript,' + encodeURIComponent('export const { createElement, useRef, useState, useSyncExternalStore } = globalThis.__syntheticDinUge'), shortCircuit: true }
  return next(specifier, context)
} })
let Frame
try { ;({ default: Frame } = await import('./KostDayFrame.mjs')) } finally { hook.deregister(); delete globalThis.__syntheticDinUge }

test('3002: Din uge står før kostvanekortet og Vælg plandato, og intet Log mad', () => {
  const today = calendarDay(new Date())
  const refs = {}; owner = refs
  let tree
  try {
    tree = Frame({ controller: { subscribe: () => () => {}, snapshot: () => ({ phase: 'idle' }), load() {} }, tracker: null, athleteId: 'synthetic-3002',
      date: today, currentDay: () => today, foodAvailable: true, checkin: { subscribe: () => () => {}, snapshot: () => null } })
  } finally { owner = null }
  const nøgler = tree.props.children.flat(Infinity).filter(Boolean).map(n => n.props?.key || (n.type === 'label' ? 'plandato' : null)).filter(Boolean)
  assert.deepEqual(nøgler.slice(0, 3), ['din-uge', 'kostvane', 'plandato'], nøgler.join(','))
  assert.ok(!nøgler.includes('food-entry'), nøgler.join(','))
})
