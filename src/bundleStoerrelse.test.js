// ORDRE 2566r: forebyggelse mod en app, der stille og roligt bliver langsommere.
// Bygger appen og fejler, hvis den samlede gzip-JS vokser mere end 5 % over tallet fra 29. nov. 2026
// (efter 2566r, 2566r2 og 2566r3 samlet i 2595), eller hvis skærmenes egne chunks (Dashboard, AthleteView) gør det.
// Vokser appen med vilje, hæves tallene her i samme commit og begrundes i commit-beskeden.
import test from 'node:test'
import process from 'node:process'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const ROOT = join(import.meta.dirname, '..')
const TAL = { samletGzipJs: 947365, dashboardGzip: 208727, athleteViewGzip: 99696 }
const MARGEN = 1.05

test('samlet gzip-JS og skærmenes chunks er højst 5 % over maalingen fra 2566r', { timeout: 240000 }, () => {
  const ud = mkdtempSync(join(tmpdir(), 'entropi-bundle-'))
  try {
    execFileSync(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', ud, '--emptyOutDir'], { cwd: ROOT, stdio: 'pipe' })
    const filer = readdirSync(join(ud, 'assets')).filter(f => f.endsWith('.js'))
    const gz = f => gzipSync(readFileSync(join(ud, 'assets', f))).length
    const sum = filer.reduce((a, f) => a + gz(f), 0)
    const af = navn => filer.filter(f => f.startsWith(navn + '-')).reduce((a, f) => a + gz(f), 0)
    const maal = { samletGzipJs: sum, dashboardGzip: af('Dashboard'), athleteViewGzip: af('AthleteView') }
    for (const [navn, grænse] of Object.entries(TAL)) {
      assert.ok(maal[navn] > 0, `${navn} blev ikke fundet i bygget`)
      assert.ok(maal[navn] <= Math.round(grænse * MARGEN), `${navn} er ${maal[navn]} bytes, over grænsen ${Math.round(grænse * MARGEN)} (tal ${grænse} + 5 %). Hent tungt kode ind med lazy import, eller hæv tallet med begrundelse.`)
    }
  } finally {
    rmSync(ud, { recursive: true, force: true })
  }
})
