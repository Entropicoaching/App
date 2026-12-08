// ORDRE 3260: kan atleten i enkel visning rette ét sæts reps og vægt med højst to tryk, og gemmes det rettede tal?
// (a) efter Pas lavet, (b) før Pas lavet. Mock, syntetisk atlet 390 px.
// Egen kørsel: E2E_VITE_PORT=5260 E2E_MOCK_PORT=8260 VITE_SUPABASE_URL=http://127.0.0.1:8260 node e2e/enkel-ret-3260.spec.mjs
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

async function aabn(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
  return { ctx, page, fejl }
}

// Fra Hjem: tryk 1 = Ret, ret feltet, tryk 2 = opdatér sæt 1. Tæller trykkene (felt-redigering er ikke et tryk).
async function ret(page) {
  let tryk = 0
  await page.locator('[data-enkel-ret]').first().click(); tryk++
  const vaegt = page.getByLabel(/Vægt.*sæt 1|Vægt · .*1$/).first()
  const reps = page.getByLabel(/Reps.*sæt 1|Reps · .*1$/).first()
  await vaegt.waitFor({ state: 'visible', timeout: 15000 })
  await vaegt.fill('75'); await reps.fill('3')
  await page.getByRole('button', { name: /(Log sæt|Gemt ✓, opdatér sæt) · .*1$/ }).first().click(); tryk++
  return tryk
}

const cases = {
  async a(page) {
    await page.locator('[data-enkel-pas-lavet]').first().click()
    await until(async () => logs(mockRef.m).length === 4 || logs(mockRef.m).length >= 1, 30000)
    await page.locator('[data-enkel-lavet]').first().waitFor({ state: 'visible', timeout: 20000 })
    return ret(page)
  },
  async b(page) { return ret(page) },
}
const mockRef = {}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const resultat = []
  try {
    for (const [navn, trin] of Object.entries(cases)) {
      const mock = createMockSupabase(buildSeed()); await mock.listen(MOCK_PORT); mockRef.m = mock
      const { ctx, page, fejl } = await aabn(browser)
      try {
        const tryk = await trin(page)
        const gemt = await until(() => logs(mock).find(r => Number(r.weight) === 75 && r.reps_completed === 3), 15000).catch(() => null)
        resultat.push({ tilfaelde: navn, tryk, rettetGemt: !!gemt, raekker: logs(mock).length, noter: gemt ? gemt.note : null, fejl })
      } finally { await ctx.close(); await mock.close?.() }
    }
  } finally { await browser.close(); await vite.stop() }
  console.log('RESULTAT ' + JSON.stringify(resultat))
  for (const r of resultat) { assert.ok(r.tryk <= 2, `${r.tilfaelde}: højst to tryk`); assert.ok(r.rettetGemt, `${r.tilfaelde}: rettet tal gemt`); assert.deepEqual(r.fejl, []) }
  console.log('enkel-ret-3260: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
