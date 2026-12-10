// 3684: atleten logger to databaseskabeloner i Entropi 2 Kost (én med to måltider, én med ét). Dagens sum og navne
// skal være rigtige i mock-databasen og i visningen efter genindlæsning. Kun syntetiske data.
//   E2E_VITE_PORT=5684 E2E_MOCK_PORT=8684 VITE_SUPABASE_URL=http://127.0.0.1:8684 node e2e/kost-skabelon-log-3684.spec.mjs [billedmappe]
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { u6Seed } from './u6-data.spec.mjs'

const TWO = { id: 'e3684000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, name: 'Syntetisk dagskost 3684',
  items: [{ meal: 'Syntetisk grød 3684', kcal: 410, protein: 21, carb: 61, fat: 9 },
    { meal: 'Syntetisk skyr 3684', kcal: 300, protein: 25, carb: 10, fat: 12 }], created_at: '2026-12-01T08:00:00Z' }
const ONE = { id: 'e3684000-0000-4000-8000-000000000002', athlete_id: ATHLETE_ID, name: 'Syntetisk snack 3684',
  items: [{ meal: 'Syntetisk riskage 3684', kcal: 150, protein: 5, carb: 20, fat: 6 }], created_at: '2026-12-01T08:00:00Z' }
const SUM = { kcal: 860, protein: 51 }

export function seed() {
  const data = u6Seed()
  data.tables.meal_templates = [structuredClone(TWO), structuredClone(ONE)]
  return data
}

async function login(page) {
  await page.addInitScript(({ id }) => {
    try {
      localStorage.setItem('entropi2:onboarding:v1', '1')
      localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    } catch { /* syntetisk */ }
  }, { id: ATHLETE_ID })
  await page.goto(APP_URL, { timeout: 180000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function noSideScroll(page, width) {
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth)
  if (scroll > width + 1) throw new Error(`Vandret scroll på ${width} px: ${scroll}px`)
}

async function openKost(page) {
  await page.locator('[data-entropi2-home]').waitFor({ state: 'visible', timeout: 30000 })
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const layer = page.locator(`[aria-controls="kost-detaljer-${ATHLETE_ID}"]`).first()
  await layer.waitFor({ state: 'visible', timeout: 30000 })
  if (await layer.getAttribute('aria-expanded') !== 'true') await layer.click()
  await page.locator('[data-focus="log-form-summary"]').first().waitFor({ state: 'visible', timeout: 30000 })
}

async function logTemplate(page, name) {
  const templates = page.locator('[data-focus="templates-summary"]').first()
  await templates.waitFor({ state: 'visible', timeout: 20000 })
  if (!await page.locator('[data-focus="templates"]').first().evaluate(el => el.open)) await templates.click()
  await page.getByRole('button', { name: 'Log skabelon: ' + name, exact: true }).click({ timeout: 10000 })
}

const todayRows = (mock, today) => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === today)

async function athlete(page, scheme, outDir, mock, today) {
  const before = todayRows(mock, today).length
  await login(page)
  await openKost(page)
  await logTemplate(page, TWO.name)
  await page.waitForFunction(() => document.body.innerText.includes('Syntetisk dagskost 3684'), null, { timeout: 20000 })
  await logTemplate(page, ONE.name)
  await page.waitForFunction(() => document.body.innerText.includes('Syntetisk riskage 3684') || document.body.innerText.includes('Syntetisk snack 3684'), null, { timeout: 20000 })
  await page.waitForTimeout(1500)

  const rows = todayRows(mock, today).slice(before)
  const sum = key => rows.reduce((total, r) => total + Number(r[key]), 0)
  if (rows.length !== 2) throw new Error('Forventede 2 nye rækker, fik ' + rows.length + ': ' + JSON.stringify(rows.map(r => r.meal)))
  if (sum('kcal') !== SUM.kcal || sum('protein') !== SUM.protein) throw new Error('Forkert sum i databasen: ' + sum('kcal') + ' kcal, ' + sum('protein') + ' g protein')
  const names = rows.map(r => r.meal).sort()
  if (!names.includes(TWO.name)) throw new Error('Skabelonen med to måltider mangler under sit navn: ' + names.join(' | '))
  if (!names.some(n => n === ONE.name || n === ONE.items[0].meal)) throw new Error('Skabelonen med ét måltid mangler: ' + names.join(' | '))

  // Genindlæsning: dagbogen læses fra mock-databasen, ikke fra visningens hukommelse.
  await page.reload()
  await openKost(page)
  await page.waitForTimeout(2000)
  const text = await page.evaluate(() => document.body.innerText)
  for (const n of names) if (!text.includes(n)) throw new Error('Navnet "' + n + '" ses ikke efter genindlæsning')
  if (!new RegExp(`${SUM.kcal}\\s*kcal`).test(text)) throw new Error('Dagens energi ' + SUM.kcal + ' kcal ses ikke efter genindlæsning')
  if (!new RegExp(`Protein: ${SUM.protein} g`).test(text)) throw new Error('Dagens protein ' + SUM.protein + ' g ses ikke efter genindlæsning')
  if (todayRows(mock, today).length !== before + 2) throw new Error('Genindlæsning loggede dublet')
  await noSideScroll(page, 390)
  await page.screenshot({ path: join(outDir, `kost-skabelon-log-3684-390-${scheme === 'light' ? 'lys' : 'moerk'}.png`) })
  if (JSON.stringify(mock.table('meal_templates')) !== JSON.stringify([TWO, ONE])) throw new Error('meal_templates blev ændret')
  return { scheme, raekker: names, kcal: sum('kcal'), protein: sum('protein') }
}

async function main() {
  const outDir = process.argv[2] || OUT_DIR
  mkdirSync(outDir, { recursive: true })
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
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
        results.push(await athlete(page, scheme, outDir, mock, today))
        if (errors.length) throw new Error(`browserfejl: ${errors.join('; ')}`)
      } finally { await ctx.close(); await mock.close?.() }
    }
    for (const r of results) console.log('GRØN: ' + JSON.stringify(r))
  } finally {
    await browser.close(); await vite.stop()
  }
  console.log(`3684 e2e: ${results.length} af 2 grønne`)
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) main().catch(err => { console.error(err); process.exitCode = 1 })
