// ORDRE 2985 · Coachen svarer på atletens check-in med to tryk fra Indbakken (Check-in uge NN, Send svar);
// svaret lander i messages som coachbesked, og atletens Hjem siger "Coachen har svaret på dit check-in", ét tryk åbner svaret.
// Syntetisk coach og atlet, mock (ingen RLS), Chromium.
// Kørsel: E2E_VITE_PORT=5985 E2E_MOCK_PORT=8985 VITE_SUPABASE_URL=http://127.0.0.1:8985 [E2E_BREDDE=1280] [E2E_TEMA=lys] node e2e/coach-svarer-paa-checkin-2985.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const BREDDE = Number(process.env.E2E_BREDDE || 390)
const LYS = process.env.E2E_TEMA === 'lys'
const FAST = new Date('2026-12-06T09:00:00Z')
const SVAR = 'Syntetisk feedback: god søvn, hold energien.'
const UD = process.env.E2E_2985_OUT || OUT_DIR

function seed() {
  const s = buildSeed({ now: FAST })
  s.tables.messages = [
    { id: 'cccccccc-2985-4985-8985-cccccccccc01', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: 'Syntetisk besked',
      category: 'besked', read_by_coach: false, created_at: '2026-12-05T09:00:00Z' },
  ]
  s.tables.video_analyses = []
  s.tables.weekly_checkin_v1 = [
    { athlete_id: ATHLETE_ID, week_start: '2026-11-30', sleep_hours: 7, energy: 4, stress: 2, pain: 1, comment: 'Syntetisk kommentar', sent_at: '2026-12-05T18:00:00Z' },
  ]
  return s
}

async function login(page, user) {
  await page.goto(APP_URL, { timeout: 180000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function aabnIndbakke(page) {
  const knap = page.getByRole('button', { name: /COACH BRIEFING/i })
  if (await knap.count()) await knap.last().click(); else await page.getByText(/COACH BRIEFING/i).first().click()
  await page.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
}

const lyt = (page, fejl, navn) => {
  page.on('pageerror', err => fejl.push(`${navn}: ${err.message}`))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(`${navn}: ${m.text()}`) })
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const viewport = { width: BREDDE, height: 844 }
    const coach = await (await browser.newContext({ viewport, colorScheme: LYS ? 'light' : 'dark' })).newPage()
    lyt(coach, fejl, 'coach')
    await coach.clock.setFixedTime(FAST)
    await login(coach, COACH_USER)
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 30000 })
    await aabnIndbakke(coach)
    const linje = coach.locator(`[data-coach-checkin="${ATHLETE_ID}"]`)
    await linje.waitFor({ state: 'visible', timeout: 30000 })
    let tryk = 0
    // Tryk 1: Check-in uge 49 åbner atleten på Oversigt med check-in'et og svarfeltet.
    await linje.click(); tryk++
    const kort = coach.locator('[data-coach-weekly-checkin]')
    await kort.waitFor({ state: 'visible', timeout: 20000 })
    assert.match(await kort.innerText(), /Uge 49: søvn 7 t, energi 4\/5, stress 2\/5, smerte 1\/10/)
    const felt = kort.getByLabel('Feedback på check-in')
    await felt.scrollIntoViewIfNeeded()
    await felt.fill(SVAR)
    await coach.screenshot({ path: join(UD, `coach-svar-checkin-2985-${BREDDE}${LYS ? '-lys' : ''}.png`), fullPage: false })
    // Tryk 2: Send svar.
    await kort.getByRole('button', { name: 'Send svar', exact: true }).click(); tryk++
    await kort.locator('[data-checkin-svar-sendt]').waitFor({ state: 'visible', timeout: 10000 })
    assert.equal(tryk, 2, 'højst to tryk fra Indbakken')
    const raekke = mock.table('messages').find(m => m.sender_role === 'coach' && m.content.endsWith(SVAR))
    assert.ok(raekke, 'svaret er gemt i messages')
    assert.equal(raekke.athlete_id, ATHLETE_ID)
    assert.equal(raekke.category, 'besked')
    assert.equal(raekke.content, `Svar på dit check-in uge 49: ${SVAR}`)
    assert.equal(await felt.inputValue(), '', 'feltet tømmes efter afsendelse')
    const bred = await coach.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `ingen vandret scroll hos coachen, fandt ${bred}px`)

    // Atleten: Hjem siger med ord, at coachen har svaret på check-in'et; ét tryk åbner svaret i Beskeder.
    const actx = await browser.newContext({ viewport, colorScheme: LYS ? 'light' : 'dark' })
    await actx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
    const atlet = await actx.newPage()
    lyt(atlet, fejl, 'atlet')
    await atlet.clock.setFixedTime(FAST)
    await login(atlet, ATHLETE_USER)
    const hjem = atlet.locator('[data-ny-besked]')
    await hjem.waitFor({ state: 'visible', timeout: 30000 })
    assert.equal((await hjem.innerText()).trim(), 'Coachen har svaret på dit check-in')
    await atlet.screenshot({ path: join(UD, `atlet-hjem-checkin-svar-2985-${BREDDE}${LYS ? '-lys' : ''}.png`), fullPage: false })
    await hjem.click()
    await atlet.getByText(raekke.content, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 })
    const abred = await atlet.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(abred <= 0, `ingen vandret scroll hos atleten, fandt ${abred}px`)
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: ${BREDDE} px · coach svarer med ${tryk} tryk, svaret i messages, atletens Hjem siger det og åbner svaret`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-svarer-paa-checkin-2985.spec.mjs')) main()
