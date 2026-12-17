// ORDRE 4394 (Marc 17. dec.: "der skal ikke være så meget på atletens skærm det skal være noget jeg bag scenen kobler
// atleter sammen med kost skillen"). 390 px, mock, kun syntetiske navne og tal, dansk tid, mandag 21. dec. 10:00.
// Coachen åbner ⋯ ved Forælder A på forsiden og kobler kosten med Forælder B (Kobl kost med). Findes knappen ikke
// (før 4394), lægges samme kobling direkte i mockens tabel, så atletens skærm kan sammenlignes.
// Atleten A åbner Kost: tjek (1) ingen Fælles-sektion, (2) Indkøb-knappen står som før, (3) bag Indkøb ligger
// "Samlet for husstanden" med begges varer. Til sidst Fjern kobling hos coachen.
// Kør: E2E_VITE_PORT=5394 E2E_MOCK_PORT=8394 VITE_SUPABASE_URL=http://127.0.0.1:8394 node e2e/kost-kobling-4394.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, B_ID, taeller, nySide, logInd, tekst, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4394'
mkdirSync(OUT, { recursive: true })
const MANDAG = '2026-12-21', MANDAG_FORMIDDAG = '2026-12-21T09:00:00Z'
const uuid = n => `43940000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const vare = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return f }
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
// Samme aftensmad hos begge, egne gram (som kost-skillen laver den med --aftensmad-fra).
const uge = (aftenGram, morgen) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 70, food: food(vare(morgen)) }] },
  { name: 'Frokost', portions: [{ grams: 120, food: food(vare('Rugbrød')) }] },
  { name: 'Aftensmad', portions: [{ grams: aftenGram, food: food(vare('Kyllingebryst')) }] }] })

function seed() {
  const s = familieSeed(new Date(MANDAG_FORMIDDAG))
  const { tables: t, today } = s
  if (today !== MANDAG) throw new Error('Seed-dagen er ikke mandag: ' + today)
  let n = 1
  for (const [id, gram, morgen] of [[ATHLETE_ID, 200, 'Havregryn'], [B_ID, 120, 'Skyr naturel']]) for (let i = 0; i <= 6; i++) {
    const plan = { id: uuid(n++), athlete_id: id, valid_from: plus(today, i), status: 'godkendt' }
    const vid = uuid(n++)
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(today, -2), rationale: 'Syntetisk uge til 4394', ...structuredClone(uge(gram, morgen)) })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: id, approved_at: plus(today, -1) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
  return s
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables } = seed()
  const mock = createMockSupabase({ users, tables })
  mock.setClock?.(MANDAG_FORMIDDAG)
  await mock.listen(MOCK_PORT)
  const ny = async () => { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' }); await c.clock.install({ time: new Date(MANDAG_FORMIDDAG) }); return c }
  const fejl = [], log = [], ud = {}
  const t = taeller(log)
  const skud = (page, navn, loc, fuld = false) => (loc ?? page).screenshot({ path: join(OUT, navn + '.png'), ...(loc ? {} : { fullPage: fuld }) })
  const aktive = () => mock.table('kost_husstand_medlem_v1').filter(m => m.status === 'accepteret').map(m => m.athlete_id).sort()
  const ctxC = await ny(), ctxA = await ny()
  try {
    // Vite oversætter første gang under last; første indlæsning får god tid.
    const varm = await ctxC.newPage()
    // Vite kan optimere afhængigheder igen under første indlæsning (504); anden indlæsning bruger de nye.
    for (let i = 0; i < 2; i++) { await varm.goto(APP_URL, { timeout: 600000 }); await varm.locator('#athlete-auth-email').waitFor({ timeout: 300000 }).catch(() => {}); await varm.waitForTimeout(5000) }
    await varm.close()
    // 1. Coachen: forsiden, ⋯ ved Forælder A.
    const c = await nySide(ctxC, fejl)
    c.setDefaultTimeout(240000)
    await logInd(c, COACH_USER, t, 'Coach')
    await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
    const flere = c.locator(`details[data-u11-flere="${ATHLETE_ID}"]`)
    await t.tryk('Coach: ⋯ ved Forælder A', () => flere.locator(':scope > summary').click())
    await c.waitForTimeout(600)
    ud.coachFoer = await tekst(flere)
    const kontrol = flere.locator(`[data-kost-kobling="${ATHLETE_ID}"]`)
    ud.knap = await kontrol.count() > 0
    await flere.scrollIntoViewIfNeeded()
    await skud(c, 'c1-coach-atletkort-390')
    if (ud.knap) {
      await t.tryk('Coach: vælg Forælder B', () => kontrol.locator('select').selectOption(B_ID))
      await t.tryk('Coach: Kobl kost', () => kontrol.getByRole('button', { name: 'Kobl kost' }).click())
      await kontrol.locator('[data-kost-koblet]').waitFor({ timeout: 30000 })
      await c.waitForTimeout(800)
      ud.coachEfter = await tekst(flere)
      await skud(c, 'c2-coach-koblet-390')
    } else {
      t.note('Ingen Kobl kost med hos coachen (før 4394): koblingen lægges direkte i mockens tabel.')
      const hus = uuid(900)
      mock.table('kost_husstand_v1').push({ id: hus, oprettet_af: ATHLETE_ID, created_at: new Date().toISOString(), budget_kr: null })
      for (const [id, navn] of [[ATHLETE_ID, 'Forælder A'], [B_ID, 'Forælder B']]) mock.table('kost_husstand_medlem_v1').push({ husstand_id: hus, athlete_id: id, navn, status: 'accepteret',
        joined_at: new Date().toISOString(), left_at: null, kcal_maal: null, protein_maal: null, allergier: [], ikke_lide: [], kan_lide: [], tid_pr_dag: null, maaltider: null })
    }
    ud.koblet = aktive()

    // 2. Atleten A: Kost.
    const a = await nySide(ctxA, fejl)
    await logInd(a, ATHLETE_USER, t, 'A')
    await t.tryk('A: fanen Kost', () => a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 60000 }))
    await a.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 30000 })
    await a.waitForTimeout(2500)
    ud.faellesSektioner = await a.getByRole('region', { name: 'Fælles', exact: true }).count()
    ud.kostTekst = (await tekst(a.locator('main').first())).slice(0, 1500)
    ud.bredde = await vandret(a)
    await skud(a, 'a1-atlet-kost-390', null, true)
    const indkoeb = a.locator('[data-indkoeb-knap] button')
    ud.indkoebKnap = await indkoeb.count() ? (await indkoeb.innerText()).trim() : null
    if (ud.indkoebKnap) {
      await t.tryk('A: Indkøb', () => indkoeb.click())
      await a.waitForTimeout(1500)
      const samlet = a.locator('[data-husstand-indkoeb]')
      ud.samletFindes = await samlet.count() > 0
      if (ud.samletFindes) {
        await t.tryk('A: Samlet for husstanden', () => samlet.locator('summary').click())
        await samlet.getByText(/Alle i husstanden lagt sammen/).waitFor({ timeout: 60000 })
        await a.waitForTimeout(800)
        ud.samletTekst = await tekst(samlet)
        await samlet.scrollIntoViewIfNeeded()
        await skud(a, 'a2-atlet-indkoeb-husstand-390', samlet)
      }
    }

    // 3. Coachen fjerner koblingen.
    if (ud.knap) {
      const fjern = flere.getByRole('button', { name: 'Fjern kostkobling for Forælder A' })
      if (!(await flere.evaluate(d => d.open))) await t.tryk('Coach: ⋯ ved Forælder A igen', () => flere.locator(':scope > summary').click())
      await t.tryk('Coach: Fjern kobling', () => fjern.click({ timeout: 30000 }))
      await kontrol.locator('select').waitFor({ timeout: 30000 })
      ud.efterFjern = aktive()
    }
  } finally {
    writeFileSync(join(OUT, 'resultat.json'), JSON.stringify({ ud, log, fejl }, null, 1))
    await ctxC.close().catch(() => {}); await ctxA.close().catch(() => {}); await browser.close(); await mock.close().catch(() => {}); await vite.stop()
  }
  const brud = []
  if (!ud.knap) brud.push('coachen har ingen Kobl kost med')
  if (ud.faellesSektioner !== 0) brud.push(`atletens Kost har ${ud.faellesSektioner} Fælles-sektion`)
  if (!ud.indkoebKnap) brud.push('ingen Indkøb-knap')
  if (!ud.samletFindes || !/Forælder A/.test(ud.samletTekst ?? '') || !/Forælder B/.test(ud.samletTekst ?? '')) brud.push('husstandens samlede liste mangler bag Indkøb')
  if (ud.koblet.join() !== [ATHLETE_ID, B_ID].sort().join()) brud.push('koblingen står ikke i kost_husstand_medlem_v1')
  if (ud.knap && ud.efterFjern?.length) brud.push('Fjern kobling efterlod medlemmer')
  if (ud.bredde > 390) brud.push(`vandret rulning ${ud.bredde}`)
  if (fejl.length) brud.push(`fejl i siden: ${fejl.slice(0, 3).join(' | ')}`)
  console.log(JSON.stringify({ brud, ud: { ...ud, kostTekst: undefined } }, null, 1))
  console.log(`BRUD ${brud.length}`)
  process.exitCode = brud.length ? 1 : 0
}
main().catch(e => { console.error(e); process.exitCode = 2 })
