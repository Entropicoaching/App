// 3361: Entropi 2 Kost viser atletens egne fødevarer (custom_foods) og gemte skabeloner (meal_templates)
// fra databasen. Kun syntetiske data. Kun læsning: spec'en tjekker, at de to tabeller ikke ændres.
//   E2E_VITE_PORT=5361 E2E_MOCK_PORT=8361 VITE_SUPABASE_URL=http://127.0.0.1:8361 node e2e/kost-egne-3361.spec.mjs [billedmappe]
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { u6Seed } from './u6-data.spec.mjs'

const FOOD = { id: 'e3361000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, name: 'Syntetisk proteinbar 3361',
  kcal100: 400, protein100: 30, carb100: 40, fat100: 12, unit_label: 'bar', unit_grams: 50, is_shared: false, created_at: '2026-12-01T08:00:00Z' }
const TEMPLATE = { id: 'e3361000-0000-4000-8000-000000000002', athlete_id: ATHLETE_ID, name: 'Syntetisk morgen 3361',
  items: [{ meal: 'Syntetisk grød 3361', kcal: 410, protein: 21, carb: 61, fat: 9 }], created_at: '2026-12-01T08:00:00Z' }

export function seed() {
  const data = u6Seed()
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
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function noSideScroll(page, width) {
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth)
  if (scroll > width + 1) throw new Error(`Vandret scroll på ${width} px: ${scroll}px`)
}

async function athlete(page, scheme, outDir, mock) {
  await login(page)
  await page.locator('[data-entropi2-home]').waitFor({ state: 'visible', timeout: 30000 })
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  // Kostloggen ligger i laget bag knappen Vis detaljer under Kost i dag.
  const layer = page.locator(`[aria-controls="kost-detaljer-${ATHLETE_ID}"]`).first()
  await layer.waitFor({ state: 'visible', timeout: 30000 })
  if (await layer.getAttribute('aria-expanded') !== 'true') await layer.click()
  const form = page.locator('[data-focus="log-form-summary"]').first()
  await form.waitFor({ state: 'visible', timeout: 30000 })
  await form.click()
  const search = page.locator('[data-focus="food-search"]').first()
  await search.waitFor({ state: 'visible', timeout: 20000 })
  await search.fill('proteinbar 3361')
  const choice = page.locator('[data-focus="food-choice"]').first()
  const options = await choice.locator('option').allTextContents()
  if (options[0] !== 'Syntetisk proteinbar 3361 · Egen') throw new Error('Egen fødevare vises ikke først med Egen: ' + JSON.stringify(options))
  await search.fill('')
  const all = await choice.locator('option').allTextContents()
  if (all[0] !== 'Syntetisk proteinbar 3361 · Egen') throw new Error('Egen fødevare står ikke før de generelle: ' + all.slice(0, 3).join(' | '))
  const units = await page.locator('select').evaluateAll(els => els.flatMap(el => [...el.options].map(o => o.textContent)))
  const result = { scheme, foerste: all[0], fodevarer: all.length, enhed: units.includes('bar') }

  const templates = page.locator('[data-focus="templates-summary"]').first()
  await templates.waitFor({ state: 'visible', timeout: 20000 })
  await templates.click()
  const log = page.locator('[data-focus^="template-log-"]', { hasText: 'Syntetisk morgen 3361' }).first()
  await log.waitFor({ state: 'visible', timeout: 10000 })
  result.skabelon = (await log.textContent()).trim()
  await noSideScroll(page, 390)
  // Billedet viser søgningen med den egne fødevare valgt og skabelonen i samme kort.
  await search.fill('proteinbar 3361')
  await choice.selectOption({ label: 'Syntetisk proteinbar 3361 · Egen' })
  const card = page.locator('[data-kost-del="hurtig"]').first()
  // Faste top- og bundlinjer skjules kun under optagelsen, så de ikke dækker kortet.
  await page.evaluate(() => { for (const el of document.querySelectorAll('body *')) {
    const { position } = getComputedStyle(el)
    if ((position === 'fixed' || position === 'sticky') && !el.closest('[data-kost-del="hurtig"]')) { el.dataset.skjult3361 = el.style.visibility; el.style.visibility = 'hidden' }
  } })
  await card.screenshot({ path: join(outDir, `kost-egne-3361-390-${scheme === 'light' ? 'lys' : 'moerk'}.png`) })
  await page.evaluate(() => { for (const el of document.querySelectorAll('[data-skjult3361]')) { el.style.visibility = el.dataset.skjult3361; delete el.dataset.skjult3361 } })
  if (JSON.stringify(mock.table('custom_foods')) !== JSON.stringify([FOOD])) throw new Error('custom_foods blev ændret')
  if (JSON.stringify(mock.table('meal_templates')) !== JSON.stringify([TEMPLATE])) throw new Error('meal_templates blev ændret')
  return result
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
      const page = await ctx.newPage()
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
  console.log(`3361 e2e: ${results.length} af 2 grønne`)
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) main().catch(err => { console.error(err); process.exitCode = 1 })
