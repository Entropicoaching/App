// Ordre 3680: kladden i Mine mål bevares, når atletobjektet får ny identitet med samme data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { ProfileGoals } from './ProfileGoals.mjs'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'

const data = { id: 'fixture-athlete', user_id: 'fixture-user', goal: 'bulk', weight_class: 83, competition_date: '2027-03-14' }
const flush = () => new Promise(resolve => setImmediate(resolve))
const memory = () => { const rows = new Map(); return () => ({ getItem: k => rows.get(k) ?? null, setItem: (k, v) => rows.set(k, v) }) }
const field = (host, key) => {
  const node = Array.from(host.querySelectorAll('input')).find(n => n.name === key || n.getAttribute?.('name') === key)
  const propsKey = Object.keys(node).find(k => k.startsWith('__reactProps$'))
  return node[propsKey]
}

async function mount(props) {
  const doc = sessionReactDocument()
  const host = doc.createElement('div'); doc.body.append(host)
  const globals = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true }
  const prior = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const root = createRoot(host)
  const render = async next => act(async () => { root.render(h(ProfileGoals, next)); await flush(); await flush() })
  await render(props)
  const done = async () => {
    await act(async () => root.unmount())
    for (const [key, descriptor] of prior) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]
    }
  }
  return { host, render, done }
}

test('ny atletobjekt med samme id og data nulstiller ikke kladden', async () => {
  const storage = memory()
  const props = athlete => ({ enabled: true, ownerId: data.user_id, athlete, storage })
  const { host, render, done } = await mount(props({ ...data }))
  try {
    assert.equal(field(host, 'target_weight').value, '')
    await act(async () => { field(host, 'target_weight').onChange({ target: { value: '81,5' } }) })
    assert.equal(field(host, 'target_weight').value, '81,5')
    await render(props({ ...data }))
    assert.equal(field(host, 'target_weight').value, '81,5', 'kladden skal overleve ny identitet med samme data')
  } finally { await done() }
})
