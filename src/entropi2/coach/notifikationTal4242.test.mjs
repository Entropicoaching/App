// Ordre 4242 (Marc 15. dec.: "notifikationer fungere ikke som de skal og kan ikke fjerne dem ... det irritere mig når jeg kan
// se tallet i appen"): hvert tal går i nul, når det, det tæller, er åbnet eller fjernet, og tæller aldrig noget, der ikke kan
// åbnes. Syntetiske data, ingen nøgler, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { medFjernet } from './coachFjern.mjs'
import { udgivIndbakkeTal, senesteIndbakkeTal, nulstilIndbakkeTal, useIndbakkeTal, INDBAKKE_TAL_EVENT } from './indbakkeTal.mjs'
import { lukSvarNotifikationer, ATLET_SVAR_TAG } from '../conversation/lukSvarNotifikationer.mjs'

let React, act, createRoot, hostFixture, tick, missingReact = false
try {
  React = await import('react'); ({ act } = React)
  ;({ createRoot } = await import('react-dom/client'))
  ;({ hostFixture, tick } = await import('../nutrition/diaryTemplate.fixture.mjs'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
  missingReact = true
}
const gate = { skip: missingReact ? 'Kræver ægte React.' : false }
async function mount(element) {
  const dom = hostFixture(), root = createRoot(dom.host)
  const render = el => act(async () => { root.render(el); for (let i = 0; i < 12; i++) await tick() })
  await render(element)
  return { dom, render, text: () => dom.host.textContent,
    async done() { await act(async () => { root.unmount(); await tick() }); dom.restore() } }
}

const video = (id, source_mode, created) => ({ id, athlete_id: athleteId, status: 'draft', source_mode, created_at: created })
const props = (tab = 'home') => {
  const p = productionFixture()
  // Atletens video venter på svar; coachens egen kladde er ikke en opgave og må ikke tælle.
  p.coachMorningData.videos.rows = [video('v-atlet', 'athlete_submission', `${day}T08:00:00Z`), video('v-coach', 'coach_upload', `${day}T08:30:00Z`)]
  p.videoReviewQueue = p.coachMorningData.videos.rows
  return { ...p, tab, onFjern: () => {} }
}

test('notifikationTal4242 menu: Coach Briefing viser indbakkens åbne opgaver, ikke coachens egne kladder, og 0 efter Fjern alle', gate, async () => {
  const { CoachView } = await import('./CoachScreen.mjs')
  for (const tab of ['home', 'inbox']) {
    nulstilIndbakkeTal()
    const p = props(tab)
    const view = await mount(React.createElement(CoachView, p))
    assert.equal(senesteIndbakkeTal(), 1, `${tab}: én åben opgave (atletens video), coachens kladde tæller ikke`)
    const fjernet = medFjernet({}, coachHomeModel(p, new Date(`${day}T12:00:00Z`)).inbox)
    await view.render(React.createElement(CoachView, { ...p, fjernet }))
    assert.equal(senesteIndbakkeTal(), 0, `${tab}: Fjern alle giver 0`)
    await view.done()
  }
})

test('notifikationTal4242 menu: tallet udgives ikke, mens data læses (ingen falsk 0 eller gammelt tal)', gate, async () => {
  const { CoachView } = await import('./CoachScreen.mjs')
  nulstilIndbakkeTal()
  const view = await mount(React.createElement(CoachView, { ...props(), loading: true }))
  assert.equal(senesteIndbakkeTal(), null)
  await view.done()
})

test('notifikationTal4242 menu: MobilNav og Sidebar viser det udgivne tal frem for Dashboards kø', gate, async () => {
  nulstilIndbakkeTal()
  const seen = []
  function Viser({ givet }) { seen.push(useIndbakkeTal(givet)); return null }
  const view = await mount(React.createElement(Viser, { givet: 2 }))
  assert.equal(seen.at(-1), 2, 'før forsiden har regnet: det gamle tal')
  await act(async () => { udgivIndbakkeTal(1); for (let i = 0; i < 6; i++) await tick() })
  assert.equal(seen.at(-1), 1)
  await act(async () => { udgivIndbakkeTal(0); for (let i = 0; i < 6; i++) await tick() })
  assert.equal(seen.at(-1), 0, 'efter Fjern alle står der intet tal')
  await view.done()
  for (const fil of ['../../dashboard/MobilNav.jsx', '../../dashboard/Sidebar.jsx']) {
    const kilde = readFileSync(new URL(fil, import.meta.url), 'utf8')
    assert.match(kilde, /useIndbakkeTal\(/, `${fil} bruger indbakkens tal`)
  }
  assert.equal(INDBAKKE_TAL_EVENT, 'entropi2:coach-indbakketal')
})

test('notifikationTal4242 ikon: appens ikon følger tallet op og ned og ryddes ved 0', gate, async () => {
  const { CoachPushRyd } = await import('./coachPushVaert.mjs')
  const { STANDARD_VALG } = await import('./coachPushRegler.mjs')
  const log = []
  const registration = { getNotifications: async ({ tag }) => tag === 'coach-nyt' ? [{ close: () => log.push('close') }] : [] }
  const navigator = { setAppBadge: async n => { log.push(['badge', n]) }, clearAppBadge: async () => { log.push('ryd') } }
  const setup = { status: 'ready', valg: { ...STANDARD_VALG, aktiv: true }, enheder: [] }
  const el = aabne => React.createElement(CoachPushRyd, { setup, aabne, env: { registration, navigator } })
  const view = await mount(el(1))
  await view.render(el(2))
  await view.render(el(0))
  assert.deepEqual(log, ['close', ['badge', 1], 'close', ['badge', 2], 'close', 'ryd'])
  await view.done()
})

test('notifikationTal4242 atlet: Beskeder åben lukker kun coachens svar-notifikationer', async () => {
  const log = []
  const vist = [{ tag: ATLET_SVAR_TAG, close: () => log.push('svar') }, { tag: 'paamindelse', close: () => log.push('paamindelse') }]
  const registration = { getNotifications: async ({ tag }) => vist.filter(n => n.tag === tag) }
  assert.equal(await lukSvarNotifikationer(registration), 1)
  assert.deepEqual(log, ['svar'])
  assert.equal(await lukSvarNotifikationer(null), 0)
  const entry = readFileSync(new URL('../conversation/ConversationEntry.mjs', import.meta.url), 'utf8')
  assert.match(entry, /lukSvarNotifikationerIBrowseren\(\)/)
})

test('notifikationTal4242 server: coachens push sætter ikonets tal til det åbne, så appen kan rydde det', async () => {
  const { coachPushBesked } = await import('./coachPushRegler.mjs')
  const besked = coachPushBesked({ beskeder: 1, videoer: 0, checkins: [], aabne: 1 })
  assert.equal(besked.tag, 'coach-nyt')
  assert.equal(besked.badge, 1)
})
