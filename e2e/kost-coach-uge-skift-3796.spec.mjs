// ORDRE 3796: hel uge sendt, coachen aktiverer en ny dagsplan midt i ugen ("onsdag" = i dag i en uge fra i dag minus 3 til plus 3).
// Coachens kostuge viser den nye dag (måltid og kcal) og de andre dage uændret; atletens indkøbsliste kender ugens slut
// (ingen dage efter ugen) og tæller kun den rettede dag for i dag. 390 px, lys og mørk, højst 3 skærmbilleder. Kun syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5796 E2E_MOCK_PORT=8996 VITE_SUPABASE_URL=http://127.0.0.1:8996 node e2e/kost-coach-uge-skift-3796.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL, OUT_DIR } from './harness.mjs'
import { seed as grundSeed } from './kost-set-paa-main.spec.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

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
const plus = (dag, n) => new Date(Date.parse(dag + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const tema = (p, n) => p.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), n)
async function login(p, user) {
  await p.goto(APP_URL, { timeout: 150000 }); await p.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await p.goto(APP_URL, { timeout: 150000 })
  await p.locator('#athlete-auth-email').fill(user.email); await p.locator('#athlete-auth-password').fill(user.password)
  await p.getByRole('button', { name: 'Log ind' }).click()
}
async function aabnCoachUge(c, navn) {
  await login(c, COACH_USER); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 }); await tema(c, navn)
  await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.locator('[data-claude-week="sendt"]').waitFor({ timeout: 20000 })
}
const dagTekst = async (c, dato) => (await c.locator(`li[data-day="${dato}"] summary`).innerText()).replace(/\s+/g, ' ')

const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
try {
  for (const navn of ['lys', 'moerk']) {
    const s = ugeSeed(), mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
    const scheme = navn === 'lys' ? 'light' : 'dark', idag = s.today
    const dage = Array.from({ length: 7 }, (_, i) => plus(idag, i - 3))
    try {
      // Coachen: uge sendt, noter hver dags tekst, ret i dag og aktivér.
      const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }), c = await cctx.newPage()
      c.on('pageerror', e => errors.push(`${navn} coach: ${e.message}`))
      await aabnCoachUge(c, navn)
      const foer = {}; for (const d of dage) foer[d] = await dagTekst(c, d)
      const li = c.locator(`li[data-day="${idag}"]`)
      await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
      await c.getByText('Plandato', { exact: true }).waitFor({ timeout: 15000 }); await c.waitForTimeout(1500)
      const gammelRet = await c.locator('select[name="template-food-1-0"]').inputValue()
      const valg = await c.locator('select[name="template-food-1-0"] option').evaluateAll(o => o.map(x => ({ v: x.value, t: x.text })).filter(x => x.v))
      const nyt = valg.find(x => x.v !== gammelRet), gammelNavn = valg.find(x => x.v === gammelRet).t
      await c.locator('select[name="template-food-1-0"]').selectOption(nyt.v)
      await c.locator('input[name="maintenanceKcal"]').fill('2400'); await c.locator('input[name="fat"]').fill('70')
      await c.getByRole('button', { name: /Brug måltider og generér dagsplan/ }).click()
      await c.getByRole('button', { name: 'Gem som kladde' }).click({ timeout: 15000 }); await c.getByText('Kladde gemt.').waitFor({ timeout: 15000 })
      await c.getByRole('button', { name: 'Aktivér for atleten' }).click(); await c.getByText('Planen er aktiveret for atleten.').waitFor({ timeout: 20000 })
      // Coachens kostuge efter aktiveringen (frisk visning).
      await c.reload(); await aabnCoachUge(c, navn)
      const efter = {}; for (const d of dage) efter[d] = await dagTekst(c, d)
      for (const d of dage) if (d !== idag) krav(efter[d] === foer[d], `${navn}: ${d} skulle være uændret: ${foer[d]} mod ${efter[d]}`)
      krav(efter[idag] !== foer[idag], `${navn}: i dag skulle ændre sig i kostugen: ${foer[idag]} mod ${efter[idag]}`)
      const ugeKlar = c.locator(`li[data-day="${idag}"]`)
      await ugeKlar.locator('summary').click()
      const maaltider = (await ugeKlar.innerText()).replace(/\s+/g, ' ')
      const frokost = /Frokost: .*?(?= Aftensmad:| Ret denne dag|$)/.exec(maaltider)?.[0] ?? ''
      krav(frokost.includes(nyt.t) && !frokost.includes(gammelNavn), `${navn}: coachens dag skal vise det nye måltid ${nyt.t} i stedet for ${gammelNavn}: ${maaltider.slice(0, 300)}`)
      krav(await c.locator('[data-claude-week="sendt"]').count() === 1, `${navn}: ugen skal stadig stå som sendt`)
      krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${navn}: coach vandret scroll på 390 px`)
      if (navn === 'moerk') { await ugeKlar.scrollIntoViewIfNeeded(); await c.screenshot({ path: join(OUT_DIR, '3796-coach-kostuge-moerk-390.png') }) }
      console.log(JSON.stringify({ tema: navn, coachFoer: foer[idag], coachEfter: efter[idag], byttet: `${gammelNavn} -> ${nyt.t}` }))
      await cctx.close()
      console.log(JSON.stringify({ tema: navn, planraekker: mock.table('kostplan_v1_plans').length, godkendelser: mock.table('kostplan_v1_approvals').length }))

      // Atleten: indkøbslisten.
      const actx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }), a = await actx.newPage()
      a.on('pageerror', e => errors.push(`${navn} atlet: ${e.message}`))
      await login(a, ATHLETE_USER)
      await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
      const kost = a.getByRole('region', { name: 'Kost i dag' })
      await kost.waitFor({ state: 'visible', timeout: 20000 }); await tema(a, navn)
      await kost.getByRole('button', { name: /: spist som planlagt$/ }).first().waitFor({ timeout: 15000 })
      const aabn = a.getByRole('button', { name: 'Uge og indkøb' }); if (await aabn.count()) await aabn.click({ timeout: 20000 })
      const indkoeb = a.getByRole('region', { name: 'Indkøb fra kostplanen' })
      await indkoeb.waitFor({ state: 'visible', timeout: 20000 })
      const hele = indkoeb.getByRole('button', { name: 'Hele ugen', exact: true }); if (await hele.count()) await hele.click({ timeout: 20000 })
      const liste = indkoeb.getByRole('list', { name: 'Samlet bruttobehov' }); await liste.waitFor({ state: 'visible', timeout: 20000 })
      await indkoeb.getByText(/Mangler at købe/).waitFor({ timeout: 20000 })
      await a.waitForTimeout(1500)
      // Ugens slut er i dag + 3: kun dagene til og med den er valgt; dagene efter har ingen plan og står ikke som alarm.
      const valgte = await indkoeb.locator('input[type="checkbox"]:checked').count()
      krav(valgte === 4, `${navn}: forventede 4 valgte indkøbsdage (i dag til og med ugens slut), fandt ${valgte}`)
      const alarm = await indkoeb.getByRole('alert').count()
      krav(alarm === 0, `${navn}: ingen alarm om dage uden plan efter ugens slut: ${await indkoeb.getByRole('alert').allInnerTexts()}`)
      const varer = (await liste.locator(':scope > li').allInnerTexts()).map(t => t.replace(/\s+/g, ' '))
      const nytLinje = varer.find(t => t.includes(nyt.t)), gammelLinje = varer.find(t => t.includes(gammelNavn))
      krav(nytLinje, `${navn}: indkøbslisten skal have det nye måltids vare ${nyt.t}: ${varer.join(' | ').slice(0, 400)}`)
      console.log(JSON.stringify({ tema: navn, valgteDage: valgte, nyVare: nytLinje, gammelVare: gammelLinje ?? null }))
      // Den gamle frokostvare tælles kun for de tre dage efter i dag (3 x 300 g), ikke for i dag.
      if (gammelLinje) krav(/900/.test(gammelLinje) && !/1\.?200/.test(gammelLinje), `${navn}: gammel frokostvare skal tælle 3 dage (900 g), ikke 4: ${gammelLinje}`)
      krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${navn}: atlet vandret scroll på 390 px`)
      await indkoeb.scrollIntoViewIfNeeded(); await a.screenshot({ path: join(OUT_DIR, `3796-atlet-indkoeb-${navn}-390.png`) })
      await actx.close()
    } finally { await mock.close?.() }
  }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 } else console.log('GRØN')
