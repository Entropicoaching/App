// ORDRE 4487 (Marc 18. dec. kl. 21:24: "mulighed for individuel variation på dagen alt efter hvad der passer i livet"; kl. 20:41:
// højst 2 måltider mellem 7 og 16). Mock, 390 px, dansk tid, lørdag 19. dec. kl. 13, kun syntetiske navne og tal.
// Atleten flytter aftensmad til 14:00 (2 tryk): "Det bliver 3 måltider før kl. 16" står, men flytningen gemmes. Så frokost
// til 17:30 (2 tryk), og advarslen går væk. Dagens kcal og protein er uændrede, og coachens sendte uge røres ikke.
// Kør: E2E_VITE_PORT=5487 E2E_MOCK_PORT=8487 VITE_SUPABASE_URL=http://127.0.0.1:8487 node e2e/kost-flyt-frit-4487.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, taeller, nySide, logInd, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { supportedFoodSnapshot } from '../src/entropi2/kostplan/sqlSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4487'
mkdirSync(OUT, { recursive: true })
const LOERDAG = '2026-12-19', NU = '2026-12-19T12:00:00Z'
const uuid = n => `44870000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const snap = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return supportedFoodSnapshot(f) }
const maaltid = (name, varer) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [{ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) }] }).meals[0]
// 4417: morgenmad og frokost før kl. 16, resten efter.
const RETTER = {
  Morgenmad: [['Skyr naturel', 250], ['Havregryn', 60], ['Banan', 100]],
  Frokost: [['Rugbrød', 120], ['Kyllingebryst', 100], ['Agurk', 80]],
  Aftensmad: [['Laks fersk', 180], ['Ris kogt', 250], ['Broccoli', 150]],
  Aftensnack: [['Skyr naturel', 200], ['Havregryn', 40]],
}

function seed() {
  const s = familieSeed(new Date(NU))
  const { tables: t, today } = s
  if (today !== LOERDAG) throw new Error('Seed-dagen er ikke lørdag: ' + today)
  t.kost_dag_afvigelser_v1 = []
  let n = 1
  for (let i = -5; i <= 1; i++) {
    const dato = plus(today, i)
    const plan = { id: uuid(n++), athlete_id: ATHLETE_ID, valid_from: dato, status: 'godkendt' }, vid = uuid(n++)
    const meals = Object.entries(RETTER).map(([m, r]) => maaltid(m, r))
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: dato, portion_guidance: null, basis_as_of: plus(today, -9),
      rationale: 'Syntetisk uge til 4487', goal: 'vedligehold', intensity: 0, calculation_basis: null, meals })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: plus(today, -6) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
  return s
}

const sum = rows => rows.reduce((s, x) => {
  const m = /(\d+) kcal · (\d+) g protein/.exec(x)
  return m ? { kcal: s.kcal + Number(m[1]), protein: s.protein + Number(m[2]) } : s
}, { kcal: 0, protein: 0 })

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables } = seed()
  const planFoer = JSON.stringify(tables.kostplan_v1_versions)
  const mock = createMockSupabase({ users, tables })
  mock.setClock?.(NU)
  await mock.listen(MOCK_PORT)
  const kontekster = []
  const nyCtx = async () => { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
    await c.clock.install({ time: new Date(NU) }); kontekster.push(c); return c }
  const ctx = await nyCtx()
  const fejl = [], log = [], ud = { brud: [] }
  const t = taeller(log)
  const brud = tekst => { ud.brud.push(tekst); log.push('BRUD: ' + tekst) }
  const skud = (page, navn, fuld = false) => page.screenshot({ path: join(OUT, navn + '.png'), fullPage: fuld })
  try {
    const varm = await ctx.newPage()
    for (let i = 0; i < 2; i++) { await varm.goto(APP_URL, { timeout: 600000 }); await varm.locator('#athlete-auth-email').waitFor({ timeout: 300000 }).catch(() => {}); await varm.waitForTimeout(5000) }
    await varm.close()

    const a = await nySide(ctx, fejl)
    a.setDefaultTimeout(60000)
    await logInd(a, ATHLETE_USER, t, 'Atlet')
    await t.tryk('Atlet: fanen Kost', () => a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 60000 }))
    const liste = a.locator('[data-i-dag-liste]')
    await liste.waitFor({ timeout: 60000 }).catch(() => {})
    await a.waitForTimeout(1500)
    if (!await liste.count()) brud('I dag-listen står ikke i Kost')
    const tekster = async () => (await a.locator('[data-i-dag-maaltid]').allInnerTexts()).map(x => x.replace(/\n+/g, ' | '))
    ud.foer = await tekster()
    ud.sumFoer = sum(ud.foer)

    // Aftensmad til 14:00: Tilpas aftensmad + 14:00 = 2 tryk.
    let start = t.antal
    await t.tryk('Atlet: Tilpas aftensmad', () => a.getByRole('button', { name: 'Tilpas aftensmad', exact: true }).click())
    await a.locator('[data-tilpas-panel]').waitFor()
    ud.tider = await a.locator('[data-tilpas^="flyt-"]').allInnerTexts()
    if (ud.tider.length !== 29 || ud.tider[0] !== '07:00' || ud.tider.at(-1) !== '21:00') brud(`tiderne: ${ud.tider.join(' ')}`)
    await a.locator('[data-flyt-tider]').scrollIntoViewIfNeeded()
    await skud(a, 'a1-flyt-tider-390')
    await t.tryk('Atlet: 14:00', () => a.locator('[data-tilpas="flyt-14:00"]').click())
    await a.waitForTimeout(800)
    ud.trykAften = t.antal - start
    ud.efterAften = await tekster()
    ud.advarsel = await a.locator('[data-foer16-advarsel]').count() ? await a.locator('[data-foer16-advarsel]').innerText() : null
    if (!/^Det bliver 3 måltider før kl\. 16/.test(ud.advarsel ?? '')) brud(`advarslen: ${ud.advarsel}`)
    if (!ud.efterAften.some(x => /kl\. 14:00/.test(x) && /Flyttet/.test(x))) brud('aftensmaden står ikke kl. 14:00')
    if (JSON.stringify(sum(ud.efterAften)) !== JSON.stringify(ud.sumFoer)) brud(`kcal og protein ændret: ${JSON.stringify(sum(ud.efterAften))} mod ${JSON.stringify(ud.sumFoer)}`)
    await liste.scrollIntoViewIfNeeded()
    await skud(a, 'a2-advarsel-foer16-390', true)
    ud.bredde = await vandret(a)
    if (ud.bredde > 390) brud(`vandret rul: ${ud.bredde} px`)

    // Frokost til 17:30: 2 tryk; så er der 2 før kl. 16 igen, og advarslen er væk.
    start = t.antal
    await t.tryk('Atlet: Tilpas frokost', () => a.getByRole('button', { name: 'Tilpas frokost', exact: true }).click())
    await t.tryk('Atlet: 17:30', () => a.locator('[data-tilpas="flyt-17:30"]').click())
    await a.waitForTimeout(800)
    ud.trykFrokost = t.antal - start
    ud.efterFrokost = await tekster()
    if (await a.locator('[data-foer16-advarsel]').count()) brud('advarslen står stadig med 2 før kl. 16')
    if (JSON.stringify(sum(ud.efterFrokost)) !== JSON.stringify(ud.sumFoer)) brud('kcal og protein ændret efter frokost')
    ud.besked = await a.locator('[data-variation-besked]').count() ? await a.locator('[data-variation-besked]').innerText() : null
    await skud(a, 'a3-frokost-1730-390', true)
    ud.raekker = mock.table('kost_dag_afvigelser_v1').map(r => ({ dato: r.dato, handlinger: r.handlinger.map(h => `${h.navn}:${h.type}:${h.minut}`) }))
    if (!ud.raekker.length) brud('flytningerne blev ikke gemt i kost_dag_afvigelser_v1')
    if (JSON.stringify(mock.table('kostplan_v1_versions')) !== planFoer) brud('coachens sendte uge er ændret')
    if (ud.trykAften > 2 || ud.trykFrokost > 2) brud(`tryk: aften ${ud.trykAften}, frokost ${ud.trykFrokost}`)
    await a.close()
  } catch (e) {
    brud('fejl: ' + e.message.split('\n')[0])
  } finally {
    ud.fejl = fejl
    ud.log = log
    writeFileSync(join(OUT, 'resultat.json'), JSON.stringify(ud, null, 1))
    console.log(JSON.stringify({ brud: ud.brud, trykAften: ud.trykAften, trykFrokost: ud.trykFrokost, advarsel: ud.advarsel, besked: ud.besked,
      sumFoer: ud.sumFoer, raekker: ud.raekker, bredde: ud.bredde, fejl: fejl.slice(0, 5) }, null, 1))
    console.log(`BRUD ${ud.brud.length}`)
    for (const k of kontekster) await k.close().catch(() => {}); await browser.close().catch(() => {}); await mock.close().catch(() => {}); await vite.stop()
    process.exitCode = ud.brud.length ? 1 : 0
  }
}

main()
