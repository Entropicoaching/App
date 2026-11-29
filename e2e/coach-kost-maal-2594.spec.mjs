// ORDRE 2594 · coachens Kost & mål viser atletens mål (Vægttab, Vedligehold, Opbygning) som atleten ser det i Profil.
// Kun syntetiske data (Testatlet), 390x844, lys og mørk. Mål-tekst skrives til stdout som GRUND: felt | coach.
// Koersel: E2E_VITE_PORT=5594 E2E_MOCK_PORT=8994 VITE_SUPABASE_URL=http://127.0.0.1:8994 node e2e/coach-kost-maal-2594.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const CASER = [
  { goal: 'cut', tema: 'lys', linje: 'Mål: Vægttab' },
  { goal: 'maintain', tema: 'lys', linje: 'Mål: Vedligehold' },
  { goal: 'bulk', tema: 'lys', linje: 'Mål: Opbygning' },
  { goal: 'cut', tema: 'moerk', linje: 'Mål: Vægttab' },
  { goal: 'Peaking mod stævne', tema: 'lys', linje: 'Mål: Peaking mod stævne' },
  { goal: null, tema: 'lys', linje: null },
]

async function main() {
  const vite = await startVite(), browser = await launchBrowser()
  try {
    for (const { goal, tema, linje } of CASER) {
      const s = buildSeed({ now: new Date() })
      Object.assign(s.tables.athletes[0], { goal, kcal_target: 3000, protein_target: 170 })
      const mock = createMockSupabase(s)
      await mock.listen(MOCK_PORT)
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
      const fejl = [], page = await ctx.newPage()
      page.on('pageerror', err => fejl.push(err.message))
      await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
      try {
        await page.goto(APP_URL)
        await page.locator('#athlete-auth-email').fill(COACH_USER.email)
        await page.locator('#athlete-auth-password').fill(COACH_USER.password)
        await page.getByRole('button', { name: 'Log ind' }).click()
        await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
        await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).click({ timeout: 15000 })
        await page.getByRole('button', { name: /Kost & mål/ }).first().click({ timeout: 15000 })
        const region = page.getByRole('region', { name: 'Kostmål og vægtgrundlag' })
        await region.waitFor({ timeout: 20000 })
        const tekst = (await region.innerText()).replace(/\s+/g, ' ')
        const antal = (tekst.match(/Mål: /g) || []).length
        console.log(`GRUND: ${goal} | ${tema} | ${tekst.slice(0, 160)}`)
        if (linje) krav(antal === 1 && tekst.includes(linje), `Målet skal stå én gang som "${linje}" (${goal}, ${tema}): ${tekst}`)
        else krav(antal === 0, `Uden mål skal der ikke stå nogen målslinje (${tema}): ${tekst}`)
        const ramme = await region.evaluate(el => [el.scrollWidth, el.clientWidth])
        const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
        krav(scroll[0] <= scroll[1] && ramme[0] <= ramme[1], `Vandret scroll ved 390 px (${tema}): ${scroll} ${ramme}`)
        krav(!fejl.length, `Browserfejl (${tema}): ${fejl.join(' | ')}`)
        if (goal === 'cut') await page.screenshot({ path: join(OUT_DIR, `coach-kost-maal-2594-${tema}-390.png`) })
        console.log(`GRØN: ${goal} ${tema} ved 390 px`)
      } finally { await ctx.close(); await mock.close?.().catch?.(() => {}) }
    }
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
}
main()
