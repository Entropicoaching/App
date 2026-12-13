// ORDRE 4091 · Noter ét tryk fra coachens forside. Genbruger 2566m-seed (syntetiske atleter), 390 px, fast tid.
// Koersel: E2E_VITE_PORT=5591 E2E_MOCK_PORT=8991 VITE_SUPABASE_URL=http://127.0.0.1:8991 E2E_HIDE_TABLES=... E2E_4091_OUT=<mappe> node e2e/coach-noter-forside-4091.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { seed } from './coach-forside-overblik-2566m.spec.mjs'
import { COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const FAST = Date.parse('2026-11-28T08:00:00Z')
async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const out = process.env.E2E_4091_OUT || OUT_DIR
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    await page.clock.setFixedTime(new Date(FAST))
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-u11-atlet]').first().waitFor({ state: 'attached', timeout: 30000 })
    await page.waitForTimeout(2500)
    const knapper = await page.locator('[data-4091-noter]').count()
    assert.equal(knapper, 15, 'Noter-knap på hver af de 15 rækker')
    await page.locator('[data-4091-noter]').first().scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(out, 'forside-noter-knap-390.png') })
    await page.getByRole('button', { name: 'Noter for Atlet Foxtrot' }).click()
    await page.waitForFunction(() => !document.querySelector('[data-u11-atlet]'), null, { timeout: 20000 }); await page.waitForTimeout(1500)
    assert.equal(await page.locator('[data-u11-atlet]').count(), 0, 'atletens profil er åben')
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(out, 'noter-aaben-390.png') })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 0, 'ingen vandret scroll')
    assert.deepEqual(fejl, [])
    console.log('GRØN')
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-noter-forside-4091.spec.mjs')) main()
