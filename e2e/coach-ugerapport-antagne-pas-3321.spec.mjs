// ORDRE 3321: coachens ugerapport skriver "(N markeret lavet uden log)", når alle sæt i et pas er gemt med "Pas lavet".
// Egen koersel: E2E_VITE_PORT=5321 E2E_MOCK_PORT=8321 VITE_SUPABASE_URL=http://127.0.0.1:8321 node e2e/coach-ugerapport-antagne-pas-3321.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
async function main() {
  const seed = buildSeed({ withLogs: true }); const t = seed.tables
  for (const l of t.exercise_logs) l.note = 'Pas lavet'
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser(); const fejl = []
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' })).newPage()
    page.setDefaultTimeout(15000); page.on('pageerror', e => fejl.push(e.message))
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag]').waitFor({ timeout: 25000 }); await page.waitForTimeout(3000)
    await page.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await page.waitForTimeout(800)
    const tekst = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    await page.screenshot({ path: join(OUT_DIR, '3321-coach-ugerapport.png') })
    console.log('UD:', (tekst.match(/Pas påbegyndt[^·]{0,80}/) || ['INTET'])[0])
    krav(/Pas påbegyndt: 1 af \d+ \w+ \(1 markeret lavet uden log\)/.test(tekst) || /Pas påbegyndt: 1 \(1 markeret lavet uden log\)/.test(tekst), 'ugerapporten nævner ikke antagne pas')
    krav(!fejl.length, `browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main().then(() => console.log('GRØN'), e => { console.error('FEJL:', e.message); process.exit(1) })
