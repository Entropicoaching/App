// Ordre 3974: skærmbilleder af videomodalen (mock, syntetisk). Kørsel: se KONTROL.md.
import { buildSeed, COACH_USER } from '../../e2e/fixtures.mjs'
import { createMockSupabase } from '../../e2e/mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from '../../e2e/harness.mjs'
const s = buildSeed({ withAnalyzedVideo: true })
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' }); const page = await ctx.newPage()
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 20000 })
    await page.waitForTimeout(1500)
    await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
    await page.getByRole('button', { name: /Analyse$/ }).click()
    await page.getByRole('button', { name: 'Gennemgå måling' }).first().click()
    await page.getByRole('dialog').waitFor({ timeout: 15000 })
    await page.getByRole('dialog').locator('textarea').first().fill('Syntetisk svar til atleten.')
    const tekst = await page.getByRole('dialog').innerText()
    console.log(w, 'Detaljer:', tekst.includes('Detaljer'), 'Send:', tekst.includes('Send til atleten'), 'send aktiv:', await page.getByRole('button', { name: 'Send til atleten' }).isEnabled())
    await page.screenshot({ path: `plan/3974/video-gem-naeste-3974-${w}.png` })
    await ctx.close()
  }
} finally { await browser.close(); await vite.close?.(); await mock.close?.() }
