// ORDRE 3171: coachen og en ny kostklient (mock, 390 og 1280 px, syntetisk data). Opret kostplan, to dages log, se plan mod log, ret mål.
// Egen koersel: E2E_VITE_PORT=5371 E2E_MOCK_PORT=8971 VITE_SUPABASE_URL=http://127.0.0.1:8971 node e2e/coach-kost-ny-klient-3171.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { coachLavPlan, MOBILE } from './ny-klient-kost-hjaelp-2700.mjs'

const DESKTOP = { width: 1280, height: 900 }
const uuid = n => `71000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const stops = []
const stop = (hvor, t) => { stops.push(`${hvor}: ${t}`); console.log(`STOP [${hvor}] ${t}`) }

async function tilKost(page, viewport) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: 'Åbn programmet for Nyklient' }).first().click()
  await page.getByRole('button', { name: /Kost & mål/ }).first().click(); await page.waitForTimeout(2500)
  const b = await page.evaluate(() => document.documentElement.scrollWidth)
  if (b > viewport.width + 1) stop(`scroll-${viewport.width}`, `vandret scroll (${b} px)`)
}

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = t[n] ?? []
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    // Ny klient uden kostmål og uden historik.
    mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Nyklient', email: 'nyklient@e2e.test', kcal_target: null, protein_target: null, goal: 'maintain' })
    const klient = mock.table('athletes').find(a => a.id === uuid(900))

    const { cctx, c } = await coachLavPlan({ browser, mock, navn: 'Nyklient', fejl, skaermbillede: join(OUT_DIR, '3171-coach-plan-390.png') })
    console.log('EFTER-PLAN:', (await tekst(c)).slice(0, 1500))
    await cctx.close()

    // To dages log: planen flyttes én dag tilbage, så både i går og i dag har plan og log.
    for (const p of mock.table('kostplan_v1_plans')) p.valid_from = plus(p.valid_from, -1)
    for (const v of mock.table('kostplan_v1_versions')) if (v.effective_from) v.effective_from = plus(v.effective_from, -1)
    for (const d of [-1, 0]) for (const [i, [meal, kcal, protein]] of [['Morgenmad', 600, 40], ['Frokost', 800, 50], ['Aftensmad', 1000, 60]].entries())
      mock.table('meal_logs').push({ id: uuid(500 + (d + 1) * 10 + i), athlete_id: klient.id, meal, kcal, protein, carb: 200, fat: 70, date: plus(today, d) })

    for (const vp of [MOBILE, DESKTOP]) {
      const ctx = await browser.newContext({ viewport: vp, colorScheme: 'light' }); const p = await ctx.newPage()
      p.setDefaultTimeout(15000); p.on('pageerror', e => fejl.push(`coach ${vp.width}: ${e.message}`))
      await tilKost(p, vp)
      const k = await tekst(p)
      console.log(`KOST-${vp.width}:`, k.slice(0, 3000))
      await p.screenshot({ path: join(OUT_DIR, `3171-coach-kost-${vp.width}.png`), fullPage: true })
      if (vp === MOBILE) {
        if (!/Profilens mål er ikke sat/.test(k)) stop('profilmaal-390', 'linjen om profilens manglende mål står ikke ved planens tal')
        if (!/energi 1 af 1 dag · protein 1 af 1 dag; 1 logget dag uden kostplan vurderes ikke/.test(k)) stop('plan-mod-log-390', 'dagen uden plan forsvinder stille eller ental mangler')
        const ret = p.getByRole('button', { name: /Sæt kostmål|Rediger/ }).first()
        await ret.click()
        await p.waitForTimeout(500)
        console.log('RET-FORM:', (await tekst(p)).slice(0, 2500))
        await p.screenshot({ path: join(OUT_DIR, '3171-coach-ret-maal-390.png'), fullPage: true })
        await p.locator('input[name="kcal_target"], input[aria-label*="kcal" i], input[aria-label*="Energi" i]').first().fill('2500')
        await p.locator('input[name="protein_target"], input[aria-label*="protein" i]').first().fill('150')
        await p.getByRole('button', { name: /^Gem/ }).first().click(); await p.waitForTimeout(1500)
        console.log('EFTER-RET:', (await tekst(p)).slice(0, 3000))
        console.log('DB-MAAL:', klient.kcal_target, klient.protein_target)
        if (klient.kcal_target !== 2500 || klient.protein_target !== 150) stop('ret-maal-db', `målene blev ikke gemt (${klient.kcal_target}/${klient.protein_target})`)
        if (!/Profilens mål: 2\.500 kcal · 150 g protein/.test(await tekst(p))) stop('ret-maal-390', 'de nye profilmål ses ikke efter Gem')
        await p.screenshot({ path: join(OUT_DIR, '3171-coach-efter-ret-390.png'), fullPage: true })
      }
      if (vp === DESKTOP && !/Profilens mål: 2\.500 kcal · 150 g protein/.test(k)) stop('ret-maal-1280', 'de nye profilmål ses ikke ved 1280 px')
      await ctx.close()
    }
    if (fejl.length) stop('browserfejl', fejl.join(' | ').slice(0, 400))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
  if (stops.length) process.exitCode = 1
}
main().catch(e => { console.error(e); process.exit(1) })
