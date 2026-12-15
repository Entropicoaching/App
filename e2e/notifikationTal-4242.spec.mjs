// ORDRE 4242 (Marc 15. dec.: "kan ikke fjerne dem ... det irritere mig når jeg kan se tallet i appen"): hvert ulæst-tal,
// coachen og atleten kan se, går i nul, når det åbnes eller fjernes. Mock, syntetisk atlet, 390x844.
// Koersel: E2E_VITE_PORT=5642 E2E_MOCK_PORT=8942 VITE_SUPABASE_URL=http://127.0.0.1:8942 node e2e/notifikationTal-4242.spec.mjs [billedmappe]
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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page }
}
// Tallet på bundmenuens indbakkeknap (coach). 0, når der ikke står et tal.
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})

try {
  // Coach: tallet står, indbakken åbnes, "Fjern alle i indbakken" (markér alt som set), og tallet er væk, også efter genindlæsning.
  {
    const { ctx, page } = await login(COACH_USER)
    await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
    await page.waitForTimeout(2500)
    const foer = await navTal(page)
    await billede(page, 'coach-1-tal-staar')
    console.log('coach navTal foer', foer)
    assert.ok(foer > 0, 'coach: der står et tal på indbakken før')
    const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
    await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
    await page.getByRole('button', { name: 'Fjern alle i indbakken' }).waitFor({ timeout: 25000 })
    await billede(page, 'coach-2-indbakke-aaben')
    await page.getByRole('button', { name: 'Fjern alle i indbakken' }).click()
    await page.waitForTimeout(2500)
    await billede(page, 'coach-3-fjernet')
    const efter = await navTal(page)
    console.log('coach navTal efter Fjern alle', efter)
    assert.equal(efter, 0, 'coach: tallet er væk efter Fjern alle')
    await page.reload(); await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 }); await page.waitForTimeout(2500)
    assert.equal(await navTal(page), 0, 'coach: tallet kommer ikke igen efter genindlæsning')
    await billede(page, 'coach-4-genindlaest')
    await ctx.close()
  }
  // Atlet: prikken på Beskeder står for coachens ulæste besked og er væk, når samtalen er åbnet.
  {
    const { ctx, page } = await login(ATHLETE_USER)
    const fane = page.getByRole('button', { name: /Beskeder/ }).last()
    await fane.waitFor({ timeout: 25000 }); await page.waitForTimeout(2500)
    const prik = () => fane.evaluate(b => /ulæst|ny/i.test(b.getAttribute('aria-label') || '') || Boolean(b.querySelector('[data-ulaest], [data-unread], .prik, [aria-label*="ulæst" i]')))
    const foer = await prik()
    await billede(page, 'atlet-1-prik-staar')
    console.log('atlet prik foer', foer, await fane.getAttribute('aria-label'))
    await fane.click(); await page.waitForTimeout(3000)
    await billede(page, 'atlet-2-samtale-aaben')
    const efter = await prik()
    console.log('atlet prik efter', efter, await fane.getAttribute('aria-label'))
    assert.equal(efter, false, 'atlet: prikken er væk, når samtalen er åbnet')
    await ctx.close()
  }
  console.log('notifikationTal-4242: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
