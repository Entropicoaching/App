// ORDRE 3446: Analyse-fanens træningskalender og ugentlige volumen brugte
// logged_at.slice(0, 10) og toISOString, altså UTC-dagen. Et sæt logget mellem
// dansk midnat og kl. 01 (02 om sommeren) stod på dagen før, og mandag nat
// talte i forrige uges volumen. I dag-markering og fremtid før middag er ikke
// rettet her (låste før-kopier, se plan 3446 TJEK.md). Prøven kører i dansk tid med den rigtige
// danskDag og exerciseNames; resten er harnessens stubbe.
process.env.TZ = 'Europe/Copenhagen'
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { install } from './analyseSamletLoader.mjs'
import { mount, nodes } from './analyseSamletDom.mjs'
install()
const charts = 'data:text/javascript,' + encodeURIComponent(
  "const chart = kind => props => ({ type: kind, props: { ...props, children: [] } })\n" +
  "export const LineChart = chart('linechart'), BarChart = chart('barchart'), ScatterPlot = chart('scatter')")
const real = new Set(['../danskDato.js', '../exerciseNames.js'])
const src = new URL('../', import.meta.url).href
registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL || ''
    if (parent.endsWith('/dashboard/AnalyseTab.jsx') && specifier === '../dashboardCharts.jsx') return { url: charts, shortCircuit: true }
    if (parent.endsWith('/dashboard/AnalyseTab.jsx') && real.has(specifier)) return { url: new URL(specifier, parent).href, shortCircuit: true }
    if (parent.startsWith(src) && !parent.includes('/dashboard/') && specifier.startsWith('.')) return { url: new URL(specifier, parent).href, shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === charts) return { format: 'module', source: decodeURIComponent(url.slice(url.indexOf(',') + 1)), shortCircuit: true }
    return next(url, context)
  },
})
const { default: AnalyseTab } = await import('./AnalyseTab.jsx')

const RealDate = Date
function at(iso, fn) {
  const fixed = RealDate.parse(iso)
  globalThis.Date = class extends RealDate {
    constructor(...args) { if (args.length) super(...args); else super(fixed) }
    static now() { return fixed }
  }
  const prior = globalThis.window
  try { delete globalThis.window; return fn() } finally { globalThis.Date = RealDate; if (prior) globalThis.window = prior }
}
const base = { a: { id: 'syn' }, athleteLogs: [], athletePRHistory: [], athleteReadiness: [], athleteWeightLogs: [], exerciseLibrary: [{ name: 'Squat', category: 'Squat' }], videoBaselines: [], weeks: [], videoLiftFilter: 'all', videoAnalyses: [], selectedAthlete: { id: 'syn', name: 'Syntetisk' } }
const log = (logged_at, extra = {}) => ({ logged_at, skipped: false, weight: 100, reps_completed: 5, exercises: { name: 'Squat' }, ...extra })
// Sidste kolonne i kalenderen er denne uge; tirsdag er række 1, mandag række 0.
const cell = (tree, row) => nodes(tree, n => n.type === 'rect' && n.props.x === 18 + 15 * 25 && n.props.y === 20 + row * 25)[0]

test('3446: sæt kl. 00:30 dansk tirsdag lyser på tirsdag, ikke mandag', () => {
  at('2026-12-08T13:00:00Z', () => {
    const tree = mount(AnalyseTab, { ...base, athleteLogs: [log('2026-12-07T23:30:00Z')] }).render()
    assert.equal(cell(tree, 1).props.fill, '#c8923a')
    assert.equal(cell(tree, 0).props.fill, '#1c1c18')
  })
})

test('3446: squat mandag kl. 00:30 dansk tæller i den nye uges volumen', () => {
  at('2026-12-08T13:00:00Z', () => {
    const tree = mount(AnalyseTab, { ...base, athleteLogs: [log('2026-11-25T12:00:00Z'), log('2026-12-06T23:30:00Z')] }).render()
    const squat = nodes(tree, n => n.type === 'linechart' && n.props.height === 110 && n.props.series[0].color === '#c8923a')
    assert.equal(squat.length, 1)
    assert.deepEqual(squat[0].props.series[0].data.map(p => p.label), ['23/11', '7/12'])
  })
})
