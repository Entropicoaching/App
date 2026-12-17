// ORDRE 2554 (rettet i 4353): coachen ser "Læst" paa de beskeder og delte videosvar, atleten har laest (ordre 3917/3934: ét ord, "Set" findes ikke mere).
// Tiden er last: E2E_NU (ISO, standard 2026-12-10T23:30:00+01:00) bruges baade til testdata og som browserens Date. Koer ogsaa med E2E_NU=2026-12-11T00:30:00+01:00.
// Koersel: E2E_VITE_PORT=5554 E2E_MOCK_PORT=8954 VITE_SUPABASE_URL=http://127.0.0.1:8954 node e2e/coach-laest-set-2554.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const NU = Date.parse(process.env.E2E_NU || '2026-12-10T23:30:00+01:00')
const ago = min => new Date(NU - min * 60000).toISOString()
const data = buildSeed()
const coachMsg = (n, min, readAt) => ({ id: `c5540000-0000-4000-8000-00000000000${n}`, athlete_id: ATHLETE_ID, sender_role: 'coach',
  content: `Syntetisk coachbesked ${n}`, category: 'besked', created_at: ago(min), read_at: readAt, read_by_coach: true })
data.tables.messages.push(coachMsg(1, 300, ago(280)), coachMsg(2, 200, ago(100)))
data.tables.video_analyses = [1, 2].map(n => ({ id: `d5540000-0000-4000-8000-00000000000${n}`, athlete_id: ATHLETE_ID, athlete_name: 'Testatlet',
  source_mode: 'coach_upload', status: 'shared', schema_version: 3, schema_v: 3, lift: 'squat', created_at: ago(n === 1 ? 250 : 150),
  athlete_seen_at: ago(50), athlete_feedback: { works: [{ text: `Syntetisk svar ${n}` }] } }))
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage()
    await page.addInitScript(nu => { const Real = Date, skift = nu - Real.now()
      class FastDato extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + skift) } static now() { return Real.now() + skift } }
      globalThis.Date = FastDato }, NU)
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 25000 })
    await page.getByRole('button', { name: /Beskeder/ }).first().click({ timeout: 25000 })
    await page.locator('ol > li[data-key^="message:"]').first().waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(1000)
    const etiketter = await page.locator('ol > li > button').allInnerTexts()
    const count = ord => etiketter.filter(t => t.split(' · ').includes(ord)).length
    const maerker = etiketter.filter(t => /^(Coach|Video)/.test(t))
    assert.equal(maerker.length, 4, `${tema}: fire punkter i traaden: ${JSON.stringify(etiketter)}`)
    assert.equal(count('Læst'), 4, `${tema}: Læst paa alle fire laeste punkter: ${JSON.stringify(etiketter)}`)
    assert.equal(count('Set'), 0, `${tema}: ordet Set bruges ikke: ${JSON.stringify(etiketter)}`)
    assert.equal(count('Ikke læst endnu'), 0, `${tema}: intet er ulaest: ${JSON.stringify(etiketter)}`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overloeb`)
    console.log(tema, JSON.stringify(etiketter)); await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('coach-laest-set-2554: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
