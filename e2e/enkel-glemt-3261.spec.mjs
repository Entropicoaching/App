// ORDRE 3261: kan atleten i enkel visning markere et glemt pas fra en tidligere dag som lavet med højst to tryk,
// og gemmes sættene på gårsdagens pas (ikke dagens)? Mock, syntetisk atlet 390 px, intet log på passet.
// Egen kørsel: E2E_VITE_PORT=5261 E2E_MOCK_PORT=8261 VITE_SUPABASE_URL=http://127.0.0.1:8261 node e2e/enkel-glemt-3261.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const logs = mock => mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID)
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
    const seed = buildSeed()
    const dagens = seed.tables.sessions[0].weekday
    const igaar = dagens > 0 ? dagens - 1 : 6
    seed.tables.sessions[0].weekday = igaar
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
      await page.goto(APP_URL, { timeout: 90000 })
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
      const UGEDAGE = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag']
      const titel = await page.locator('[data-enkel-pas] h3').first().innerText()
      let tryk = 0
      await page.locator('[data-enkel-pas-lavet]').first().click(); tryk++
      await until(() => logs(mock).length >= 4, 30000)
      await page.locator('[data-enkel-lavet]').first().waitFor({ state: 'visible', timeout: 20000 })
      const raekker = logs(mock)
      resultat = { tryk, titelIgaar: titel.startsWith(UGEDAGE[igaar]), raekker: raekker.length,
        exerciseIds: [...new Set(raekker.map(r => r.exercise_id))].length, noter: [...new Set(raekker.map(r => r.note))],
        loggedAt: [...new Set(raekker.map(r => String(r.logged_at).slice(0, 10)))], tablesWithDate: Object.keys(raekker[0] || {}), fejl }
    } finally { await ctx.close(); await mock.close?.() }
  } finally { await browser.close(); await vite.stop() }
  console.log('RESULTAT ' + JSON.stringify(resultat))
  assert.ok(resultat.tryk <= 2, 'højst to tryk')
  assert.ok(resultat.titelIgaar, 'gårsdagens pas står i listen')
  assert.equal(resultat.raekker, 4, 'alle fire sæt gemt')
  assert.deepEqual(resultat.fejl, [])
  console.log('enkel-glemt-3261: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
