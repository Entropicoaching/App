// Ordre 4269 (Marc 15. dec.: "for meget i toppen så man skal scrolle ned for at trykke godkendt ... klikke en helt øvelse af
// på en gang"): "Pas lavet" og Fortryd står fast nederst over fanebjælken, og ét tryk krydser alle en øvelses tomme sæt af.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements } from '../onboarding/firstVisitDom.mjs'
import '../session/opvarmning/opvarmningBlok.mjs'

const { createElement: h, act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { default: EnkelUge } = await import('./EnkelUge.mjs')

const rpe = v => { const m = /^RPE\s*(\d+(?:[.,]\d+)?)$/i.exec(String(v ?? '').trim()); return m ? Number(m[1].replace(',', '.')) : null }
const top = { id: 'synthetic-top', name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', recommended_weight: 140 }
const backoff = { id: 'synthetic-bo', name: 'Squat back-off', sets: 3, reps: '5', intensity: 'RPE 7', recommended_weight: 120 }
const uge = { sessions: [{ id: 'synthetic-s1', title: 'Dag 1', exercises: [top, backoff] }] }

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
const knap = (host, attr, vaerdi = '') => elements(host).find(n => n.tagName === 'BUTTON' && n.getAttribute(attr) === String(vaerdi))
const tryk = async (host, attr, vaerdi = '') => {
  const target = knap(host, attr, vaerdi)
  if (!target || target.disabled) throw Error(`Mangler aktiv knap ${attr}=${vaerdi}`)
  const event = { type: 'click', target, button: 0, bubbles: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, stopPropagation() {} }
  await act(async () => { host.events.get('click:capture')?.(event); host.events.get('click:bubble')(event) })
}
const tilstande = (host, exId) => {
  const gruppe = elements(host).find(el => el.getAttribute('data-enkel-saet-bokse') === exId)
  return elements(gruppe).filter(el => el.getAttribute('data-enkel-saet') != null).map(el => el.getAttribute('data-tilstand'))
}

test('4269: "Pas lavet" står i en fast bund over fanebjælken', async () => {
  await monter(async ({ host, vis }) => {
    await vis({ exerciseLogs: [], gem: () => true })
    const bund = elements(host).find(el => el.getAttribute('data-enkel-fast-bund') != null)
    assert.ok(bund, 'der er en fast bund')
    assert.equal(bund.style.position, 'sticky')
    assert.match(String(bund.style.bottom), /64px.*safe-area-inset-bottom/)
    assert.ok(elements(bund).some(el => el.getAttribute('data-enkel-pas-lavet') != null), '"Pas lavet" står i den faste bund')
    await tryk(host, 'data-enkel-pas-lavet')
    const venter = elements(host).find(el => el.getAttribute('data-enkel-venter') != null)
    assert.equal(venter?.style.position, 'sticky', 'Fortryd står også fast, så den ses efter trykket')
  })
})

test('4269: ét tryk krydser alle back-off-sæt af med planens tal, og ét kryds kan fortrydes bagefter', async () => {
  await monter(async ({ host, vis, koer }) => {
    const gemt = []
    const gem = saet => { gemt.push(...(Array.isArray(saet) ? saet : [saet])); return true }
    await vis({ exerciseLogs: [], gem })
    assert.equal(knap(host, 'data-enkel-alle-saet', 'synthetic-top'), undefined, 'en øvelse med ét sæt har ingen Alle sæt-knap')
    await tryk(host, 'data-enkel-alle-saet', 'synthetic-bo')
    assert.deepEqual(tilstande(host, 'synthetic-bo'), ['venter', 'venter', 'venter'])
    assert.equal(knap(host, 'data-enkel-alle-saet', 'synthetic-bo'), undefined, 'knappen forsvinder, når ingen sæt er tomme')
    await tryk(host, 'data-enkel-saet', 2)
    assert.deepEqual(tilstande(host, 'synthetic-bo'), ['venter', 'tom', 'venter'], 'sæt 2 er fortrudt')
    await koer()
    const bo = gemt.filter(x => x.exerciseId === 'synthetic-bo')
    assert.deepEqual(bo.map(x => x.setNumber).sort(), [1, 3])
    assert.ok(bo.every(x => Number(x.input?.weight) === 120 && Number(x.input?.reps) === 5), JSON.stringify(bo))
    assert.ok(knap(host, 'data-enkel-alle-saet', 'synthetic-bo'), 'med ét tomt sæt står knappen igen')
  })
})
