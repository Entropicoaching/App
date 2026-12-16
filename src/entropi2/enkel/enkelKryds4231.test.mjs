// Ordre 4231 (KONTROL-fund fra 4202): krydset i enkel visning følger loggen. Slettes et gemt sæt via Ret, er boksen tom
// igen uden genindlæsning; "Ikke lavet" lige efter et kryds giver én skrivning pr. sæt, og den sidste handling vises.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements } from '../onboarding/firstVisitDom.mjs'
import '../session/opvarmning/opvarmningBlok.mjs'

const { createElement: h, act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { default: EnkelUge } = await import('./EnkelUge.mjs')

const rpe = v => { const m = /^RPE\s*(\d+(?:[.,]\d+)?)$/i.exec(String(v ?? '').trim()); return m ? Number(m[1].replace(',', '.')) : null }
const squat = { id: 'synthetic-e1', name: 'Squat', sets: 4, reps: '4-6', intensity: 'RPE 8', recommended_weight: 80 }
const uge = { sessions: [{ id: 'synthetic-s1', title: 'Dag 1', exercises: [squat] }] }
const raekke = (n, ekstra) => ({ exercise_id: 'synthetic-e1', set_number: n, ...ekstra })

async function monter(fn) {
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const priorAct = Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT')
  const doc = createDocument(), host = doc.createElement('div')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: doc.defaultView })
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true })
  const root = createRoot(host)
  const ventende = []
  const timers = { setTimeout: cb => { ventende.push(cb); return ventende.length }, clearTimeout: id => { ventende[id - 1] = null } }
  const koer = async () => { const cbs = ventende.splice(0); await act(async () => { for (const cb of cbs) cb?.(); await new Promise(r => setTimeout(r, 0)) }) }
  const vis = async props => act(async () => root.render(h(EnkelUge, { week: uge, parsePlannedRpe: rpe, timers, ...props })))
  try {
    await fn({ host, vis, koer })
  } finally {
    await act(async () => root.unmount())
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
    if (priorAct) Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', priorAct); else delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
}
const tryk = async (host, attr, vaerdi = '') => {
  const target = elements(host).find(n => n.tagName === 'BUTTON' && n.getAttribute(attr) === String(vaerdi))
  if (!target || target.disabled) throw Error(`Mangler aktiv knap ${attr}=${vaerdi}`)
  const event = { type: 'click', target, button: 0, bubbles: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, stopPropagation() {} }
  await act(async () => { host.events.get('click:capture')?.(event); host.events.get('click:bubble')(event) })
}
const tilstand = (host, n) => elements(host).find(el => el.getAttribute('data-enkel-saet') === String(n))?.getAttribute('data-tilstand')

test('4231: et krydset sæt, der slettes via Ret, står tomt igen uden genindlæsning', async () => {
  await monter(async ({ host, vis, koer }) => {
    const gem = () => true
    await vis({ exerciseLogs: [], gem })
    await tryk(host, 'data-enkel-saet', 1)
    await koer()
    await vis({ exerciseLogs: [raekke(1)], gem })
    assert.equal(tilstand(host, 1), 'lavet')
    await vis({ exerciseLogs: [], gem })
    assert.equal(tilstand(host, 1), 'tom', 'loggen er slettet, krydset følger med')
    await tryk(host, 'data-enkel-saet', 1)
    assert.equal(tilstand(host, 1), 'venter', 'boksen kan krydses igen')
  })
})

test('4231: efter Pas lavet følger boksene også loggen, når ét sæt slettes via Ret', async () => {
  await monter(async ({ host, vis, koer }) => {
    const gem = () => true
    await vis({ exerciseLogs: [], gem })
    await tryk(host, 'data-enkel-pas-lavet')
    await koer()
    await vis({ exerciseLogs: [1, 2, 3, 4].map(n => raekke(n)), gem })
    assert.equal(tilstand(host, 3), 'lavet')
    await vis({ exerciseLogs: [1, 2, 4].map(n => raekke(n)), gem })
    assert.equal(tilstand(host, 3), 'tom')
    assert.equal(tilstand(host, 2), 'lavet')
    assert.ok(!elements(host).some(el => el.getAttribute('data-enkel-lavet') !== null), 'passet står ikke længere som lavet')
  })
})

test('4231: før loggen har vist sættet, står et gemt kryds stadig som lavet', async () => {
  await monter(async ({ host, vis, koer }) => {
    const gem = () => true
    await vis({ exerciseLogs: [], gem })
    await tryk(host, 'data-enkel-saet', 2)
    await koer()
    await vis({ exerciseLogs: [], gem })
    assert.equal(tilstand(host, 2), 'lavet')
  })
})

test('4231: Ikke lavet lige efter et kryds lader krydset stå og skriver kun de øvrige sæt', async () => {
  await monter(async ({ host, vis, koer }) => {
    const gemt = [], sprunget = []
    const props = { exerciseLogs: [], gem: s => { gemt.push(s.setNumber); return true }, skipSet: (_id, n) => { sprunget.push(n); return true } }
    await vis(props)
    await tryk(host, 'data-enkel-saet', 1)
    assert.equal(tilstand(host, 1), 'venter')
    await tryk(host, 'data-enkel-ikke-lavet')
    await koer()
    await koer()
    assert.deepEqual(gemt, [1], 'krydset tæller som lavet og skrives én gang')
    assert.deepEqual(sprunget, [2, 3, 4], 'kun sæt uden kryds og uden log springes over')
    assert.equal(tilstand(host, 1), 'lavet')
    assert.equal(tilstand(host, 4), 'sprunget')
  })
})

test('4263: et afkrydset sæt står som lavet med det samme, og Ikke lavet forsvinder, når alle sæt har kryds', async () => {
  await monter(async ({ host, vis }) => {
    const props = { exerciseLogs: [], gem: () => true, skipSet: () => true }
    await vis(props)
    assert.ok(elements(host).some(el => el.getAttribute('data-enkel-ikke-lavet') !== null), 'uden kryds tilbydes Ikke lavet')
    for (const n of [1, 2, 3, 4]) await tryk(host, 'data-enkel-saet', n)
    for (const n of [1, 2, 3, 4]) assert.equal(tilstand(host, n), 'venter')
    assert.ok(!elements(host).some(el => el.getAttribute('data-enkel-ikke-lavet') !== null), 'alle sæt har kryds, ingen Ikke lavet')
  })
})
