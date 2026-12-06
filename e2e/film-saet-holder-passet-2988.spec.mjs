// Ordre 2988: "Film sættet" i dagens pas. Når videocoachen lukker, skal atleten stå i samme pas ved næste sæt.
// Tæller tryk fra "Film sættet" til atleten står ved næste sæt igen. Kør med egne porte:
// E2E_VITE_PORT=5288 E2E_MOCK_PORT=8988 VITE_SUPABASE_URL=http://127.0.0.1:8988 node e2e/film-saet-holder-passet-2988.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const mock = createMockSupabase((() => { const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []; return s })()); await mock.listen(MOCK_PORT)
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0, tryk = 0
const kraev = (ok, tekst) => { console.log(`${ok ? 'OK' : 'FEJL'}: ${tekst}`); if (!ok) fejl++ }
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  ctx.setDefaultTimeout(20000)
  const page = await ctx.newPage(); const konsol = []; page.on('pageerror', e => konsol.push(e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
  await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible' })
  // Log første sæt, så atleten står ved sæt 2, og filmer derfra.
  await page.locator('form button[type="submit"]').first().click()
  await page.getByText('Sæt 2 af 4', { exact: true }).waitFor({ state: 'visible' })
  const tap = async loc => { await loc.waitFor({ state: 'visible', timeout: 10000 }); await loc.tap(); tryk++; await page.waitForTimeout(800) }
  tryk = 0
  await tap(page.getByRole('button', { name: 'Film sættet' }).first())
  const dialog = page.locator('[role="dialog"][aria-label="VideoCoach"]')
  await dialog.waitFor({ state: 'visible' })
  const frame = page.frameLocator('iframe[title="VideoCoach"]')
  await frame.locator('body').waitFor({ state: 'attached' })
  // Atleten lukker videocoachen (samme besked som lukkeknappen sender); det tæller som ét tryk.
  const ramme = page.frames().find(f => f !== page.mainFrame() && /videocoach/.test(f.url()))
  await ramme.evaluate(() => parent.postMessage({ type: 'entropi:videocoach:v3:close' }, location.origin))
  tryk++
  await dialog.waitFor({ state: 'detached' })
  await page.waitForTimeout(800)
  let start = page.getByRole('button', { name: /Start dagens pas|Start næste pas/ })
  if (!(await page.getByText('Sæt 2 af 4', { exact: true }).isVisible()) && await start.count()) {
    await tap(start.first())
    await page.getByText('Sæt 2 af 4', { exact: true }).waitFor({ state: 'visible' })
  }
  kraev(await page.getByText('Sæt 2 af 4', { exact: true }).isVisible(), 'atleten står ved sæt 2 i passet efter videocoachen')
  console.log(`TRYK fra Film sættet til næste sæt: ${tryk}`)
  await page.screenshot({ path: join(OUT_DIR, `2988-${process.env.FOER === '1' ? 'foer' : 'efter'}-390.png`) })
  if (konsol.length) { console.log('sidefejl', konsol.slice(0, 3)); fejl++ }
} finally { await browser.close().catch(() => {}); await vite.stop?.(); await mock.close().catch(() => {}) }
process.exit(fejl ? 1 : 0)
