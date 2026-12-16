// 4322 (Marc 15. dec.: "forvent ikke altid brugeren sætter sig og læser alt i kronologisk rækkefølge det skal være iniativt"; 4312 rettede atletens Kost i dag):
// coachen skal se samme proteinmål som atleten. Profilen har 160 g, den aktive kostplan 277 g.
// Coachen ved 390 x 844 mod mocken (syntetisk testuge fra 4229, opdigtet atlet): atletkortets kostlinje og Kost & mål.
// Kør: E2E_VITE_PORT=5522 E2E_MOCK_PORT=8522 VITE_SUPABASE_URL=http://127.0.0.1:8522 node e2e/coach-kostmaal-plan-4322.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'
import { dayReceipt } from '../src/mealEvidence.mjs'
import { summarizePlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const plusDag = (dag, n) => new Date(Date.parse(dag + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const LOERDAG = plusDag(MANDAG, 5)
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4322')
const H = 844, PLAN_PROTEIN = 277, PROFIL_PROTEIN = 160
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }
const s = seed(MANDAG)
for (const a of s.tables.athletes) if (a.id === ATHLETE_ID) a.protein_target = PROFIL_PROTEIN
const sum = v => { const n = summarizePlanSnapshot({ goal: v.goal, intensity: v.intensity, meals: v.meals }).nutrients; return { kcal: n.energyKcal.value, protein: n.proteinG.value } }
const foer = sum(s.tables.kostplan_v1_versions[0]).protein, faktor = PLAN_PROTEIN / foer
for (const v of s.tables.kostplan_v1_versions) v.meals = v.meals.map(m => ({ ...m, portions: m.portions.map(p => ({ ...p, grams: p.grams * faktor })) }))
const plan = sum(s.tables.kostplan_v1_versions[0])
const fmt = n => new Intl.NumberFormat('da-DK').format(Math.round(n))
noter(`plan ${fmt(plan.kcal)} kcal og ${fmt(plan.protein)} g protein; profil ${PROFIL_PROTEIN} g protein`)
// Mandag til fredag logges hele dage (med kvittering), så coachens kostlinje på atletkortet vises (mindst 4 dage).
// Protein 200 g ligger over profilens 160 g, men mere end 10 % under planens 277 g.
s.tables.meal_logs = []
for (let i = 0; i < 5; i++) {
  const dato = plusDag(MANDAG, i)
  s.tables.meal_logs.push({ id: `43220000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, athlete_id: ATHLETE_ID, date: dato, meal: 'Syntetisk dagsmåltid',
    kcal: Math.round(plan.kcal), protein: 200, carb: 400, fat: 100, created_at: `${dato}T12:00:00Z` })
  s.tables.meal_logs.push({ id: `43220000-0000-4000-8000-${String(i + 11).padStart(12, '0')}`, athlete_id: ATHLETE_ID,
    ...dayReceipt(s.tables.meal_logs.filter(r => r.date === dato), dato, LOERDAG), created_at: `${dato}T20:00:00Z` })
}
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } else noter('ok: ' + tekst) }

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: H }, colorScheme: 'dark' })
  const page = await ctx.newPage()
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const tid = LOERDAG + 'T11:00:00Z'
  mock.setClock(tid)
  await page.clock.install({ time: new Date(tid) })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(COACH_USER.email)
  await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(2000)
  const linjeEl = page.locator(`[data-coach-nutrition="${ATHLETE_ID}"]`)
  await linjeEl.waitFor({ state: 'attached', timeout: 60000 })
  const flere = page.locator(`[data-u11-flere="${ATHLETE_ID}"] > summary`)
  await flere.scrollIntoViewIfNeeded(); await flere.click()
  await linjeEl.waitFor({ state: 'visible', timeout: 10000 })
  const idag = (await linjeEl.innerText()).replace(/\s+/g, ' ')
  noter('ATLETKORTETS KOSTLINJE: ' + idag)
  await page.screenshot({ path: join(SKAERM, 'coach-kostlinje-390.png') })
  await page.getByRole('button', { name: /Åbn programmet for/ }).first().click({ timeout: 15000 })
  await page.getByRole('button', { name: /Kost & mål/ }).first().click({ timeout: 15000 })
  const region = page.getByRole('region', { name: 'Kostmål og vægtgrundlag' })
  await region.waitFor({ timeout: 20000 })
  await page.waitForTimeout(2000)
  const maal = (await region.innerText()).replace(/\s+/g, ' ')
  noter('KOSTMAAL: ' + maal.slice(0, 800))
  await page.screenshot({ path: join(SKAERM, 'coach-kostmaal-390.png') })
  tjek(maal.includes(`${fmt(plan.protein)} g`), `coachens kostvisning viser planens ${fmt(plan.protein)} g protein`)
  tjek(maal.includes('Protein mod kostplanen: ramt 0 af 5 dage'), 'coachens protein-ramt regner mod planen (200 g er under 277 g, men over 160 g)')
  tjek(!/\b160 g\b/.test(maal.replace(/Profilens mål:[^()]*\(/, '')), 'profilens 160 g står ikke som mål')
  tjek(!/\b160 g\b/.test(idag) && !idag.includes('mod profilens mål'), 'atletkortets kostlinje måler ikke mod profilens 160 g')
  tjek(idag.includes('mod kostplan'), 'atletkortets kostlinje måler mod den aktive kostplan')
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + (e?.message ?? e).split(String.fromCharCode(10))[0]) } finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, 'gennemgang-coach.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
