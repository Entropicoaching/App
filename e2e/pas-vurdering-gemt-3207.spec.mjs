// ORDRE 3207: vurderingen på Hjem melder kun "Gemt", når sessions-rækken faktisk blev opdateret (390 px).
// Rækken fjernes først fra mocken (som ved RLS eller slettet pas): 0 rækker giver "Ikke gemt". Lagt tilbage: "Gemt".
// Kør: E2E_VITE_PORT=5207 E2E_MOCK_PORT=8207 VITE_SUPABASE_URL=http://127.0.0.1:8207 node e2e/pas-vurdering-gemt-3207.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed, SESSION_ID } from './fixtures.mjs'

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
  try {
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 90000 })
    for (let n = 1; n <= 3; n++) {
      await page.getByText(`Sæt ${n} af 4`, { exact: true }).waitFor({ state: 'visible' })
      await page.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().tap()
      await page.waitForTimeout(700) // setTapGuard: 500 ms mellem tryk
    }
    await page.getByText('Sæt 4 af 4', { exact: true }).waitFor({ state: 'visible' })
    await page.getByRole('button', { name: 'Spring sættet over' }).tap()
    const vurdering = page.locator('[data-session-rating]')
    await vurdering.waitFor({ state: 'visible', timeout: 15000 })
    const sessions = mock.table('sessions')
    const i = sessions.findIndex(r => r.id === SESSION_ID)
    const [raekke] = sessions.splice(i, 1)
    await page.locator('[data-rating="4"]').tap()
    await vurdering.getByText(/Ikke gemt, prøv igen/).waitFor({ state: 'visible', timeout: 10000 })
    kraev(!/Gemt: 4 af 5/.test(await vurdering.innerText()), '0 rækker: vurderingen melder ikke "Gemt", men "Ikke gemt, prøv igen"')
    await vurdering.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(OUT_DIR, '3207-vurdering-0-raekker-390.png'), fullPage: true })
    sessions.splice(i, 0, raekke)
    await page.locator('[data-rating="4"]').tap()
    await vurdering.getByText('Gemt: 4 af 5').waitFor({ state: 'visible', timeout: 10000 })
    kraev(mock.table('sessions').find(r => r.id === SESSION_ID)?.athlete_rating === 4, '1 række: "Gemt: 4 af 5" og rækken har athlete_rating 4')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning ved 390 px')
    await page.screenshot({ path: join(OUT_DIR, '3207-vurdering-gemt-390.png'), fullPage: true })
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: 0 rækker giver "Ikke gemt", 1 række giver "Gemt"')
