// Ordre 2629: taelling af tryk fra atletens Hjem til videocoachens optag-knap (390 px).
// (a) med dagens pas, (b) uden pas i dag. Hvert tryk skrives med sin tekst; kamera/fil-vaelgeren aabner paa sidste tryk.
import assert from 'node:assert/strict'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const MAX_TRYK = 2
async function taelFraHjem(browser, seed) {
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-film-set]').first().waitFor({ state: 'attached', timeout: 20000 })
    await page.waitForTimeout(1000)
    const tryk = []
    const film = page.locator('[data-film-set]').first()
    if (!(await film.isVisible())) {
      const sum = page.locator('summary', { hasText: 'Mere i dag' }).first()
      tryk.push(await sum.innerText()); await sum.click()
    }
    tryk.push((await film.innerText()).trim()); await film.click()
    const frame = page.frameLocator('iframe').first()
    const optag = frame.locator('#athleteOpenVideoBtn')
    await optag.waitFor({ state: 'visible', timeout: 15000 })
    const chooser = page.waitForEvent('filechooser', { timeout: 10000 })
    tryk.push((await optag.innerText()).trim()); await optag.click()
    await chooser
    return tryk
  } finally { await mock.close() }
}

const vite = await startVite(); const browser = await launchBrowser()
try {
  const a = await taelFraHjem(browser, buildSeed())
  console.log(`(a) med pas: ${a.length} tryk: ${a.map((t, i) => `${i + 1}. ${t}`).join(' | ')}`)
  const udenPas = buildSeed(); udenPas.tables.sessions = udenPas.tables.sessions.map(s => ({ ...s, weekday: (s.weekday + 3) % 7 }))
  const b = await taelFraHjem(browser, udenPas)
  console.log(`(b) uden pas i dag: ${b.length} tryk: ${b.map((t, i) => `${i + 1}. ${t}`).join(' | ')}`)
  assert.ok(a.length <= MAX_TRYK, `med pas: ${a.length} tryk`)
  assert.ok(b.length <= MAX_TRYK, `uden pas: ${b.length} tryk`)
  console.log('GRØN: højst 2 tryk i begge tilfælde.')
} catch (e) { console.error('FEJL:', e.message); process.exitCode = 1 } finally { await browser.close(); await vite.stop() }
