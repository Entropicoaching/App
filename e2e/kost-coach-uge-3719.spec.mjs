// ORDRE 3719: som 3681, men efter aktiveringen genindlaeses coachens egen "Claudes uge" (ny session) og skal vise den rettede dag, ikke det gamle forslag.
// Kør: E2E_VITE_PORT=5719 E2E_MOCK_PORT=8719 VITE_SUPABASE_URL=http://127.0.0.1:8719 node e2e/kost-coach-uge-3719.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL, OUT_DIR as OUT } from './harness.mjs'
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
      const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }), c = await cctx.newPage(); c.setDefaultTimeout(240000)
      c.on('pageerror', e => errors.push(`${navn} coach: ${e.message}`))
      // Godkendelsen holdes tilbage, saa gem/aktivering er synligt undervejs.
      let slip; const port = new Promise(r => { slip = r }); let afbrudt = 0
      await c.route('**/rest/v1/kostplan_v1_approvals*', async route => {
        if (route.request().method() === 'POST') { afbrudt++; await port }
        await route.continue()
      })
      await login(c, COACH_USER); await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 }); await tema(c, navn)
      await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
      const li = c.locator(`li[data-day="${s.today}"]`)
      await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
      await c.getByText('Plandato', { exact: true }).waitFor({ timeout: 30000 }); await c.waitForTimeout(1500)
      const datoFelt = c.locator('input[type="date"]').first()
      krav(await datoFelt.inputValue() === s.today, `${navn}: plandato skal vaere i dag`)
      const foer = await c.locator('select[name="template-food-1-0"]').inputValue()
      const valg = await c.locator('select[name="template-food-1-0"] option').evaluateAll(o => o.map(x => ({ v: x.value, t: x.text })).filter(x => x.v))
      const nyt = valg.find(x => x.v !== foer)
      await c.locator('select[name="template-food-1-0"]').selectOption(nyt.v)
      await c.locator('input[name="maintenanceKcal"]').fill('2400'); await c.locator('input[name="fat"]').fill('70')
      await c.getByRole('button', { name: /Brug måltider og generér dagsplan/ }).click()
      await c.getByRole('button', { name: 'Gem som kladde' }).click({ timeout: 30000 }); await c.getByText('Kladde gemt.').waitFor()
      const godkFoer = mock.table('kostplan_v1_approvals').length
      const aktiver = c.getByRole('button', { name: 'Aktivér for atleten' })
      // Dobbelttryk: kun en skrivning, og knappen er laast mens den er undervejs.
      await aktiver.dblclick({ delay: 10 })
      await c.waitForFunction(() => true); await c.waitForTimeout(1500)
      krav(afbrudt === 1, `${navn}: dobbelttryk skal give praecis en skrivning, fik ${afbrudt}`)
      krav(await aktiver.count() === 0 || await aktiver.isDisabled(), `${navn}: Aktivér skal vaere laast under gem`)
      // Ret denne dag paa dagen foer afvises mens aktiveringen er undervejs: plandato aendres ikke.
      const li2 = c.locator(`li[data-day="${igaar}"]`)
      await li2.locator('summary').click(); const knap = li2.getByRole('button', { name: 'Ret denne dag' })
      krav(await knap.count() === 1, `${navn}: dagen foer skal have en Ret denne dag-knap, ellers er afvisningen ikke proevet`)
      await knap.click(); await c.waitForTimeout(1000)
      krav(await datoFelt.inputValue() === s.today, `${navn}: Ret denne dag maa ikke skifte plandato under gem`)
      if (navn === 'lys') await c.screenshot({ path: `${OUT}/3719-lys-gem-undervejs.png` })
      slip()
      await c.getByText('Planen er aktiveret for atleten.').waitFor({ timeout: 30000 }); await c.waitForTimeout(1000)
      krav(mock.table('kostplan_v1_approvals').length === godkFoer + 1, `${navn}: skal give praecis en godkendelse, fik ${mock.table('kostplan_v1_approvals').length - godkFoer}`)
      krav(JSON.stringify(versionerFor(mock, igaar)) === igaarFoer, `${navn}: dagen foer er aendret`)
      await cctx.close()
      const c2ctx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }), c2 = await c2ctx.newPage(); c2.setDefaultTimeout(240000)
      c2.on('pageerror', e => errors.push(`${navn} coach2: ${e.message}`))
      await login(c2, COACH_USER); await c2.locator('[data-coach-idag]').waitFor({ timeout: 240000 }); await tema(c2, navn)
      await c2.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c2.getByRole('button', { name: /Kost & mål/ }).first().click()
      const dagIUge = c2.locator(`[data-claude-week] li[data-day="${s.today}"]`)
      await dagIUge.waitFor({ timeout: 60000 }); await dagIUge.locator('summary').click()
      const ugeTekst = await dagIUge.locator('li', { has: c2.locator('strong', { hasText: 'Frokost' }) }).first().innerText()
      krav(ugeTekst.includes(nyt.t) && !ugeTekst.includes(valg.find(x => x.v === foer).t), `${navn}: Claudes uge skal vise den rettede dag (${nyt.t}) efter genindlaesning: ${ugeTekst.slice(0, 400)}`)
      if (navn === 'lys') await c2.screenshot({ path: `${OUT}/3719-lys-claudes-uge.png` })
      await c2ctx.close()
      // Genindlaesning (ny session): atleten ser den rettede dag, og dagen foer er uaendret.
      const actx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }), a = await actx.newPage(); a.setDefaultTimeout(240000)
      a.on('pageerror', e => errors.push(`${navn} atlet: ${e.message}`))
      await login(a, ATHLETE_USER)
      await a.getByRole('button', { name: 'Kost', exact: true }).first().click()
      const kost = a.getByRole('region', { name: 'Kost i dag' })
      await kost.waitFor({ state: 'visible' }); await tema(a, navn); await a.waitForTimeout(2500)
      const tekst = await kost.innerText()
      krav(/0 af 2\.400 kcal/.test(tekst), `${navn}: efter genindlaesning skal Kost vise 2.400 kcal: ${tekst.slice(0, 300)}`)
      const linjer = tekst.split('\n'), frokostRet = linjer[linjer.indexOf('Frokost som planlagt') + 1] ?? ''
      krav(frokostRet.startsWith(nyt.t), `${navn}: Frokost skal vise ${nyt.t}: ${frokostRet}`)
      krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${navn}: vandret scroll paa 390 px`)
      await a.screenshot({ path: `${OUT}/3719-${navn}-atlet-kost.png` })
      await actx.close()
      console.log(JSON.stringify({ tema: navn, ok: true, skrivninger: afbrudt, byttet: `${valg.find(x => x.v === foer).t} -> ${nyt.t}` }))
    } finally { await mock.close?.() }
  }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
