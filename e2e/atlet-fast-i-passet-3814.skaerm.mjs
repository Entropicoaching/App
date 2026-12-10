// ORDRE 3814: et parkeret sæt i dagens pas står som skrivefejl med "Prøv igen", og Godkend og
// Spring over kan trykkes (390 px, mock, syntetiske data).
// Kør: E2E_VITE_PORT=5814 E2E_MOCK_PORT=8814 VITE_SUPABASE_URL=http://127.0.0.1:8814 node e2e/atlet-fast-i-passet-3814.skaerm.mjs
import { join } from 'node:path'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'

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
    await page.getByRole('button', { name: /Start dagens pas/ }).waitFor({ timeout: 25000 })
    // Første sæt af hver øvelse er parkeret (5 afvisninger), men øvelserne findes stadig.
    const parkeret = Object.fromEntries((s.tables.exercises || []).map(ex => [`${ex.id}_1`,
      { exerciseId: ex.id, setNumber: 1, clientId: `syntetisk-${ex.id}`, exerciseName: ex.name, reason: 'PGRST002', parkedAt: Date.now(),
        payload: { weight: 60, reps_completed: 5, skipped: false, logged_at: new Date().toISOString() } }]))
    await page.evaluate(([key, value]) => localStorage.setItem(key, value),
      [`entropi_offline_sets_parkeret:${ATHLETE_ID}`, JSON.stringify(parkeret)])
    await page.reload()
    await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
    await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible' })
    const besked = page.locator('[data-announce]')
    kraev(/Prøv igen/.test(await besked.textContent()), `besked: ${await besked.textContent()}`)
    kraev(await page.locator('.approve').isEnabled(), 'Godkend kan trykkes')
    kraev(await page.getByRole('button', { name: 'Spring sættet over' }).isEnabled(), 'Spring sættet over kan trykkes')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
    await page.screenshot({ path: join(OUT_DIR, '3814-parkeret-saet.png'), fullPage: false })
    await page.locator('.approve').tap()
    await page.getByText('Sæt 2 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
    const tilbage = await page.evaluate(key => Object.keys(JSON.parse(localStorage.getItem(key) || '{}')), `entropi_offline_sets_parkeret:${ATHLETE_ID}`)
    kraev(tilbage.length === Object.keys(parkeret).length - 1, `Godkend gemte sættet og frigav pladsen (${tilbage.length} parkerede tilbage)`)
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: parkeret sæt viser fejl og kan prøves igen')
