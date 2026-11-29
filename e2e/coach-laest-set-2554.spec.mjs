// ORDRE 2554: coachen ser "Læst" paa sin nyeste besked og "Set" paa sit nyeste delte videosvar (mock, syntetisk atlet, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5554 E2E_MOCK_PORT=8954 VITE_SUPABASE_URL=http://127.0.0.1:8954 node e2e/coach-laest-set-2554.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const ago = min => new Date(Date.now() - min * 60000).toISOString()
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
    assert.equal(count('Læst'), 1, `${tema}: Læst præcis én gang: ${JSON.stringify(etiketter)}`)
    assert.equal(count('Set'), 1, `${tema}: Set præcis én gang: ${JSON.stringify(etiketter)}`)
    const nyesteBesked = etiketter.filter(t => t.startsWith('Coach')).at(-1), nyesteVideo = etiketter.filter(t => t.startsWith('Video')).at(-1)
    assert.ok(nyesteBesked.includes('Læst') && nyesteVideo.includes('Set'), `${tema}: markeringerne står på de nyeste`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overloeb`)
    console.log(tema, JSON.stringify(etiketter)); await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('coach-laest-set-2554: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
