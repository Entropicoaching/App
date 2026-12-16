// Ordre 4247 (Marc 15. dec.: "notifikationer fungere ikke som de skal og kan ikke fjerne dem ... det irritere mig når jeg kan se
// tallet i appen"): tallet er rigtigt fra start og nulstilles ved log ud. Syntetiske data, ingen nøgler, intet net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { udgivIndbakkeTal, senesteIndbakkeTal, nulstilIndbakkeTal, useIndbakkeTal } from './indbakkeTal.mjs'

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
  p.coachMorningData.videos.rows = [video('v-atlet', 'athlete_submission', `${day}T08:00:00Z`), video('v-coach', 'coach_upload', `${day}T08:30:00Z`)]
  p.videoReviewQueue = p.coachMorningData.videos.rows
  return { ...p, tab, onFjern: () => {} }
}

test('notifikationTalStart4247 a: nulstil ved log ud sender null til menuen, så intet gammelt tal står tilbage', gate, async () => {
  nulstilIndbakkeTal()
  const seen = []
  function Viser() { seen.push(useIndbakkeTal(0)); return null }
  const view = await mount(React.createElement(Viser))
  await act(async () => { udgivIndbakkeTal(3); for (let i = 0; i < 6; i++) await tick() })
  assert.equal(seen.at(-1), 3)
  await act(async () => { nulstilIndbakkeTal(); for (let i = 0; i < 6; i++) await tick() })
  assert.equal(senesteIndbakkeTal(), null)
  assert.equal(seen.at(-1), 0, 'efter log ud viser menuen ikke den forrige coachs tal')
  await view.done()
})

test('notifikationTalStart4247 a: CoachScreen nulstiller tallet, når coachen skifter eller logger ud', () => {
  const kilde = readFileSync(new URL('./CoachScreen.mjs', import.meta.url), 'utf8')
  assert.match(kilde, /nulstilIndbakkeTal\(\)/)
})

test('notifikationTalStart4247 b: tallet regnes uden for indbakken og forsiden (kunTal), også på andre skærme', gate, async () => {
  const { CoachScreen } = { CoachScreen: (await import('./CoachScreen.mjs')).default }
  nulstilIndbakkeTal()
  const p = props('home')
  const view = await mount(React.createElement(CoachScreen, { ...p, enabled: true, kunTal: true }))
  assert.equal(senesteIndbakkeTal(), 1, 'tallet er regnet, selvom ingen forside vises')
  assert.equal(view.text(), '', 'kunTal tegner intet')
  await view.done()
})

test('notifikationTalStart4247 b: Dashboard viser aldrig sit eget kø-tal i Entropi 2 og regner tallet uden for forsiden', () => {
  const kilde = readFileSync(new URL('../../Dashboard.jsx', import.meta.url), 'utf8')
  assert.match(kilde, /kunTal/)
  assert.doesNotMatch(kilde, /coachPriorityItems\.filter\(item => item\.kind === 'message' \|\| item\.kind === 'video'\)\.length/)
})

test('notifikationTalStart4247 c: ikonets rydning lukker kun ved fald og første åbning, ikke når tallet stiger', gate, async () => {
  const { CoachPushRyd } = await import('./coachPushVaert.mjs')
  const { STANDARD_VALG } = await import('./coachPushRegler.mjs')
  const log = []
  const registration = { getNotifications: async ({ tag }) => tag === 'coach-nyt' ? [{ close: () => log.push('close') }] : [] }
  const navigator = { setAppBadge: async n => { log.push(['badge', n]) }, clearAppBadge: async () => { log.push('ryd') } }
  const setup = { status: 'ready', valg: { ...STANDARD_VALG, aktiv: true }, enheder: [] }
  const el = aabne => React.createElement(CoachPushRyd, { setup, aabne, env: { registration, navigator } })
  const view = await mount(el(1))
  await view.render(el(2))
  assert.deepEqual(log, [['badge', 1], ['badge', 2]], 'første åbning med åbne opgaver lukker intet (ordre 4262); stigning lukker intet')
  log.length = 0
  await view.render(el(1))
  await view.render(el(0))
  assert.deepEqual(log, ['close', ['badge', 1], 'close', 'ryd'], 'fald lukker')
  await view.done()
})
