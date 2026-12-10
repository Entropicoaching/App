// 3766: atleten logger tre varer, retter hver til 100 g og genindlæser; dagens sum er 300 g og makroerne
// passer med de viste gram (3734). 390 px, lys og mørk. Kun syntetiske data.
// Kør: E2E_VITE_PORT=5766 E2E_MOCK_PORT=8766 VITE_SUPABASE_URL=http://127.0.0.1:8766 node e2e/kost-gram-sum-3766.spec.mjs [billedmappe]
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
// Navn, tal pr. 100 g (lokaleFoedevarer.js) og en første mængde, der giver et brudt gram.
const VARER = [
  { navn: 'Skyr naturel', kcal100: 63, protein100: 11, foerst: '60,6' },
  { navn: 'Kvark naturel', kcal100: 67, protein100: 12, foerst: '33,3' },
  { navn: 'Kyllingebryst', kcal100: 110, protein100: 23, foerst: '45,5' },
]
const gramAf = meal => Number(/·\s*([\d,.]+)\s*g\s*$/.exec(String(meal))?.[1].replace(',', '.'))
const venter = async (page, fn, tekst) => {
  for (let i = 0; i < 60; i++) { if (await fn()) return; await page.waitForTimeout(200) }
  throw new Error('timeout: ' + tekst)
}

async function koer(browser, scheme, outDir) {
  const now = new Date()
  const s = buildSeed({ now })
  kostPakkeTilAtlet(s.tables)
  s.tables.meal_logs = s.tables.meal_logs ?? []
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
  await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  try {
    await page.goto(APP_URL, { timeout: 180000 })
    await page.evaluate(() => { try { localStorage.clear() } catch {} })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    let kost = page.getByRole('region', { name: 'Kost i dag' })
    await kost.waitFor({ state: 'visible', timeout: 20000 })

    const fund = []
    const mine = () => mock.table('meal_logs').filter(r => VARER.some(v => String(r.meal).startsWith(v.navn)))
    for (const v of VARER) {
      await kost.getByLabel('Nyt måltid').fill(v.navn)
      await kost.getByRole('button', { name: `Vælg ${v.navn}`, exact: true }).first().click({ timeout: 15000 })
      const enhed = kost.getByLabel(`Enhed ${v.navn}`)
      if (await enhed.count()) await enhed.selectOption({ label: 'g' })
      await kost.getByLabel(`Mængde ${v.navn}`).fill(v.foerst)
      await kost.getByRole('button', { name: `Log ${v.navn}`, exact: true }).click()
      await venter(page, () => mine().some(r => r.meal.startsWith(v.navn)), 'logget ' + v.navn)
    }
    if (mine().length !== 3) throw new Error('ventede 3 rækker: ' + JSON.stringify(mine()))
    // Første logning: viste gram og makroer er det samme tal (3734 F4).
    for (const v of VARER) {
      const r = mine().find(x => x.meal.startsWith(v.navn)), g = gramAf(r.meal)
      if (r.kcal !== Math.round(v.kcal100 * g / 100)) fund.push(`første logning ${r.meal}: ${r.kcal} kcal passer ikke til ${g} g (nutrition/controller.mjs:501-502)`)
    }

    // Ret hver til 100 g.
    for (const v of VARER) {
      const r = mine().find(x => x.meal.startsWith(v.navn))
      await kost.getByRole('button', { name: `Ret mængde: ${r.meal}`, exact: true }).click({ timeout: 15000 })
      await kost.getByLabel(`Ny mængde ${v.navn}`).fill('100')
      await kost.getByRole('button', { name: `Gem ${v.navn}`, exact: true }).click()
      await venter(page, () => mine().find(x => x.id === r.id)?.meal === `${v.navn} · 100 g`, 'rettet ' + v.navn)
    }
    if (mine().length !== 3) throw new Error('rettelsen lavede nye rækker: ' + JSON.stringify(mine()))

    await page.reload()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    kost = page.getByRole('region', { name: 'Kost i dag' })
    await kost.waitFor({ state: 'visible', timeout: 20000 })
    for (const v of VARER) await kost.getByRole('button', { name: `Ret mængde: ${v.navn} · 100 g`, exact: true }).waitFor({ state: 'visible', timeout: 20000 })

    const rows = mine(), gram = rows.reduce((a, r) => a + gramAf(r.meal), 0)
    const kcal = rows.reduce((a, r) => a + r.kcal, 0), protein = rows.reduce((a, r) => a + r.protein, 0)
    const forventKcal = VARER.reduce((a, v) => a + v.kcal100, 0), forventProtein = VARER.reduce((a, v) => a + v.protein100, 0)
    if (gram !== 300) throw new Error(`summen er ${gram} g, ventede 300 g`)
    if (kcal !== forventKcal || protein !== forventProtein) throw new Error(`makroer ${kcal} kcal og ${protein} g protein, ventede ${forventKcal} og ${forventProtein}`)
    const status = (await kost.locator('[data-kost-i-dag-tal]').innerText()).replace(/\s+/g, ' ')
    const vist = /I dag ([\d.,]+)(?: af [\d.,]+)? kcal · ([\d.,]+)/.exec(status)
    if (!vist || Number(vist[1].replace('.', '').replace(',', '.')) !== forventKcal || Number(vist[2].replace(',', '.')) !== forventProtein)
      throw new Error('statuslinjen passer ikke: ' + status)
    if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
    const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
    if (bredde > MOBILE.width) throw new Error(`siden er ${bredde} px bred ved 390 px`)
    await kost.screenshot({ path: join(outDir, `kost-gram-sum-3766-390-${scheme === 'light' ? 'lys' : 'moerk'}.png`) })
    return { scheme, gram, kcal, protein, status, fund }
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const outDir = process.argv[2] || OUT_DIR
  mkdirSync(outDir, { recursive: true })
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  try {
    for (const scheme of ['light', 'dark']) {
      const r = await koer(browser, scheme, outDir)
      console.log((r.fund.length ? 'RØD MED FUND: ' : 'GRØN: ') + JSON.stringify(r))
      if (r.fund.length) process.exitCode = 1
    }
  } finally { await browser.close(); await vite.stop() }
}

main().catch(err => { console.error(err); process.exitCode = 1 })
