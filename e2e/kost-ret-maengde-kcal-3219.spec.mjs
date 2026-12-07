// 3219 (F3185 fund 7): en logget ret rettes til en ny mængde i Kost i dag (390 px), og kcal
// regnes fra fødevarens tal pr. 100 g, ikke fra rækkens afrundede tal. Kun syntetiske data.
// Kør: E2E_VITE_PORT=5319 E2E_MOCK_PORT=8919 VITE_SUPABASE_URL=http://127.0.0.1:8919 node e2e/kost-ret-maengde-kcal-3219.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const ROW_ID = '32190000-0000-4000-8000-000000000001'

async function main() {
  const now = new Date()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  const s = buildSeed({ now })
  kostPakkeTilAtlet(s.tables)
  s.tables.meal_logs = s.tables.meal_logs ?? []
  // 3 g skyr gemt som 2 kcal: skaleret fra rækken bliver 100 g til 67 kcal; fødevaren siger 63.
  s.tables.meal_logs.push({ id: ROW_ID, athlete_id: ATHLETE_ID, date: today, meal: 'Skyr naturel · 3 g',
    kcal: 2, protein: 0, carb: 0, fat: 0, created_at: `${today}T06:30:00Z` })
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
  await mock.listen(MOCK_PORT)
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  try {
    const page = await browser.newPage({ viewport: MOBILE })
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    await page.goto(APP_URL)
    await page.evaluate(() => { try { localStorage.clear() } catch {} })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    const kost = page.getByRole('region', { name: 'Kost i dag' })
    await kost.waitFor({ state: 'visible', timeout: 20000 })
    await kost.getByRole('button', { name: 'Ret mængde: Skyr naturel · 3 g' }).click({ timeout: 15000 })
    await kost.getByLabel('Ny mængde Skyr naturel').fill('100')
    const gem = kost.getByRole('button', { name: 'Gem Skyr naturel' })
    const tekst = (await gem.innerText()).trim()
    if (tekst !== 'Gem · 63 kcal') throw new Error(`Gem-knappen viser "${tekst}", ventede "Gem · 63 kcal"`)
    await gem.click()
    let row
    for (let i = 0; i < 50; i++) {
      row = mock.table('meal_logs').find(r => r.id === ROW_ID)
      if (row?.meal === 'Skyr naturel · 100 g') break
      await page.waitForTimeout(200)
    }
    if (row?.meal !== 'Skyr naturel · 100 g' || row.kcal !== 63 || row.protein !== 11 || row.carb !== 4 || row.fat !== 0)
      throw new Error('rækken er ikke rettet rigtigt: ' + JSON.stringify(row))
    if (mock.table('meal_logs').filter(r => /Skyr/.test(r.meal)).length !== 1) throw new Error('rettelsen lavede en ny række')
    if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
    const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
    if (bredde > MOBILE.width) throw new Error(`siden er ${bredde} px bred ved 390 px`)
    console.log(JSON.stringify({ ok: true, gem: tekst, raekke: { meal: row.meal, kcal: row.kcal, protein: row.protein } }))
  } finally { await browser.close(); await vite.stop(); await mock.close?.() }
}

main().catch(err => { console.error(err); process.exitCode = 1 })
