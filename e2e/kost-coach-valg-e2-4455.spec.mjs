// ORDRE 4455 (fund i 4445; Marc 18. dec. kl. 21:24: "der skal være både en kontrol men også en mulighed for individuel variation").
// Mock, 390 px, dansk tid, lørdag 19. dec. kl. 13, kun syntetiske navne og tal. Ugen 14. til 20. dec. er sendt med retter at vælge
// imellem; atleten har valgt morgenmad og aftensmad (frokost ikke), ønsker "Mere fisk" og vil ikke have rosenkål, og har spist ude
// til frokost i dag. Coachen åbner Entropi 2's Kost & mål (ClaudeWeek) og ser valg og ønsker ved siden af de tilpassede dage.
// Kør: E2E_VITE_PORT=5455 E2E_MOCK_PORT=8455 VITE_SUPABASE_URL=http://127.0.0.1:8455 node e2e/kost-coach-valg-e2-4455.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, taeller, nySide, logInd, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { supportedFoodSnapshot } from '../src/entropi2/kostplan/sqlSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4455'
mkdirSync(OUT, { recursive: true })
const LOERDAG = '2026-12-19', NU = '2026-12-19T12:00:00Z'
const uuid = n => `44550000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const snap = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return supportedFoodSnapshot(f) }
const maaltid = (name, varer) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [{ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) }] }).meals[0]
const RETTER = {
  Morgenmad: [[['Skyr naturel', 250], ['Havregryn', 60], ['Banan', 100]], [['Æg helt', 150], ['Rugbrød', 80], ['Agurk', 80]]],
  Frokost: [[['Rugbrød', 120], ['Kyllingebryst', 100], ['Agurk', 80]], [['Pasta kogt', 220], ['Tun i vand', 100], ['Majs kogt', 60]]],
  'Kl. 15:30 · Mellemmåltid': [[['Skyr naturel', 200], ['Æble', 120]]],
  Aftensmad: [[['Laks fersk', 180], ['Ris kogt', 250], ['Broccoli', 150]], [['Kyllingebryst', 180], ['Pasta kogt', 250], ['Gulerod', 100]], [['Hakket oksekød 8%', 160], ['Kartofler kogte', 300], ['Ærter frosne', 100]]],
}

function seed() {
  const s = familieSeed(new Date(NU))
  const { tables: t, today } = s
  if (today !== LOERDAG) throw new Error('Seed-dagen er ikke lørdag: ' + today)
  t.kost_dag_afvigelser_v1 = [{ id: uuid(900), athlete_id: ATHLETE_ID, dato: today, handlinger: [{ type: 'ude', mealId: 'm2', skoen: 'normal', navn: 'Frokost' }],
    created_at: NU, updated_at: NU }]
  t.kost_valg_v1_alternativer = []
  t.kost_valg_v1_valg = []
  t.kost_oensker_v1 = [
    { id: uuid(901), athlete_id: ATHLETE_ID, slags: 'tekst', tekst: 'Mere fisk', maaltid: null, varer: null, created_at: plus(today, -1) + 'T10:00:00Z' },
    { id: uuid(902), athlete_id: ATHLETE_ID, slags: 'vil_ikke', tekst: null, maaltid: null, varer: ['Rosenkål'], created_at: plus(today, -1) + 'T09:00:00Z' }]
  let n = 1
  // Ugen mandag 14. til søndag 20. dec.; retterne skifter fra dag til dag.
  for (let i = -5; i <= 1; i++) {
    const dato = plus(today, i)
    const plan = { id: uuid(n++), athlete_id: ATHLETE_ID, valid_from: dato, status: 'godkendt' }, vid = uuid(n++)
    const meals = Object.entries(RETTER).map(([m, r]) => maaltid(m, r[0]))
    // Samme dagtype hele ugen; morgenmad ret 2 og aftensmad ret 1 er valgt, frokost ikke.
    Object.entries(RETTER).forEach(([m, r], j) => r.forEach((varer, k) => t.kost_valg_v1_alternativer.push({ version_id: vid, dagtype: 0, maaltid_nr: j,
      alternativ_nr: k, meal: maaltid(m, varer), created_at: plus(today, -6) + 'T10:00:00Z' })))
    t.kost_valg_v1_valg.push({ version_id: vid, maaltid_nr: 0, alternativ_nr: 1, athlete_id: ATHLETE_ID }, { version_id: vid, maaltid_nr: 3, alternativ_nr: 0, athlete_id: ATHLETE_ID })
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: dato, portion_guidance: null, basis_as_of: plus(today, -9),
      rationale: 'Syntetisk uge til 4455', goal: 'vedligehold', intensity: 0, calculation_basis: null, meals })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: plus(today, -6) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
  return s
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables } = seed()
  const foer = JSON.stringify([tables.kostplan_v1_versions, tables.kost_valg_v1_valg, tables.kost_oensker_v1])
  const navn = tables.athletes.find(x => x.id === ATHLETE_ID)?.name
  const mock = createMockSupabase({ users, tables })
  mock.setClock?.(NU)
  await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
  await ctx.clock.install({ time: new Date(NU) })
  const fejl = [], log = [], ud = { brud: [] }
  const t = taeller(log)
  const brud = tekst => { ud.brud.push(tekst); log.push('BRUD: ' + tekst) }
  try {
    const varm = await ctx.newPage()
    for (let i = 0; i < 2; i++) { await varm.goto(APP_URL, { timeout: 600000 }); await varm.locator('#athlete-auth-email').waitFor({ timeout: 300000 }).catch(() => {}); await varm.waitForTimeout(5000) }
    await varm.close()

    // Coachen: atletens profil, Kost & mål (Entropi 2, ClaudeWeek).
    const c = await nySide(ctx, fejl)
    c.setDefaultTimeout(60000)
    await logInd(c, COACH_USER, t, 'Coach')
    await c.locator('[data-coach-idag]').waitFor({ timeout: 90000 }).catch(() => {})
    await t.tryk('Coach: åbner atletens program', () => c.getByRole('button', { name: `Åbn programmet for ${navn}` }).first().click())
    await t.tryk('Coach: Kost & mål', () => c.getByRole('button', { name: /Kost & mål/ }).first().click())
    await c.getByText('Forslag fra Claude').first().waitFor({ timeout: 60000 }).catch(() => {})
    const valg = c.locator('[data-kost-coach-valg]')
    await valg.waitFor({ timeout: 60000 }).catch(() => {})
    ud.antalValg = await valg.count()
    ud.coach = ud.antalValg ? (await valg.first().innerText()).replace(/\n+/g, ' | ') : null
    ud.dage = await c.locator('[data-kost-coach-dag]').count()
    ud.iClaudeWeek = await c.getByText('Forslag fra Claude').count()
    if (!ud.iClaudeWeek) brud('Kost & mål viser ikke ClaudeWeek')
    if (ud.antalValg !== 1) brud(`valg og ønsker vises ${ud.antalValg} gange`)
    if (!ud.coach) await c.screenshot({ path: join(OUT, 'c0-coach-uden-valg-390.png'), fullPage: true })
    else {
      for (const tekst of ['Atletens valg af retter', 'Ugen fra 14. dec.', 'Morgenmad: Æg', 'Frokost: Ikke valgt endnu', 'Aftensmad: Laks', 'Atletens ønsker', 'Ønsker: Mere fisk', 'Vil ikke have: Rosenkål'])
        if (!ud.coach.includes(tekst)) brud(`mangler "${tekst}": ${ud.coach}`)
      if (/Mellemmåltid/.test(ud.coach)) brud('mellemmåltid med én ret vises som valg')
      await valg.first().scrollIntoViewIfNeeded()
      await c.screenshot({ path: join(OUT, 'c1-coach-valg-e2-390.png') })
      await c.screenshot({ path: join(OUT, 'c2-coach-valg-e2-hel-390.png'), fullPage: true })
    }
    if (!ud.dage) brud('de tilpassede dage står ikke længere i Kost & mål')
    ud.bredde = await vandret(c)
    if (ud.bredde > 390) brud(`vandret rul: ${ud.bredde} px`)
    if (JSON.stringify([mock.table('kostplan_v1_versions'), mock.table('kost_valg_v1_valg'), mock.table('kost_oensker_v1')]) !== foer) brud('coachens visning har skrevet')
    if (fejl.length) brud('sidefejl: ' + fejl[0])
  } catch (e) {
    brud('fejl: ' + e.message.split('\n')[0])
  } finally {
    ud.fejl = fejl
    ud.log = log
    writeFileSync(join(OUT, 'resultat.json'), JSON.stringify(ud, null, 1))
    console.log(JSON.stringify({ brud: ud.brud, coach: ud.coach, dage: ud.dage, fejl: fejl.slice(0, 5) }, null, 1))
    console.log(`BRUD ${ud.brud.length}`)
    await ctx.close().catch(() => {}); await browser.close().catch(() => {}); await mock.close().catch(() => {}); await vite.stop()
    process.exitCode = ud.brud.length ? 1 : 0
  }
}

main()
