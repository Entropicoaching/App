// ORDRE 3372 (F18 i plan 3181): fejler vurderingen af passet på nettet (Enkel visning på Hjem, Hjems egen skriver),
// står "Gemmes, når du er online", og vurderingen ligger i saveFeedbacks kø. Når nettet er tilbage ('online'),
// sendes den én gang. 390 px, lys. Mock, syntetiske data.
// Egen kørsel: E2E_VITE_PORT=5372 E2E_MOCK_PORT=8372 VITE_SUPABASE_URL=http://127.0.0.1:8372 node e2e/pasvurdering-koe-3372.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, SESSION_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const UD = process.env.UD || 'plan3372'
mkdirSync(UD, { recursive: true })
const KOE = `entropi_offline_vurderinger:${ATHLETE_ID}`
const SESSIONS_PATCH = /\/rest\/v1\/sessions\b/

function seed() {
  const s = kostSeed(); const t = s.tables
  const squat = t.exercises[0]; squat.sets = 2; squat.reps = '5'; squat.intensity = 'RPE 7'; squat.recommended_weight = 100
  t.sessions[0].title = 'Dag 1 · Squat'; t.sessions[0].weekday = 0; t.sessions[0].athlete_rating = null; t.sessions[0].athlete_comment = null
  return s
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const ud = {}
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(12000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    const sendt = []
    page.on('response', r => { if (r.request().method() === 'PATCH' && SESSIONS_PATCH.test(r.url()) && r.status() < 400) sendt.push(r.url()) })
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const pas = page.locator(`[data-enkel-pas="${SESSION_ID}"]`)
    await pas.waitFor({ state: 'visible', timeout: 25000 })
    await pas.locator('[data-enkel-pas-lavet]').click()
    const ja = pas.locator('[data-enkel-bekraeft-ja]')
    if (await ja.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await ja.click()
    await page.waitForTimeout(10500)
    await pas.locator('[data-enkel-lavet]').waitFor({ state: 'visible', timeout: 15000 })
    const linje = pas.locator('[data-enkel-vurdering]')
    await linje.waitFor({ state: 'visible' })
    // Nettet dør for skrivningen af vurderingen (alt andet svarer stadig).
    const doed = route => route.request().method() === 'PATCH' ? route.abort('internetdisconnected') : route.fallback()
    await page.route(SESSIONS_PATCH, doed)
    await linje.locator('[data-enkel-vurdering-note]').fill('Tungt men godt')
    await linje.locator('[data-enkel-vurdering-tal="3"]').click()
    await linje.locator('[data-enkel-vurdering-koe]').waitFor({ state: 'visible', timeout: 30000 })
    ud.tekstOffline = ((await linje.innerText()) || '').trim()
    ud.koeOffline = await page.evaluate(k => JSON.parse(localStorage.getItem(k) || '{}'), KOE)
    ud.mockOffline = { ...mock.table('sessions').find(r => r.id === SESSION_ID) }
    ud.sendtOffline = sendt.length
    await page.screenshot({ path: join(UD, 'vurdering-koe-390.png') })
    // Nettet er tilbage: samme vej som telefonen ('online').
    await page.unroute(SESSIONS_PATCH, doed)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await page.waitForFunction(k => !Object.keys(JSON.parse(localStorage.getItem(k) || '{}')).length, KOE, { timeout: 30000 })
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await page.waitForTimeout(3000)
    ud.koeOnline = await page.evaluate(k => JSON.parse(localStorage.getItem(k) || '{}'), KOE)
    ud.mockOnline = { ...mock.table('sessions').find(r => r.id === SESSION_ID) }
    ud.sendtOnline = sendt.length
    ud.bredde = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    ud.fejl = fejl
  } finally { await ctx.close(); await mock.close?.(); await browser.close(); await vite.stop() }
  console.log(`MAAL: ${JSON.stringify(ud)}`)
  writeFileSync(join(UD, 'maal.json'), JSON.stringify(ud, null, 1))
  assert.deepEqual(ud.fejl, [], 'sidefejl')
  assert.match(ud.tekstOffline, /3 af 5\. Gemmes, når du er online/)
  assert.doesNotMatch(ud.tekstOffline, /ikke gemt/i)
  assert.deepEqual(Object.keys(ud.koeOffline), [SESSION_ID])
  assert.equal(ud.koeOffline[SESSION_ID].rating, 3)
  assert.equal(ud.mockOffline.athlete_rating, null)
  assert.equal(ud.sendtOffline, 0)
  assert.deepEqual(ud.koeOnline, {})
  assert.equal(ud.mockOnline.athlete_rating, 3); assert.equal(ud.mockOnline.athlete_comment, 'Tungt men godt')
  assert.equal(ud.sendtOnline, 1, 'vurderingen blev sendt mere end én gang')
  assert.ok(ud.bredde[0] <= ud.bredde[1], 'vandret scroll')
  console.log('pasvurdering-koe-3372: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
