// ORDRE 2515: "Næste gang" forudfyldes fra klippets største afvigelse (findings + baseline_snapshot), kun hvis data findes.
// Uden afvigelse er feltet tomt. Coachen kan rette og slette teksten. Mock, syntetiske atleter, 390 og 1280.
// Koersel: E2E_VITE_PORT=5515 E2E_MOCK_PORT=8915 VITE_SUPABASE_URL=http://127.0.0.1:8915 node e2e/coach-videosvar-naeste-gang-2515.spec.mjs [lys|moerk] [390|1280]
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-videosvar-maal-2497.mjs'

const navn = process.argv[2] || 'lys'; const bredde = Number(process.argv[3] || 390)
const fund = (key, delta, mad) => [{ id: `baseline_${key}`, kind: 'focus', summary: `OBS: ${key}`, evidence_refs: [key], confidence: 0.88 },
  { metric_key: key, median: 5, mad, n_analyses: 6, observed_value: 5 + delta, delta }]
function tabeller(medAfvigelse) {
  const s = seed(); const t = structuredClone(s.tables)
  for (const r of t.video_analyses) {
    r.athlete_feedback = null
    if (!medAfvigelse) { r.findings = []; r.session_context = { ...(r.session_context || {}), baseline_snapshot: [] }; continue }
    const a = fund('bar_drift_cm', 1.6, 1); const b = fund('velocity_loss_pct', 12, 2)
    r.findings = [a[0], b[0]]; r.session_context = { ...(r.session_context || {}), baseline_snapshot: [a[1], b[1]] }
  }
  return { users: s.users, tables: t }
}
async function kør(medAfvigelse) {
  const s = tabeller(medAfvigelse); const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: bredde, height: bredde === 390 ? 844 : 800 }, colorScheme: navn === 'lys' ? 'light' : 'dark', hasTouch: bredde === 390, isMobile: bredde === 390 })
  const p = await ctx.newPage(); const fejl = []; p.on('pageerror', e => fejl.push(e.message))
  await p.goto(APP_URL); await p.locator('#athlete-auth-email').fill(COACH_USER.email); await p.locator('#athlete-auth-password').fill(COACH_USER.password)
  await p.getByRole('button', { name: 'Log ind' }).click(); await p.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  const opg = p.getByRole('button', { name: /Video venter på feedback/ }); await opg.first().waitFor({ timeout: 15000 }); await opg.first().click()
  const d = p.getByRole('dialog'); await d.waitFor({ timeout: 30000 })
  const felt = d.locator('label', { hasText: 'Næste gang' }).locator('textarea'); await felt.waitFor({ timeout: 15000 }); await p.waitForTimeout(500)
  const foerst = await felt.inputValue()
  let rettet = '', slettet = 'x'
  if (foerst) { await felt.fill('Hold brystet oppe.'); rettet = await felt.inputValue(); await felt.fill(''); slettet = await felt.inputValue() }
  const overloeb = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  await ctx.close(); await mock.close().catch(() => {}); return { medAfvigelse, foerst, rettet, slettet, overloeb, fejl }
}
const vite = await startVite(); const browser = await launchBrowser()
try {
  const uden = await kør(false); const med = await kør(true)
  console.log(JSON.stringify({ navn, bredde, uden, med }))
  assert.equal(uden.foerst, '', 'uden afvigelse er Næste gang tomt som i dag')
  assert.equal(med.foerst, 'Hold farten jævn gennem sættet, og stop sættet tidligere.', 'største afvigelse (farttab) giver cuet')
  assert.equal(med.rettet, 'Hold brystet oppe.', 'coachen kan rette teksten'); assert.equal(med.slettet, '', 'coachen kan slette teksten')
  assert.deepEqual([...uden.fejl, ...med.fejl], [], 'browserfejl'); assert.equal(uden.overloeb || med.overloeb, false, 'vandret overløb')
  console.log(`GROEN (${navn} ${bredde})`)
} catch (e) { console.error('FEJL:', e.message); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
