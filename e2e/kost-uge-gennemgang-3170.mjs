// 3170: gennemgang af atletens kostuge ved 390 px (Din uge, Uge og indkøb, dag med og uden plan, Spist igen). Kun syntetisk "Atlet W".
// Efter rettelsen: Dagens kostplan i almindelige ord, Din uge kalder ikke én dag et snit, indkøb forklarer bruttobehov. UDEN=1: ingen plan i dag.
// Kør: E2E_VITE_PORT=5317 E2E_MOCK_PORT=8917 VITE_SUPABASE_URL=http://127.0.0.1:8917 node e2e/kost-uge-gennemgang-3170.mjs <udmappe>
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './kost-set-paa-main.spec.mjs'

const out = process.argv[2] || 'test-results/3170'
mkdirSync(out, { recursive: true })
const UDEN = process.env.UDEN === '1'
const s = seed()
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
// Ugen slutter i morgen. Med UDEN=1 fjernes hele ugen, og kun en plan om 30 dage står tilbage (kostpakke uden plan i dag).
const fjern = new Set(s.tables.kostplan_v1_plans.filter(p => UDEN || p.valid_from > plus(s.today, 1)).map(p => p.id))
for (const t of ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals']) s.tables[t] = s.tables[t].filter(r => !fjern.has(r.plan_id ?? r.id))
if (UDEN) s.tables.kostplan_v1_plans.push({ id: '31700000-0000-4000-8000-000000000099', athlete_id: ATHLETE_ID, valid_from: plus(s.today, 30), status: 'godkendt' })
s.tables.meal_logs.push({ id: '31700000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, meal: 'Skyr naturel · 100 g', kcal: 60, protein: 11, carb: 4, fat: 0, date: plus(s.today, -1) })
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const log = []
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' }); const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' }); await kost.waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1500)
  const snap = async navn => { await page.screenshot({ path: join(out, navn + '.png'), fullPage: true }); log.push(`=== ${navn}\n` + await page.evaluate(() => document.body.innerText)) }
  if (UDEN) {
    await snap('3-kost-uden-plan')
    assert.match(log.at(-1), /kostplan/i, 'Kost i dag uden plan skal nævne kostplanen')
  } else {
    await snap('1-kost-i-dag')
    await page.getByRole('button', { name: 'Uge og indkøb' }).click(); await page.locator('[data-din-uge]').waitFor({ timeout: 15000 }); await page.waitForTimeout(800)
    await snap('2-uge-og-indkoeb')
    const uge = log.at(-1)
    assert.match(uge, /Måltiderne og mængderne fra din coach for dagen\./)
    assert.doesNotMatch(uge, /Aktiv plans indhold|Registreringer ·|Registrering uafklaret/)
    assert.match(uge, /0 af 2 spist/)
    assert.match(uge, /Uge \d+: 1 dag logget · 60 kcal/)
    assert.doesNotMatch(uge, /snit 60 kcal/)
    assert.match(uge, /Bruttobehov: hele mængden til de valgte dage\. Det, du har hjemme, er ikke trukket fra\./)
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 391), 'vandret scroll ved 390 px')
  console.log(`3170 e2e 390 px ${UDEN ? 'uden plan' : 'med plan'}: PASS`)
  await ctx.close()
} finally { writeFileSync(join(out, UDEN ? 'tekst-uden.txt' : 'tekst.txt'), log.join('\n\n')); await browser.close(); await vite.stop(); await mock.close?.() }
process.exit(0)
