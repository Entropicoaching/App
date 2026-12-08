// ORDRE 3263: ser atleten i Enkel visning, at coachen har skrevet, og kan hun åbne samtalen og svare med højst to tryk?
// Mock, syntetisk atlet 390 px, én ulæst coachbesked. Tryk: 1 på linjen (åbner Beskeder), 2 på Send.
// Egen kørsel: E2E_VITE_PORT=5263 E2E_MOCK_PORT=8263 VITE_SUPABASE_URL=http://127.0.0.1:8263 node e2e/enkel-besked-3263.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const SVAR = 'Tak, det går fint'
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
    const seed = buildSeed({ now: FAST })
    seed.tables.messages.push({ id: '30000000-0000-4000-8000-000000003265', athlete_id: ATHLETE_ID, sender_role: 'coach',
      content: 'Hej, hvordan går det med knæet?', read_at: null, created_at: '2026-12-02T07:00:00Z' })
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
      let tryk = 0, svaret = false
      if (synlig > 0) {
        await linje.first().click(); tryk++
        await page.locator('[placeholder="Skriv en besked"]').fill(SVAR)
        await page.getByRole('button', { name: 'Send', exact: true }).click(); tryk++
        svaret = !!(await until(() => mock.table('messages').find(m => m.content === SVAR && m.sender_role === 'athlete'), 15000).catch(() => null))
      }
      resultat = { synlig, tekst, tryk, svaret, fejl }
    } finally { await ctx.close(); await mock.close?.() }
  } finally { await browser.close(); await vite.stop() }
  console.log('RESULTAT ' + JSON.stringify(resultat))
  assert.ok(resultat.synlig > 0, 'Enkel visning siger med ord, at coachen har skrevet')
  assert.match(resultat.tekst, /Ny besked fra din coach/)
  assert.ok(resultat.tryk <= 2, 'højst to tryk')
  assert.ok(resultat.svaret, 'svaret nåede messages')
  assert.deepEqual(resultat.fejl, [])
  console.log('enkel-besked-3263: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
