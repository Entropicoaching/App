// ORDRE 2647: mindste beregnede skrift i coachens Analyse-fane (390 og 1280 px, lys og moerk).
// Kør: E2E_VITE_PORT=5647 E2E_MOCK_PORT=8947 VITE_SUPABASE_URL=http://127.0.0.1:8947 node e2e/maal-skrift-2647.spec.mjs [navn]
import { join } from 'node:path'
import { COACH_USER, buildSeed } from './fixtures.mjs'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const navn = process.argv[2] || 'maal'
const vite = await startVite(); const browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) for (const bredde of [390, 1280]) {
    const mock = createMockSupabase(buildSeed({ withLogs: true })); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: bredde, height: 900 } })
    const page = await ctx.newPage()
    try {
      await page.goto(APP_URL + '?tema=' + tema)
      await page.locator('#athlete-auth-email').fill(COACH_USER.email)
      await page.locator('#athlete-auth-password').fill(COACH_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      const raekke = page.getByRole('button', { name: /Åbn programmet for Testatlet/ })
      await raekke.waitFor({ state: 'visible', timeout: 15000 }); await raekke.click()
      await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
      await page.getByRole('button', { name: /Analyse$/ }).click()
      await page.getByText('VideoCoach', { exact: false }).first().waitFor({ state: 'visible', timeout: 15000 })
      await page.waitForTimeout(1200)
      const r = await page.evaluate(() => {
        const ud = []
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        for (let n; (n = w.nextNode());) {
          const t = n.textContent.trim(); const e = n.parentElement
          if (!t || !e || !e.offsetParent && !(e instanceof SVGElement)) continue
          const rect = e.getBoundingClientRect(); if (!rect.width) continue
          let px = parseFloat(getComputedStyle(e).fontSize)
          const svg = e.closest('svg'); if (svg && svg.viewBox?.baseVal?.width) px *= svg.getBoundingClientRect().width / svg.viewBox.baseVal.width
          ud.push([Math.round(px * 100) / 100, t.slice(0, 24)])
        }
        ud.sort((a, b) => a[0] - b[0])
        return { lav: ud.filter(x => x[0] < 10.99).slice(0, 8), min: ud[0], under11: ud.filter(x => x[0] < 10.99).length, antal: ud.length, bredde: document.documentElement.scrollWidth, vinduet: innerWidth }
      })
      console.log(`${navn} ${tema} ${bredde}px: mindste ${r.min?.[0]} px ("${r.min?.[1]}"), under 11 px: ${r.under11} af ${r.antal}, scrollWidth ${r.bredde}/${r.vinduet} ${JSON.stringify(r.lav)}`)
      await page.screenshot({ path: join(OUT_DIR, `2647-${navn}-${tema}-${bredde}.png`), fullPage: false })
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
