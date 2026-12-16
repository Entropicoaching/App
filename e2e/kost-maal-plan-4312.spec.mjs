// 4312 (Marc 15. dec.: "alt det første over er stadig lidt forvirrende i sær når den samme ting opstår 2 gnge"; 4308 KONTROL småfund):
// atletens Kost i dag viste "af 160 g protein" fra profilen, mens den aktive kostplan har 277 g.
// Atletens Kost ved 390 x 844 mod mocken (syntetisk testuge fra 4229, opdigtet atlet). Planens gram skaleres, så planen giver 277 g protein;
// profilen har 160 g. Overskriften skal vise planens mål, og linjen "mangler" skal regne mod samme mål. Profilens 160 g må ikke stå i Kost i dag.
// Kør: E2E_FASE=foer|efter E2E_VITE_PORT=5432 E2E_MOCK_PORT=8432 VITE_SUPABASE_URL=http://127.0.0.1:8432 node e2e/kost-maal-plan-4312.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'
import { summarizePlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4312')
const H = 844, PLAN_PROTEIN = 277, PROFIL_PROTEIN = 160
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }
const s = seed(MANDAG)
for (const a of s.tables.athletes) if (a.id === ATHLETE_ID) a.protein_target = PROFIL_PROTEIN
// Alle gram ganges med samme faktor, så planens protein bliver 277 g (hele tal, som overskriften viser).
const sum = v => { const n = summarizePlanSnapshot({ goal: v.goal, intensity: v.intensity, meals: v.meals }).nutrients; return { kcal: n.energyKcal.value, protein: n.proteinG.value } }
const foer = sum(s.tables.kostplan_v1_versions[0]).protein, faktor = PLAN_PROTEIN / foer
for (const v of s.tables.kostplan_v1_versions) v.meals = v.meals.map(m => ({ ...m, portions: m.portions.map(p => ({ ...p, grams: p.grams * faktor })) }))
const plan = sum(s.tables.kostplan_v1_versions[0])
const fmt = n => new Intl.NumberFormat('da-DK').format(Math.round(n))
noter(`plan ${fmt(plan.kcal)} kcal og ${fmt(plan.protein)} g protein; profil ${PROFIL_PROTEIN} g protein`)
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
  const tid = MANDAG + 'T11:00:00Z'
  mock.setClock(tid)
  await page.clock.install({ time: new Date(tid) })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(2000)
  await page.evaluate(() => window.scrollTo(0, 0))

  const talTekst = (await kost.locator('[data-kost-i-dag-tal]').textContent()).trim().replace(/\s+/g, ' ')
  const alt = (await kost.textContent()).replace(/\s+/g, ' ')
  noter(`== ${FASE.toUpperCase()} ==`)
  noter(`overskrift: "${talTekst}"`)
  const mangler = alt.match(/[\d.]+ (kcal|g protein)( og [\d.]+ g protein)? mangler\.|Dagens [^.]* er nået\./)?.[0]
  noter(`mangler-linje: "${mangler}"`)
  if (!mangler) noter(`Kost i dag tekst: ${alt.slice(0, 600)}`)
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-maal-390.png`) })

  tjek(talTekst.includes(`af ${fmt(plan.protein)} g protein`), `overskriften viser planens ${fmt(plan.protein)} g protein`)
  tjek(talTekst.includes(`af ${fmt(plan.kcal)} kcal`), `overskriften viser planens ${fmt(plan.kcal)} kcal`)
  tjek(!/\b160 g\b|af 160\b/.test(alt), 'profilens 160 g står ikke i Kost i dag')
  tjek(!mangler || mangler.includes(`${fmt(plan.protein)} g protein`), 'en mangler-linje regner mod samme proteinmål som overskriften')
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + (e?.message ?? e).split(String.fromCharCode(10))[0]) } finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, `gennemgang-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
