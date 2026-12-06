// ORDRE 2980: passet slutter med vurdering (1 til 5), og et sprunget sæt tælles ikke som klaret (390 px).
// Kør: E2E_VITE_PORT=5980 E2E_MOCK_PORT=8980 VITE_SUPABASE_URL=http://127.0.0.1:8980 node e2e/pas-vurdering-2980.spec.mjs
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
    const opsummering = page.locator('[data-session-summary]')
    await opsummering.waitFor({ state: 'visible', timeout: 15000 })
    const tekst = await opsummering.innerText()
    kraev(/3 klaret · 1 sprunget over/.test(tekst), 'opsummeringen tæller "3 klaret · 1 sprunget over"')
    kraev(!/4 af 4/.test(tekst) && !/Øvelser med alle sæt klaret/.test(tekst), 'sprunget sæt tælles ikke som klaret, øvelsen står ikke som alle sæt klaret')
    const vurdering = page.locator('[data-session-rating]')
    kraev(await vurdering.isVisible(), 'vurderingen "Hvordan gik passet?" vises efter sidste sæt')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning ved 390 px')
    await page.locator('[data-rating="4"]').tap()
    await vurdering.getByText('Gemt: 4 af 5').waitFor({ state: 'visible', timeout: 10000 })
    const raekke = mock.table('sessions').find(r => r.id === SESSION_ID)
    kraev(raekke?.athlete_rating === 4, `mockens sessions-række har athlete_rating 4 (${raekke?.athlete_rating})`)
    await vurdering.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(OUT_DIR, '2980-pas-vurdering-390.png'), fullPage: true })
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: vurdering efter sidste sæt gemmes med ét tryk, sprunget sæt tælles for sig')
