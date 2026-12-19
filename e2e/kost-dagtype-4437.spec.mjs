// ORDRE 4434 (kopi af 4424-spec med nye tjek: Gælder-tekst, Valgt med flueben, uge-tekst på Færdig). ORDRE 4424 (Marc 18. dec.: "kan vi lave en bedre måde / interfase hvor atleten måske kunne ønske måltider mere
// effektivt og evt selv vælge fx mellem 2 til 3 måltider"). Mock, 390 px, dansk tid, lørdag 19. dec. 10:00, kun syntetiske
// navne og tal. Denne uge (14. til 20. dec.) er sendt uden valg; næste uge (21. til 27. dec.) er sendt med 2 til 3 retter
// pr. måltid i to dagtyper. Atleten: linjen øverst i Kost, ét tryk pr. måltid, Færdig viser indkøbslisten, ønsker bag én
// knap. Coachen: én linje pr. atlet, "Ikke valgt endnu" før og "Valgt" efter.
// Kør: E2E_VITE_PORT=5424 E2E_MOCK_PORT=8424 VITE_SUPABASE_URL=http://127.0.0.1:8424 node e2e/kost-vaelgtest-4434.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, taeller, nySide, logInd, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { supportedFoodSnapshot } from '../src/entropi2/kostplan/sqlSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4434'
mkdirSync(OUT, { recursive: true })
const LOERDAG = '2026-12-19', NU = '2026-12-19T09:00:00Z'
const uuid = n => `44240000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const snap = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return supportedFoodSnapshot(f) }
const maaltid = (name, varer) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [{ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) }] }).meals[0]
const RETTER = {
  Morgenmad: [[['Skyr naturel', 250], ['Havregryn', 60], ['Banan', 100]], [['Æg helt', 150], ['Rugbrød', 80], ['Agurk', 80]], [['Havregryn', 80], ['Mælk minimælk', 250], ['Æble', 120]]],
  Frokost: [[['Rugbrød', 120], ['Kyllingebryst', 100], ['Agurk', 80]], [['Pasta kogt', 220], ['Tun i vand', 100], ['Majs kogt', 60]]],
  Aftensmad: [[['Laks fersk', 180], ['Ris kogt', 250], ['Broccoli', 150]], [['Kyllingebryst', 180], ['Pasta kogt', 250], ['Gulerod', 100]], [['Hakket oksekød 8%', 160], ['Kartofler kogte', 300], ['Ærter frosne', 100]]],
}
const MAALTIDER = ['Morgenmad', 'Frokost', 'Aftensmad']

function seed() {
  const s = familieSeed(new Date(NU))
  const { tables: t, today } = s
  if (today !== LOERDAG) throw new Error('Seed-dagen er ikke lørdag: ' + today)
  for (const name of ['kost_valg_v1_alternativer', 'kost_valg_v1_valg', 'kost_oensker_v1']) t[name] = t[name] ?? []
  let n = 1
  // Denne uge (mandag 14. til søndag 20.) uden valg; næste uge (21. til 27.) med valg i to dagtyper.
  for (let i = -5; i <= 8; i++) {
    const dato = plus(today, i), naeste = i >= 2, dagtype = i % 2 === 0 ? 0 : 1
    const plan = { id: uuid(n++), athlete_id: ATHLETE_ID, valid_from: dato, status: 'godkendt' }, vid = uuid(n++)
    const meals = MAALTIDER.map(m => maaltid(m, RETTER[m][0]))
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: dato, portion_guidance: null, basis_as_of: plus(today, -9),
      rationale: 'Syntetisk uge til 4424', goal: 'vedligehold', intensity: 0, calculation_basis: null, meals })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: plus(today, -1) + 'T10:00:00.000001Z', approval_kind: 'coach' })
    if (naeste) MAALTIDER.forEach((m, j) => {
      // Hviledage (dagtype 1) har kun 2 retter til aftensmad.
      const retter = dagtype === 1 && m === 'Aftensmad' ? RETTER[m].slice(0, 2) : RETTER[m]
      retter.forEach((r, k) => t.kost_valg_v1_alternativer.push({ version_id: vid, dagtype, maaltid_nr: j, alternativ_nr: k, meal: maaltid(m, r), created_at: plus(today, -1) + 'T09:00:00Z' }))
    })
  }
  return s
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables } = seed()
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

    // Coachen før: "Ikke valgt endnu".
    const c = await nySide(ctx, fejl)
    c.setDefaultTimeout(60000)
    await logInd(c, COACH_USER, t, 'Coach')
    const coachLinje = c.locator(`[data-coach-kost-valg="${ATHLETE_ID}"]`)
    await coachLinje.waitFor({ timeout: 90000 }).catch(() => {})
    ud.coachFoer = await coachLinje.count() ? (await coachLinje.innerText()).trim() : null
    if (ud.coachFoer !== 'Retter til næste uge: Ikke valgt endnu') brud(`coachens linje før: ${ud.coachFoer}`)
    if (await coachLinje.count()) await coachLinje.scrollIntoViewIfNeeded()
    await c.close()

    const a = await nySide(await nyCtx(), fejl)
    a.setDefaultTimeout(60000)
    await logInd(a, ATHLETE_USER, t, 'Atlet')
    await t.tryk('Atlet: fanen Kost', () => a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 60000 }))
    const linje = a.locator('[data-kost-vaelg-linje]')
    await linje.waitFor({ timeout: 60000 }).catch(() => {})
    await a.waitForTimeout(1500)
    if (!await linje.count()) brud('linjen "Vælg dine retter til næste uge" står ikke i Kost')
    const start = t.antal, t0 = Date.now()
    await t.tryk('Atlet: Vælg dine retter til næste uge', () => linje.click())
    const kortTal = []
    for (let i = 0; i < 12 && await a.locator('[data-kost-vaelg]').count(); i++) {
      const kort = a.locator('[data-kost-ret]')
      kortTal.push(await kort.count())
      if (i === 1) {
        await t.tryk('Atlet: Ønsk en ret / Vil ikke have', () => a.locator('[data-kost-oensker-knap]').click())
        await t.tryk('Atlet: skriver ønske', () => a.locator('[data-kost-oensker] input').fill('gerne laks i ovn'))
        await t.tryk('Atlet: Send ønske', () => a.getByRole('button', { name: 'Send ønske' }).click())
        await a.waitForTimeout(500)
        await a.locator('[data-kost-oensker-knap]').click()
      }
      const nr = i % kortTal.at(-1)
      await t.tryk(`Atlet: vælger ret ${nr + 1} af ${kortTal.at(-1)}`, () => kort.nth(nr).click())
      await a.waitForTimeout(400)
    }
    ud.kortTal = kortTal
    ud.trykTilFaerdig = t.antal - start - 3
    ud.sekunder = Math.round((Date.now() - t0) / 1000)
    if (kortTal.some(k => k < 2 || k > 3)) brud(`kort pr. måltid: ${kortTal.join(', ')}`)
    if (kortTal.length !== 6) brud(`skridt: ${kortTal.length} (forventet 6: 2 dagtyper x 3 måltider)`)
    const faerdig = a.locator('[data-kost-vaelg-faerdig]')
    if (!await faerdig.count()) brud('Færdig viser ikke indkøbslisten')
    else ud.indkoeb = (await faerdig.innerText()).replace(/\n+/g, ' | ')
    const uger = (await faerdig.innerText()).match(/varer til næste uge, (\d\d\.\d\d)\. til (\d\d\.\d\d)\./)
    ud.ugeTekst = uger ? uger[0] : null
    if (!uger) brud('Færdig mangler "varer til næste uge, dd.mm. til dd.mm."')
    await a.locator('[data-kost-vaelg-faerdig]').screenshot({ path: join(OUT, '2-faerdig-uge-tekst-390.png') })
    await t.tryk('Atlet: Ret valgene', () => a.locator('[data-kost-vaelg-aendr]').click())
    const valgtKort = a.locator('[data-kost-ret][data-valgt]')
    ud.valgtKort = await valgtKort.count()
    const tekst1 = await a.locator('[data-kost-vaelg]').innerText()
    ud.skridtTekst = tekst1.split(String.fromCharCode(10)).slice(1, 3).join(' ') || null
    if (ud.valgtKort !== 1 || !tekst1.includes('✓ Valgt')) brud('kort-skridt viser ikke ét Valgt-kort med flueben')
    if (!/gælder\s*(man|ons|tir|tor|fre|lør|søn)/.test(tekst1) || /til disse dage/.test(tekst1)) brud('kort-skridt mangler "Valget gælder man, ons..." eller har stadig "til disse dage"')
    if (/Dagtype/.test(tekst1)) brud('kort-skridt viser stadig "Dagtype"')
    await a.locator('[data-kost-vaelg]').screenshot({ path: join(OUT, '1-kort-valgt-gaelder-390.png') })
    await t.tryk('Atlet: Til indkøbslisten', () => a.getByRole('button', { name: 'Til indkøbslisten' }).click())
    await t.tryk('Atlet: Færdig', () => a.getByRole('button', { name: 'Færdig', exact: true }).click())
    await a.waitForTimeout(800)
    if (await linje.count()) brud('linjen står stadig efter valget')
    if (await a.locator('text=Dagtype').count()) brud('Dagtype-tekst på siden')
    ud.retKnap = await a.locator('[data-kost-vaelg-ret]').count() ? (await a.locator('[data-kost-vaelg-ret]').innerText()).trim() : null
    ud.bredde = await vandret(a)
    if (ud.bredde > 390) brud(`vandret rul: ${ud.bredde} px`)
    ud.valg = tables.kost_valg_v1_valg.length
    ud.oensker = tables.kost_oensker_v1.map(o => ({ slags: o.slags, tekst: o.tekst ?? null, varer: o.varer ?? null }))
    await a.close()

    const c2 = await nySide(await nyCtx(), fejl)
    c2.setDefaultTimeout(60000)
    await logInd(c2, COACH_USER, t, 'Coach')
    const efter = c2.locator(`[data-coach-kost-valg="${ATHLETE_ID}"]`)
    await efter.waitFor({ timeout: 90000 }).catch(() => {})
    ud.coachEfter = await efter.count() ? (await efter.innerText()).trim() : null
    if (!/^Retter til næste uge: Valgt · Kost: ønsker gerne laks i ovn/.test(ud.coachEfter ?? '')) brud(`coachens linje efter: ${ud.coachEfter}`)
    if (await efter.count()) await efter.scrollIntoViewIfNeeded()
  } catch (e) {
    brud('fejl: ' + e.message.split('\n')[0])
  } finally {
    ud.fejl = fejl
    ud.log = log
    writeFileSync(join(OUT, 'resultat.json'), JSON.stringify(ud, null, 1))
    console.log(JSON.stringify({ brud: ud.brud, kortTal: ud.kortTal, tryk: ud.trykTilFaerdig, coachFoer: ud.coachFoer, coachEfter: ud.coachEfter, fejl: fejl.slice(0, 5) }, null, 1))
    console.log(`BRUD ${ud.brud.length}`)
    for (const k of kontekster) await k.close().catch(() => {}); await browser.close().catch(() => {}); await mock.close().catch(() => {}); await vite.stop()
    process.exitCode = ud.brud.length ? 1 : 0
  }
}

main()
