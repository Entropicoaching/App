// ORDRE 2512: coachen retter en sendt dag ("Ret denne dag", ét måltid byttes, kcal ændres, Aktivér), og atleten ser den rettede dag i Kost i dag.
// Dagen i dag er den rettede; dagen før er uændret (tjekkes i data). 390 px, lys og mørk. Kun syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5512 E2E_MOCK_PORT=8912 VITE_SUPABASE_URL=http://127.0.0.1:8912 node e2e/kost-coach-ret-dag-atlet-2512.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as grundSeed } from './kost-set-paa-main.spec.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

// Som 2490: ugens versioner får fødevarer fra kataloget, så editoren kan udfylde dagen.
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const snap = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 200, food: food(FOODS[0]) }, { grams: 50, food: food(FOODS[1]) }] },
  { name: 'Frokost', portions: [{ grams: 300, food: food(FOODS[2]) }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food(FOODS[3]) }] }] })
function ugeSeed() {
  const s = grundSeed()
  for (const v of s.tables.kostplan_v1_versions) { const { id, plan_id, version_no, effective_from, portion_guidance, basis_as_of, rationale } = v; for (const k of Object.keys(v)) delete v[k]; Object.assign(v, { id, plan_id, version_no, effective_from, portion_guidance, basis_as_of, rationale }, structuredClone(snap())) }
  return s
}
const MOBILE = { width: 390, height: 844 }
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const tema = (p, n) => p.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), n)
async function login(p, user) {
  await p.goto(APP_URL); await p.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await p.goto(APP_URL)
  await p.locator('#athlete-auth-email').fill(user.email); await p.locator('#athlete-auth-password').fill(user.password)
  await p.getByRole('button', { name: 'Log ind' }).click()
}
const versionerFor = (mock, dato) => { const ids = mock.table('kostplan_v1_plans').filter(x => x.valid_from === dato).map(x => x.id); return mock.table('kostplan_v1_versions').filter(v => ids.includes(v.plan_id)) }

const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
try {
  for (const navn of ['lys', 'moerk']) {
    const s = ugeSeed(), mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
    const igaar = new Date(Date.parse(s.today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10)
    const igaarFoer = JSON.stringify(versionerFor(mock, igaar))
    const scheme = navn === 'lys' ? 'light' : 'dark'
    try {
      // Coachen retter i dag.
      const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }), c = await cctx.newPage()
      c.on('pageerror', e => errors.push(`${navn} coach: ${e.message}`))
      await login(c, COACH_USER); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 }); await tema(c, navn)
      await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
      const li = c.locator(`li[data-day="${s.today}"]`)
      const gammelKcal = (await li.locator('summary').innerText()).match(/([\d.]+) kcal/)[1]
      await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
    // 4198: Ret denne dag retter gram under dagen; den udfyldte editor ligger bag Flere rettelser.
    await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
      await c.getByText('Plandato', { exact: true }).waitFor({ timeout: 15000 }); await c.waitForTimeout(1500)
      const foer = await c.locator('select[name="template-food-1-0"]').inputValue()
      const valg = await c.locator('select[name="template-food-1-0"] option').evaluateAll(o => o.map(x => ({ v: x.value, t: x.text })).filter(x => x.v))
      const nyt = valg.find(x => x.v !== foer)
      await c.locator('select[name="template-food-1-0"]').selectOption(nyt.v)
      await c.locator('input[name="maintenanceKcal"]').fill('2400'); await c.locator('input[name="fat"]').fill('70')
      await c.getByRole('button', { name: /Brug måltider og generér dagsplan/ }).click()
      await c.getByRole('button', { name: 'Gem som kladde' }).click({ timeout: 15000 }); await c.getByText('Kladde gemt.').waitFor({ timeout: 15000 })
      await c.getByRole('button', { name: 'Aktivér for atleten' }).click(); await c.getByText('Planen er aktiveret for atleten.').waitFor({ timeout: 20000 })
      await cctx.close()
      krav(JSON.stringify(versionerFor(mock, igaar)) === igaarFoer, `${navn}: dagen før er ændret`)
      // Atleten åbner Kost i dag.
      const actx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }), a = await actx.newPage()
      a.on('pageerror', e => errors.push(`${navn} atlet: ${e.message}`))
      await login(a, ATHLETE_USER)
      await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
      const kost = a.getByRole('region', { name: 'Kost i dag' })
      await kost.waitFor({ state: 'visible', timeout: 20000 }); await tema(a, navn); await a.waitForTimeout(2500)
      const tekst = await kost.innerText()
      const foerNavn = valg.find(x => x.v === foer).t
      // 3943: ordre 2739 flyttede målet til statuslinjen ("I dag N af 2.400 kcal"); "Dagens plan" står ikke længere i Kost i dag.
      krav(/I dag [\d.]+ af 2\.400 kcal/.test(tekst) && gammelKcal !== '2.400', `${navn}: atleten skal se det nye kcal-mål 2.400 (før ${gammelKcal}): ${tekst.slice(0, 300)}`)
      krav(new RegExp(`Frokost som planlagt\n${nyt.t} `).test(tekst), `${navn}: Frokost skal vise det byttede måltid ${nyt.t}: ${tekst.slice(0, 400)}`)
      const linjer = tekst.split('\n'), frokostRet = linjer[linjer.indexOf('Frokost som planlagt') + 1] ?? ''
      krav(!frokostRet.includes(foerNavn), `${navn}: gammel frokostret må ikke stå: ${frokostRet}`)
      krav(/Morgenmad som planlagt/.test(tekst) && /Aftensmad som planlagt/.test(tekst), `${navn}: øvrige måltider mangler`)
      console.log(JSON.stringify({ tema: navn, ok: true, foer: gammelKcal, efter: '2.400', byttet: `${foerNavn} -> ${nyt.t}` }))
      krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${navn}: vandret scroll på 390 px`)
      await actx.close()
    } finally { await mock.close?.() }
  }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
