// ORDRE 3696 · Coachens besked sendes uden dublet og ses af atleten; atletens svar ses hos coachen.
// Coachen skriver fra Indbakken og trykker Send to gange hurtigt (dobbelttryk): én række i messages.
// Atleten ser beskeden én gang efter genindlæsning og svarer; coachen ser svaret efter genindlæsning.
// Syntetiske data, mock, Chromium, 390 px, lys og mørk (E2E_TEMA=lys), tre skærmbilleder.
// Kørsel: E2E_VITE_PORT=5696 E2E_MOCK_PORT=8696 VITE_SUPABASE_URL=http://127.0.0.1:8696 [E2E_TEMA=lys] node e2e/coach-beskeder-dobbelttryk-3696.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const LYS = process.env.E2E_TEMA === 'lys'
const TEMA = LYS ? 'lys' : 'moerk'
const FAST = new Date('2026-12-06T09:00:00Z')
const BESKED = 'Syntetisk coachbesked 3696: hold vægten torsdag.'
const SVAR = 'Syntetisk atletsvar 3696: det klarer jeg.'
const UD = process.env.E2E_3696_OUT || OUT_DIR

function seed() {
  const s = buildSeed({ now: FAST })
  s.tables.messages = [
    { id: 'cccccccc-3696-4696-8696-cccccccccc01', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: 'Syntetisk spørgsmål 3696',
      category: 'besked', read_by_coach: false, created_at: '2026-12-05T09:00:00Z' },
  ]
  return s
}
async function login(page, user) {
  await page.goto(APP_URL, { timeout: 120000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const raekker = (mock, sender, del) => mock.table('messages').filter(m => m.sender_role === sender && m.content.includes(del))
const synlige = (page, tekst) => page.getByText(tekst, { exact: false }).filter({ visible: true })
async function ingenVandret(page, navn) {
  const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(bred <= 0, `ingen vandret scroll hos ${navn}, fandt ${bred}px`)
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const viewport = { width: 390, height: 844 }
    const colorScheme = LYS ? 'light' : 'dark'
    // 1. Coachen skriver fra Indbakken og dobbelttrykker på Send.
    const cctx = await browser.newContext({ viewport, colorScheme })
    await cctx.addInitScript(tema => { try { localStorage.setItem('entropi:tema', tema) } catch { /* ignoreret */ } }, TEMA)
    const coach = await cctx.newPage(); coach.setDefaultTimeout(60000)
    coach.on('pageerror', err => fejl.push(`coach: ${err.message}`))
    await coach.clock.setFixedTime(FAST)
    await login(coach, COACH_USER)
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 30000 })
    const knap = coach.getByRole('button', { name: /COACH BRIEFING/i })
    if (await knap.count()) await knap.last().click(); else await coach.getByText(/COACH BRIEFING/i).first().click()
    await coach.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
    await coach.locator('[data-coach-action]').first().click()
    const felt = coach.locator('textarea[placeholder="Skriv en besked"]')
    await felt.fill(BESKED)
    await coach.getByRole('button', { name: 'Send', exact: true }).dblclick({ delay: 20 })
    await coach.waitForTimeout(2500)
    const coachRaekker = raekker(mock, 'coach', BESKED)
    assert.equal(coachRaekker.length, 1, `dobbelttryk giver én række, fandt ${coachRaekker.length}`)
    assert.equal(coachRaekker[0].athlete_id, ATHLETE_ID)
    await ingenVandret(coach, 'coachen')
    await coach.screenshot({ path: join(UD, `coach-besked-3696-${TEMA}.png`) })

    // 2. Atleten ser beskeden én gang efter genindlæsning og svarer.
    const actx = await browser.newContext({ viewport, colorScheme })
    await actx.addInitScript(({ id, tema }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem('entropi:tema', tema)
    }, { id: ATHLETE_ID, tema: TEMA })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(60000)
    atlet.on('pageerror', err => fejl.push(`atlet: ${err.message}`))
    await atlet.clock.setFixedTime(FAST)
    await login(atlet, ATHLETE_USER)
    await atlet.reload({ timeout: 120000 })
    await atlet.getByRole('button', { name: /^Beskeder/ }).first().click()
    await synlige(atlet, BESKED).first().waitFor({ timeout: 20000 })
    assert.equal(await synlige(atlet, BESKED).count(), 1, 'atleten ser coachens besked én gang efter genindlæsning')
    await atlet.locator('[placeholder="Skriv en besked"]').fill(SVAR)
    await atlet.getByRole('button', { name: 'Send', exact: true }).click()
    await synlige(atlet, SVAR).first().waitFor({ timeout: 15000 })
    await atlet.waitForTimeout(800)
    assert.equal(raekker(mock, 'athlete', SVAR).length, 1, 'atletens svar er én række')
    assert.equal(raekker(mock, 'coach', BESKED).length, 1, 'stadig én coachrække')
    await ingenVandret(atlet, 'atleten')
    await atlet.screenshot({ path: join(UD, `atlet-besked-3696-${TEMA}.png`) })

    // 3. Coachen ser svaret efter genindlæsning, på atletens Beskeder.
    await coach.reload({ timeout: 120000 })
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
    await coach.getByRole('button', { name: /Beskeder/ }).first().click()
    await synlige(coach, SVAR).first().waitFor({ timeout: 20000 })
    assert.equal(await synlige(coach, BESKED).count(), 1, 'coachen ser egen besked én gang')
    assert.equal(await synlige(coach, SVAR).count(), 1, 'coachen ser atletens svar én gang')
    await ingenVandret(coach, 'coachen efter svar')
    await coach.screenshot({ path: join(UD, `coach-svar-3696-${TEMA}.png`) })
    assert.deepEqual(fejl, [])
    console.log(`coach-beskeder-dobbelttryk-3696 (${TEMA}): PASS`)
  } finally { await browser.close(); await vite.stop(); await mock.close?.() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
