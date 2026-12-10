import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, click } from '../../onboarding/firstVisitDom.mjs'
import { todayItems } from './todayModel.mjs'

// Ordre 3590 (3563 TJEK fund 6): kunne madposten ikke hentes, må Hjem ikke sige "Alt er logget i dag".
// Ægte React på syntetiske data; ingen netværk.
let React, act, createRoot, TodayCard, missing = false
try {
  React = await import('react'); ({ act } = React)
  ;({ createRoot } = await import('react-dom/client'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/Cannot find package '(react|react-dom)'/.test(error.message)) throw error
  missing = true
}
if (!missing) ({ default: TodayCard } = await import('./TodayCard.mjs'))
const gate = { skip: missing ? 'Kræver ægte React.' : false }
const h = (...a) => React.createElement(...a)
const A = '30000000-0000-4000-8000-000000003590'
const today = '2026-11-25'
const ready = { status: 'ready', today: 1, todayNames: ['Havregrød'], todayProtein: 20, todayKcal: 400, yesterday: [] }

const tick = () => act(async () => new Promise(r => setTimeout(r, 0)))
async function mount(props) {
  const doc = createDocument(), host = doc.createElement('div')
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: doc.defaultView })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(host)
  await act(async () => root.render(h(TodayCard, { athlete: { id: A }, today, setTab() {}, ...props })))
  await tick()
  return { host, async press(text) { await act(async () => { click(host, text) }); for (let i = 0; i < 6; i++) await tick() },
    async done() {
      await act(async () => root.unmount())
      if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
    } }
}

test('3590: model: læsefejl på mad giver ikke "Alt er logget i dag"', () => {
  const alene = todayItems({ meal: { status: 'error' } })
  assert.equal(alene.headline, 'Mad kunne ikke hentes')
  assert.deepEqual(alene.missing, ['meal'])
  const medVaegt = todayItems({ weight: { done: false }, readiness: { done: true }, meal: { status: 'error' } })
  assert.equal(medVaegt.headline, 'Mangler i dag: vægt')
  assert.equal(medVaegt.doneLine, 'Klaret: dagsform')
  assert.equal(todayItems({ weight: { done: true }, meal: { status: 'error' } }).headline, 'Mad kunne ikke hentes')
  // Uændret: klar madpost og intet mangler.
  assert.equal(todayItems({ weight: { done: true }, meal: ready }).headline, 'Alt er logget i dag')
})

test('3590: model: delvis kopi uden plan siger ikke "Alt er logget i dag"', () => {
  assert.equal(todayItems({ meal: { ...ready, partial: true } }).headline, 'Mad er kun delvist logget')
})

for (const [navn, fejl] of [['fejlsvar', async () => ({ status: 'error' })], ['afvist læsning', async () => { throw new Error('syntetisk') }]]) {
  test(`3590: Hjem ved ${navn}: "kunne ikke hente" og Hent mad igen henter igen`, gate, async () => {
    let kald = 0
    const readMeals = async () => (++kald === 1 ? fejl() : ready)
    const m = await mount({ u5ReadMeals: readMeals })
    try {
      assert.doesNotMatch(m.host.textContent, /Alt er logget i dag/)
      assert.match(m.host.textContent, /Mad kunne ikke hentes/)
      assert.match(m.host.textContent, /Maden kunne ikke hentes\. Tjek nettet, og hent igen\./)
      await m.press('Hent mad igen')
      assert.equal(kald, 2)
      assert.match(m.host.textContent, /Alt er logget i dag/)
      assert.doesNotMatch(m.host.textContent, /kunne ikke hentes/)
    } finally { await m.done() }
  })
}

test('3590: delvis kopi uden plan: overskriften siger det, der er sket', gate, async () => {
  const igaar = [{ meal: 'Havregrød', kcal: 400, protein: 20, carb: 40, fat: 10 }, { meal: 'Laks', kcal: 700, protein: 40, carb: 0, fat: 30 }]
  let inserts = 0
  const client = { from() {
    const q = { insert() { return q }, select() { return q },
      then(ok, bad) { return Promise.resolve(inserts++ === 1 ? { error: { message: 'syntetisk' }, data: null } : { error: null, data: [{ id: `id-${inserts}` }] }).then(ok, bad) } }
    return q
  } }
  const m = await mount({ u5Client: client, u5ReadMeals: async () => ({ status: 'ready', today: 0, todayNames: [], todayProtein: 0, todayKcal: 0, yesterday: igaar }) })
  try {
    await m.press('Jeg spiste som i går (2 måltider)')
    assert.match(m.host.textContent, /1 af 2 måltider blev gemt\. Log resten under Kost\./)
    assert.doesNotMatch(m.host.textContent, /Alt er logget i dag/)
    assert.match(m.host.textContent, /Mad er kun delvist logget/)
  } finally { await m.done() }
})
