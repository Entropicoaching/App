// ORDRE 4444 (Marc 18. dec.: atleten skal "selv vælge fx mellem 2 til 3 måltider"): coachen sender ugen fra Claude med
// "Send uge til atleten", og ugen får også 2 til 3 retter pr. måltid (claudeValg4444.mjs). Ret 1 er Claudes måltid, de
// andre retter har kun varer fra ugens indkøb. Atleten ser "Vælg dine retter" i Kost, ser 2 til 3 retter til et måltid og
// vælger én. 390 px, mock, kun syntetisk "Atlet W" og fødevarer fra kataloget.
// Kør: E2E_VITE_PORT=5444 E2E_MOCK_PORT=8444 VITE_SUPABASE_URL=http://127.0.0.1:8444 BILLED_MAPPE=<mappe> node e2e/kost-claude-valg-4444.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, OUT_DIR, MOCK_PORT } from './harness.mjs'
import { seed as grundSeed } from './kost-set-paa-main.spec.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/catalog.mjs'

const OUT = process.env.BILLED_MAPPE || OUT_DIR
mkdirSync(OUT, { recursive: true })
const MOBILE = { width: 390, height: 844 }
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const uuid = n => `44440000-0000-4000-8000-${String(n).padStart(12, '0')}`
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
async function login(p, user) {
  await p.goto(APP_URL); await p.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await p.goto(APP_URL)
  await p.locator('#athlete-auth-email').fill(user.email); await p.locator('#athlete-auth-password').fill(user.password)
  await p.getByRole('button', { name: 'Log ind' }).click()
}
const mad = name => {
  const f = FOODS.find(x => x.name === name)
  return { id: f.id, name: f.name, preparation: f.preparation, basisGrams: f.basisGrams, nutrientsPer100g: f.nutrientsPer100g, source: f.source }
}
const ret = (name, items) => ({ name, portions: items.map(([vare, grams]) => ({ grams, food: mad(vare) })) })
// Samme syntetiske dag som claudeWeek.sql.test.mjs: 2.816 kcal og 185 g protein mod målet 2.800 og 180.
const dag = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0.5, meals: [
  ret('Morgenmad', [['Havregryn', 90], ['Skyr naturel', 250], ['Banan', 120], ['Blåbær', 100]]),
  ret('Frokost', [['Rugbrød', 150], ['Kyllingebryst', 125], ['Agurk', 100], ['Tomat', 100]]),
  ret('Mellemmåltid', [['Skyr naturel', 200], ['Mandler', 25], ['Æble', 150]]),
  ret('Aftensmad', [['Ris kogt', 400], ['Laks fersk', 175], ['Broccoli', 200], ['Olivenolie', 10]]),
  ret('Aftensnack', [['Hytteost', 150], ['Knækbrød', 40]])] })

const vite = await startVite(), browser = await launchBrowser(), errors = [], ud = {}
let fejl = null
try {
  const s = grundSeed(); const t = s.tables
  const athleteId = t.athletes.find(a => a.name === 'Atlet W').id
  Object.assign(t.athletes.find(a => a.id === athleteId), { kcal_target: 2800, protein_target: 180 })
  // Kun ugen fra Claude: 7 forslag fra i morgen, ingen godkendelser.
  t.kostplan_v1_plans = []; t.kostplan_v1_versions = []; t.kostplan_v1_approvals = []
  for (const name of ['kost_valg_v1_alternativer', 'kost_valg_v1_valg', 'kost_oensker_v1']) t[name] = []
  t.kost_oensker_v1.push({ id: uuid(99), athlete_id: athleteId, slags: 'vil_ikke', varer: ['Hytteost'], created_at: new Date().toISOString() })
  for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(1 + i), athlete_id: athleteId, valid_from: plus(s.today, 1 + i), status: 'forslag' }
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: uuid(11 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: s.today, rationale: 'Syntetisk uge fra Claude til 4444', created_at: new Date().toISOString(), ...structuredClone(dag()) })
  }
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(t) }); await mock.listen(MOCK_PORT)
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), c = await cctx.newPage(); c.setDefaultTimeout(240000)
    c.on('pageerror', e => errors.push(`coach: ${e.message}`))
    await login(c, COACH_USER); await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
    await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
    const uge = c.locator('[data-claude-week]').first(); await uge.waitFor()
    await uge.scrollIntoViewIfNeeded(); await c.waitForTimeout(500)
    await c.screenshot({ path: `${OUT}/c1-coach-claude-uge-390.png` })
    await c.getByRole('button', { name: 'Send uge til atleten' }).click()
    await c.getByText(/^Sendt /).first().waitFor()
    await c.screenshot({ path: `${OUT}/c2-coach-sendt-390.png` })
    ud.godkendelser = mock.table('kostplan_v1_approvals').length
    krav(ud.godkendelser === 7, `coach: ${ud.godkendelser} godkendelser`)
    const alt = mock.table('kost_valg_v1_alternativer'), versions = mock.table('kostplan_v1_versions')
    ud.retter = alt.length; ud.dageMedRetter = new Set(alt.map(a => a.version_id)).size
    krav(ud.dageMedRetter === 7, `mock: ${ud.dageMedRetter} dage med retter`)
    const ugensVarer = new Set(versions.flatMap(v => v.meals.flatMap(m => m.portions.map(p => p.food.name))))
    for (const v of versions) {
      const egne = alt.filter(a => a.version_id === v.id)
      for (const j of new Set(egne.map(a => a.maaltid_nr))) {
        const r = egne.filter(a => a.maaltid_nr === j).sort((a, b) => a.alternativ_nr - b.alternativ_nr)
        krav(r.length >= 2 && r.length <= 3, `mock: ${r.length} retter til måltid ${j}`)
        krav(JSON.stringify(r[0].meal) === JSON.stringify(v.meals[j]), 'mock: ret 1 er ikke Claudes måltid')
        for (const x of r.slice(1)) for (const p of x.meal.portions) {
          krav(ugensVarer.has(p.food.name), `mock: ${p.food.name} er ikke i ugens indkøb`)
          krav(p.food.name !== 'Hytteost', 'mock: "vil ikke have" står i en ret')
        }
      }
    }
    ud.coachBredde = await c.evaluate(() => document.documentElement.scrollWidth)
    await cctx.close()

    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), a = await actx.newPage(); a.setDefaultTimeout(240000)
    a.on('pageerror', e => errors.push(`atlet: ${e.message}`))
    await login(a, ATHLETE_USER)
    await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 240000 })
    const linje = a.locator('[data-kost-vaelg-linje]')
    await linje.waitFor({ timeout: 60000 })
    await a.waitForTimeout(1000)
    await a.screenshot({ path: `${OUT}/a1-atlet-kost-linje-390.png` })
    await linje.click()
    const kort = a.locator('[data-kost-ret]')
    await kort.first().waitFor()
    ud.kortFoerste = await kort.count()
    krav(ud.kortFoerste >= 2 && ud.kortFoerste <= 3, `atlet: ${ud.kortFoerste} retter til første måltid`)
    await a.screenshot({ path: `${OUT}/a2-atlet-vaelger-390.png` })
    await kort.nth(1).click(); await a.waitForTimeout(600)
    await a.screenshot({ path: `${OUT}/a3-atlet-efter-valg-390.png` })
    ud.valg = mock.table('kost_valg_v1_valg').map(v => ({ maaltid_nr: v.maaltid_nr, alternativ_nr: v.alternativ_nr }))
    krav(ud.valg.length >= 1 && ud.valg.every(v => v.alternativ_nr === 1), `mock: valg ${JSON.stringify(ud.valg)}`)
    ud.atletBredde = await a.evaluate(() => document.documentElement.scrollWidth)
    krav(ud.atletBredde <= MOBILE.width + 1 && ud.coachBredde <= MOBILE.width + 1, `vandret rul: coach ${ud.coachBredde}, atlet ${ud.atletBredde}`)
    await actx.close()
  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log(JSON.stringify(ud))
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log(JSON.stringify(ud)); console.log('RESULTAT: FAIL') } finally {
  writeFileSync(`${OUT}/resultat.json`, JSON.stringify({ ...ud, fejl: fejl?.message ?? null }, null, 1))
  await browser.close(); await vite.stop()
}
if (fejl) { console.error(fejl); process.exitCode = 1 }
