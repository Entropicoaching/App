// ORDRE 4250 (Marc 15. dec.: "det irritere mig når jeg kan se tallet i appen"): tallet på appens ikon er det samme som appens
// og forsvinder, når alt er set. En stub på navigator.setAppBadge/clearAppBadge skriver hvert kald i localStorage.
// Mock, syntetisk atlet, 390x844.
// Koersel: E2E_VITE_PORT=5650 E2E_MOCK_PORT=8950 VITE_SUPABASE_URL=http://127.0.0.1:8950 node e2e/ikontal-4250.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const ago = min => new Date(Date.now() - min * 60000).toISOString()
const data = buildSeed()
const msg = (n, role, category, min) => ({ id: `e4250000-0000-4000-8000-00000000000${n}`, athlete_id: ATHLETE_ID, sender_role: role,
  content: `Syntetisk ${role} ${n}`, category, created_at: ago(min), read_at: null, read_by_coach: role === 'coach' })
data.tables.messages.push(msg(1, 'athlete', 'besked', 90), msg(2, 'athlete', 'teknik', 80), msg(3, 'coach', 'besked', 60))
// En video fra atleten der venter på svar, og coachens egen kladde (som i 4242 og 4247).
data.tables.video_analyses = [
  { id: 'f4250000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, athlete_name: 'Testatlet', source_mode: 'athlete_submission', status: 'draft',
    schema_version: 3, schema_v: 3, lift: 'squat', created_at: ago(70) },
  { id: 'f4250000-0000-4000-8000-000000000002', athlete_id: ATHLETE_ID, athlete_name: 'Testatlet', source_mode: 'coach_upload', status: 'draft',
    schema_version: 3, schema_v: 3, lift: 'bench', created_at: ago(65) }]
// Coachens push er slået til, så ikonets tal sættes og ikke kun ryddes.
data.tables.coach_push_v1 = [{ coach_id: COACH_USER.id, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00:00', stille_til: '07:00:00' }]
data.tables.coach_push_enheder_v1 = []
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }

async function login(user) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage()
  await page.addInitScript(() => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {}
    const skriv = kald => { try { localStorage.setItem('__ikon', JSON.stringify([...JSON.parse(localStorage.getItem('__ikon') || '[]'), kald])) } catch {} }
    Object.defineProperty(navigator, 'setAppBadge', { configurable: true, value: async n => skriv(n) })
    Object.defineProperty(navigator, 'clearAppBadge', { configurable: true, value: async () => skriv('clear') })
  })
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page }
}
const kald = page => page.evaluate(() => JSON.parse(localStorage.getItem('__ikon') || '[]'))
const nulstilKald = page => page.evaluate(() => localStorage.removeItem('__ikon'))
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
const vent = async (page, test, ms = 15000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (test(await kald(page))) return; await page.waitForTimeout(250) } }

try {
  // Coach 1: ikonet viser menuens tal efter login; log ud rydder det.
  {
    const { ctx, page } = await login(COACH_USER)
    await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
    await vent(page, k => k.some(x => Number.isInteger(x)))
    const tal = await navTal(page), k = await kald(page)
    console.log('coach efter login: menu', tal, 'ikon', JSON.stringify(k))
    if (!(tal > 0)) { await billede(page, "fejl-coach-1"); console.log((await page.evaluate(() => document.body.innerText)).slice(0, 800)) }
    assert.ok(tal > 0, 'coach: menuen viser et tal')
    assert.equal(k.at(-1), tal, 'coach: ikonets tal er menuens tal')
    await billede(page, 'coach-1-ikon-som-menu')
    await nulstilKald(page)
    await page.getByRole('button', { name: /^menu$/i }).last().click()
    const logUd = page.getByRole('button', { name: /^log ud$/i }).last()
    if (!await logUd.isVisible().catch(() => false)) await page.getByText(/^Mere$/i).last().click()
    await logUd.click()
    await page.locator('#athlete-auth-email').waitFor({ timeout: 20000 })
    const ud = await kald(page)
    console.log('coach log ud: ikon', JSON.stringify(ud))
    assert.equal(ud.at(-1), 'clear', 'coach: log ud rydder ikonet')
    await ctx.close()
  }
  // Coach 2: åbn indbakken, ryd opgaverne; sidste kald er clearAppBadge.
  {
    const { ctx, page } = await login(COACH_USER)
    await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
    await vent(page, k => k.some(x => Number.isInteger(x)))
    const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
    await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
    await page.getByRole('button', { name: 'Fjern alle i indbakken' }).waitFor({ timeout: 25000 })
    await billede(page, 'coach-2-indbakke-aaben')
    await page.getByRole('button', { name: 'Fjern alle i indbakken' }).click()
    await vent(page, k => k.at(-1) === 'clear')
    await page.waitForTimeout(1500)
    const k = await kald(page)
    console.log('coach efter Fjern alle: menu', await navTal(page), 'ikon', JSON.stringify(k))
    await billede(page, 'coach-3-ryddet')
    assert.equal(await navTal(page), 0, 'coach: menuen er 0')
    assert.equal(k.at(-1), 'clear', 'coach: sidste kald er clearAppBadge')
    await ctx.close()
  }
  // Atlet: Hjem sætter ikonet til de ulæste coachsvar; Beskeder åben rydder det.
  {
    const { ctx, page } = await login(ATHLETE_USER)
    const fane = page.getByRole('button', { name: /Beskeder/ }).last()
    await fane.waitFor({ timeout: 25000 })
    await vent(page, k => k.some(x => Number.isInteger(x)))
    const foer = await kald(page)
    console.log('atlet Hjem: ikon', JSON.stringify(foer))
    assert.equal(foer.at(-1), 1, 'atlet: ikonet viser den ene ulæste coachbesked')
    await billede(page, 'atlet-1-hjem')
    await fane.click()
    await vent(page, k => k.at(-1) === 'clear')
    await page.waitForTimeout(1500)
    const efter = await kald(page)
    console.log('atlet Beskeder: ikon', JSON.stringify(efter))
    await billede(page, 'atlet-2-beskeder')
    assert.equal(efter.at(-1), 'clear', 'atlet: Beskeder åben rydder ikonet')
    await ctx.close()
  }
  console.log('ikontal-4250: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
