// ORDRE 3586: coachen skriver en kommentar (ugens coach-note), atleten ser den og opvarmningssaettene i Program;
// en uge med et tomt pas kan stadig aabnes, og dagens pas kan logges. Mock, 390x844, syntetiske data.
// Koersel: E2E_SCHEME=light|dark E2E_VITE_PORT=5586 E2E_MOCK_PORT=8986 VITE_SUPABASE_URL=http://127.0.0.1:8986 node e2e/opvarmning-tomt-pas-3586.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, ATHLETE_USER, buildSeed } from './fixtures.mjs'
import { overvaag } from './sidefejl.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const SCHEME = process.env.E2E_SCHEME === 'dark' ? 'dark' : 'light'
const NOTE = 'Hold tempoet rolig i dag'

async function login(page, user) {
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function main() {
  const seed = buildSeed(); const t = seed.tables
  const uge = t.weeks[0]
  t.sessions.push({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', week_id: uge.id, title: 'Dag 2 - Tomt', session_order: 2, weekday: null, athlete_rating: null, athlete_comment: null })
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []; const brud = []; const sf = []
  const shot = (p, n) => p.screenshot({ path: join(OUT_DIR, `opvarmning-tomt-pas-3586-${SCHEME}-${n}.png`), fullPage: true })
  const scroll = async (p, hvad) => { if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) brud.push('vandret scroll: ' + hvad) }
  try {
    // Coach: skriver ugens kommentar
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: SCHEME })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(30000); const sfC = overvaag(coach, 'coach')
    await login(coach, COACH_USER)
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 120000 })
    await coach.waitForTimeout(1200)
    await coach.getByRole('button', { name: /^UGE 1/i }).first().click()
    await coach.getByRole('button', { name: 'Rediger' }).first().click()
    await coach.getByLabel('Coach-note').fill(NOTE)
    await coach.getByRole('button', { name: 'Gem', exact: true }).first().click()
    for (let i = 0; i < 50 && mock.table('weeks')[0].coach_note !== NOTE; i++) await coach.waitForTimeout(200)
    if (mock.table('weeks')[0].coach_note !== NOTE) brud.push('coachens note blev ikke gemt i weeks')
    await scroll(coach, 'coach')
    sf.push(sfC)
    await cctx.close()

    // Atlet: ser noten og opvarmningssaettene; tomt pas kan aabnes
    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: SCHEME })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(30000); const sfA = overvaag(atlet, 'atlet')
    await login(atlet, ATHLETE_USER)
    await atlet.getByRole('button', { name: 'Start dagens pas' }).first().waitFor({ timeout: 30000 })
    await atlet.getByRole('button', { name: /^Program$/ }).click()
    await atlet.getByText(NOTE).first().waitFor({ timeout: 15000 }).catch(() => brud.push('atleten ser ikke coachens note i Program'))
    await atlet.locator('text=/Dag 1/').filter({ visible: true }).last().click()
    const hoved = atlet.getByText('Opvarmningssæt', { exact: true })
    await hoved.waitFor({ state: 'visible', timeout: 10000 }).catch(() => brud.push('opvarmningssaet ses ikke i dagens pas'))
    await hoved.click().catch(() => {})
    const stang = atlet.locator('div[style*="cursor: pointer"]', { hasText: /^\s*Stang|%/ }).filter({ has: atlet.locator('span') }).first()
    const foer = await atlet.getByText('✓').count()
    await stang.click().catch(() => brud.push('opvarmningsraekke kunne ikke trykkes'))
    if (await atlet.getByText('✓').count() !== foer + 1) brud.push('flueben ved opvarmningssaet kom ikke')
    await shot(atlet, '1-opvarmning'); await scroll(atlet, 'opvarmning')
    // Tomt pas kan aabnes (uden at siden bryder sammen)
    await atlet.locator('text=/Dag 2/').filter({ visible: true }).last().click().catch(() => brud.push('tomt pas kunne ikke aabnes'))
    await atlet.waitForTimeout(500)
    if (await atlet.getByRole('button', { name: /^Program$/ }).count() === 0) brud.push('appen forsvandt efter aabning af tomt pas')
    await shot(atlet, '2-tomt-pas'); await scroll(atlet, 'tomt pas')
    // Dagens pas kan stadig logges
    await atlet.getByRole('button', { name: /^Hjem$/ }).first().click().catch(() => {})
    await atlet.getByRole('button', { name: 'Start dagens pas' }).first().click()
    const spring = atlet.getByRole('button', { name: /Spring guiden over/ })
    if (await spring.count()) await spring.first().click()
    await atlet.getByText('Sæt 1 af 4', { exact: true }).waitFor({ timeout: 15000 })
    await atlet.locator('[data-field="weight"]').fill('80'); await atlet.locator('[data-field="reps"]').fill('5')
    await atlet.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().click()
    for (let i = 0; i < 50 && !mock.table('exercise_logs').some(l => !l.skipped); i++) await atlet.waitForTimeout(200)
    if (!mock.table('exercise_logs').some(l => !l.skipped)) brud.push('saet blev ikke logget i en uge med tomt pas')
    await shot(atlet, '3-logget'); await scroll(atlet, 'logget')
    sf.push(sfA)
    await actx.close()
  } catch (e) { brud.push('undtagelse: ' + e.message.split('\n')[0]) }
  finally { await browser.close(); await vite.stop(); await mock.close() }
  for (const x of sf) fejl.push(...x.fund())
  if (fejl.length) brud.push('sidefejl: ' + fejl.slice(0, 3).join(' | '))
  console.log(`[${SCHEME}] fejl i browser: ${fejl.length}`, fejl.slice(0, 3))
  if (brud.length) { console.log('BRUD:', brud); process.exitCode = 1 } else console.log(`GROEN ${SCHEME}`)
}
main()
