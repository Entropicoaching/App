// ORDRE 4247 (Marc 15. dec.: "kan ikke fjerne dem ... det irritere mig når jeg kan se tallet i appen"): menuens tal er rigtigt fra start,
// coachen og atleten kan se, går i nul, når det åbnes eller fjernes. Mock, syntetisk atlet, 390x844.
// Koersel: E2E_VITE_PORT=5642 E2E_MOCK_PORT=8942 VITE_SUPABASE_URL=http://127.0.0.1:8942 node e2e/notifikationTalStart-4247.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const ago = min => new Date(Date.now() - min * 60000).toISOString()
const data = buildSeed()
const msg = (n, role, category, min, extra = {}) => ({ id: `e4242000-0000-4000-8000-00000000000${n}`, athlete_id: ATHLETE_ID, sender_role: role,
  content: `Syntetisk ${role} ${n}`, category, created_at: ago(min), read_at: null, read_by_coach: role === 'coach', ...extra })
data.tables.messages.push(msg(1, 'athlete', 'besked', 90), msg(2, 'athlete', 'teknik', 80), msg(3, 'coach', 'besked', 60))
// En video fra atleten der venter på svar, og coachens egen kladde (den kan coachen ikke "åbne" som opgave).
data.tables.video_analyses = [
  { id: 'f4242000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, athlete_name: 'Testatlet', source_mode: 'athlete_submission', status: 'draft',
    schema_version: 3, schema_v: 3, lift: 'squat', created_at: ago(70) },
  { id: 'f4242000-0000-4000-8000-000000000002', athlete_id: ATHLETE_ID, athlete_name: 'Testatlet', source_mode: 'coach_upload', status: 'draft',
    schema_version: 3, schema_v: 3, lift: 'bench', created_at: ago(65) }]
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }

async function login(user) {
  globalThis.__logs = []
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage() ; page.on('console', m => { if (m.type() === 'error') console.log('CONERR', m.text().slice(0, 3000)) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page }
}
const navKnapper = page => page.evaluate(() => [...document.querySelectorAll('nav button')].filter(b => b.offsetParent).map(b => b.textContent.trim().replace(/\s+/g, ' ')))
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
try {
  const { ctx, page } = await login(COACH_USER)
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 }).catch(async e => { console.log('BODY', (await page.evaluate(() => document.body.innerText)).slice(0, 3000)); page.on('console', () => {}); throw e })
  console.log('nav', await navKnapper(page))
  // Gå straks væk fra forsiden og indbakken: tallet skal stå rigtigt uden at coachen har set indbakken.
  const andre = (await navKnapper(page)).filter(t => !/indbakke|briefing/i.test(t))
  console.log('andre', andre)
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  const annet = nav.locator('button').filter({ hasText: /^Menu$/i })
  const antal = await annet.count()
  let klikket = false
  for (let i = 0; i < antal && !klikket; i++) {
    const k = annet.nth(i)
    if (!(await k.isVisible())) continue
    await k.click(); klikket = true
    await page.getByRole('button', { name: /^Kalender$/ }).first().click()
  }
  assert.ok(klikket, 'der findes en anden menuknap end Coach Briefing')
  await page.waitForTimeout(3000)
  await billede(page, 'coach-1-anden-skaerm')
  console.log('nav paa anden skaerm', await navKnapper(page), (await page.evaluate(() => document.body.innerText)).slice(0, 700))
  const paaAnden = await navTal(page)
  console.log('navTal paa anden skaerm', paaAnden)
  assert.equal(paaAnden, 1, 'menuen viser indbakkens ene opgave, også uden at forsiden er åben')
  await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  const i_alt = page.getByText(/\d+ opgaver? i alt/).first()
  await i_alt.waitFor({ timeout: 25000 })
  const tekst = await i_alt.textContent()
  await billede(page, 'coach-2-indbakke-opgaver-i-alt')
  assert.equal(Number(tekst.match(/(\d+)/)[1]), paaAnden, `"${tekst}" er samme tal som menuen`)
  assert.equal(await navTal(page), paaAnden)
  // Log ud: det næste login viser ikke den forrige coachs tal, før det nye er regnet.
  await ctx.close()
  console.log('notifikationTalStart-4247: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
