// ORDRE 3151 · Efter Send svar viser check-in'et "Næste check-in (N tilbage)", der åbner næste atlet med ventende check-in
// på Oversigt. Ingen ventende: intet vises. Syntetisk coach og to atleter, mock (ingen RLS), Chromium.
// Kørsel: E2E_VITE_PORT=5151 E2E_MOCK_PORT=8151 VITE_SUPABASE_URL=http://127.0.0.1:8151 [E2E_BREDDE=1280] node e2e/naeste-checkin-3151.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const BREDDE = Number(process.env.E2E_BREDDE || 390)
const FAST = new Date('2026-12-06T09:00:00Z')
const SVAR = 'Syntetisk feedback: god søvn, hold energien.'
const UD = process.env.E2E_3151_OUT || OUT_DIR
const ANDEN_ID = 'cccccccc-3151-4151-8151-cccccccccc02'

function seed() {
  const s = buildSeed({ now: FAST })
  s.tables.messages = [
    { id: 'cccccccc-2985-4985-8985-cccccccccc01', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: 'Syntetisk besked',
      category: 'besked', read_by_coach: false, created_at: '2026-12-05T09:00:00Z' },
  ]
  s.tables.video_analyses = []
  s.tables.athletes.push({ ...s.tables.athletes[0], id: ANDEN_ID, user_id: null, name: 'Andenatlet', email: 'anden@e2e.test' })
  s.tables.weekly_checkin_v1 = [
    { athlete_id: ATHLETE_ID, week_start: '2026-11-30', sleep_hours: 7, energy: 4, stress: 2, pain: 1, comment: 'Syntetisk kommentar', sent_at: '2026-12-05T18:00:00Z' },
    { athlete_id: ANDEN_ID, week_start: '2026-11-30', sleep_hours: 6, energy: 3, stress: 3, pain: 0, comment: 'Anden syntetisk kommentar', sent_at: '2026-12-05T19:00:00Z' },
  ]
  return s
}

async function login(page, user) {
  await page.goto(APP_URL)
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
    const coach = await (await browser.newContext({ viewport: { width: BREDDE, height: 844 }, colorScheme: 'dark' })).newPage()
    lyt(coach, fejl, 'coach')
    await coach.clock.setFixedTime(FAST)
    await login(coach, COACH_USER)
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 30000 })
    await aabnIndbakke(coach)
    const linje = coach.locator(`[data-coach-checkin="${ATHLETE_ID}"]`)
    await linje.waitFor({ state: 'visible', timeout: 30000 })
    await linje.click()
    const kort = coach.locator('[data-coach-weekly-checkin]')
    await kort.waitFor({ state: 'visible', timeout: 20000 })
    assert.match(await kort.innerText(), /Uge 49: søvn 7 t/)
    const naeste = coach.locator('[data-naeste-checkin]')
    assert.equal(await naeste.count(), 0, 'ingen knap før svaret er sendt')
    await kort.getByLabel('Feedback på check-in').fill(SVAR)
    await kort.getByRole('button', { name: 'Send svar', exact: true }).click()
    await kort.locator('[data-checkin-svar-sendt]').waitFor({ state: 'visible', timeout: 10000 })
    await naeste.waitFor({ state: 'visible', timeout: 15000 })
    assert.equal((await naeste.innerText()).trim(), 'Næste check-in (1 tilbage) →')
    await naeste.scrollIntoViewIfNeeded()
    await coach.screenshot({ path: join(UD, `naeste-checkin-3151-${BREDDE}.png`), fullPage: false })
    const bred = await coach.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `ingen vandret scroll hos coachen, fandt ${bred}px`)
    const box = await naeste.boundingBox()
    assert.ok(box && box.height >= 44, 'knappen er mindst 44 px høj')

    // Ét tryk: næste atlet åbner på Oversigt med sit check-in og svarfeltet.
    await naeste.click()
    await coach.locator('[data-coach-weekly-checkin]').filter({ hasText: /Uge 49: søvn 6 t/ }).waitFor({ state: 'visible', timeout: 20000 })
    assert.ok(mock.table('coach_signal_actions').some(r => r.athlete_id === ATHLETE_ID && r.detector === 'entropi2_checkin_set'), 'den besvarede atlet er markeret som set')
    assert.ok(mock.table('coach_signal_actions').some(r => r.athlete_id === ANDEN_ID && r.detector === 'entropi2_checkin_set'), 'den åbnede atlet er markeret som set')
    assert.equal(await coach.getByText(/opgaver? tilbage/).count(), 0, 'ingen køtekst uden opgave')

    // Sidste atlet: efter svaret er der ingen ventende, så intet vises.
    const kort2 = coach.locator('[data-coach-weekly-checkin]')
    await kort2.getByLabel('Feedback på check-in').fill(SVAR)
    await kort2.getByRole('button', { name: 'Send svar', exact: true }).click()
    await kort2.locator('[data-checkin-svar-sendt]').waitFor({ state: 'visible', timeout: 10000 })
    await coach.waitForTimeout(1500)
    assert.equal(await coach.locator('[data-naeste-checkin]').count(), 0, 'ingen knap, når ingen check-in venter')
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: ${BREDDE} px · Næste check-in (1 tilbage) åbner næste atlet; ingen ventende viser intet`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('naeste-checkin-3151.spec.mjs')) main()
