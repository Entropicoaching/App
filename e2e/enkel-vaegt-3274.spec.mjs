// ORDRE 3274: kan atleten i Enkel visning logge vaegt og dagsform? Maaling foerst. Mock, 390 px, syntetisk atlet, Enkel til/fra.
// Egen koersel: E2E_VITE_PORT=5274 E2E_MOCK_PORT=8274 VITE_SUPABASE_URL=http://127.0.0.1:8274 node e2e/enkel-vaegt-3274.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const flad = t => t.replace(/\s+/g, ' ').trim()

async function maal(browser, enkel) {
  const mock = createMockSupabase(buildSeed({ now: FAST })); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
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
    await page.locator(enkel ? '[data-enkel-visning]' : '[data-u9-pas]').waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(2000)
    const hjem = flad(await page.locator('body').innerText())
    const knapper = await page.locator('button').evaluateAll(l => l.map(b => (b.getAttribute('aria-label') || b.innerText || '').trim()).filter(Boolean))
    const faner = {}
    if (enkel) for (const navn of ['Fremgang', 'Program', 'Mig']) {
      await page.getByRole('button', { name: navn, exact: true }).first().click().catch(() => {}); await page.waitForTimeout(1500)
      const t = flad(await page.locator('body').innerText()); faner[navn] = { vaegt: /Gem vægt|Din kropsvægt/.test(t), dagsform: /Udfyld dagsform|Dagsform/.test(t) }
    }
    let gemt = null
    if (enkel) {
      await page.getByRole('button', { name: 'Hjem', exact: true }).first().click(); await page.waitForTimeout(1500)
      // Vaegt: ét tryk paa Vaegt i dag, felt, Gem.
      await page.getByRole('button', { name: 'Vægt i dag' }).click()
      await page.getByLabel('Vægt (kg)').fill('81,6')
      await page.getByRole('button', { name: 'Gem', exact: true }).click()
      let skridt = 0
      const klar = async () => { skridt += 1; await page.clock.setFixedTime(new Date(FAST.getTime() + skridt * 20000)); await klar2() }
      const klar2 = () => page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.innerText === 'Luk' && !b.disabled), null, { timeout: 20000 })
      await klar()
      await page.getByRole('button', { name: 'Luk' }).click().catch(() => {})
      // Dagsform: ét tryk paa Dagsform, svar, Gem.
      await page.getByRole('button', { name: 'Dagsform', exact: true }).click()
      for (const [navn, v] of [['Energi', 4], ['Motivation', 4], ['Stress', 2], ['Ømhed', 2]]) await page.getByRole('button', { name: `${navn} ${v}`, exact: true }).click()
      await page.getByRole('button', { name: 'Gem', exact: true }).click()
      await klar()
      gemt = { dagsform: mock.table('readiness_logs').length, vaegt: mock.table('weight_logs').map(r => r.weight), fejl: [...fejl] }
    }
    return { gemt, faner, enkel, hjem, knapper, fejl, vaegt: await page.locator('[data-weight-input], input[aria-label*="ægt" i]').count(),
      dagsform: await page.getByText(/dagsform/i).count() }
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser(); const r = []
  try { for (const enkel of [false, true]) r.push(await maal(browser, enkel)) } finally { await browser.close(); await vite.stop() }
  const e = r.find(x => x.enkel).gemt
  assert.ok(e && e.vaegt.length === 1 && Math.abs(Number(e.vaegt[0]) - 81.6) < 0.01, `vaegt gemt i Enkel visning: ${JSON.stringify(e)}`)
  assert.equal(e.dagsform, 1, 'dagsform gemt i Enkel visning')
  assert.deepEqual(r.find(x => x.enkel).fejl, [], 'ingen browserfejl')
  assert.ok(r.find(x => !x.enkel).vaegt > 0, 'Hjem uden Enkel har vaegtfelt')
  for (const x of r) console.log(`MAAL enkel=${x.enkel} vaegtfelt=${x.vaegt} knapper: ${x.knapper.join(' | ').slice(0, 300)}
  faner: ${JSON.stringify(x.faner)}
  gemt: ${JSON.stringify(x.gemt)}`)
  console.log('enkel-vaegt-3274: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
