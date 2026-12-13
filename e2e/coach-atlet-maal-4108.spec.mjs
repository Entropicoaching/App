// ORDRE 4108 · coachens atletside viser atletens mål og stævne fra athlete_goals_v1 i én linje. 390 px mørk.
// Kørsel: E2E_VITE_PORT=5408 E2E_MOCK_PORT=8408 VITE_SUPABASE_URL=http://127.0.0.1:8408 node e2e/coach-atlet-maal-4108.spec.mjs
// E2E_HIDE_TABLES=athlete_goals_v1 viser, at linjen ikke findes uden tabellen.
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { seed as seed2566 } from './coach-forside-overblik-2566m.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const FAST = Date.parse('2026-11-28T08:00:00Z')
const skjult = (process.env.E2E_HIDE_TABLES || '').split(',').includes('athlete_goals_v1')
export function seed() {
  const data = seed2566(), t = data.tables
  const alfa = t.athletes.find(x => x.name === 'Atlet Alfa')
  t.athlete_goals_v1 = [{ athlete_id: alfa.id, goal: 'cut', weight_class: 83, competition_date: '2027-03-14', target_weight: null,
    updated_at: new Date(FAST - 86400000).toISOString() }]
  return data
}
async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
    await page.clock.setFixedTime(new Date(FAST))
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-u11-atlet]').first().waitFor({ state: 'attached', timeout: 30000 })
    await page.waitForTimeout(1500)
    await page.getByRole('button', { name: 'Åbn programmet for Atlet Alfa' }).click()
    await page.waitForTimeout(2000)
    await page.getByRole('tab', { name: /^Oversigt/ }).or(page.getByRole('button', { name: /^Oversigt$/ })).first().click()
    await page.waitForTimeout(2000)
    const linjer = await page.locator('[data-coach-atlet-maal]').allInnerTexts()
    console.log('LINJER:', JSON.stringify(linjer))
    if (skjult) {
      if (linjer.length) throw new Error('linje uden tabel: ' + linjer.join(' | '))
    } else {
      if (linjer.length !== 1 || linjer[0] !== 'Atletens mål: Vægttab · stævne 14.03.2027') throw new Error('forkert linje: ' + linjer.join(' | '))
      const el = page.locator('[data-coach-atlet-maal]').first()
      await el.evaluate(node => { for (let d = node.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true })
      await el.scrollIntoViewIfNeeded()
      await page.screenshot({ path: join(OUT_DIR, '4108-coach-maal-390.png') })
    }
    console.log('OK')
  } catch (err) { console.error('FEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-atlet-maal-4108.spec.mjs')) main()
