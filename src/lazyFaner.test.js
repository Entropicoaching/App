import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { omskrivFaner } from '../scripts/vite-lazy-faner.mjs'

const liste = [
  { navn: 'AView', sti: './dashboard/AView.jsx', label: 'A' },
  { navn: 'BView', sti: './dashboard/BView.jsx', label: 'B', forhent: false },
]
const kilde = "import X from './x.js'\nimport AView from './dashboard/AView.jsx'\nimport BView from './dashboard/BView.jsx'\nexport default () => <AView />\n"

test('importlinjer bliver til lazyDel-konstanter, og resten af filen er uændret', () => {
  const ud = omskrivFaner(kilde, liste)
  assert.ok(ud.startsWith("import { lazyDel } from './lazyDel.jsx'\n"))
  assert.ok(ud.includes("const AView = lazyDel(() => import('./dashboard/AView.jsx'), \"A\")\n"))
  assert.ok(ud.includes("const BView = lazyDel(() => import('./dashboard/BView.jsx'), \"B\", { forhent: false })\n"))
  assert.ok(ud.includes("import X from './x.js'\n") && ud.endsWith('export default () => <AView />\n'))
  assert.ok(!ud.includes("import AView from"))
})

test('en reserve kommer med som valg til lazyDel (ordre 2600)', () => {
  const ud = omskrivFaner(kilde, [{ navn: 'AView', sti: './dashboard/AView.jsx', label: 'A', reserve: 'Indlæser…' }])
  assert.ok(ud.includes("const AView = lazyDel(() => import('./dashboard/AView.jsx'), \"A\", { reserve: \"Indlæser…\" })\n"))
})

test('CRLF-linjeskift virker også', () => {
  const ud = omskrivFaner(kilde.split('\n').join('\r\n'), liste)
  assert.ok(ud.includes("\"A\")\r\n") && ud.includes('export default () => <AView />\r\n'))
})

test('en importlinje, der er væk eller står to gange, stopper bygget med en tydelig fejl', () => {
  assert.throws(() => omskrivFaner("import X from './x.js'\n", liste, 'Fil.jsx'), /AView.*Fil\.jsx/)
  assert.throws(() => omskrivFaner(kilde + "import AView from './dashboard/AView.jsx'\n", liste), /præcis én gang/)
})

test('listen i pluginet passer til den rigtige AthleteView.jsx (ordre 2566r2): hver omskrevet linje findes, og de lazy navne bruges kun som elementer uden ref', () => {
  const athlete = readFileSync(join(import.meta.dirname, 'AthleteView.jsx'), 'utf8')
  const plugin = readFileSync(join(import.meta.dirname, '..', 'scripts', 'vite-lazy-faner.mjs'), 'utf8')
  const del = plugin.slice(plugin.indexOf("'src/AthleteView.jsx'"), plugin.indexOf("'src/Dashboard.jsx'"))
  const linjerIFilen = athlete.split(/\r?\n/)
  const fra = [...del.matchAll(/fra: "([^"]+)"/g)].map(m => m[1])
  assert.ok(fra.length >= 2)
  for (const linje of fra) assert.ok(linjerIFilen.includes(linje), `linjen mangler i AthleteView.jsx: ${linje}`)
  for (const m of del.matchAll(/navn: '(\w+)'/g)) assert.ok(linjerIFilen.some(l => l.startsWith(`import ${m[1]} from './`)), `${m[1]} mangler som importlinje`)
  for (const navn of ['Entropi2Kost', 'Entropi2Mobility', 'Entropi2Analysis', 'ActivePlan']) {
    assert.equal(athlete.split(navn + '(').length - 1, 0, `${navn} kaldes som funktion i AthleteView.jsx; den kan ikke være lazy`)
    assert.ok(athlete.includes(`<${navn}`), `${navn} bruges ikke som element`)
    assert.ok(!new RegExp(`<${navn}[^>]*\sref=`).test(athlete), `${navn} får en ref`)
  }
})

// ORDRE 2600: coachens Oversigt, Log og Kost & mål. Dashboard.jsx er låst og uændret; linjerne skal findes præcis,
// fanerne må kun bruges som elementer uden ref, og kostfanens modul må ikke længere hentes statisk via coachEntry.mjs.
test('listen i pluginet passer til den rigtige Dashboard.jsx (ordre 2600)', async () => {
  const dashboard = readFileSync(join(import.meta.dirname, 'Dashboard.jsx'), 'utf8')
  const plugin = readFileSync(join(import.meta.dirname, '..', 'scripts', 'vite-lazy-faner.mjs'), 'utf8')
  const del = plugin.slice(plugin.indexOf("'src/Dashboard.jsx'"))
  const linjerIFilen = dashboard.split(/\r?\n/)
  for (const m of del.matchAll(/fra: "([^"]+)"/g)) assert.ok(linjerIFilen.includes(m[1]), `linjen mangler i Dashboard.jsx: ${m[1]}`)
  for (const m of del.matchAll(/navn: '(\w+)'/g)) assert.ok(linjerIFilen.some(l => l.startsWith(`import ${m[1]} from './`)), `${m[1]} mangler som importlinje`)
  for (const navn of ['OversigtTab', 'LogTab', 'CoachKostMaal']) {
    assert.equal(dashboard.split(navn + '(').length - 1, 0, `${navn} kaldes som funktion i Dashboard.jsx; den kan ikke være lazy`)
    assert.ok(dashboard.includes(`<${navn} `), `${navn} bruges ikke som element`)
    assert.ok(!new RegExp(`<${navn}[^>]*\sref=`).test(dashboard), `${navn} får en ref`)
  }
  const { laesKildeMedLazyFaner } = await import('../scripts/vite-lazy-faner.mjs')
  const ud = laesKildeMedLazyFaner(join(import.meta.dirname, 'Dashboard.jsx'), dashboard)
  assert.ok(!ud.includes("from './entropi2/coachEntry.mjs'"), 'coachEntry.mjs eksporterer kostfanen statisk')
  assert.ok(!/from '\.\/entropi2\/kostMaalKobling\.mjs'/.test(ud), 'kostfanen hentes stadig statisk')
  const entry = readFileSync(join(import.meta.dirname, 'entropi2', 'coachEntry.mjs'), 'utf8')
  // Hver navngiven del fra coachEntry-linjen skal stadig komme med i omskrivningen.
  const navne = dashboard.match(/import \{ ([^}]+) \} from '\.\/entropi2\/coachEntry\.mjs'/)[1].split(',').map(n => n.trim())
  for (const navn of navne) assert.ok(new RegExp(`(import \\{[^}]*\\b${navn}\\b[^}]*\\}|import ${navn} from|const ${navn} =)`).test(ud), `${navn} mangler efter omskrivningen`)
  assert.ok(entry.includes('CoachKostMaal'))
})
