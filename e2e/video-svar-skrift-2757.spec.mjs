// ORDRE 2757: coachens skriftlige svar paa en video (mock, syntetisk, 390x844, moerkt). Taeller tryk fra aabnet
// gennemgang til delt svar, og tjekker at atleten ser svaret og faar ulaest-signalet paa Hjem.
// Koersel: E2E_VITE_PORT=5757 E2E_MOCK_PORT=8957 VITE_SUPABASE_URL=http://127.0.0.1:8957 SKAERM=<sti-praefiks> node e2e/video-svar-skrift-2757.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER, ATHLETE_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const SVAR = 'Flot dybde. Hold stangen tættere på kroppen i bunden.'
const s = buildSeed({ withAnalyzedVideo: true })
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const login = async (page, user) => {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const page = await ctx.newPage()
  await login(page, COACH_USER)
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
  await page.waitForTimeout(1500)
  await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
  await page.getByRole('button', { name: /Analyse$/ }).click()
  let tryk = 0
  await page.getByRole('button', { name: 'Gennemgå måling' }).first().click(); tryk++
  const felt = page.getByLabel('Svar til atleten')
  await felt.waitFor({ state: 'visible', timeout: 15000 })
  const knap = page.getByRole('button', { name: 'Send svar' })
  assert.equal(await knap.isDisabled(), true, 'Send svar er slået fra uden tekst')
  await felt.fill(SVAR)
  assert.equal(await knap.isDisabled(), false, 'Send svar virker med kun fritekst, uden fokus og cue')
  await knap.scrollIntoViewIfNeeded()
  if (process.env.SKAERM) await page.screenshot({ path: process.env.SKAERM + '-coach-moerk.png' })
  await knap.click(); tryk++
  await page.getByText('Svar til atleten', { exact: true }).first().waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForFunction(() => document.body.innerText.includes('Hold stangen tættere'), null, { timeout: 15000 })
  const rows = mock.table('video_analyses')
  assert.equal(rows[0].status, 'shared'); assert.equal(rows[0].athlete_feedback.reply[0].text, SVAR)
  assert.equal(await page.locator('textarea[maxlength="600"]').filter({ hasText: SVAR }).count(), 0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'coach: ingen vandret scroll')
  console.log(`coach: ${tryk} tryk fra Analyse til delt svar (aabn gennemgang + Send svar), status ${rows[0].status}`)
  await ctx.close()

  const actx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const apage = await actx.newPage()
  await apage.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await login(apage, ATHLETE_USER)
  await apage.waitForTimeout(3000)
  const hjem = await apage.evaluate(() => document.body.innerText)
  console.log('atlet hjem ulaest-linje:', JSON.stringify(hjem.split('\n').filter(l => /Coachen har svaret på din video/.test(l))))
  assert.ok(hjem.includes('Coachen har svaret på din video'), 'Hjem viser det varige ulaest-signal')
  if (process.env.SKAERM) await apage.screenshot({ path: process.env.SKAERM + '-atlet-hjem-moerk.png' })
  await apage.getByRole('button', { name: /^Beskeder/ }).first().click({ timeout: 25000 })
  await apage.waitForFunction(t => document.body.innerText.includes(t), 'Hold stangen tættere', { timeout: 25000 })
  assert.ok(await apage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'atlet: ingen vandret scroll')
  if (process.env.SKAERM) await apage.screenshot({ path: process.env.SKAERM + '-atlet-moerk.png' })
  console.log('atlet ser svaret i Beskeder'); await actx.close()
  console.log('video-svar-skrift-2757: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
