// 3526: en delt egen fødevare (ejet af en anden) beholder ejerens enhed (stk) hos atleten, og en skabelon med to måltider logges med afrundet sum.
// Kun syntetiske data, 390 px lys og mørk, højst 3 billeder.
//   E2E_VITE_PORT=5526 E2E_MOCK_PORT=8526 VITE_SUPABASE_URL=http://127.0.0.1:8526 node e2e/kost-egne-delt-enhed-3526.spec.mjs [billedmappe]
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { u6Seed } from './u6-data.spec.mjs'

const ANDEN = 'e3526000-0000-4000-8000-0000000000aa'
// Navnet findes i kataloget med stk = 150 g; ejerens enhed er 100 g, så 2 stk skal blive 200 g og 200 kcal.
const FOOD = { id: 'e3526000-0000-4000-8000-000000000001', athlete_id: ANDEN, name: 'Banan', kcal100: 100, protein100: 2, carb100: 20, fat100: 1,
  unit_label: 'stk', unit_grams: 100, is_shared: true, created_at: '2026-12-01T08:00:00Z' }
const TEMPLATE = { id: 'e3526000-0000-4000-8000-000000000002', athlete_id: ATHLETE_ID, name: 'Syntetisk dag 3526',
  items: [{ meal: 'Syntetisk del a 3526', kcal: 300, protein: 0.1, carb: 30, fat: 5 }, { meal: 'Syntetisk del b 3526', kcal: 200, protein: 0.2, carb: 20, fat: 3 }],
  created_at: '2026-12-01T08:00:00Z' }
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const mine = mock => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID)

export function seed() {
  const data = u6Seed()
  data.tables.meal_logs = (data.tables.meal_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
  data.tables.custom_foods = [structuredClone(FOOD)]
  data.tables.meal_templates = [structuredClone(TEMPLATE)]
  return data
}

async function login(page) {
  await page.addInitScript(({ id }) => {
    try {
      localStorage.setItem('entropi2:onboarding:v1', '1')
      localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    } catch { /* syntetisk */ }
  }, { id: ATHLETE_ID })
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 300000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function waitRows(page, mock, n) {
  for (let i = 0; i < 40 && mine(mock).length < n; i++) await page.waitForTimeout(500)
}

async function athlete(page, scheme, outDir, mock) {
  const tag = scheme === 'light' ? 'lys' : 'moerk'
  await login(page)
  await page.locator('[data-entropi2-home]').waitFor({ state: 'visible', timeout: 30000 })
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const layer = page.locator(`[aria-controls="kost-detaljer-${ATHLETE_ID}"]`).first()
  await layer.waitFor({ state: 'visible', timeout: 30000 })
  if (await layer.getAttribute('aria-expanded') !== 'true') await layer.click()
  const form = page.locator('[data-focus="log-form-summary"]').first()
  await form.waitFor({ state: 'visible', timeout: 30000 })
  await form.click()
  const search = page.locator('[data-focus="food-search"]').first()
  await search.waitFor({ state: 'visible', timeout: 20000 })
  await search.fill('banan')
  const choice = page.locator('[data-focus="food-choice"]').first()
  const options = await choice.locator('option').allTextContents()
  krav(options.length > 0 && /^Banan/.test(options[0]) && /Delt/.test(options[0]), 'Den delte fødevare står ikke først og mærket Delt: ' + JSON.stringify(options.slice(0, 3)))
  await choice.selectOption({ index: 0 })
  const unit = page.locator('[data-focus="unit-choice"]').first()
  const units = await unit.locator('option').allTextContents()
  krav(units.includes('stk'), 'Ejerens enhed stk mangler hos atleten: ' + JSON.stringify(units))
  await unit.selectOption({ label: 'stk' })
  await page.locator('[data-focus="field-Mængde"]').first().fill('2')
  await page.locator('[data-focus="log-portion"]').first().click()
  await waitRows(page, mock, 1)
  const first = mine(mock)
  krav(first.length === 1, 'Forventede én meal_logs-række efter portionen: ' + first.length)
  krav(Number(first[0].kcal) === 200, 'Delt fødevare, 2 stk: forventede 200 kcal (2 x 100 g), fik ' + first[0].kcal)
  krav(Math.round(Number(first[0].protein) * 10) / 10 === 4, 'Protein skal være 4 g, fik ' + first[0].protein)
  await page.screenshot({ path: join(outDir, `kost-delt-enhed-3526-${tag}-1.png`) })

  const templates = page.locator('[data-focus="templates-summary"]').first()
  await templates.waitFor({ state: 'visible', timeout: 20000 })
  await templates.click()
  const log = page.locator('[data-focus^="template-log-"]', { hasText: 'Syntetisk dag 3526' }).first()
  await log.waitFor({ state: 'visible', timeout: 10000 })
  await log.click()
  await waitRows(page, mock, 2)
  const all = mine(mock)
  krav(all.length === 2, 'Forventede to meal_logs-rækker, fik ' + all.length)
  const sum = all.find(r => Number(r.kcal) === 500)
  krav(sum, 'Skabelonen skal logges som én række med 500 kcal: ' + JSON.stringify(all.map(r => r.kcal)))
  krav(String(sum.protein) === '0.3', 'Skabelonsummen skal være afrundet til 0.3, fik ' + sum.protein)
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth)
  krav(scroll <= 391, 'Vandret scroll på 390 px: ' + scroll)
  await page.screenshot({ path: join(outDir, `kost-delt-enhed-3526-${tag}-2.png`) })
  return { scheme, enheder: units, portion: { kcal: first[0].kcal, protein: first[0].protein }, skabelon: { kcal: sum.kcal, protein: sum.protein } }
}

async function main() {
  const outDir = process.argv[2] || OUT_DIR
  mkdirSync(outDir, { recursive: true })
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  const results = []
  try {
    for (const scheme of ['light', 'dark']) {
      const mock = createMockSupabase(seed())
      await mock.listen(MOCK_PORT)
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme })
      const page = await ctx.newPage(); page.setDefaultTimeout(60000)
      const errors = []
      page.on('pageerror', err => errors.push(err.message))
      try {
        results.push(await athlete(page, scheme, outDir, mock))
        if (errors.length) throw new Error(`browserfejl: ${errors.join('; ')}`)
      } finally { await ctx.close(); await mock.close?.() }
    }
    for (const r of results) console.log('GRØN: ' + JSON.stringify(r))
  } finally {
    await browser.close(); await vite.stop()
  }
  console.log(`3526 e2e: ${results.length} af 2 grønne`)
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) main().catch(err => { console.error(err); process.exitCode = 1 })
