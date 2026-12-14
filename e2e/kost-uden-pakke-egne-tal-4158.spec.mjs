// 4158: atlet uden kostpakke ser en rolig forklaring under Mere (Kost-fanen forbliver skjult, Marc 23. nov.),
// og "Egne tal" i Kost i dag åbner felterne lige under søgefeltet, uden at siden hopper. 390 px. Kun syntetisk "Atlet W".
// Kør på egne porte: VITE_SUPABASE_URL=http://127.0.0.1:8998 E2E_VITE_PORT=5198 E2E_MOCK_PORT=8998 node e2e/kost-uden-pakke-egne-tal-4158.spec.mjs
// Skærmbilleder: E2E_SKAERM=<mappe> gemmer uden-pakke.png og egne-tal.png.
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, kostPakkeTilAtlet, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const FORKLARING = /Kost er et tilkøb, som din coach slår til/
const skaerm = navn => process.env.E2E_SKAERM ? { path: join(process.env.E2E_SKAERM, navn) } : null

function seed({ pakke }, now = new Date()) {
  const s = buildSeed({ now })
  for (const a of s.tables.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W' })
  if (pakke) kostPakkeTilAtlet(s.tables, { now })
  return s
}

async function logInd(page) {
  await page.goto(APP_URL)
  await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-entropi2-bundnav]').waitFor({ state: 'visible', timeout: 20000 })
}

async function medMock(browser, s, fn) {
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
  await mock.listen(MOCK_PORT)
  const fejl = []
  try {
    const page = await browser.newPage({ viewport: MOBILE })
    page.on('pageerror', e => fejl.push(e.message))
    await logInd(page)
    await fn(page, mock)
    if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
    await page.close()
  } finally { await mock.close?.() }
}

async function udenPakke(page) {
  const nav = page.locator('[data-entropi2-bundnav]')
  await page.waitForTimeout(1500)
  if (await nav.getByRole('button', { name: 'Kost', exact: true }).count()) throw new Error('Kost-fanen må ikke stå uden kostpakke')
  await nav.locator('summary', { hasText: 'Mere' }).click()
  const fold = nav.locator('[data-kost-ikke-slaaet-til]')
  await fold.waitFor({ state: 'visible', timeout: 5000 })
  if (await page.getByText(FORKLARING).isVisible()) throw new Error('Forklaringen må først stå efter tryk')
  await fold.locator('summary').click()
  const tekst = page.getByText(FORKLARING)
  await tekst.waitFor({ state: 'visible', timeout: 5000 })
  const boks = await tekst.boundingBox()
  if (!boks || boks.y < 0 || boks.y + boks.height > MOBILE.height || boks.x < 0 || boks.x + boks.width > MOBILE.width)
    throw new Error(`Forklaringen står ikke inden for skærmen: ${JSON.stringify(boks)}`)
  const billede = skaerm('uden-pakke.png'); if (billede) await page.screenshot(billede)
  await fold.getByRole('button', { name: 'Skriv til din coach' }).click()
  await page.waitForFunction(() => !document.querySelector('[data-entropi2-bundnav] details')?.open, null, { timeout: 5000 })
  const aktiv = await nav.locator('[aria-current="page"]').innerText()
  if (!/Beskeder/.test(aktiv)) throw new Error(`Skriv til din coach åbnede ikke Beskeder, aktiv fane: ${aktiv}`)
}

async function egneTal(page, mock) {
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 20000 })
  await kost.getByText(/^I dag /).first().waitFor({ timeout: 15000 })
  const felt = kost.getByRole('searchbox', { name: 'Nyt måltid' })
  await felt.scrollIntoViewIfNeeded()
  await felt.fill('zzzz syntetisk ret')
  const knap = kost.getByRole('button', { name: 'Ikke fundet: notér med egne tal' })
  await knap.waitFor({ state: 'visible', timeout: 5000 })
  const foer = await page.evaluate(() => window.scrollY)
  await knap.click()
  const gruppe = kost.getByRole('group', { name: 'Egne tal' })
  await gruppe.waitFor({ state: 'visible', timeout: 5000 })
  await page.waitForTimeout(400)
  const efter = await page.evaluate(() => window.scrollY)
  if (Math.abs(efter - foer) > 120) throw new Error(`Siden hoppede ${efter - foer} px ved Egne tal`)
  const lag = await page.locator('[data-kost-detaljer]').first().getAttribute('data-kost-detaljer')
  if (lag !== 'lukket') throw new Error('Egne tal må ikke åbne laget med den gamle kostlog')
  const navn = gruppe.getByRole('textbox', { name: 'Måltid' })
  if (await navn.inputValue() !== 'zzzz syntetisk ret') throw new Error('Måltid er ikke udfyldt med det søgte')
  const boks = await navn.boundingBox()
  if (!boks || boks.y < 0 || boks.y + boks.height > MOBILE.height) throw new Error(`Egne tal står ikke på skærmen: ${JSON.stringify(boks)}`)
  await gruppe.getByRole('textbox', { name: 'Energi (kcal)' }).fill('420')
  await gruppe.getByRole('textbox', { name: 'Protein (g)' }).fill('31')
  await gruppe.getByRole('textbox', { name: 'Kulhydrat (g)' }).fill('40')
  await gruppe.getByRole('button', { name: 'Log egne tal' }).click()
  await gruppe.getByText(/Mangler: Fedt \(g\)\./).waitFor({ state: 'visible', timeout: 5000 })
  await gruppe.getByRole('textbox', { name: 'Fedt (g)' }).fill('12,5')
  const billede = skaerm('egne-tal.png'); if (billede) await page.screenshot(billede)
  await gruppe.getByRole('button', { name: 'Log egne tal' }).click()
  await kost.getByText('zzzz syntetisk ret gemt.').waitFor({ timeout: 10000 })
  if (!mock.table('meal_logs').some(r => r.athlete_id === ATHLETE_ID && r.meal === 'zzzz syntetisk ret' && Number(r.kcal) === 420 && Number(r.fat) === 12.5))
    throw new Error('Måltidet med egne tal blev ikke gemt i meal_logs')
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  let fejl = null
  try {
    await medMock(browser, seed({ pakke: false }), udenPakke)
    console.log('uden kostpakke: Kost skjult, forklaring under Mere, Skriv til din coach åbner Beskeder')
    await medMock(browser, seed({ pakke: true }), egneTal)
    console.log('Egne tal: felterne står under søgefeltet, ingen hop, måltidet gemt')
  } catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
  if (fejl) throw fejl
}

if (import.meta.url === `file:///${process.argv[1].split(String.fromCharCode(92)).join("/")}`) main().catch(err => { console.error(err); process.exitCode = 1 })
