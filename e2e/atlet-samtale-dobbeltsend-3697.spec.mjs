// ORDRE 3697 · atletens besked sendes ikke to gange: tryk igen lige efter gemt og under langsomt svar giver én række,
// og coachen ser præcis én ulæst. Syntetisk coach og atlet, mock (ingen RLS), Chromium, 390 px, lys og mørk.
// Kørsel: E2E_VITE_PORT=5697 E2E_MOCK_PORT=8697 VITE_SUPABASE_URL=http://127.0.0.1:8697 node e2e/atlet-samtale-dobbeltsend-3697.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const FAST = new Date('2026-12-06T09:00:00Z')
const COACH_TEKST = 'Syntetisk besked fra coachen'
const SVAR = 'Syntetisk svar fra atleten'
const TEMAER = process.env.E2E_TEMA ? [process.env.E2E_TEMA] : ['lys', 'moerk']
const UD = process.env.E2E_3697_OUT || OUT_DIR

function seed() {
  const s = buildSeed({ now: FAST })
  s.tables.messages = [
    { id: 'cccccccc-3697-4697-8697-cccccccccc01', athlete_id: ATHLETE_ID, sender_role: 'coach', content: COACH_TEKST,
      category: 'besked', read_by_coach: true, created_at: '2026-12-05T09:00:00Z' },
  ]
  s.tables.video_analyses = []
  return s
}

async function login(page, user) {
  await page.goto(APP_URL, { timeout: 120000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

const lyt = (page, fejl, navn) => {
  page.on('pageerror', err => fejl.push(`${navn}: ${err.message}`))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) fejl.push(`${navn}: ${m.text()}`) })
}
const ctxOpts = (tema) => ({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
const init = ({ id, valgt }) => {
  try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
  localStorage.setItem('entropi:tema', valgt === 'lys' ? 'lys' : 'moerk')
  localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
}
const atletRaekker = mock => mock.table('messages').filter(m => m.sender_role === 'athlete' && m.content === SVAR)

// 'langsom': POST til messages holdes 2,5 s hos serveren; atleten trykker Send og Enter igen imens.
// 'gemt': normalt svar; atleten trykker Send igen lige efter, at rækken står hos serveren.
async function koerTema(browser, mock, tema, fejl, skaermbillede, tilstand) {
  const ctx = await browser.newContext(ctxOpts(tema))
  await ctx.addInitScript(init, { id: ATHLETE_ID, valgt: tema })
  let poster = 0
  await ctx.route('**/rest/v1/messages*', async route => {
    if (route.request().method() === 'POST') {
      poster++
      if (tilstand === 'langsom') await new Promise(r => setTimeout(r, 2500))
    }
    return route.continue()
  })
  const atlet = await ctx.newPage()
  lyt(atlet, fejl, `atlet-${tema}`)
  await atlet.clock.setFixedTime(FAST)
  await login(atlet, ATHLETE_USER)
  const hjem = atlet.locator('[data-ny-besked]')
  await hjem.waitFor({ state: 'visible', timeout: 40000 })
  await hjem.click()
  const felt = atlet.locator('textarea[aria-label="Din besked"]')
  await felt.fill(SVAR)
  const send = atlet.getByRole('button', { name: 'Send', exact: true })
  // Dobbelttryk i samme øjeblik (andet tryk rammer, før appen har låst) og Enter bagefter.
  await send.dblclick()
  if (tilstand === 'langsom') {
    // Under svaret: Send trykkes igen med tvang; Send er låst.
    assert.equal(await send.isDisabled(), true, `${tema}: Send er låst under svaret`)
    await send.dispatchEvent('click')
    await felt.press('Enter')
    await atlet.waitForTimeout(500)
    assert.equal(atletRaekker(mock).length, 0, `${tema}: serveren har ikke gemt endnu under langsomt svar`)
  }
  for (let i = 0; i < 60 && atletRaekker(mock).length === 0; i++) await atlet.waitForTimeout(250)
  assert.equal(atletRaekker(mock).length, 1, `${tema} ${tilstand}: rækken er gemt`)
  // Lige efter gemt: tryk igen på en Send uden kladde (ingen stille fejl).
  await atlet.getByText(SVAR, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 })
  for (let i = 0; i < 40 && (await felt.inputValue()) !== ''; i++) await atlet.waitForTimeout(250)
  assert.equal(await felt.inputValue(), '', `${tema}: kladden er tom efter gemt`)
  await send.dispatchEvent('click')
  await felt.press('Enter')
  await atlet.waitForTimeout(2000)
  assert.equal(poster, 1, `${tema} ${tilstand}: kun én POST til messages, fik ${poster}`)
  assert.equal(atletRaekker(mock).length, 1, `${tema} ${tilstand}: præcis én række i messages`)
  assert.equal(await atlet.getByText(SVAR, { exact: true }).filter({ visible: true }).count(), 1, `${tema}: atleten ser én besked`)
  if (skaermbillede) await atlet.screenshot({ path: join(UD, `atlet-samtale-3697-sendt-${tema}.png`), fullPage: false })
  const bred = await atlet.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(bred <= 0, `${tema}: ingen vandret scroll hos atleten, fandt ${bred}px`)

  // Coachen: præcis én ulæst hos serveren, og tråden viser én besked.
  const ulaest = mock.table('messages').filter(m => m.sender_role === 'athlete' && !m.read_by_coach).length
  assert.equal(ulaest, 1, `${tema} ${tilstand}: coachens ulæst-tal er 1, fik ${ulaest}`)
  const cctx = await browser.newContext(ctxOpts(tema))
  await cctx.addInitScript(init, { id: ATHLETE_ID, valgt: tema })
  const coach = await cctx.newPage()
  lyt(coach, fejl, `coach-${tema}`)
  await coach.clock.setFixedTime(FAST)
  await login(coach, COACH_USER)
  const aaben = coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first()
  const tekst = coach.getByText(SVAR, { exact: true }).filter({ visible: true }).first()
  await aaben.or(tekst).first().waitFor({ state: 'visible', timeout: 40000 })
  if (!(await tekst.isVisible())) {
    await aaben.click()
    await coach.getByRole('button', { name: /Beskeder/ }).first().click({ timeout: 25000 })
  }
  await tekst.waitFor({ state: 'visible', timeout: 25000 })
  assert.equal(await coach.getByText(SVAR, { exact: true }).filter({ visible: true }).count(), 1, `${tema}: coachen ser én besked`)
  await cctx.close(); await ctx.close()
}

async function main() {
  assert.match(process.env.VITE_SUPABASE_URL || '', /^http:\/\/127\.0\.0\.1:/, 'VITE_SUPABASE_URL skal pege på lokal mock')
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    let foerste = true
    for (const tema of TEMAER) for (const tilstand of ['langsom', 'gemt']) {
      const mock = createMockSupabase(seed())
      await mock.listen(MOCK_PORT)
      try { await koerTema(browser, mock, tema, fejl, foerste, tilstand); foerste = false } finally { await mock.close().catch(() => {}) }
      console.log(`GRØN: ${tema} ${tilstand} · én række, én POST, coachens ulæst-tal 1`)
    }
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('atlet-samtale-dobbeltsend-3697.spec.mjs')) main()
