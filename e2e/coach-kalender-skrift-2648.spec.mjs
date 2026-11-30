// ORDRE 2648 · coachens Kalender har ingen tekst under 11 px. Mål og krav i 390 og 1280 px, lys og mørk. Kun syntetiske atleter.
// Kørsel: E2E_VITE_PORT=5648 E2E_MOCK_PORT=8948 VITE_SUPABASE_URL=http://127.0.0.1:8948 [E2E_BREDDE=1280] [E2E_TEMA=lys] [E2E_MAAL=1] node e2e/coach-kalender-skrift-2648.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const DESKTOP = process.env.E2E_BREDDE === '1280'
const LYS = process.env.E2E_TEMA === 'lys'
const LABEL = `${DESKTOP ? 1280 : 390}${LYS ? '-lys' : '-moerk'}`
const MAAL_KUN = process.env.E2E_MAAL === '1'

async function main() {
  const mock = createMockSupabase(buildSeed({ withLogs: true }))
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: DESKTOP ? { width: 1280, height: 900 } : { width: 390, height: 844 }, colorScheme: LYS ? 'light' : 'dark' })
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    await page.goto(APP_URL + (LYS ? '?tema=lys' : '?tema=moerk'))
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.waitForTimeout(3000)
    const kal = DESKTOP ? page.getByText('Kalender', { exact: true }).locator('visible=true').first() : page.getByRole('button', { name: 'Kalender', exact: true }).first()
    if (!(await kal.isVisible().catch(() => false))) {
      for (const n of [/Menu/i, /Mere/i, /Åbn/i]) { const b = page.getByRole('button', { name: n }).first(); if (await b.isVisible().catch(() => false)) { await b.click(); await page.waitForTimeout(400); if (await kal.isVisible().catch(() => false)) break } }
    }
    await kal.click({ timeout: 15000 })
    await page.waitForTimeout(2500)
    const res = await page.evaluate(() => {
      const rod = [...document.querySelectorAll('h1,h2')].find(h => /Overblik|Kalender/.test(h.textContent))
      const maal = []
      for (const el of document.querySelectorAll('body *')) {
        if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue
        const tekst = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim()
        if (!tekst) continue
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue
        maal.push({ px: parseFloat(getComputedStyle(el).fontSize), tekst: tekst.slice(0, 30), tag: el.tagName, overflow: el.scrollWidth > el.clientWidth + 1 })
      }
      return { h: [...document.querySelectorAll('h1,h2')].map(h => h.textContent.trim().slice(0, 30)).join('/'), rod: !!rod, maal, idag: document.querySelectorAll('[data-calendar-current-week],[aria-current="date"]').length, bred: document.documentElement.scrollWidth - window.innerWidth }
    })
    const sorteret = [...res.maal].sort((a, b) => a.px - b.px)
    console.log(`${LABEL}: ${res.maal.length} tekster, mindste ${sorteret[0]?.px} px (${sorteret.slice(0, 3).map(m => `${m.px} "${m.tekst}"`).join(' | ')}), streg-på-dagen ${res.idag}, vandret ${res.bred}px, overskrifter ${res.h}`)
    await page.screenshot({ path: join(process.env.E2E_2648_OUT || OUT_DIR, `coach-kalender-skrift-2648-${LABEL}.png`) })
    if (!MAAL_KUN) {
      assert.ok(res.rod, 'kalenderen vises')
      assert.ok(sorteret[0].px >= 11, `mindste skrift er ${sorteret[0].px} px: ${JSON.stringify(sorteret.slice(0, 5))}`)
      assert.ok(res.idag >= 1, 'stregen på dagen findes')
      assert.ok(res.bred <= 0, `ingen vandret scroll, ${res.bred}px`)
      assert.deepEqual(fejl, [])
      console.log(`GRØN: ${LABEL}`)
    }
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-kalender-skrift-2648.spec.mjs')) main()
