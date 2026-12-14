// ORDRE 3718: efter fejlet godkendelse siger status ikke "kontrollen fejlede", og kun Aktivér igen vises.
// ORDRE 3657: fejler godkendelsen, viser coachen en dansk besked og Aktivér igen; genforsøget (dobbelttryk) giver én godkendelse uden ekstra version, og atleten ser planen.
// ORDRE 3603: coachen laver kladde med min og max, kontrollerer igen og aktiverer (dobbelttryk giver en aktivering); atleten ser planen i Kost. Bygget paa 2512.
// ORDRE 2512 (forlaeg): coachen retter en sendt dag ("Ret denne dag", ét måltid byttes, kcal ændres, Aktivér), og atleten ser den rettede dag i Kost i dag.
// Dagen i dag er den rettede; dagen før er uændret (tjekkes i data). 390 px, lys og mørk. Kun syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5603 E2E_MOCK_PORT=8603 VITE_SUPABASE_URL=http://127.0.0.1:8603 node e2e/kost-coach-kostplan-3603.spec.mjs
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
const fault = body => fetch(`http://127.0.0.1:${MOCK_PORT}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
try {
  for (const navn of ['lys', 'moerk', 'fejl']) {
    const s = ugeSeed(); Object.assign(s.tables.athletes[0], { age: 30, bodyweight: 80, goal: 'maintain' }); const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
    const scheme = navn === 'moerk' ? 'dark' : 'light'
    try {
      const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }), c = await cctx.newPage(); c.setDefaultTimeout(240000)
      c.on('pageerror', e => errors.push(`${navn} coach: ${e.message}`))
      await login(c, COACH_USER); await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 }); await tema(c, navn)
      await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
      const li = c.locator(`li[data-day="${s.today}"]`)
      await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
    // 4198: Ret denne dag retter gram under dagen; den udfyldte editor ligger bag Flere rettelser.
    await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
      await c.getByText('Plandato', { exact: true }).waitFor({ timeout: 15000 }); await c.waitForTimeout(1500)
      await c.getByRole('button', { name: 'Generér forslag' }).click()
      // Kladde med min og max pr. portion (3558).
      await c.getByText('Dagsplan til gennemgang').first().waitFor()
      const graense = c.locator('details:has(> summary:text-is("Portionsgrænser i Morgenmad"))')
      await graense.locator(':scope > summary').click()
      const min = graense.locator('input[name^="minGrams-"]').first(), max = graense.locator('input[name^="maxGrams-"]').first()
      const g = Number(await min.inputValue()); krav(g > 0, `${navn}: min skal have startværdi`)
      await min.fill(String(Math.max(5, g - 50))); await max.fill(String(g + 50))
      await c.getByRole('button', { name: 'Generér forslag' }).first().click()
      await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
      krav(await min.inputValue() === String(Math.max(5, g - 50)) && await max.inputValue() === String(g + 50), `${navn}: min og max skal overleve ny generering`)
      await c.screenshot({ path: `${OUT}/3603-${navn}-kladde.png` })
      await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
      const plansFoer = mock.table('kostplan_v1_approvals').length
      if (navn === 'fejl') {
        // To godkendelser rammer en injiceret fejl: aktiveringen bliver uafklaret, og kun Aktivér igen vises (3718).
        await fault({ pathPrefix: '/rest/v1/kostplan_v1_approvals', method: 'POST', times: 2 })
        const versionerFoer = versionerFor(mock, s.today).length
        await c.getByRole('button', { name: 'Aktivér for atleten' }).click()
        await c.getByRole('button', { name: 'Aktivér igen', exact: true }).waitFor()
        krav(mock.table('kostplan_v1_approvals').length === plansFoer, 'fejl: ingen godkendelse efter fejl')
        const efter = (await c.locator('section[aria-label="Coachens kostplan"]').innerText()).replace(/\s+/g, ' ')
        // 3943: siden 2872/2876 har rapporten for den aktive plan sin egen knap med samme navn ("Kontrollér aktivering igen" under
        // "Atleten har en bekræftet aktiv kostplan"). Den genlæser rapporten og er ikke aktiveringens genforsøg; kun aktiveringens knap tælles.
        const kontrol = await c.getByRole('button', { name: 'Kontrollér aktivering igen' }).evaluateAll(bs => bs.filter(b => !b.parentElement?.querySelector(':scope > p[role="status"]')).length), foerste = await c.getByRole('button', { name: 'Aktivér for atleten' }).count()
        console.log(JSON.stringify({ tema: navn, efterFejl: efter.slice(0, 600), kontrol, foerste }))
        // 3718: kontrollen virkede, kun godkendelsen fejlede; én genforsøgsknap ad gangen.
        krav(!/kontrollen fejlede/.test(efter) && /godkendelsen blev ikke bekræftet/.test(efter), `fejl: status skal sige at godkendelsen fejlede: ${efter.slice(0, 300)}`)
        krav(kontrol === 0 && foerste === 0, `fejl: kun Aktivér igen må vises, fik Kontrollér ${kontrol} og Aktivér for atleten ${foerste}`)
        krav(/uafklaret/.test(efter) && !/Planen er aktiveret/.test(efter), `fejl: aktiveringen skal stå uafklaret: ${efter.slice(0, 300)}`)
        // 3657: dansk besked og Aktivér igen med samme kladde. Det første genforsøg fejler også.
        krav(/Aktiveringen fejlede/.test(efter), `fejl: dansk besked om fejlet aktivering mangler: ${efter.slice(0, 300)}`)
        const aktiverIgen = c.getByRole('button', { name: 'Aktivér igen', exact: true })
        await aktiverIgen.click(); await c.waitForTimeout(3000)
        await aktiverIgen.waitFor(); krav(mock.table('kostplan_v1_approvals').length === plansFoer, 'fejl: andet fejlede forsøg må ikke give en godkendelse')
        await c.screenshot({ path: `${OUT}/3657-fejl-aktiver-igen.png` })
        // Aktivér igen med dobbelttryk: præcis én godkendelse og ingen ekstra version.
        await aktiverIgen.dblclick({ delay: 10 })
        await c.getByText('Planen er aktiveret for atleten.').waitFor(); await c.waitForTimeout(1000)
        krav(mock.table('kostplan_v1_approvals').length === plansFoer + 1, `fejl: genforsøg skal give præcis én godkendelse, fik ${mock.table('kostplan_v1_approvals').length - plansFoer}`)
        krav(versionerFor(mock, s.today).length === versionerFoer + 1, `fejl: tre forsøg skal give præcis én ny version, fik ${versionerFor(mock, s.today).length - versionerFoer}`)
        krav(await aktiverIgen.count() === 0, 'fejl: Aktivér igen skal forsvinde efter aktivering')
      } else {
      // Aktivér med dobbelttryk: kun én godkendelse.
      await c.getByRole('button', { name: 'Aktivér for atleten' }).dblclick({ delay: 10 })
      await c.getByText('Planen er aktiveret for atleten.').waitFor(); await c.waitForTimeout(1000)
      krav(mock.table('kostplan_v1_approvals').length === plansFoer + 1, `${navn}: skal give præcis én godkendelse, fik ${mock.table('kostplan_v1_approvals').length - plansFoer}`)
      }
      await cctx.close()
      const actx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme }), a = await actx.newPage(); a.setDefaultTimeout(240000)
      a.on('pageerror', e => errors.push(`${navn} atlet: ${e.message}`))
      await login(a, ATHLETE_USER)
      await a.getByRole('button', { name: 'Kost', exact: true }).first().click()
      const kost = a.getByRole('region', { name: 'Kost i dag' })
      await kost.waitFor({ state: 'visible' }); await tema(a, navn); await a.waitForTimeout(2500)
      const tekst = await kost.innerText()
      krav(/Fra din kostplan/.test(tekst) && /Morgenmad som planlagt/.test(tekst) && /Aftensmad som planlagt/.test(tekst), `${navn}: atleten skal se planen i Kost: ${tekst.slice(0, 400)}`)
      krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${navn}: vandret scroll`)
      if (navn === 'lys') await a.screenshot({ path: `${OUT}/3603-atlet-kost.png` })
      console.log(JSON.stringify({ tema: navn, ok: true }))
      await actx.close()
    } finally { await mock.close?.() }
  }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
