// Ordre 2523: Kost viser kulhydrat og fedt på måltidslinjen og i Registreret indtag (390 px, lys og mørk, mod mocken).
// Kun syntetisk "Atlet W". Kør: E2E_VITE_PORT=5323 E2E_MOCK_PORT=8923 VITE_SUPABASE_URL=http://127.0.0.1:8923 node e2e/kost-makro-2523.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

async function main() {
  const s = seed()
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  let fejl = null
  try {
    for (const tema of ['lys', 'moerk']) {
      const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
      await mock.listen(MOCK_PORT)
      const page = await browser.newPage({ viewport: MOBILE })
      const errors = []
      page.on('pageerror', err => errors.push(err.message))
      try {
        await page.goto(APP_URL)
        await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } })
        await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
        await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
        await page.getByRole('button', { name: 'Log ind' }).click()
        await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
        const kost = page.getByRole('region', { name: 'Kost i dag' })
        await kost.waitFor({ state: 'visible', timeout: 20000 })
        await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
        await kost.getByRole('searchbox').fill('banan')
        await kost.getByRole('group', { name: 'Forslag' }).getByRole('button').first().click()
        await kost.getByRole('button', { name: /^Log /, exact: false }).last().click()
        await page.waitForFunction(n => document.body.innerText.includes(n), 'gemt.', { timeout: 15000 })
        const rad = mock.table('meal_logs').at(-1)
        krav(rad && rad.carb > 0 && rad.fat >= 0, 'Måltidet gemte ikke kulhydrat og fedt: ' + JSON.stringify(rad))
        await page.getByRole('button', { name: 'Uge og indkøb' }).click({ timeout: 20000 })
        const tal = v => String(v).replace('.', ',')
        await page.getByText('Dagens dagbog', { exact: true }).click({ timeout: 15000 })
        const linje = page.locator('small').filter({ hasText: /g kulhydrat · .* g fedt/ }).first()
        await linje.waitFor({ timeout: 15000 })
        const tekst = await linje.innerText()
        krav(tekst.includes(`${tal(Math.round(rad.carb * 10) / 10)} g kulhydrat`), `Måltidslinjen: ${tekst}`)
        const indtag = page.getByText(/^Kulhydrat: [\d.,]+ g$/).first()
        await indtag.waitFor({ timeout: 15000 })
        await page.getByText(/^Fedt: [\d.,]+ g$/).first().waitFor({ timeout: 15000 })
        const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
        krav(bredde <= MOBILE.width + 1, `Vandret scroll på 390 px: ${bredde}px`)
        krav(!errors.length, 'browserfejl: ' + errors.join('; '))
        if (process.env.UD_MAPPE) await page.screenshot({ path: `${process.env.UD_MAPPE}/2523-kost-${tema}.png`, fullPage: true })
        console.log(JSON.stringify({ tema, bredde, linje: tekst, indtag: await indtag.innerText() }))
      } finally { await page.close(); await mock.close?.() }
    }
  } catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
  if (fejl) throw fejl
}

main().catch(err => { console.error(err); process.exitCode = 1 })
