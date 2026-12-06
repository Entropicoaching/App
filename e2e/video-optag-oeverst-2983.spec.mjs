// Ordre 2983: videocoachens optag-knap ligger oeverst ved 390 x 844, guiden er aaben foerste gang
// og foldet efter at atleten har analyseret/sendt en video (lokal markering, ingen tabel).
import assert from 'node:assert/strict'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const H = 844
async function aabnVideocoach(page) {
  await page.goto(APP_URL)
  if (await page.locator('#athlete-auth-email').count()) {
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
  }
  await page.locator('[data-film-set]').first().waitFor({ state: 'attached', timeout: 20000 })
  await page.waitForTimeout(1000)
  const film = page.locator('[data-film-set]').first()
  if (!(await film.isVisible())) await page.locator('summary', { hasText: 'Mere i dag' }).first().click()
  await film.click()
  const frame = page.frameLocator('iframe').first()
  const optag = frame.locator('#athleteOpenVideoBtn')
  await optag.waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(500)
  const box = await optag.boundingBox()
  const aaben = await frame.locator('#film-guide-panel').isVisible()
  const tekst = await frame.locator('#dropHint').innerText()
  return { frame, optag, box, aaben, tekst }
}

const vite = await startVite(); const browser = await launchBrowser()
const mock = createMockSupabase(buildSeed()); await mock.listen(MOCK_PORT)
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: H } })
  const page = await ctx.newPage()
  const a = await aabnVideocoach(page)
  console.log(`1. foerste gang: guide aaben=${a.aaben}, optag bund=${Math.round(a.box.y + a.box.height)}`)
  assert.ok(a.aaben, 'foerste gang skal guiden vaere aaben')
  assert.ok(a.tekst.includes('Videoen sendes først, når du selv trykker Send video til coach'), 'sendetekst mangler')

  // Kun at have set guiden maa ikke folde den.
  const b = await aabnVideocoach(await ctx.newPage())
  console.log(`2. set guiden, ingen analyse: aaben=${b.aaben}`)
  assert.ok(b.aaben, 'guiden skal staa aaben, til en video er analyseret eller sendt')

  // Efter analyse: markeringen sættes af setAthleteState('done').
  await b.frame.locator('body').evaluate(() => { window.vcMarkFilmGuideSeen() })
  const stored = await b.frame.locator('body').evaluate(() => localStorage.getItem('videocoach:filmguide:seen:v1'))
  assert.equal(stored, '1', 'markering ikke sat')
  const c = await aabnVideocoach(await ctx.newPage())
  const bund = Math.round(c.box.y + c.box.height)
  console.log(`3. efter analyse: aaben=${c.aaben}, optag bund=${bund} (graense ${H})`)
  assert.ok(!c.aaben, 'guiden skal vaere foldet efter analyse')
  assert.ok(bund <= H, `optag-knappen ligger under folden: bund ${bund} > ${H}`)
  assert.ok(c.tekst.includes('Videoen sendes først, når du selv trykker Send video til coach'), 'sendetekst mangler foldet')
  // Ét tryk åbner guiden igen.
  await c.frame.locator('#film-guide-toggle').click()
  assert.ok(await c.frame.locator('#film-guide-panel').isVisible(), 'guiden kan ikke åbnes med ét tryk')
  console.log('GRØN: optag-knappen er over folden foldet, guiden åben første gang, markering efter analyse.')
} catch (e) { console.error('FEJL:', e.message); process.exitCode = 1 } finally { await mock.close(); await browser.close(); await vite.stop() }
