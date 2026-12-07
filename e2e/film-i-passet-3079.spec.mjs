// ORDRE 3079: "Film sættet" i passet lukker ikke passet for atleten: efter videoen står passet åbent på samme sæt (390 px).
// Kør: E2E_VITE_PORT=5979 E2E_MOCK_PORT=8979 VITE_SUPABASE_URL=http://127.0.0.1:8979 node e2e/film-i-passet-3079.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []
  const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  let tryk = 0
  try {
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 90000 })
    await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible' })
    await page.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().tap()
    await page.waitForTimeout(700)
    await page.getByText('Sæt 2 af 4', { exact: true }).waitFor({ state: 'visible' })
    await page.getByRole('button', { name: /^Film sættet/ }).first().tap(); tryk++
    const dialog = page.locator('[role="dialog"][aria-label="VideoCoach"]')
    await dialog.waitFor({ state: 'visible', timeout: 15000 })
    // Videocoachen lukker sig selv med en besked til forælderen; samme besked som knappen i klippet sender.
    await page.evaluate(() => window.postMessage({ type: 'entropi:videocoach:v3:close' }, window.location.origin))
    const frame = page.frameLocator('iframe[title="VideoCoach"]')
    if (await dialog.isVisible()) await frame.locator('#closeBtn').click({ force: true, timeout: 3000 }).catch(() => {})
    await dialog.waitFor({ state: 'hidden', timeout: 15000 })
    await page.waitForTimeout(1200)
    const aabent = await page.getByText('Sæt 2 af 4', { exact: true }).isVisible().catch(() => false)
    if (!aabent) { await page.getByRole('button', { name: /Start dagens pas|Fortsæt/ }).first().tap(); tryk++ ; await page.getByText('Sæt 2 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}) }
    console.log(`TRYK efter Film sættet for at stå på sæt 2 igen: ${tryk - 1}`)
    kraev(aabent, 'passet står åbent på sæt 2 af 4 straks efter videoen, uden "Start dagens pas"')
    kraev(await page.getByText('Sæt 2 af 4', { exact: true }).isVisible(), 'samme øvelse og sæt er synligt')
    await page.screenshot({ path: join(OUT_DIR, '3079-film-i-passet-390.png') })
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: passet står åbent på samme sæt efter videoen')
