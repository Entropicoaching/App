// ORDRE 4202: atletens Program i enkel visning, et pas med tre opvarmningsøvelser og tre arbejdsøvelser (390 px, mock, syntetiske data).
// Efter: hver øvelse er et kort (navn, kg stort, sæt × gentagelser som felter, RPE-mærke, pause med ur, sætbokse),
// opvarmningen er foldet til "Opvarmning · 3 øvelser", og et tryk på en sætboks krydser den af.
// Kør: E2E_VITE_PORT=5202 E2E_MOCK_PORT=8202 VITE_SUPABASE_URL=http://127.0.0.1:8202 node e2e/enkel-overskuelig-4202.skaerm.mjs [foer|efter]
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, SESSION_ID, buildSeed } from './fixtures.mjs'

const mode = process.argv[2] === 'foer' ? 'foer' : 'efter'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const OPVARMNING = [['Cat-cow', 1, '10'], ['Goblet squat', 2, '8'], ['Glute bridge', 2, '12']]
const EKSTRA = [['Bænkpres', 3, '8', 'RPE 7', 60], ['Roning', 3, '10', null, null]]
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  const s = buildSeed(); s.tables.exercise_logs = []
  s.tables.exercises = [
    ...OPVARMNING.map(([name, sets, reps], i) => ({ id: `e4202000-0000-4000-8000-00000000000${i + 1}`, session_id: SESSION_ID,
      name: `Opvarmning: ${name}`, sets, reps, intensity: null, note: null, exercise_order: i + 1, recommended_weight: null })),
    ...s.tables.exercises.map(ex => ({ ...ex, exercise_order: 4 })),
    ...EKSTRA.map(([name, sets, reps, intensity, kg], i) => ({ id: `e4202000-0000-4000-8000-00000000001${i}`, session_id: SESSION_ID,
      name, sets, reps, intensity, note: null, exercise_order: 5 + i, recommended_weight: kg })),
  ]
  const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage()
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  try {
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Program', exact: true }).first().waitFor({ state: 'visible', timeout: 25000 })
    await page.getByRole('button', { name: 'Program', exact: true }).first().evaluate(el => el.click())
    await page.locator('[data-enkel-visning] h2').filter({ hasText: 'Ugens program' }).waitFor({ state: 'visible', timeout: 25000 })
    const pas = page.locator(`[data-enkel-visning] [data-enkel-pas="${SESSION_ID}"]`).first()
    await pas.waitFor({ state: 'visible', timeout: 15000 })
    await pas.evaluate(el => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -80))
    await page.waitForTimeout(400)
    await page.screenshot({ path: join(OUT_DIR, `4202-${mode}-enkel.png`), fullPage: false })
    await pas.screenshot({ path: join(OUT_DIR, `4202-${mode}-enkel-hele-passet.png`) })
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    if (mode === 'efter') {
      kraev(await pas.locator('[data-enkel-kort]').count() === 3, 'tre øvelseskort')
      const squat = pas.locator('[data-enkel-kort]').first()
      kraev((await squat.locator('[data-enkel-kg]').textContent()).replace(/\s/g, '') === '80kg', 'kg står som tal på squat-kortet')
      const kgStr = await squat.locator('[data-enkel-kg]').evaluate(el => parseFloat(getComputedStyle(el).fontSize))
      kraev(kgStr >= 30, `kg er det største tal (${kgStr} px)`)
      const opv = pas.locator('[data-enkel-opvarmning]')
      kraev(/Opvarmning · 3 øvelser/.test(await opv.locator('summary').textContent()), 'opvarmningen har én linje "Opvarmning · 3 øvelser"')
      kraev(!(await opv.evaluate(el => el.open)), 'opvarmningen er foldet sammen')
      kraev(await squat.locator('[data-enkel-rpe-forklaring]').count() === 0, 'RPE-forklaringen er skjult før tryk')
      await squat.locator('button[data-enkel-rpe]').click()
      kraev(await squat.locator('[data-enkel-rpe-forklaring]').isVisible(), 'RPE-forklaringen vises ved tryk')
      await squat.locator('[data-enkel-saet="1"]').click()
      await page.waitForTimeout(3600)
      kraev(await squat.locator('[data-enkel-saet="1"]').getAttribute('data-tilstand') === 'lavet', 'sæt 1 er krydset af efter ét tryk')
      kraev(await pas.locator('[data-enkel-pas-lavet]').isVisible(), '"Pas lavet" står stadig')
      await squat.evaluate(el => el.scrollIntoView({ block: 'start' }))
      await page.evaluate(() => window.scrollBy(0, -60))
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(OUT_DIR, '4202-efter-enkel-efter-tryk.png'), fullPage: false })
      await page.locator('[data-enkel-ret]').first().click()
      await page.locator('[data-enkel-ret-visning]').waitFor({ state: 'visible', timeout: 15000 })
      kraev(true, '"Ret kg og gentagelser" åbner den fulde visning')
    } else kraev(/Pause:/.test(await pas.textContent()), 'før: øvelserne står som løbende tekst med "Pause:"')
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log(`OK: enkel visning overskuelig 4202 (${mode})`)
