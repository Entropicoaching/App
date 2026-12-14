// Ordre 4166: analysens heatmap og de tre baselineprøver må ikke afhænge af uret.
// Tiden sættes til 14. dec. 2026 kl. 00:30 dansk tid og til en dag langt fremme.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { install } from './analyseConclusionLoader.mjs'
import { mount, nodes } from './analyseTestDom.mjs'
install()
const { default: AnalyseTab, lokalDag } = await import('./AnalyseTab.jsx')

// 23:30 UTC er 00:30 dansk tid næste dag (vintertid).
const TIDER = ['2026-12-13T23:30:00Z', '2038-02-28T23:30:00Z']
const props = { a: { id: 'demo', name: 'Demo' }, selectedAthlete: { id: 'demo', name: 'Demo' }, athleteLogs: [], athletePRHistory: [], athleteReadiness: [], athleteWeightLogs: [], exerciseLibrary: [], videoAnalyses: [], videoBaselines: [], weeks: [], videoLiftFilter: 'all' }

const miljoe = iso => { const env = { ...process.env, UR_4166: iso, TZ: 'Europe/Copenhagen' }; delete env.NODE_TEST_CONTEXT; return env }

function vedTid(iso, fn) {
  const Rigtig = Date, nu = Rigtig.parse(iso)
  globalThis.Date = class extends Rigtig { constructor(...a) { a.length ? super(...a) : super(nu) } static now() { return nu } }
  try { return fn() } finally { globalThis.Date = Rigtig }
}

test('heatmappet viser telefonens dag som i dag efter midnat dansk tid, også langt fremme', () => {
  for (const iso of TIDER) {
    vedTid(iso, () => {
      const dag = lokalDag()
      assert.equal(dag, new Date(Date.parse(iso) + 3600000).toISOString().slice(0, 10))
      globalThis.window = { location: { search: '' } }
      const tree = mount(AnalyseTab, { ...props, athleteLogs: [{ logged_at: dag, exercises: {} }] }).render()
      const idag = nodes(tree, n => n.type === 'rect' && n.props.strokeWidth === 1.5)
      assert.equal(idag.length, 1, iso)
      const ugedag = (new Date().getDay() || 7) - 1
      assert.equal(idag[0].props.key, `15-${ugedag}`, iso)
      assert.equal(idag[0].props.fill, '#c8923a', `${iso}: dagens logning vises som trænet, ikke som fremtid`)
      const fremtid = nodes(tree, n => n.type === 'rect' && n.props.opacity === 0.3)
      assert.equal(fremtid.length, 6 - ugedag, iso)
    })
  }
})

// Rød før: uden frosset tid i prøverne er de tre filer røde, når uret står på kl. 00:30 dansk tid.
test('baselineprøverne er grønne uanset uret (00:30 dansk tid og langt fremme)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ur4166-'))
  try {
    const ur = join(dir, 'ur.cjs')
    writeFileSync(ur, 'const R = Date, skift = R.parse(process.env.UR_4166) - R.now()\nglobalThis.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + skift) } static now() { return R.now() + skift } }\n')
    const filer = ['analyseConclusion.test.js', 'analyseConclusionHistory.test.js', 'analyseMissingData.test.js'].map(f => fileURLToPath(new URL(f, import.meta.url)))
    for (const iso of TIDER) {
      const r = spawnSync(process.execPath, ['-r', ur, '--test', ...filer], { encoding: 'utf8', env: miljoe(iso), timeout: 120000 })
      assert.equal(r.status, 0, `${iso}\n${(r.stdout + r.stderr).split('\n').filter(l => l.startsWith('✖') || l.includes('not ok')).join('\n')}`)
    }
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
