// ORDRE 2791: det udfoldede feedbackkort i atletens samtale er højst lige så bredt som skærmen (390 px), lys og mørk, med og uden talesvar.
// Koersel: E2E_VITE_PORT=5791 E2E_MOCK_PORT=8991 VITE_SUPABASE_URL=http://127.0.0.1:8991 node e2e/video-svar-bredde-2791.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, ATHLETE_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FOKUS = 'Syntetisk: brystet op ud af hullet'
const MED_TALE = process.argv.includes('--tale')
const s = buildSeed({ withAnalyzedVideo: true })
const analyse = s.tables.video_analyses[0]
delete analyse.video_path
Object.assign(analyse, { status: 'shared', athlete_seen_at: null, shared_at: new Date().toISOString(),
  athlete_feedback: { focus: [{ text: FOKUS }], works: [{ text: 'Syntetisk: stabil opsætning' }],
    ...(MED_TALE ? { talesvar: { id: '00000000-0000-4000-8000-000000002791', duration_ms: 20000, focus: FOKUS } } : {}) } })
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const maal = () => document.documentElement && (() => {
  const w = window.innerWidth
  const for_brede = [...document.querySelectorAll('body *')].filter(e => {
    const r = e.getBoundingClientRect(); return r.width > 0 && (r.width > w + 0.5 || r.right > w + 0.5)
  }).slice(0, 6).map(e => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''} ${Math.round(e.getBoundingClientRect().width)}px l${Math.round(e.getBoundingClientRect().left)} r${Math.round(e.getBoundingClientRect().right)} [${(e.getAttribute("style")||"").slice(0,140)}]`)
  return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bodySw: document.body.scrollWidth, for_brede }
})()
let fejl = 0
try {
  for (const scheme of ['dark', 'light']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme }); const page = await ctx.newPage()
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.waitForTimeout(2500)
    await page.getByRole('button', { name: /^Beskeder/ }).first().click({ timeout: 25000 })
    await page.waitForFunction(t => document.body.innerText.includes(t), 'Squat', { timeout: 25000 })
    const raekke = page.locator('button[aria-expanded="false"]').filter({ hasText: /Squat|video/i }).first()
    if (await raekke.count()) await raekke.click()
    await page.waitForFunction(t => document.body.innerText.includes(t), FOKUS, { timeout: 20000 })
    const aaben = page.getByRole('button', { name: 'Åbn videofeedback' }).first()
    if (await aaben.isVisible()) await aaben.click()
    await page.waitForTimeout(1500)
    const m = await page.evaluate(maal)
    console.log(`MAAL ${scheme} ${MED_TALE ? 'med' : 'uden'} talesvar: scrollWidth ${m.sw}, clientWidth ${m.cw}, body ${m.bodySw}, for brede: ${JSON.stringify(m.for_brede)}`)
    if (m.sw !== m.cw || m.for_brede.length) fejl++
    if (process.env.SKAERM && scheme === 'dark') await page.screenshot({ path: process.env.SKAERM + `-${MED_TALE ? 'med' : 'uden'}.png` })
    await ctx.close()
  }
  assert.equal(fejl, 0, 'kortet er bredere end skærmen ved 390 px')
  console.log('video-svar-bredde-2791: OK')
} finally {
  await browser.close(); vite.kill?.(); await mock.close?.()
}
process.exit(0)
