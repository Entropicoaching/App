// ORDRE 4492 (Marc 19. dec.: "tænker appen stadig kan forbedres så den er mere brugervenlig men samtidig har det professionelle Entropi look").
// Kun skærmbilleder til designgennemgangen, ingen tjek. Mock, syntetiske data, mandag 21. dec. 10:00 dansk tid.
// Atlet og coach ved 390 og 1280 px, mørkt (standard) og lyst tema. Ruten står i TRIN nedenfor.
// Kør: E2E_VITE_PORT=5492 E2E_MOCK_PORT=8492 VITE_SUPABASE_URL=http://127.0.0.1:8492 node e2e/design-gennemgang-4492.skaerm.mjs <billedmappe> [probe]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, B_ID } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4492'
const PROBE = process.argv[3] === 'probe'
mkdirSync(join(OUT, 'hel'), { recursive: true })
const NU = '2026-12-21T09:00:00Z'
const uuid = n => `44920000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const vare = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return f }
const food = (f, kcal, protein) => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: kcal, proteinG: protein, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const uge = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Kl. 07:30 · Morgenmad', portions: [{ grams: 70, food: food(vare('Havregryn'), 370, 13) }, { grams: 150, food: food(vare('Skyr naturel'), 60, 11) }] },
  { name: 'Kl. 12:00 · Frokost', portions: [{ grams: 120, food: food(vare('Rugbrød'), 220, 7) }, { grams: 60, food: food(vare('Æble'), 50, 0.3) }] },
  { name: 'Kl. 15:30 · Før træning', portions: [{ grams: 110, food: food(vare('Banan'), 90, 1) }] },
  { name: 'Kl. 19:00 · Aftensmad', portions: [{ grams: 200, food: food(vare('Kyllingebryst'), 160, 30) }] }] })

function seed() {
  const s = familieSeed(new Date(NU))
  const t = s.tables
  let n = 1
  for (let i = 0; i <= 6; i++) {
    const plan = { id: uuid(n++), athlete_id: ATHLETE_ID, valid_from: plus(s.today, i), status: 'godkendt' }
    const vid = uuid(n++)
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(s.today, -2), rationale: 'Syntetisk uge til 4492', ...structuredClone(uge()) })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: plus(s.today, -1) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
  for (const a of t.athletes) if (a.id === ATHLETE_ID) a.name = 'Testatlet'; else if (a.id === B_ID) a.name = 'Testatlet B'
  return s
}

// Rute: [navn, knapnavne der prøves i rækkefølge (regex), ekstra ventetid]. Første knap der er synlig trykkes.
const NAV = n => ({ nav: n })
const TRIN = {
  atlet: [
    ['hjem', null],
    ['pas', [/^Start dagens pas$/]],
    ['pas-logget', [/^Som planlagt$/]],
    ['kost', [/^Luk pas$/, NAV('Kost')]],
    ['fremgang', [NAV('Fremgang')]],
    ['program', [NAV('Program')]],
    ['beskeder', [NAV('Beskeder')]],
    ['mere', [NAV('Mere'), /^(Mere|Menu)$/]],
    ['video', [/^(Video|Videoer|Mine videoer|Videocoach|Analyse)$/i, /video/i]],
  ],
  coach: [
    ['forside', null],
    ['review-liste', [/Klar til review/]],
    ['ugereview', [/^Testatlet· sidste uge/]],
    ['atletkort', [NAV('Forside'), /Testatlet$/]],
    ['beskeder', [/Beskeder$/]],
    ['program', [/Program$/]],
    ['kostuge', [/Kost & mål$/]],
  ],
}

const knapper = page => page.evaluate(() => [...document.querySelectorAll('button,[role=button],a,[role=tab]')]
  .filter(b => b.offsetParent && b.getBoundingClientRect().width > 0).map(b => (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50)).filter(Boolean))

async function trykFoerste(page, moenstre) {
  let ramt = null
  for (const m of moenstre) {
    if (m.nav) { const k = page.locator('nav').getByRole('button', { name: new RegExp('^' + m.nav) }).last()
      if (await k.isVisible().catch(() => false)) { await k.click({ timeout: 10000 }).catch(() => {}); await page.waitForTimeout(1500); ramt = (ramt ? ramt + ' + ' : '') + 'nav ' + m.nav; continue } else continue }
    const kandidater = page.getByRole('button', { name: m })
    const antal = await kandidater.count()
    for (let i = antal - 1; i >= 0; i--) {
      const k = kandidater.nth(i)
      if (await k.isVisible().catch(() => false)) { await k.click({ timeout: 10000 }).catch(() => {}); await page.waitForTimeout(1500); ramt = (ramt ? ramt + ' + ' : '') + String(m); break }
    }
    const tekstMatch = page.getByText(m).first()
    if (!ramt || !ramt.endsWith(String(m))) if (await tekstMatch.isVisible().catch(() => false)) { await tekstMatch.click({ timeout: 10000 }).catch(() => {}); await page.waitForTimeout(1500); ramt = (ramt ? ramt + ' + ' : '') + 'tekst ' + String(m) }
  }
  return ramt
}

const mock = createMockSupabase((() => { const s = seed(); return { users: [...s.users], tables: structuredClone(s.tables) } })())
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const log = []
try {
  const varm = await browser.newPage()
  for (let i = 0; i < 2; i++) { await varm.goto(APP_URL, { timeout: 600000 }); await varm.locator('#athlete-auth-email').waitFor({ timeout: 300000 }).catch(() => {}); await varm.waitForTimeout(3000) }
  await varm.close()
  const bredder = PROBE ? [390] : [390, 1280], temaer = PROBE ? ['moerk'] : ['moerk', 'lys']
  for (const [rolle, user] of [['atlet', ATHLETE_USER], ['coach', COACH_USER]]) for (const bredde of bredder) for (const tema of temaer) {
    const ctx = await browser.newContext({ viewport: { width: bredde, height: bredde === 390 ? 844 : 900 }, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
    await ctx.clock.install({ time: new Date(NU) })
    const page = await ctx.newPage()
    page.setDefaultTimeout(30000)
    await page.addInitScript(t => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} ; try { localStorage.setItem('entropi:tema', t) } catch {} }, tema)
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(user.email)
    await page.locator('#athlete-auth-password').fill(user.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.waitForTimeout(6000)
    let nr = 0
    for (const [navn, moenstre] of TRIN[rolle]) {
      let ramt = 'start'
      if (moenstre) { ramt = await trykFoerste(page, moenstre); await page.waitForTimeout(2500) }
      const fil = `${rolle}-${String(++nr).padStart(2, '0')}-${navn}-${bredde}-${tema}`
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: join(OUT, fil + '.png') }).catch(e => log.push(`${fil}: skud fejlede ${e.message}`))
      if (bredde === 390) await page.screenshot({ path: join(OUT, 'hel', fil + '-hel.png'), fullPage: true }).catch(() => {})
      log.push(`${fil}: tryk ${ramt ?? 'INGEN KNAP'}`)
      if (PROBE) log.push('   knapper: ' + JSON.stringify(await knapper(page)))
    }
    await ctx.close()
  }
} catch (e) { log.push('FEJL ' + (e.stack || e.message)); process.exitCode = 1 } finally {
  writeFileSync(join(OUT, 'rute.log'), log.join('\n') + '\n')
  console.log(log.join('\n'))
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
}
