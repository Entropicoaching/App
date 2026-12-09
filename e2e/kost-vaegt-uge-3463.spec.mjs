// ORDRE 3463: syntetisk atlet med kostplan logger vægt og et måltid hver dag i syv dage (falsk ur) og ser dagens tal og ugens vægt mod kostmålet.
// 390x844, lys og mørk (MOERK=1). Kun syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5463 E2E_MOCK_PORT=8963 VITE_SUPABASE_URL=http://127.0.0.1:8963 node e2e/kost-vaegt-uge-3463.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOERK = process.env.MOERK === '1'
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const VAEGT = ['82', '81,8', '81,9', '81,5', '81,6', '81,3', '81,4'] // snit 81,6
const MIDT = new Date('2026-12-02T10:00:00Z') // planugen dækker midt-3 til midt+3

async function main() {
  const s = ugeSeed(MIDT)
  s.tables.meal_logs = (s.tables.meal_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
  s.tables.weight_logs = (s.tables.weight_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
  for (const a of s.tables.kostplan_v1_approvals) a.approved_at = `${plus(s.today, -4)}T10:00:00.000001Z` // godkendt før første dag
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser(); const fejl = []
  try {
    for (let i = 0; i < 7; i++) {
      const dag = plus(s.today, i - 3)
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: MOERK ? 'dark' : 'light' }); const page = await ctx.newPage(); page.setDefaultTimeout(60000)
      page.on('pageerror', e => fejl.push(`${dag}: ${e.message}`))
      await page.clock.setFixedTime(new Date(`${dag}T10:00:00Z`))
      await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
      await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 300000 }); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 300000 })
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByRole('button', { name: 'Kost', exact: true }).first().click()
      const kort = page.getByRole('region', { name: 'Kost i dag' }); await kort.locator('[data-kost-i-dag-tal]').waitFor()
      krav(/I dag 0 af [\d.]+ kcal/.test(await kort.locator('[data-kost-i-dag-tal]').innerText()), `${dag}: dagen starter ikke på 0 af målet`)
      await kort.getByLabel('Vægt i kg').fill(VAEGT[i]); await kort.getByRole('button', { name: 'Gem vægt' }).click()
      await page.waitForFunction(r => new RegExp(`Vægt: ${r} kg`).test(document.querySelector('[data-kost-i-dag-vaegt]')?.textContent || ''), VAEGT[i], { timeout: 15000 })
      await kort.getByRole('button', { name: 'Frokost: spist som planlagt' }).click()
      await kort.getByText(/Frokost gemt|Spist: Frokost/).first().waitFor()
      const tal = (await kort.locator('[data-kost-i-dag-tal]').innerText()).replace(/\s+/g, ' ')
      krav(/I dag [1-9][\d.]* af [\d.]+ kcal/.test(tal), `${dag}: dagens tal rykkede ikke efter måltidet: ${tal}`)
      const vtekst = (await kort.locator('[data-kost-i-dag-vaegt]').innerText()).replace(/\s+/g, ' ')
      if (i === 0) krav(!/Snit 7 dage/.test(vtekst), `${dag}: snit vist ved én vejning: ${vtekst}`)
      if (i === 6) {
        console.log('DAG7:', tal, '|', vtekst, '|', (await kort.innerText()).replace(/\s+/g, ' ').slice(0, 400))
        krav(/Vægt: 81,4 kg/.test(vtekst) && /Snit 7 dage: 81,6 kg/.test(vtekst), `ugens vægt er ikke 81,6: ${vtekst}`)
        krav(/af [\d.]+ kcal/.test(tal), 'kostmålet mangler')
        krav(await page.evaluate(() => document.documentElement.scrollWidth <= 391), 'vandret scroll ved 390 px')
      }
      await ctx.close()
    }
    const rows = mock.table('weight_logs').filter(r => r.athlete_id === ATHLETE_ID)
    krav(rows.length === 7, `forventede 7 vægtlogs, fandt ${rows.length}`)
    krav(mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID).length === 7, 'forventede 7 måltidslogs')
    krav(!fejl.length, `browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main().then(() => { console.log('GRØN', MOERK ? 'mørk' : 'lys'); process.exit(0) }, e => { console.error('FEJL:', e.message); process.exit(1) })
