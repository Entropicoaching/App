// Ordre 3178 (Marc 6. dec.: "effektivisere hvordan atleten bruger appen"): tæller tryk og rul ved 390 px fra Hjem
// for et planlagt måltid, et måltid uden plan (spist før) og et glas vand. Kun syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5378 E2E_MOCK_PORT=8978 VITE_SUPABASE_URL=http://127.0.0.1:8978 UD_MAPPE=<mappe> node e2e/kost-et-tryk-3178.spec.mjs
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const UD = process.env.UD_MAPPE || join(import.meta.dirname, '..', 'plan', '3178')
const MAERKE = process.env.MAERKE || 'maaling'
mkdirSync(UD, { recursive: true })
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

function seed() {
  const s = ugeSeed()
  s.tables.meal_logs = (s.tables.meal_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
  // Et måltid uden for planen i går, så "Spist igen" har noget at tilbyde.
  s.tables.meal_logs.push({ id: '78000000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, date: plus(s.today, -1), meal: 'Skyr med bær', kcal: 250, protein: 25, carb: 30, fat: 3, created_at: `${plus(s.today, -1)}T15:00:00Z` })
  return s
}

// Et mål tæller som synligt, når det ligger helt over bundmenuen uden at rulle.
async function synlig(page, loc) {
  const boks = await loc.boundingBox()
  const menu = await page.locator('[data-entropi2-bundnav]').first().boundingBox().catch(() => null)
  const bund = menu ? menu.y : MOBILE.height
  return !!boks && boks.y >= 0 && boks.y + boks.height <= bund
}

async function hjem(page) {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().waitFor({ timeout: 20000 })
}

// Går fra Hjem til målet: et tryk på Hjem, hvis der findes et, ellers Kost i bundmenuen og så målet.
async function vej(page, { hjemMaal, kostMaal }) {
  const trin = []
  const paaHjem = hjemMaal && page.locator(hjemMaal).first()
  if (paaHjem && await paaHjem.count() > 0) {
    if (!await synlig(page, paaHjem)) { trin.push('rul'); await paaHjem.scrollIntoViewIfNeeded() }
    trin.push('tryk: ' + (await paaHjem.getAttribute('aria-label') || await paaHjem.innerText()))
    return { trin, knap: paaHjem }
  }
  trin.push('tryk: Kost')
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click()
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  const knap = kost.locator(kostMaal).first()
  await knap.waitFor({ timeout: 15000 })
  if (!await synlig(page, knap)) { trin.push('rul'); await knap.scrollIntoViewIfNeeded() }
  trin.push('tryk: ' + (await knap.getAttribute('aria-label') || await knap.innerText()))
  return { trin, knap }
}

const handlinger = [
  { navn: 'Planlagt måltid', hjemMaal: '[data-hjem-et-tryk-plan]', kostMaal: '[aria-label$=": spist som planlagt"]',
    gemt: rows => rows.some(r => r.meal === 'Morgenmad' || r.meal === 'Frokost' || r.meal === 'Aftensmad') },
  { navn: 'Måltid uden plan (spist før)', hjemMaal: '[data-hjem-et-tryk-igen]', kostMaal: '[aria-label="Spist igen: Skyr med bær"]',
    gemt: rows => rows.some(r => r.meal === 'Skyr med bær') },
  { navn: 'Et glas vand', hjemMaal: '[data-hjem-et-tryk-vand]', kostMaal: '[aria-label="Drukket 250 ml vand"]' },
]

const vite = await startVite(), browser = await launchBrowser(), errors = [], resultat = []
let fejl = null
try {
  for (const handling of handlinger) {
    const s = seed(), mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), page = await ctx.newPage()
    page.on('pageerror', err => errors.push(`${handling.navn}: ${err.message}`))
    try {
      await hjem(page)
      await page.waitForTimeout(1500)
      const { trin, knap } = await vej(page, handling)
      if (resultat.length === 0) await page.screenshot({ path: join(UD, `3178-${MAERKE}-0-start.png`) })
      await knap.click()
      if (handling.gemt) {
        const t0 = Date.now()
        while (!handling.gemt(mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === s.today)) && Date.now() - t0 < 15000) await page.waitForTimeout(250)
        krav(handling.gemt(mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === s.today)), `${handling.navn}: intet gemt i meal_logs`)
      } else {
        await page.getByText(/250( af [\d.]+)? ml/).first().waitFor({ timeout: 15000 })
      }
      if (handling.navn === 'Planlagt måltid') {
        // Kost i dag gemmer det som sin egen knap: én række, og knappen "spist som planlagt" er væk for det måltid.
        const kost = page.getByRole('region', { name: 'Kost i dag' })
        await kost.waitFor({ timeout: 15000 })
        const navn = trin.at(-1).includes('Frokost') || trin.at(-1).includes(': Frokost') ? 'Frokost' : null
        await page.waitForTimeout(2500)
        const raekker = mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === s.today && r.meal === navn)
        krav(navn && raekker.length === 1, `${handling.navn}: forventede én række ${navn}, fandt ${raekker.length}`)
        krav(await kost.getByRole('button', { name: `${navn}: spist som planlagt` }).count() === 0, `${handling.navn}: ${navn} kan stadig spises som planlagt`)
        await kost.getByText(new RegExp(`${navn} gemt|Spist: ${navn}`)).first().waitFor({ timeout: 10000 })
      }
      krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${handling.navn}: vandret scroll på 390 px`)
      await page.waitForTimeout(600)
      await page.screenshot({ path: join(UD, `3178-${MAERKE}-${resultat.length + 1}.png`) })
      const tryk = trin.filter(x => x.startsWith('tryk')).length, rul = trin.filter(x => x === 'rul').length
      resultat.push({ handling: handling.navn, tryk, rul, trin })
      console.log(JSON.stringify(resultat.at(-1)))
    } finally { await ctx.close(); await mock.close?.() }
  }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  writeFileSync(join(UD, `3178-${MAERKE}.json`), JSON.stringify(resultat, null, 2))
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
