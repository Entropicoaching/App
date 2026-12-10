// Ordre 3844: trykket på Enkel visning melder det nye valg til Mig, så pausetimer-valget følger uden genindlæsning.
// Samme hook-attrap som valgGemFejl3443.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const SHIM = 'data:text/javascript,' + encodeURIComponent(`
  export function useState(init) {
    const state = globalThis.__valg3844
    const i = state.i++
    if (!(i in state.slots)) state.slots[i] = typeof init === 'function' ? init() : init
    return [state.slots[i], v => { state.slots[i] = typeof v === 'function' ? v(state.slots[i]) : v }]
  }
  export function createElement(type, props, ...children) { return { type, props: props || {}, children } }
`)
const leaf = new URL('EnkelVisningValg.mjs', import.meta.url).href
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === leaf) return { url: SHIM, shortCircuit: true }
  return next(specifier, context)
} })
const { EnkelVisningValg } = await import('./EnkelVisningValg.mjs')

const walk = (node, out = []) => {
  if (!node || typeof node !== 'object') return out
  out.push(node)
  for (const c of node.children ?? []) walk(c, out)
  return out
}
const input = tree => walk(tree).find(n => n.type === 'input')
const lager = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } }

test('3844: til og fra meldes til siden', () => {
  const state = globalThis.__valg3844 = { slots: [], i: 0 }
  const kald = []
  const props = { athleteId: 'syn-3844', storage: lager(), onChange: v => kald.push(v) }
  const render = () => { state.i = 0; return EnkelVisningValg(props) }
  input(render()).props.onChange()
  input(render()).props.onChange()
  assert.deepEqual(kald, [true, false])
})

test('3844: afvist lager melder intet', () => {
  const state = globalThis.__valg3844 = { slots: [], i: 0 }
  const kald = []
  const fuldt = { getItem: () => null, setItem() { throw new Error('Quota') }, removeItem() {} }
  const props = { athleteId: 'syn-3844', storage: fuldt, onChange: v => kald.push(v) }
  state.i = 0
  input(EnkelVisningValg(props)).props.onChange()
  assert.deepEqual(kald, [])
})
