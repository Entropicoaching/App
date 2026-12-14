// ORDRE 4168: atletens Program-fane med tre opvarmningsøvelser før squat (390 px, mock, syntetiske data).
// Efter: opvarmningen står som egen blok "Opvarmning" uden "Opvarmning:" foran hvert navn.
// Kør: E2E_VITE_PORT=5168 E2E_MOCK_PORT=8168 VITE_SUPABASE_URL=http://127.0.0.1:8168 node e2e/opvarmning-program-4168.skaerm.mjs [foer|efter]
import { join } from 'node:path'
import { ATHLETE_USER, SESSION_ID, buildSeed } from './fixtures.mjs'

const mode = process.argv[2] === 'foer' ? 'foer' : 'efter'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const OPVARMNING = [['Cat-cow', 1, '10'], ['Goblet squat', 2, '8'], ['Glute bridge', 2, '12']]
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  const s = buildSeed(); s.tables.exercise_logs = []
  s.tables.exercises = [
    ...OPVARMNING.map(([name, sets, reps], i) => ({ id: `e4168000-0000-4000-8000-00000000000${i + 1}`, session_id: SESSION_ID,
      name: `Opvarmning: ${name}`, sets, reps, intensity: null, note: null, exercise_order: i + 1, recommended_weight: null })),
    ...s.tables.exercises.map(ex => ({ ...ex, exercise_order: 4 })),
  ]
  const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  try {
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Program', exact: true }).first().waitFor({ state: 'visible', timeout: 25000 })
    await page.getByRole('button', { name: 'Program', exact: true }).first().evaluate(el => el.click())
    const pas = page.locator(`[aria-controls^="program-session-"], button[aria-expanded="false"][aria-label*=" · pas 1, uge"]`).first()
    await pas.waitFor({ state: 'visible', timeout: 25000 })
    if (await pas.getAttribute('aria-expanded') !== 'true') await pas.evaluate(el => el.click())
    const squat = page.locator('[data-exercise-heading]').filter({ hasText: /Squat/ }).first()
    await squat.waitFor({ state: 'visible', timeout: 15000 })
    const panel = page.locator('[id^="program-session-"]').first()
    await panel.evaluate(el => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -120))
    await page.waitForTimeout(400)
    await page.screenshot({ path: join(OUT_DIR, `4168-${mode}-program.png`), fullPage: false })
    const tekst = await panel.textContent()
    console.log('Navne med præfiks i Program:', (tekst.match(/Opvarmning:/g) || []).length)
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
    if (mode === 'efter') {
      kraev(!/Opvarmning:/.test(tekst), 'ingen "Opvarmning:" foran navnene')
      const blok = page.locator('[data-program-opvarmning]').first()
      kraev(await blok.isVisible(), 'opvarmningsblokken vises')
      kraev(await blok.locator('li').count() === 3, 'tre opvarmningsøvelser i blokken')
      const [blokY, squatY] = [await blok.boundingBox(), await squat.boundingBox()].map(b => b?.y ?? 0)
      kraev(blokY < squatY, 'blokken står før Squat')
    } else kraev(/Opvarmning:/.test(tekst), 'før: navnene står med "Opvarmning:"')
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log(`OK: opvarmning i Program 4168 (${mode})`)
