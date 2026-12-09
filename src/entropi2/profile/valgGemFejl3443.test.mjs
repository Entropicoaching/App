// Ordre 3443: Enkel visning og Pausetimer under Mig må ikke vise et valg som gemt, når telefonens lager afviser det.
// React erstattes kun for de to valg med en lille hook-attrap: komponenten kaldes, onChange trykkes, og den kaldes igen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const SHIM = 'data:text/javascript,' + encodeURIComponent(`
  export function useState(init) {
    const state = globalThis.__valg3443
    const i = state.i++
    if (!(i in state.slots)) state.slots[i] = typeof init === 'function' ? init() : init
    return [state.slots[i], v => { state.slots[i] = typeof v === 'function' ? v(state.slots[i]) : v }]
  }
  export function createElement(type, props, ...children) { return { type, props: props || {}, children } }
`)
const leaves = ['EnkelVisningValg.mjs', 'PausetimerValg.mjs'].map(n => new URL(n, import.meta.url).href)
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && leaves.includes(context.parentURL)) return { url: SHIM, shortCircuit: true }
  return next(specifier, context)
} })

const { EnkelVisningValg } = await import('./EnkelVisningValg.mjs')
const { PausetimerValg } = await import('./PausetimerValg.mjs')
const { ENKEL_PROGRAM_GLOBAL } = await import('../../enkelVisning.js')

function mount(Component, props) {
  const state = globalThis.__valg3443 = { slots: [], i: 0 }
  const render = () => { state.i = 0; return Component(props) }
  return { render, tree: render() }
}
const walk = (node, out = []) => {
  if (!node || typeof node !== 'object') return out
  out.push(node)
  for (const c of node.children ?? []) walk(c, out)
  return out
}
const input = tree => walk(tree).find(n => n.type === 'input')
const text = tree => walk(tree).flatMap(n => (n.children ?? []).filter(c => typeof c === 'string')).join(' ')

const fullt = () => ({ getItem: () => null, setItem() { throw new Error('QuotaExceededError') }, removeItem() {} })
const lager = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m } }

test('3443: Enkel visning skifter ikke og siger fra, når lageret afviser valget', () => {
  delete globalThis[ENKEL_PROGRAM_GLOBAL]
  const v = mount(EnkelVisningValg, { athleteId: 'syn-a', storage: fullt() })
  input(v.tree).props.onChange()
  const efter = v.render()
  assert.equal(input(efter).props.checked, false, 'afkrydsningen må ikke vise et valg, der ikke er gemt')
  assert.doesNotMatch(text(efter), /Hjem og Program viser kun ugens pas/)
  assert.match(text(efter), /kunne ikke gemmes/)
})

test('3443: Pausetimer skifter ikke og siger fra, når lageret afviser valget', () => {
  const v = mount(PausetimerValg, { athleteId: 'syn-a', storage: fullt() })
  input(v.tree).props.onChange()
  const efter = v.render()
  assert.equal(input(efter).props.checked, true, 'timeren står stadig som vist, for intet er gemt')
  assert.doesNotMatch(text(efter), /uret vises ikke i passet/)
  assert.match(text(efter), /kunne ikke gemmes/)
})

test('3443: uden atlet-id gemmes intet, og valget skifter ikke', () => {
  const s = lager()
  for (const C of [EnkelVisningValg, PausetimerValg]) {
    const v = mount(C, { athleteId: undefined, storage: s })
    const foer = input(v.tree).props.checked
    input(v.tree).props.onChange()
    assert.equal(input(v.render()).props.checked, foer)
  }
  assert.equal(s.m.size, 0)
})

test('3443: et gemt valg skifter som før og viser ingen fejl', () => {
  const s = lager()
  const e = mount(EnkelVisningValg, { athleteId: 'syn-b', storage: s })
  input(e.tree).props.onChange()
  const eTree = e.render()
  assert.equal(input(eTree).props.checked, true)
  assert.doesNotMatch(text(eTree), /kunne ikke gemmes/)
  assert.equal(s.m.get('entropi_enkel_visning:syn-b'), '1')
  const p = mount(PausetimerValg, { athleteId: 'syn-b', storage: s })
  input(p.tree).props.onChange()
  const pTree = p.render()
  assert.equal(input(pTree).props.checked, false)
  assert.doesNotMatch(text(pTree), /kunne ikke gemmes/)
  assert.equal(s.m.get('entropi_rest_timer_skjult:syn-b'), '1')
})
