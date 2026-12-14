// ORDRE 4162: et pas med fem opvarmningsøvelser før squat (390 px, mock, syntetiske data).
// Tæller tryk og rul fra "Start dagens pas" til første arbejdssæt i Squat, og tager skærmbilleder.
// Kør: E2E_VITE_PORT=5162 E2E_MOCK_PORT=8162 VITE_SUPABASE_URL=http://127.0.0.1:8162 node e2e/opvarmning-blok-4162.skaerm.mjs [foer|efter]
import { join } from 'node:path'
import { ATHLETE_USER, SESSION_ID, buildSeed } from './fixtures.mjs'

const mode = process.argv[2] === 'foer' ? 'foer' : 'efter'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const OPVARMNING = [['Cat-cow', 1, '10'], ['Hoftebøjerstræk', 2, '30 s'], ['Goblet squat', 2, '8'], ['Glute bridge', 2, '12'], ['Pallof press', 1, '10']]
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
try {
  const s = buildSeed(); s.tables.exercise_logs = []
  s.tables.exercises = [
    ...OPVARMNING.map(([name, sets, reps], i) => ({ id: `e4162000-0000-4000-8000-00000000000${i + 1}`, session_id: SESSION_ID,
      name: `Opvarmning: ${name}`, sets, reps, intensity: null, note: null, exercise_order: i + 1, recommended_weight: null })),
    ...s.tables.exercises.map(ex => ({ ...ex, exercise_order: 6 })),
  ]
  const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  let tryk = 0, rul = 0
  // Et tryk tæller; et rul tæller, når knappen ligger under skærmens kant og skal rulles frem først.
  const tap = async locator => {
    await locator.waitFor({ state: 'visible', timeout: 15000 })
    const box = await locator.boundingBox()
    const viewport = page.viewportSize()
    if (box && (box.y + box.height > viewport.height || box.y < 0)) rul++
    await locator.tap(); tryk++
  }
  const heading = () => page.locator('[data-heading]').first().textContent()
  try {
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await tap(page.getByRole('button', { name: /Start dagens pas/ }))
    await page.locator('[data-heading]').first().waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(OUT_DIR, `4162-${mode}-pas-aabner.png`), fullPage: false })
    console.log('Passet åbner på:', await heading())
    for (let i = 0; i < 12 && !/Squat/.test(await heading()); i++) {
      // I dag: hver opvarmningsøvelse er en almindelig øvelse; hurtigste vej er "Spring øvelsen over" og "Ja".
      await tap(page.getByRole('button', { name: 'Spring øvelsen over' }))
      await tap(page.getByRole('button', { name: 'Ja, spring resten af øvelsen over' }))
      await page.waitForTimeout(400)
    }
    kraev(/Squat/.test(await heading()), `første arbejdssæt i Squat nået med ${tryk} tryk og ${rul} rul`)
    kraev(await page.getByText('Sæt 1 af 4', { exact: true }).isVisible(), 'Sæt 1 af 4 vises')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
    if (mode === 'efter') {
      const blok = page.locator('[data-opvarmning-blok]')
      kraev(await blok.isVisible(), 'opvarmningsblokken står øverst i passet')
      const titel = await blok.locator('summary').textContent()
      kraev(/^Opvarmning \(5 øvelser, ca\. 8 min\)/.test(titel), `blokkens titel: ${titel}`)
      await blok.locator('summary').tap()
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(OUT_DIR, '4162-efter-blok-aaben.png'), fullPage: false })
      kraev(await blok.locator('[data-opvarmning-oevelse]').count() === 5, 'fem opvarmningsøvelser i blokken')
      await blok.getByRole('button', { name: 'Kryds hele opvarmningen af' }).tap()
      await page.waitForTimeout(300)
      kraev(/klaret/.test(await page.locator('[data-opvarmning-blok] summary').textContent()), 'blokken står som klaret')
      kraev(/Squat/.test(await heading()), 'passet står stadig på Squat')
      await page.screenshot({ path: join(OUT_DIR, '4162-efter-blok-klaret.png'), fullPage: false })
      const logs = await page.evaluate(async url => (await fetch(`${url}/rest/v1/exercise_logs?select=*`).then(r => r.json()).catch(() => [])), `http://127.0.0.1:${MOCK_PORT}`)
      kraev(Array.isArray(logs) && logs.length === 0, `ingen opvarmningssæt skrevet til sæt-loggen (${Array.isArray(logs) ? logs.length : '?'})`)
    } else {
      await page.screenshot({ path: join(OUT_DIR, '4162-foer-squat-naaet.png'), fullPage: false })
    }
    console.log(`RESULTAT ${mode}: ${tryk} tryk og ${rul} rul fra Start dagens pas til første sæt i Squat`)
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: opvarmning 4162')
