// ORDRE 2646: mindste beregnede skrift i coachens videogennemgang ved 390 og 1280 px.
// Kør: E2E_VITE_PORT=5646 E2E_MOCK_PORT=8946 VITE_SUPABASE_URL=http://127.0.0.1:8946 node e2e/maal-skrift-2646.spec.mjs [foer|efter]
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
const mærke = process.argv[2] || 'efter'
const mock = createMockSupabase(buildSeed({ withMeasuredVideo: true })); await mock.listen(MOCK_PORT)
const vite = await startVite(); const browser = await launchBrowser()
try {
  for (const [bredde, hoejde] of [[390, 844], [1280, 800]]) {
    for (const tema of ['lys', 'moerk']) {
      const ctx = await browser.newContext({ viewport: { width: bredde, height: hoejde }, hasTouch: bredde < 600 })
      const page = await ctx.newPage()
      await page.goto(APP_URL + '?tema=' + tema)
      await page.locator('#athlete-auth-email').fill(COACH_USER.email)
      await page.locator('#athlete-auth-password').fill(COACH_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByRole('button', { name: /Video venter på feedback/ }).first().click({ timeout: 20000 })
      const dialog = page.getByRole('dialog'); await dialog.waitFor({ state: 'visible' })
      await dialog.getByText(/3 reps/).first().waitFor({ state: 'visible' })
      await page.waitForTimeout(600)
      const r = await page.evaluate(() => {
        const d = document.querySelector('[role=dialog]'); const ud = []
        const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT)
        for (let n; (n = w.nextNode());) { if (!n.textContent.trim()) continue; const e = n.parentElement; if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') continue
          ud.push([parseFloat(getComputedStyle(e).fontSize), n.textContent.trim().slice(0, 40)]) }
        ud.sort((a, b) => a[0] - b[0])
        const afskaaret = [...d.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && getComputedStyle(e).overflowX !== 'auto' && getComputedStyle(e).overflowX !== 'scroll').length
        return { mindste: ud[0], antalUnder11: ud.filter(x => x[0] < 11).length, afskaaret, sideBredde: document.documentElement.scrollWidth }
      })
      console.log(mærke, bredde, tema, JSON.stringify(r))
      if (tema === 'moerk' || bredde === 390) await page.screenshot({ path: join(OUT_DIR, `2646-${mærke}-${bredde}-${tema}.png`) })
      await ctx.close()
    }
  }
} finally { await browser.close(); await vite.close?.() ; process.exit(0) }
