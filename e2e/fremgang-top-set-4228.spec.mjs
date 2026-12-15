// ORDRE 4228: efter et loget top set står ændringen mod sidste gang (kg og e1RM) i én linje, og
// "Fremgang i hovedløft" (top set og e1RM pr. uge) åbnes med ét tryk inde i passet. 390 px. Syntetiske data.
// Kør: E2E_VITE_PORT=5228 E2E_MOCK_PORT=8928 VITE_SUPABASE_URL=http://127.0.0.1:8928 node e2e/fremgang-top-set-4228.spec.mjs
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const vite = await startVite(); const browser = await launchBrowser()
const navn = process.env.E2E_4228_NAVN || 'efter'
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const dageSiden = d => new Date(Date.now() - d * 86400000).toISOString()
try {
  const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []
  // Tidligere ugers squat ligger på en øvelse fra et gammelt pas (andet id), som i produktionen.
  const HIST = '77777777-7777-4777-8777-777777777728'
  s.tables.exercises.push({ id: HIST, session_id: '77777777-7777-4777-8777-77777777aa28', name: 'Squat', sets: 3, reps: '4', intensity: 'RPE 8', note: null, order_index: 0 })
  const hist = (n, kg, reps, dage) => ({ id: `77777777-7777-4777-8777-7777777770${n}`, exercise_id: HIST, athlete_id: ATHLETE_ID, set_number: 1,
    weight: kg, reps_completed: reps, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: dageSiden(dage) })
  s.tables.exercise_logs.push(hist(11, 75, 4, 15), hist(12, 77.5, 4, 8), hist(13, 70, 6, 8))
  const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  try {
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
    await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible' })
    kraev(!(await page.locator('[data-top-set-aendring]').isVisible().catch(() => false)), 'ingen ændringslinje før top set er logget')
    const vaegt = page.locator('[data-field="weight"]'), reps = page.locator('[data-field="reps"]')
    await vaegt.fill('80'); await reps.fill('4')
    const knap = page.locator('[data-step="rpe-8"]')
    if (!(await knap.isVisible())) await page.locator('details[data-detail="rpe"] > summary').first().tap()
    await knap.tap()
    await page.locator('form[aria-label="Registrer sæt"] button.approve').tap()
    await page.getByText('Sæt 2 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
    // Sidste gang (for 8 dage siden) var top set 77,5 kg × 4 (e1RM 88); nu 80 kg × 4 (e1RM 91).
    const linje = page.locator('[data-top-set-aendring]')
    const synlig = await linje.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)
    const tekst = synlig ? (await linje.textContent()) : ''
    kraev(synlig && /^Top set 80 kg × 4: \+2,5 kg og e1RM \+3 kg mod sidst \(/.test(tekst), `ændringen mod sidst i én linje: "${tekst}"`)
    if (synlig) { const box = await linje.boundingBox(); kraev(box && box.height < 60, `linjen fylder én til to linjer (${box?.height} px)`) }
    await page.screenshot({ path: join(OUT_DIR, `4228-${navn}-aendring-390.png`), fullPage: false })
    // Fremgang: ét tryk på folden i passet; ingen fane skiftes.
    const fold = page.locator('details[data-detail="fremgang"] > summary')
    const findes = await fold.isVisible().catch(() => false)
    kraev(findes, 'folden "Fremgang i hovedløft" står i passet')
    if (findes) {
      await fold.tap()
      const squat = page.locator('[data-fremgang-loeft="squat"]')
      const vist = await squat.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
      const uger = vist ? await squat.locator('li').allTextContents() : []
      kraev(vist && uger.length >= 2, `squat har top set pr. uge (${uger.length} uger): ${JSON.stringify(uger)}`)
      kraev(uger[0]?.includes('80 kg × 4') && uger[0]?.includes('e1RM 91 kg'), 'nyeste uge viser dagens top set og e1RM')
      kraev(uger.some(u => u.includes('77,5 kg × 4') && u.includes('e1RM 88 kg')), 'sidste uges top set (ikke 70 kg × 6)')
      kraev(await page.getByRole('dialog', { name: 'Dagens pas' }).isVisible(), 'passet er stadig åbent')
      await squat.scrollIntoViewIfNeeded()
      await page.screenshot({ path: join(OUT_DIR, `4228-${navn}-fremgang-390.png`), fullPage: false })
    }
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: top set mod sidst og fremgang ét tryk fra passet')
