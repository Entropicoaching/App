import test from 'node:test'
import assert from 'node:assert/strict'
import { foerEfterVideos, foerEfterStart, foerEfterPar, foerEfterTomTekst, foerEfterTal, foerEfterLast, foerEfterDato, foerEfterVisRigtig } from './analyseSammenlign.mjs'

const rad = (id, at, extra = {}) => ({ id, lift: 'squat', video_path: `p/${id}.mp4`, analyzed_at: at, status: 'coach_approved', load_kg: 120, metrics: {}, ...extra })
const tre = [rad('c', '2026-11-20T10:00:00Z'), rad('a', '2026-10-01T10:00:00Z'), rad('b', '2026-11-01T10:00:00Z')]

test('standardpar er ældste og nyeste', () => {
  const state = foerEfterStart(tre, 'squat')
  assert.deepEqual([state.left, state.right], ['a', 'c'])
  assert.deepEqual(foerEfterPar(tre, state).map(r => r.id), ['a', 'c'])
})
test('valgt par sorteres ældst til venstre og samme video giver intet par', () => {
  assert.deepEqual(foerEfterPar(tre, { lift: 'squat', left: 'c', right: 'b' }).map(r => r.id), ['b', 'c'])
  assert.deepEqual(foerEfterPar(tre, { lift: 'squat', left: 'b', right: 'b' }), [])
})
test('tom tilstand ved 0 og 1 video', () => {
  assert.deepEqual(foerEfterPar([], foerEfterStart([], 'squat')), [])
  assert.match(foerEfterTomTekst([], 'squat'), /Ingen analyserede/)
  const en = [rad('a', '2026-10-01')]
  assert.deepEqual(foerEfterPar(en, foerEfterStart(en, 'squat')), [])
  assert.match(foerEfterTomTekst(en, 'squat'), /Kun én/)
})
test('afventende, ugyldige, uden fil og andre løft tælles ikke', () => {
  const rows = [rad('a', '2026-10-01', { analysis_state: 'awaiting_analysis' }), rad('b', '2026-10-02', { status: 'invalid' }), rad('c', '2026-10-03', { video_path: null }), rad('d', '2026-10-04', { lift: 'bench' })]
  assert.equal(foerEfterVideos(rows, 'squat').length, 0)
  assert.equal(foerEfterVisRigtig(rows), true)
  assert.equal(foerEfterVisRigtig(rows.slice(0, 3)), false)
  assert.equal(foerEfterVisRigtig(undefined), false)
})
test('tal, last og dato', () => {
  const t = foerEfterTal(rad('a', '2026-10-01', { metrics: { rom_cm: { value: 52.34 }, velocity_loss_pct: { value: 'x' } } }))
  assert.equal(t.find(x => x.key === 'rom_cm').text, '52,3 cm')
  assert.equal(t.find(x => x.key === 'velocity_loss_pct').text, 'Ikke målt')
  assert.equal(t.find(x => x.key === 'bar_drift_cm').text, 'Ikke målt')
  assert.equal(foerEfterLast({ load_kg: 120 }), '120 kg')
  assert.equal(foerEfterLast({ load_kg: null }), 'Last ikke angivet')
  assert.equal(foerEfterDato({ analyzed_at: '2026-11-03T08:00:00Z' }), '03.11.2026')
})

// Komponenten i AnalyseTab: vises uden flag, når atleten har en analyseret video, ellers ikke.
import { install } from './analyseSamletLoader.mjs'
import { mount, one, text } from './analyseSamletDom.mjs'
install()
const { default: AnalyseTab } = await import('./AnalyseTab.jsx')
const base = { a: { id: 'syn' }, athleteLogs: [], athletePRHistory: [], athleteReadiness: [], athleteWeightLogs: [], exerciseLibrary: [], videoBaselines: [], weeks: [], videoLiftFilter: 'all', selectedAthlete: { id: 'syn', name: 'Syntetisk' } }
test('Før og efter vises uden flag med rigtige videoer og ikke uden', () => {
  const prior = globalThis.window
  try {
    delete globalThis.window
    const ingen = mount(AnalyseTab, { ...base, videoAnalyses: [] }).render()
    assert.throws(() => one(ingen, n => n.props?.['aria-label'] === 'Før og efter'))
    const med = mount(AnalyseTab, { ...base, videoAnalyses: tre, hentVideoUrl: async () => 'u' }).render()
    const panel = one(med, n => n.props?.['aria-label'] === 'Før og efter')
    assert.match(text(panel), /Før/)
    const en = mount(AnalyseTab, { ...base, videoAnalyses: [tre[0]] }).render()
    assert.match(text(one(en, n => n.props?.['aria-label'] === 'Før og efter')), /Kun én analyseret video/)
  } finally { if (prior) globalThis.window = prior }
})
