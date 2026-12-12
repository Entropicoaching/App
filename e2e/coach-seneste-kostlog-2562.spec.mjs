// ORDRE 2562 · coachens Kost & mål viser seneste kostlog ved 2 loggede dage og uden kostmål.
// ORDRE 2695: tredje kørsel, sidste log 8 dage gammel, viser "Ingen kostlog de seneste 7 dage (sidst d/m)" (lys, 390 px).
// Kun syntetiske data (Testatlet), 390x844, lys og mørk.
// Koersel: E2E_VITE_PORT=5562 E2E_MOCK_PORT=8962 VITE_SUPABASE_URL=http://127.0.0.1:8962 node e2e/coach-seneste-kostlog-2562.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

function seed() {
  const s = buildSeed({ now: new Date() })
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  Object.assign(s.tables.athletes[0], { kcal_target: null, protein_target: null })
  s.tables.meal_logs = [0, 1].map(i => ({
    id: `56200000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, athlete_id: ATHLETE_ID,
    date: plus(today, -(i + 1)), meal: 'Syntetisk kylling med ris', kcal: 650, protein: 45,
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
      const tekst = (await region.innerText()).replace(/\s+/g, ' ')
      const antal = (tekst.match(/Seneste kostlog/g) || []).length
      krav(antal === 1 && /Seneste kostlog: i går/.test(tekst), `Seneste kostlog skal stå én gang som i går (${tema}): ${tekst}`)
      // 3943: ordre 3393 satte grænsen for et gennemsnit til 2 dage; 2 loggede dage giver nu ugesnit (1 dag gør ikke).
      krav(/Seneste 7 dage: gns. .*(2 loggede dage)/.test(tekst), `Ugesnit skal vises ved 2 loggede dage (${tema}): ${tekst}`)
      const ramme = await region.evaluate(el => [el.scrollWidth, el.clientWidth])
      const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
      krav(scroll[0] <= scroll[1] && ramme[0] <= ramme[1], `Vandret scroll ved 390 px (${tema}): ${scroll} ${ramme}`)
      krav(!fejl.length, `Browserfejl (${tema}): ${fejl.join(' | ')}`)
      await page.screenshot({ path: join(OUT_DIR, `coach-seneste-kostlog-2562-${tema}-390.png`) })
      console.log(`GRØN: ${tema} ved 390 px`)
      await ctx.close()
    }
    // Ordre 2695: samme klient, men sidste log er 8 dage gammel. Coachen ser datoen, ikke "endnu". 390x844 lys.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
    const gammel = plus(today, -8), logs = mock.table('meal_logs')
    logs.splice(0, logs.length, { id: '56200000-0000-4000-8000-000000002695', athlete_id: ATHLETE_ID, date: gammel,
      meal: 'Syntetisk havregrød', kcal: 500, protein: 20, created_at: `${gammel}T08:00:00Z` })
    const forventet = `Ingen kostlog de seneste 7 dage (sidst ${Number(gammel.slice(8, 10))}/${Number(gammel.slice(5, 7))})`
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' })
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
    await region.getByText(forventet).waitFor({ timeout: 15000 }).catch(() => {})
    const tekst = (await region.innerText()).replace(/\s+/g, ' ')
    krav(tekst.split(forventet).length === 2, `2695: "${forventet}" skal stå én gang: ${tekst}`)
    krav(!/Ingen kostlog endnu|Seneste kostlog/.test(tekst), `2695: forkert kostlogtekst: ${tekst}`)
    const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
    krav(scroll[0] <= scroll[1], `2695: vandret scroll ved 390 px: ${scroll}`)
    krav(!fejl.length, `2695: browserfejl: ${fejl.join(' | ')}`)
    await region.screenshot({ path: join(OUT_DIR, 'coach-kostlog-sidst-2695-lys-390.png') })
    console.log('GRØN: 2695 sidst-dato ved 390 px lys')
    await ctx.close()
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.().catch?.(() => {}) }
}
main()
