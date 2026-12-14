// ORDRE 3980: Siden sidst ved første åbning viser "Første gang", aldrig "under 30 minutter siden". Mock, syntetisk data, 390 og 1280 px.
// Egen kørsel: E2E_VITE_PORT=5980 E2E_MOCK_PORT=8980 VITE_SUPABASE_URL=http://127.0.0.1:8980 node e2e/siden-sidst-3980.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const seed = buildSeed()
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
try {
  for (const [bredde, hoejde] of [[390, 844], [1280, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: bredde, height: hoejde }, colorScheme: 'light' }), page = await ctx.newPage()
    page.setDefaultTimeout(15000); page.on('pageerror', e => fejl.push(e.message))
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await page.locator('[data-u11-sidst-forklaring]').first().waitFor({ timeout: 20000 })
    await page.waitForTimeout(1500)
    const tekst = await page.locator('body').innerText()
    // Ordre 4201: første åbning siger nu "Ved dit næste besøg ...", genåbnet "Nyt tælles fra dit forrige besøg ...".
    // Ordre 4107 gemmer besøget i coachens tabel, så den anden bredde (samme coach, ny browser, få sekunder efter) er genåbnet.
    const foerste = bredde === 390
    krav(foerste ? /næste besøg står det nye/.test(tekst) : /forrige besøg/.test(tekst), `Forventet ${foerste ? 'første åbning' : 'genåbnet'} ved ${bredde}`)
    krav(!foerste || !/forrige besøg/.test(tekst), `Genåbnet-tekst ved første åbning ved ${bredde}`)
    await page.screenshot({ path: join(OUT_DIR, `siden-sidst-3980-${bredde}.png`), fullPage: false })
    console.log(`GRØN ${bredde}`)
    await ctx.close()
  }
  krav(!fejl.length, `Browserfejl: ${fejl.join(' | ')}`)
} catch (err) { console.error('FEJL:', err.message); process.exitCode = 1 }
finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.() }
