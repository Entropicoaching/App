// ORDRE 4471 (Marc 18. dec. kl. 21:24: "både en kontrol men også en mulighed for individuel variation"): coachen ser over
// "Send uge til atleten" én linje med, hvor mange retter atleten kan vælge mellem, regnet af de rækker, ugen skriver.
// 390 px, mock, kun syntetisk "Atlet W". Efter afsendelse står linjen ikke længere.
// Kør: E2E_VITE_PORT=5471 E2E_MOCK_PORT=8471 VITE_SUPABASE_URL=http://127.0.0.1:8471 BILLED_MAPPE=<mappe> node e2e/kost-coach-send-linje-4471.spec.mjs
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
    const linje = c.locator('[data-valg-linje]')
    await linje.waitFor({ timeout: 120000 })
    ud.linje = (await linje.innerText()).trim()
    krav(/^Atleten kan vælge mellem \d( til \d)? retter på 7 dage$/.test(ud.linje), `coach: linje "${ud.linje}"`)
    const knap = c.getByRole('button', { name: 'Send uge til atleten' })
    await knap.evaluate(el => el.scrollIntoView({ block: 'center' })); await c.waitForTimeout(400)
    const [lb, kb] = [await linje.boundingBox(), await knap.boundingBox()]
    krav(lb.y < kb.y && lb.width <= MOBILE.width, 'coach: linjen står ikke over knappen')
    await c.screenshot({ path: `${OUT}/c1-coach-linje-390.png` })
    await knap.click()
    await c.getByText(/^Sendt /).first().waitFor()
    krav(await c.locator('[data-valg-linje]').count() === 0, 'coach: linjen står efter afsendelse')
    await c.screenshot({ path: `${OUT}/c2-coach-sendt-390.png` })
    ud.godkendelser = mock.table('kostplan_v1_approvals').length
    krav(ud.godkendelser === 7, `coach: ${ud.godkendelser} godkendelser`)
    const alt = mock.table('kost_valg_v1_alternativer'), versions = mock.table('kostplan_v1_versions')
    ud.retter = alt.length; ud.dageMedRetter = new Set(alt.map(a => a.version_id)).size
    krav(ud.dageMedRetter === 7, `mock: ${ud.dageMedRetter} dage med retter`)
    const pr = new Map(); for (const a of alt) pr.set(a.version_id + ':' + a.maaltid_nr, (pr.get(a.version_id + ':' + a.maaltid_nr) ?? 0) + 1)
    const [lav, hoej] = [Math.min(...pr.values()), Math.max(...pr.values())]
    krav(ud.linje === `Atleten kan vælge mellem ${lav === hoej ? lav : `${lav} til ${hoej}`} retter på 7 dage`, `coach: linjen "${ud.linje}" passer ikke til ${lav}-${hoej}`)
    ud.coachBredde = await c.evaluate(() => document.documentElement.scrollWidth)
    krav(ud.coachBredde <= MOBILE.width + 1, `vandret rul: coach ${ud.coachBredde}`)
    await cctx.close()

  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log(JSON.stringify(ud))
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log(JSON.stringify(ud)); console.log('RESULTAT: FAIL') } finally {
  writeFileSync(`${OUT}/resultat.json`, JSON.stringify({ ...ud, fejl: fejl?.message ?? null }, null, 1))
  await browser.close(); await vite.stop()
}
if (fejl) { console.error(fejl); process.exitCode = 1 }
