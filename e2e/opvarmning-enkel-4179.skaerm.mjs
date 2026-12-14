// ORDRE 4179: atletens Program i enkel visning med tre opvarmningsøvelser før squat (390 px, mock, syntetiske data).
// Efter: opvarmningen står som én blok "Opvarmning" øverst i passet uden "Opvarmning:" foran navnene.
// Kør: E2E_VITE_PORT=5179 E2E_MOCK_PORT=8179 VITE_SUPABASE_URL=http://127.0.0.1:8179 node e2e/opvarmning-enkel-4179.skaerm.mjs [foer|efter]
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, SESSION_ID, buildSeed } from './fixtures.mjs'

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
    ...OPVARMNING.map(([name, sets, reps], i) => ({ id: `e4179000-0000-4000-8000-00000000000${i + 1}`, session_id: SESSION_ID,
      name: `Opvarmning: ${name}`, sets, reps, intensity: null, note: null, exercise_order: i + 1, recommended_weight: null })),
    ...s.tables.exercises.map(ex => ({ ...ex, exercise_order: 4 })),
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
    await page.screenshot({ path: join(OUT_DIR, `4179-${mode}-enkel.png`), fullPage: false })
    const tekst = await pas.textContent()
    console.log('Navne med præfiks i enkel visning:', (tekst.match(/Opvarmning:/g) || []).length)
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    if (mode === 'efter') {
      kraev(!/Opvarmning:/.test(tekst), 'ingen "Opvarmning:" foran navnene')
      const blok = pas.locator('[data-enkel-opvarmning]')
      kraev(await blok.count() === 1 && await blok.isVisible(), 'én opvarmningsblok vises')
      kraev(await blok.locator('li').count() === 3, 'tre opvarmningsøvelser i blokken')
      const liste = pas.locator('[data-enkel-pas-liste]')
      kraev(!/Cat-cow|Goblet|Glute/.test(await liste.textContent()), 'opvarmningen står ikke blandt arbejdsøvelserne')
      const [blokY, listeY] = [await blok.boundingBox(), await liste.boundingBox()].map(b => b?.y ?? 0)
      kraev(blokY < listeY, 'blokken står før arbejdsøvelserne')
    } else kraev(/Opvarmning:/.test(tekst), 'før: navnene står med "Opvarmning:" blandt øvelserne')
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log(`OK: opvarmning i enkel visning 4179 (${mode})`)
