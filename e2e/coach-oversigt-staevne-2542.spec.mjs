// ORDRE 2542 · Coachens række i Dine atleter viser "Stævne om 12 dage" ud fra competition_date.
// Syntetisk coach og atlet, Chromium, fast tid lørdag 2026-11-28. Kørsel:
// E2E_VITE_PORT=5542 E2E_MOCK_PORT=8542 VITE_SUPABASE_URL=http://127.0.0.1:8542 [E2E_TEMA=lys] node e2e/coach-oversigt-staevne-2542.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const LYS = process.env.E2E_TEMA === 'lys'
const LABEL = `390${LYS ? '-lys' : '-moerk'}`
const FAST = new Date('2026-11-28T08:00:00Z')

function seed() {
  const s = buildSeed({ now: FAST })
  s.tables.athletes[0].competition_date = '2026-12-10'
  return s
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: LYS ? 'light' : 'dark' })
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(m.text()) })
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL)
    if (LYS) { await page.evaluate(() => localStorage.setItem('entropi:tema', 'lys')); await page.reload() }
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 30000 })
    const raekke = page.getByRole('button', { name: /Åbn programmet for Testatlet/ })
    const tekst = await raekke.innerText()
    assert.equal(tekst.match(/Stævne om 12 dage/g)?.length, 1, `rækken skal vise nedtællingen én gang, fik: ${tekst}`)
    assert.equal(await page.locator('[data-u11-note]').filter({ hasText: 'Stævne om 12 dage' }).count(), 1, 'nedtællingen står som note på den ene række')
    await page.screenshot({ path: join(process.env.E2E_2542_OUT || OUT_DIR, `coach-oversigt-staevne-2542-${LABEL}.png`), fullPage: false })
    const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `ingen vandret scroll, fandt ${bred}px`)
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: ${LABEL} · række: ${tekst.replace(/\s+/g, ' ')}`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-oversigt-staevne-2542.spec.mjs')) main()
