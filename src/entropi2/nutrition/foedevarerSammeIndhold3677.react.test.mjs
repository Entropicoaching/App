// 3677: et nyt foods-array med samme indhold må ikke genmontere trackeren og tabe en halvskrevet registrering.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../Entropi2Kost.mjs'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'
import { detaljerNoegle } from '../kostplan/atlet/kostIDagModel.mjs'
import { fixture, athleteId, date, flush } from '../kostplan/atlet/daySession.fixture.mjs'
import { LOCAL_FOODS } from '../../athlete/lokaleFoedevarer.js'

const key = (host, value) => [...host.querySelectorAll('[data-focus]')].find(n => n.getAttribute('data-focus') === value)
const food = { id: 'own-synthetic-food', name: 'Egen syntetisk skål', isCustom: true,
  unit_label: 'skål', unit_grams: 60, kcal100: 121, protein100: 10, carb100: 12, fat100: 3 }

async function opsaet(t) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00Z') })
  const f = fixture({ approved: true }); f.approve()
  f.values.set(detaljerNoegle(athleteId), '1')
  const doc = sessionReactDocument(), host = doc.createElement('div'); doc.body.append(host)
  const replacements = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true, localStorage: f.storage }
  const originals = new Map(Object.keys(replacements).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const [k, value] of Object.entries(replacements)) Object.defineProperty(globalThis, k, { configurable: true, value })
  const props = { enabled: true, athlete: { id: athleteId }, date, client: f.client, foods: [food, ...LOCAL_FOODS],
    currentDay: () => date, weightLogs: [], weightStatus: { athleteId, state: 'ready' } }
  const root = createRoot(host)
  const show = () => act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); await flush(); await flush() })
  t.after(async () => {
    try { await act(async () => root.unmount()) } finally {
      for (const [k, d] of originals) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k] }
      t.mock.timers.reset()
    }
  })
  await show()
  return { host, props, show }
}

// 4294: den gamle formular (field-Måltid) er væk fra Kost; nyt måltid skrives i Kost i dag (Nyt måltid), og trackeren i laget
// har favoritter, skabeloner og dagens samling (diary-summary). Begge må ikke tabes af et nyt foods-array med samme indhold.
const nyt = host => [...host.querySelectorAll('input')].find(n => n.getAttribute('aria-label') === 'Nyt måltid')
const reactProps = node => node[Object.keys(node).find(k => k.startsWith('__reactProps$'))]
const skriv = (node, value) => act(async () => { reactProps(node).onChange({ currentTarget: { value } }); await flush() })
const knapper = host => [...host.querySelectorAll('button')].map(n => n.getAttribute('aria-label') || n.textContent)

test('nyt foods-array med samme indhold genmonterer ikke trackeren og bevarer kladden', async t => {
  const r = await opsaet(t), { host } = r
  assert.equal(key(host, 'field-Måltid'), undefined, 'den gamle formular er væk')
  const samling = key(host, 'diary-summary'); assert.ok(samling)
  const felt = nyt(host); assert.ok(felt)
  await skriv(felt, 'Halvskrevet')
  r.props.foods = r.props.foods.map(x => ({ ...x }))
  await r.show()
  assert.equal(key(host, 'diary-summary'), samling)
  assert.equal(nyt(host), felt)
  assert.equal(nyt(host).value, 'Halvskrevet')
})

test('foods med andet indhold genmonterer stadig, så ny egen fødevare kommer med', async t => {
  const r = await opsaet(t), { host } = r
  const samling = key(host, 'diary-summary'); assert.ok(samling)
  r.props.foods = [{ ...food, id: 'ny-egen', name: 'Ny egen skål' }, ...r.props.foods]
  await r.show()
  assert.notEqual(key(host, 'diary-summary'), samling)
  await skriv(nyt(host), 'ny egen')
  assert.ok(knapper(host).includes('Vælg Ny egen skål'), knapper(host).join(' | '))
})
