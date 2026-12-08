// ORDRE 3264: ser atleten i Enkel visning, at coachen har svaret på hendes video, og åbner hun svaret med højst to tryk?
// Mock, syntetisk atlet 390 px, ét ulæst videosvar. Tryk: 1 på linjen (åbner Beskeder), 2 på videolinjen.
// Egen kørsel: E2E_VITE_PORT=5264 E2E_MOCK_PORT=8264 VITE_SUPABASE_URL=http://127.0.0.1:8264 node e2e/enkel-video-3264.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const SVARTEKST = 'Flot bane, hold farten i rep 2'
async function until(fn, timeout = 20000) {
  const end = Date.now() + timeout
  for (;;) {
    const v = await fn(); if (v) return v
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  let resultat
  try {
    const seed = buildSeed({ now: FAST, withAnalyzedVideo: true })
    const v = seed.tables.video_analyses[0] ?? null
    assert.ok(v, 'seed har ikke en video')
    Object.assign(v, { status: 'shared', athlete_seen_at: null, shared_at: '2026-12-02T07:00:00Z',
      athlete_feedback: { reply: [{ text: SVARTEKST }] } })
    const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    try {
      await page.clock.setFixedTime(FAST)
      await page.goto(APP_URL, { timeout: 90000 })
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
      await page.waitForTimeout(2000)
      const linje = page.locator('[data-ny-besked]')
      const synlig = await linje.count()
      const tekst = synlig ? (await linje.first().textContent()).trim() : ''
      let tryk = 0, aabnet = false
      if (synlig > 0) {
        await linje.first().click(); tryk++
        await page.getByRole('button', { name: /^Video ·/ }).first().click(); tryk++
        await page.waitForTimeout(1000)
        aabnet = (await page.locator('body').innerText()).includes(SVARTEKST) || await page.getByRole('button', { name: 'Åbn videofeedback' }).count() > 0
      }
      resultat = { synlig, tekst, tryk, aabnet, fejl }
    } finally { await ctx.close(); await mock.close?.() }
  } finally { await browser.close(); await vite.stop() }
  console.log('RESULTAT ' + JSON.stringify(resultat))
  assert.ok(resultat.synlig > 0, 'Enkel visning siger med ord, at coachen har skrevet')
  assert.match(resultat.tekst, /Coachen har svaret på din video/)
  assert.ok(resultat.tryk <= 2, 'højst to tryk')
  assert.ok(resultat.aabnet, 'videosvaret er åbent efter to tryk')
  assert.deepEqual(resultat.fejl, [])
  console.log('enkel-video-3264: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
