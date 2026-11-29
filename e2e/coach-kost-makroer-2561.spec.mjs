// ORDRE 2561 · coachens Kost & mål viser protein, kulhydrat og fedt pr. måltid og i ugesnittet.
// Kun syntetiske data (Testatlet), 390x844, lys og mørk.
// Koersel: E2E_VITE_PORT=5561 E2E_MOCK_PORT=8961 VITE_SUPABASE_URL=http://127.0.0.1:8961 node e2e/coach-kost-makroer-2561.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

function seed() {
  const s = buildSeed({ now: new Date() })
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  Object.assign(s.tables.athletes[0], { kcal_target: 2000, protein_target: 150 })
  s.tables.meal_logs = [0, 1, 2, 3].map(i => ({
    id: `56100000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, athlete_id: ATHLETE_ID,
    date: plus(today, -(i + 1)), meal: 'Syntetisk kylling med ris og grønt', kcal: 650, protein: 45, carb: 70, fat: i === 0 ? null : 20,
    created_at: `${plus(today, -(i + 1))}T12:00:00Z` }))
  return s
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    for (const tema of ['lys', 'moerk']) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
      const fejl = [], page = await ctx.newPage()
      page.on('pageerror', err => fejl.push(err.message))
      await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
      await page.goto(APP_URL)
      await page.locator('#athlete-auth-email').fill(COACH_USER.email)
      await page.locator('#athlete-auth-password').fill(COACH_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
      await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).click({ timeout: 15000 })
      await page.getByRole('button', { name: /Kost & mål/ }).first().click({ timeout: 15000 })
      const region = page.getByRole('region', { name: 'Kostmål og vægtgrundlag' })
      await region.waitFor({ timeout: 20000 })
      const liste = region.locator('[data-seneste-maaltider] > summary')
      await liste.scrollIntoViewIfNeeded(); await liste.click()
      const ugesnit = (await region.innerText()).replace(/\s+/g, ' ')
      // Dagen i går har null fedt: måltidet viser protein og kulhydrat, aldrig "0 g fedt".
      krav(/Syntetisk kylling med ris og grønt · 650 kcal · 45 g protein · 70 g kulhydrat(?! · \d+ g fedt)/.test(ugesnit), `Måltid uden fedt (${tema}): ${ugesnit}`)
      krav(!/ 0 g fedt/.test(ugesnit), `0 g fedt vist (${tema})`)
      // Fedt mangler på en dag, så ugesnittet har kcal, protein og kulhydrat men ikke fedt.
      krav(/gns\. 650 kcal \/ 45 g protein \/ 70 g kulhydrat \(4 loggede dage\)/.test(ugesnit), `Ugesnit (${tema}): ${ugesnit}`)
      const ramme = await region.evaluate(el => [el.scrollWidth, el.clientWidth])
      const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
      krav(scroll[0] <= scroll[1] && ramme[0] <= ramme[1], `Vandret scroll ved 390 px (${tema}): ${scroll} ${ramme}`)
      // Ingen linjeombrydning midt i et tal: hver tekstlinje i listen skal stå på rene ordgrænser.
      const brudt = await region.locator('[data-seneste-maaltider] li').evaluateAll(lis => lis.some(li => {
        const r = document.createRange(), t = li.firstChild; if (!t || t.nodeType !== 3) return false
        let top = null, prev = null
        for (let i = 0; i < t.length; i++) {
          r.setStart(t, i); r.setEnd(t, i + 1); const y = Math.round(r.getBoundingClientRect().top)
          if (top !== null && y > top + 2 && prev && /\d/.test(prev) && /\d/.test(t.data[i])) return true
          if (top === null || y > top + 2) top = y
          prev = t.data[i]
        }
        return false
      }))
      krav(!brudt, `Linjeombrydning midt i et tal (${tema})`)
      krav(!fejl.length, `Browserfejl (${tema}): ${fejl.join(' | ')}`)
      await page.screenshot({ path: join(OUT_DIR, `coach-kost-makroer-2561-${tema}-390.png`) })
      console.log(`GRØN: ${tema} ved 390 px`)
      await ctx.close()
    }
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.().catch?.(() => {}) }
}
main()
