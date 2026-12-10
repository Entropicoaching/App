// ORDRE 3722 · Coachens svar på check-in sendes kun én gang, også ved dobbelttryk på Send svar (3678 ref-vagt).
// Atleten ser ét svar efter genindlæsning. Syntetisk coach og atlet, mock (ingen RLS), Chromium.
// Kørsel: E2E_VITE_PORT=5722 E2E_MOCK_PORT=8722 VITE_SUPABASE_URL=http://127.0.0.1:8722 [E2E_SKEMA=light] node e2e/coach-checkin-dobbeltsend-3722.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const SKEMA = process.env.E2E_SKEMA === 'light' ? 'light' : 'dark'
const FAST = new Date('2026-12-06T09:00:00Z')
const SVAR = 'Syntetisk feedback: dobbelttryk.'
const UD = process.env.E2E_3722_OUT || OUT_DIR

function seed() {
  const s = buildSeed({ now: FAST })
  s.tables.messages = [
    { id: 'cccccccc-3722-4722-8722-cccccccccc01', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: 'Syntetisk besked',
      category: 'besked', read_by_coach: false, created_at: '2026-12-05T09:00:00Z' },
  ]
  s.tables.video_analyses = []
  s.tables.weekly_checkin_v1 = [
    { athlete_id: ATHLETE_ID, week_start: '2026-11-30', sleep_hours: 7, energy: 4, stress: 2, pain: 1, comment: 'Syntetisk kommentar', sent_at: '2026-12-05T18:00:00Z' },
  ]
  return s
}

async function login(page, user) {
  page.setDefaultTimeout(120000)
  await page.goto(APP_URL, { timeout: 240000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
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
    const viewport = { width: 390, height: 844 }
    const coach = await (await browser.newContext({ viewport, colorScheme: SKEMA })).newPage()
    lyt(coach, fejl, 'coach')
    await coach.clock.setFixedTime(FAST)
    await login(coach, COACH_USER)
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 120000 })
    const knap0 = coach.getByRole('button', { name: /COACH BRIEFING/i })
    if (await knap0.count()) await knap0.last().click(); else await coach.getByText(/COACH BRIEFING/i).first().click()
    await coach.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
    const linje = coach.locator(`[data-coach-checkin="${ATHLETE_ID}"]`)
    await linje.waitFor({ state: 'visible', timeout: 120000 })
    await linje.click()
    const kort = coach.locator('[data-coach-weekly-checkin]')
    await kort.waitFor({ state: 'visible', timeout: 20000 })
    const felt = kort.getByLabel('Feedback på check-in')
    await felt.scrollIntoViewIfNeeded()
    await felt.fill(SVAR)
    await coach.screenshot({ path: join(UD, `coach-dobbeltsend-3722-${SKEMA}-foer.png`), fullPage: false })
    // To klik i samme tick, så React ikke når at låse knappen imellem.
    const send = kort.getByRole('button', { name: 'Send svar', exact: true })
    await send.evaluate(b => { b.click(); b.click() })
    await kort.locator('[data-checkin-svar-sendt]').waitFor({ state: 'visible', timeout: 10000 })
    await coach.waitForTimeout(1500)
    const raekker = mock.table('messages').filter(m => m.sender_role === 'coach' && m.content.endsWith(SVAR))
    assert.equal(raekker.length, 1, `præcis ét svar i messages efter dobbelttryk, fandt ${raekker.length}`)
    assert.equal(raekker[0].content, `Svar på dit check-in uge 49: ${SVAR}`)
    await coach.screenshot({ path: join(UD, `coach-dobbeltsend-3722-${SKEMA}-efter.png`), fullPage: false })
    const bred = await coach.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `ingen vandret scroll hos coachen, fandt ${bred}px`)

    const actx = await browser.newContext({ viewport, colorScheme: SKEMA })
    await actx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
    const atlet = await actx.newPage()
    lyt(atlet, fejl, 'atlet')
    await atlet.clock.setFixedTime(FAST)
    await login(atlet, ATHLETE_USER)
    const hjem = atlet.locator('[data-ny-besked]')
    await hjem.waitFor({ state: 'visible', timeout: 120000 })
    await atlet.reload()
    await hjem.waitFor({ state: 'visible', timeout: 120000 })
    await hjem.click()
    await atlet.getByText(raekker[0].content, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 })
    const antal = await atlet.getByText(raekker[0].content, { exact: true }).filter({ visible: true }).count()
    assert.equal(antal, 1, `atleten ser én besked efter genindlæsning, fandt ${antal}`)
    await atlet.screenshot({ path: join(UD, `atlet-dobbeltsend-3722-${SKEMA}.png`), fullPage: false })
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: 390 px ${SKEMA} · dobbelttryk gav ét svar i messages og én besked hos atleten`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-checkin-dobbeltsend-3722.spec.mjs')) main()
