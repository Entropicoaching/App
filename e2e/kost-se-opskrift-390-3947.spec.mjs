// 3947: "Se opskrift" ved 390 x 844 mod mocken, i Uge og indkøb (dagens plan) og i kommende plan.
// Ingredienser i planens gram, trin og minutter ses uden vandret rulning, lukkeknappen kan nås, og måltid uden opskrift har ingen knap.
// Kør: E2E_VITE_PORT=5947 E2E_MOCK_PORT=8947 VITE_SUPABASE_URL=http://127.0.0.1:8947 node e2e/kost-se-opskrift-390-3947.spec.mjs
// og uden tabel: E2E_HIDE_TABLES=kostplan_v1_seen samme kommando. Kun syntetisk "Atlet W".
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed, OPSKRIFT_A, OPSKRIFT_B, GRAM } from './kost-se-opskrift-3947.seed.mjs'
import { HUSSTAND_OPSKRIFTER } from '../src/entropi2/kostplan/husstand/opskrifter.mjs'

const MOBILE = { width: 390, height: 844 }
const SKAERM = join(ROOT, 'plan', '3947')
mkdirSync(SKAERM, { recursive: true })
const opskrift = id => HUSSTAND_OPSKRIFTER.find(o => o.id === id)
const g = tal => tal.toLocaleString('da-DK', { maximumFractionDigits: 1 })

const ingenScroll = async (page, hvor) => {
  const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
  assert.ok(bredde <= MOBILE.width + 1, `Vandret rulning ved 390 px ${hvor}: ${bredde}px`)
}

// Åbner måltidets opskrift, tjekker indholdet og at alt ligger inden for skærmens bredde, og lukker igen.
async function tjekMaaltid(page, navn, id, gram, hvor, skaerm) {
  const sektion = page.locator(`section[aria-label="${navn}"]:visible`).first()
  const detaljer = sektion.locator('details[data-opskrift]')
  assert.equal(await detaljer.count(), 1, `${hvor}: ${navn} skal have præcis én opskrift`)
  const knap = detaljer.locator('summary')
  assert.equal((await knap.innerText()).trim(), 'Se opskrift')
  await knap.scrollIntoViewIfNeeded()
  const hoejde = await knap.evaluate(n => n.getBoundingClientRect().height)
  assert.ok(hoejde >= 44, `${hvor}: knappen er kun ${hoejde} px høj`)
  await knap.click()
  assert.ok(await detaljer.evaluate(n => n.open), `${hvor}: opskriften åbnede ikke`)
  const o = opskrift(id)
  const tekst = await detaljer.innerText()
  assert.ok(tekst.includes(`${o.minutter} minutter`), `${hvor}: minutter mangler`)
  for (const [n, gr] of gram) assert.ok(tekst.includes(`${n} · ${g(gr)} g`), `${hvor}: ${n} ${gr} g mangler i: ${tekst}`)
  for (const trin of o.steps) assert.ok(tekst.includes(trin), `${hvor}: trin mangler: ${trin}`)
  // Intet i opskriften må stikke ud over skærmen, og siden må ikke rulle vandret.
  const ud = await detaljer.evaluate((root, bredde) => [...root.querySelectorAll('*')].filter(e => {
    const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > bredde + 1 || r.left < -1 || e.scrollWidth > e.clientWidth + 1)
  }).map(e => e.tagName + ':' + (e.textContent || '').slice(0, 30)), MOBILE.width)
  assert.deepEqual(ud, [], `${hvor}: elementer uden for 390 px`)
  await ingenScroll(page, hvor)
  if (skaerm) { await detaljer.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(SKAERM, skaerm) }) }
  // Lukkeknappen (samme summary) kan nås: synlig, 44 px og et tryk lukker.
  await knap.scrollIntoViewIfNeeded()
  const boks = await knap.boundingBox()
  assert.ok(boks && boks.x >= 0 && boks.x + boks.width <= MOBILE.width && boks.height >= 44, `${hvor}: lukkeknappen kan ikke nås`)
  await knap.click()
  assert.ok(!(await detaljer.evaluate(n => n.open)), `${hvor}: opskriften lukkede ikke`)
}

const udenKnap = async (page, hvor) => {
  const sektion = page.locator('section[aria-label="Mellemmåltid"]:visible').first()
  await sektion.waitFor({ timeout: 15000 })
  assert.equal(await sektion.locator('details[data-opskrift]').count(), 0, `${hvor}: Mellemmåltid uden opskrift må ikke have knap`)
  assert.equal(await sektion.getByText('Se opskrift').count(), 0, `${hvor}: Mellemmåltid må ikke vise Se opskrift`)
}

async function main() {
  const s = seed()
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
  await mock.listen(MOCK_PORT)
  const vite = await startVite()
  const browser = await launchBrowser()
  const fejl = []
  try {
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    const page = await ctx.newPage()
    page.on('pageerror', e => fejl.push(e.message))
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 20000 })
    await page.getByRole('button', { name: 'Uge og indkøb', exact: true }).click({ timeout: 15000 })

    // 1. Uge og indkøb, dagens plan. 3967 folder dagens plan som standard; 4001: åbn den først.
    const visPlan = page.locator('details[aria-label="Dagens plan"] > summary')
    await visPlan.waitFor({ timeout: 20000 })
    if (!(await page.locator('details[aria-label="Dagens plan"]').evaluate(n => n.open))) await visPlan.click()
    await page.locator('section[aria-label="Morgenmad"]:visible').first().waitFor({ timeout: 20000 })
    await tjekMaaltid(page, 'Morgenmad', OPSKRIFT_A, GRAM.morgen, 'Uge og indkøb Morgenmad', '1-uge-og-indkoeb.png')
    await tjekMaaltid(page, 'Frokost', OPSKRIFT_B, GRAM.frokost, 'Uge og indkøb Frokost', null)
    await udenKnap(page, 'Uge og indkøb')

    // 2. Kommende plan: vælg plandato for den kommende uge.
    const vaelg = page.locator('select[aria-label="Vælg plandato"]')
    await vaelg.waitFor({ timeout: 15000 })
    await vaelg.selectOption(s.kommendeStart)
    await page.getByText('Henter planen…').waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    await page.locator('section[aria-label="Morgenmad"]:visible').first().waitFor({ timeout: 20000 })
    await tjekMaaltid(page, 'Morgenmad', OPSKRIFT_A, GRAM.morgen, 'Kommende plan Morgenmad', '2-kommende-plan.png')
    await tjekMaaltid(page, 'Frokost', OPSKRIFT_B, GRAM.frokost, 'Kommende plan Frokost', null)
    await udenKnap(page, 'Kommende plan')
    await ctx.close()
    if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
    console.log('OK 3947: Se opskrift ved 390 px i Uge og indkøb og kommende plan')
  } finally { await browser.close(); await vite.stop(); await mock.close?.() }
}
main().then(() => process.exit(0), err => { console.error(err); process.exit(1) })
