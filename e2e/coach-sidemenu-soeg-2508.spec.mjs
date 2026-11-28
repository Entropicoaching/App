// ORDRE 2508 · coachens sidemenu faar et soegefelt over 12 atleter (kun desktop); ved 390 px er menuen uaendret.
// Seed: coach-fuldt-hold-2491 (15 syntetiske atleter). Koersel:
// E2E_VITE_PORT=5508 E2E_MOCK_PORT=8998 VITE_SUPABASE_URL=http://127.0.0.1:8998 [E2E_BREDDE=1280] [E2E_TEMA=lys] node e2e/coach-sidemenu-soeg-2508.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { seed } from './coach-fuldt-hold-2491.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const DESKTOP = process.env.E2E_BREDDE === '1280'
const LYS = process.env.E2E_TEMA === 'lys'
const LABEL = `${DESKTOP ? 1280 : 390}${LYS ? '-lys' : '-moerk'}`
const FAST = new Date('2026-11-28T08:00:00Z')

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: DESKTOP ? { width: 1280, height: 800 } : { width: 390, height: 844 }, colorScheme: LYS ? 'light' : 'dark' })
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(m.text()) })
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL)
    if (LYS) { await page.evaluate(() => localStorage.setItem('entropi:tema', 'lys')); await page.reload() }
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag] [data-coach-action]').first().waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(1500)
    const menu = page.locator('aside')
    const felt = menu.getByRole('searchbox', { name: 'Søg efter atletnavn' })
    // Atletraekke: nav > div med avatar og to tekstlinjer (navn og Uge N); menupunkterne har svg og span.
    const raekker = menu.locator('xpath=.//nav/div[div[2]/div[2]]')
    if (!DESKTOP) {
      assert.equal(await felt.count(), 0, 'ved 390 px har menuen ingen soegning')
      await page.screenshot({ path: join(process.env.E2E_2508_OUT || OUT_DIR, `coach-sidemenu-soeg-2508-${LABEL}.png`) })
    } else {
      await felt.waitFor({ state: 'visible', timeout: 10000 })
      const alle = await raekker.count()
      assert.equal(alle, 15, `15 atleter i menuen, fandt ${alle}`)
      await felt.fill('BRAVO')
      assert.equal(await raekker.count(), 1, 'BRAVO (store bogstaver) giver 1 atlet')
      assert.match(await raekker.first().innerText(), /Atlet B./)
      await felt.fill('  alfa ')
      assert.equal(await raekker.count(), 1)
      await felt.fill('zzz')
      assert.equal(await raekker.count(), 0)
      assert.equal(await menu.getByText('Ingen match').count(), 1)
      await page.screenshot({ path: join(process.env.E2E_2508_OUT || OUT_DIR, `coach-sidemenu-soeg-2508-${LABEL}.png`) })
      await felt.fill('')
      assert.equal(await raekker.count(), 15)
      await felt.fill('Echo')
      await raekker.first().click()
      await page.waitForTimeout(800)
      assert.match(await page.locator('main, body').first().innerText(), /Echo/)
    }
    const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `ingen vandret scroll, fandt ${bred}px`)
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: ${LABEL}`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-sidemenu-soeg-2508.spec.mjs')) main()
