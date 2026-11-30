// ORDRE 2640: Dagens pas følger temaet (lys og mørk) som Hjem og Kost, 390 px. Tema sættes som appen læser det (?tema=lys i localStorage).
// Kør: E2E_VITE_PORT=5638 E2E_MOCK_PORT=8938 VITE_SUPABASE_URL=http://127.0.0.1:8938 node e2e/atlet-lyst-pas-2638.spec.mjs
import { join } from 'node:path'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const OUT_DIR = 'C:/Users/nugga/Hara/plan/2640'
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const lum = (c) => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const kontrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const rgb = (s) => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number)
try {
  for (const tema of ['lys', 'moerk']) {
    const s = buildSeed({ withLogs: true }); s.tables.exercise_logs = []
    const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    const maal = async (side, sel) => {
      const r = await page.evaluate((q) => {
        const el = document.querySelector(q) || document.body
        const bag = (e) => { for (let n = e; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (c && !/rgba\(.*, 0\)|transparent/.test(c)) return c } return getComputedStyle(document.body).backgroundColor }
        const cs = getComputedStyle(el)
        return { bg: bag(el), tekst: cs.color, attr: document.documentElement.getAttribute('data-tema') }
      }, sel)
      const k = kontrast(rgb(r.bg), rgb(r.tekst))
      console.log(`${tema} ${side}: bg ${r.bg}, tekst ${r.tekst}, kontrast ${k.toFixed(2)}, data-tema=${r.attr}`)
      return { ...r, k }
    }
    try {
      await page.goto(APP_URL + (tema === 'lys' ? '?tema=lys' : '?tema=moerk'))
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByRole('button', { name: /Start dagens pas/ }).first().waitFor({ state: 'visible', timeout: 25000 })
      const hjem = await maal('Hjem', 'body')
      await page.screenshot({ path: join(OUT_DIR, `2640-hjem-${tema}.png`) })
      await page.getByRole('button', { name: 'Kost', exact: true }).first().click().catch(() => {})
      await page.waitForTimeout(800)
      const kost = await maal('Kost', 'body')
      await page.getByRole('button', { name: 'Hjem', exact: true }).first().click().catch(() => {})
      await page.getByRole('button', { name: /Start dagens pas/ }).first().click({ timeout: 25000 })
      await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible' })
      const pas = await maal('Dagens pas', '.e2-session')
      await page.screenshot({ path: join(OUT_DIR, `2640-pas-${tema}.png`) })
      kraev(pas.bg === hjem.bg, `${tema}: Dagens pas har samme baggrund som Hjem (${pas.bg} mod ${hjem.bg})`)
      kraev(pas.k >= 4.5, `${tema}: tekst i Dagens pas har kontrast mindst 4,5 (${pas.k.toFixed(2)})`)
      const knapper = await page.evaluate(() => [...document.querySelectorAll('.e2-session button:not(:disabled), .e2-session input')].filter(e => e.offsetParent).map(e => { const c = getComputedStyle(e); return [e.textContent.trim().slice(0, 20) || e.getAttribute('data-field') || e.tagName, c.backgroundColor, c.color] }))
      const daarlige = knapper.filter(([, b, t]) => /rgba\(.*, 0\)/.test(b) ? false : kontrast(rgb(b), rgb(t)) < 4.5)
      kraev(daarlige.length === 0, `${tema}: knapper og felter har kontrast mindst 4,5 ${JSON.stringify(daarlige.slice(0, 4))}`)
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: Dagens pas følger temaet')
