// ORDRE 3335: viser Enkel visning "Ugen: X af Y pas" med samme tal som fuld Hjem, i lys og mørk ved 390 px?
// Mock, syntetisk atlet 390 px; samme linje læses først i Enkel, så i fuld Hjem.
// Egen kørsel: E2E_VITE_PORT=5335 E2E_MOCK_PORT=8335 VITE_SUPABASE_URL=http://127.0.0.1:8335 node e2e/enkel-fremgang-3335.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
import fs from 'node:fs'
const SKAERM = process.env.SKAERM_MAPPE
async function until(fn, timeout = 20000) {
  const end = Date.now() + timeout
  for (;;) {
    const v = await fn(); if (v) return v
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}

async function laes(browser, enkel, scheme) {
  const seed = buildSeed({ now: FAST })
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme })
  await ctx.addInitScript(({ id, enkel }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  try {
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const sel = enkel ? '[data-enkel-fremgang]' : '[data-week-sessions]'
    await page.locator(enkel ? '[data-enkel-visning]' : '[data-home-session-details], [data-week-sessions]').first().waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(2000)
    const n = await page.locator(sel).count()
    const tekst = n ? (await page.locator(sel).first().textContent()).trim() : ''
    const tal = (tekst.match(/Ugen: \d+ af \d+ pas/) || [''])[0]
    if (enkel && SKAERM) { fs.mkdirSync(SKAERM, { recursive: true }); await page.screenshot({ path: `${SKAERM}/enkel-${scheme}.png` }) }
    const bredde = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    return { n, tal, bredde, fejl }
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const r = {}
  try {
    for (const scheme of ['light', 'dark']) { r[`enkel-${scheme}`] = await laes(browser, true, scheme) }
    r.fuld = await laes(browser, false, 'light')
  } finally { await browser.close(); await vite.stop() }
  console.log('RESULTAT ' + JSON.stringify(r))
  for (const k of ['enkel-light', 'enkel-dark']) {
    assert.equal(r[k].n, 1, `${k}: én ugelinje`)
    assert.match(r[k].tal, /^Ugen: \d+ af \d+ pas$/)
    assert.equal(r[k].tal, r.fuld.tal, `${k}: samme tal som fuld Hjem`)
    assert.ok(r[k].bredde, `${k}: ingen sidelæns rulning ved 390 px`)
    assert.deepEqual(r[k].fejl, [])
  }
  console.log('enkel-fremgang-3335: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
