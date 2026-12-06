// ORDRE 2993: coachens mobilitetsvalg gemmes i coach_mobility_choices_v1 (ikke kun i noten). Coach og atlet ved 390 px.
// Kør: E2E_VITE_PORT=5993 E2E_MOCK_PORT=8993 VITE_SUPABASE_URL=http://127.0.0.1:8993 node e2e/coach-mobilitet-tabel-2993.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, COACH_USER, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const s = buildSeed({ withLogs: true }); kostPakkeTilAtlet(s.tables)
s.tables.coach_mobility_choices_v1 = []
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const url = `${APP_URL}?rel1030=1`
async function login(page, user) {
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(url)
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
async function openAthlete(page) {
  await page.getByRole('button', { name: /^ATLETER$/i }).first().evaluate(el => el.click())
  await page.waitForTimeout(1500)
  await page.getByText('Testatlet').first().evaluate(el => el.click())
  await page.waitForTimeout(2500)
}
try {
  // Coachen vælger fokus og gemmer: rækken ligger i tabellen, og noten er ikke eneste sted.
  const coachCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const coach = await coachCtx.newPage()
  const coachFejl = []; coach.on('pageerror', e => coachFejl.push(e.message))
  await login(coach, COACH_USER)
  await coach.waitForTimeout(6000)
  await openAthlete(coach)
  await coach.waitForTimeout(2000)
  const editor = coach.locator('section[aria-label="Coachens mobilitetsvalg"]')
  if (!await editor.count()) {
    const fane = coach.getByRole('button', { name: /^Profil$/ })
    if (await fane.count()) { await fane.first().click(); await coach.waitForTimeout(1200) }
  }
  await editor.first().waitFor({ state: 'attached', timeout: 15000 })
  await editor.first().scrollIntoViewIfNeeded()
  await editor.locator('fieldset', { hasText: 'Squat' }).locator('select').selectOption('Mere dybde')
  await editor.locator('fieldset', { hasText: 'Squat' }).locator('button').first().click()
  await editor.getByRole('button', { name: 'Gem mobilitetsvalg' }).click()
  await coach.waitForTimeout(1500)
  await coach.screenshot({ path: join(OUT_DIR, '2993-coach.png') })
  const rows = mock.table('coach_mobility_choices_v1')
  kraev(rows.length === 1 && rows[0].coach_id === COACH_USER.id && rows[0].choices?.Squat?.need === 'Mere dybde' && rows[0].choices.Squat.ids.length === 1, 'rækken ligger i coach_mobility_choices_v1 med coach, atlet og valg')
  kraev(coachFejl.length === 0, 'ingen sidefejl hos coachen ' + coachFejl.join('|'))
  // Efter genindlæsning står valget stadig hos coachen, selv om noten ryddes: tabellen læses først.
  kraev(/HARA-MOBILITY-V1/.test(mock.table('athletes')[0].notes || ''), 'noten har markøren med som reserve')
  mock.table('athletes')[0].notes = null
  await coach.reload(); await coach.waitForTimeout(6000)
  await openAthlete(coach)
  await coach.waitForTimeout(2000)
  const editor2 = coach.locator('section[aria-label="Coachens mobilitetsvalg"]')
  if (!await editor2.count()) { await coach.getByRole('button', { name: /^Profil$/ }).first().click(); await coach.waitForTimeout(1200) }
  kraev(await editor2.locator('fieldset', { hasText: 'Squat' }).locator('select').inputValue() === 'Mere dybde', 'coachen ser valget igen fra tabellen, også uden markør i noten')
  await coachCtx.close()

  // Atleten ser coachens valg i Mobilitet, læst fra tabellen (noten har ingen markør).
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await ctx.newPage()
  const atletFejl = []; page.on('pageerror', e => atletFejl.push(e.message))
  await login(page, ATHLETE_USER)
  await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
  await page.waitForTimeout(1500)
  const skip = page.getByRole('button', { name: /Spring over/ })
  if (await skip.count()) { await skip.first().evaluate(el => el.click()); await page.waitForTimeout(400) }
  const nav = page.locator('[data-entropi2-bundnav]')
  await nav.locator('details summary').tap()
  await nav.locator('details button', { hasText: 'Mobilitet' }).first().tap()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: /Mobilitet.*Byg en session/s }).first().tap()
  await page.waitForTimeout(1200)
  const tekst = await page.locator('body').innerText()
  await page.screenshot({ path: join(OUT_DIR, '2993-atlet.png') })
  kraev(/Valgt af din coach/.test(tekst) && /Squat: Mere dybde/.test(tekst), 'atleten ser coachens Squat-valg i Mobilitet (fra tabellen)')
  kraev(atletFejl.length === 0, 'ingen sidefejl hos atleten ' + atletFejl.join('|'))
} catch (err) { console.error('FEJL:', err.message); fejl++ }
finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
process.exitCode = fejl ? 1 : 0
