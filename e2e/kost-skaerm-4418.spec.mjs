// ORDRE 4418 (Marc 18. dec.: "kost interfasen og generelt hele elementet er stadig ikke perfekt, den forvirrer"; 15. dec.:
// "forvent ikke altid brugeren sætter sig og læser alt i kronologisk rækkefølge, det skal være intuitivt").
// Atletens Kost ved 390 px, mock, kun syntetiske navne og tal, dansk tid, mandag 21. dec. 10:00.
// Scene a: atlet A med kostplan og aftensmad koblet med atlet B (4394). Scene b: samme atlet uden kostplan.
// Tjek (efter 4418): øverst "I dag" med dagens måltider i tidsrækkefølge (klokkeslæt, varer i gram, kcal og protein),
// intet over måltiderne, et tryk på et måltid logger det som spist, dagstal under måltiderne, Indkøb og Ugen bag to knapper,
// ingen tekstlinje står to gange. Før 4418 køres samme script; tjekkene giver så BRUD, og billederne er FOER.
// Kør: E2E_VITE_PORT=5418 E2E_MOCK_PORT=8418 VITE_SUPABASE_URL=http://127.0.0.1:8418 node e2e/kost-skaerm-4418.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, B_ID, taeller, nySide, logInd, tekst, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4418'
mkdirSync(OUT, { recursive: true })
const MANDAG = '2026-12-21', MANDAG_FORMIDDAG = '2026-12-21T09:00:00Z'
const uuid = n => `44180000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const vare = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return f }
const food = (f, kcal, protein) => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: kcal, proteinG: protein, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
// Planens rækkefølge er bevidst ikke tidsrækkefølgen: "Kl. 09:30 · Mellemmåltid" står efter Frokost.
const uge = aftenGram => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 70, food: food(vare('Havregryn'), 370, 13) }] },
  { name: 'Frokost', portions: [{ grams: 120, food: food(vare('Rugbrød'), 220, 7) }, { grams: 60, food: food(vare('Æble'), 50, 0.3) }] },
  { name: 'Kl. 09:30 · Mellemmåltid', portions: [{ grams: 150, food: food(vare('Skyr naturel'), 60, 11) }] },
  { name: 'Før træning', portions: [{ grams: 110, food: food(vare('Banan'), 90, 1) }] },
  { name: 'Aftensmad', portions: [{ grams: aftenGram, food: food(vare('Kyllingebryst'), 160, 30) }] }] })

function seed() {
  const s = familieSeed(new Date(MANDAG_FORMIDDAG))
  const { tables: t, today } = s
  if (today !== MANDAG) throw new Error('Seed-dagen er ikke mandag: ' + today)
  let n = 1
  for (const [id, gram] of [[ATHLETE_ID, 260], [B_ID, 160]]) for (let i = 0; i <= 6; i++) {
    const plan = { id: uuid(n++), athlete_id: id, valid_from: plus(today, i), status: 'godkendt' }
    const vid = uuid(n++)
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(today, -2), rationale: 'Syntetisk uge til 4418', ...structuredClone(uge(gram)) })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: id, approved_at: plus(today, -1) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
  // 4394: aftensmaden er koblet med B bag scenen (samme husstand), som coachens "Kobl kost med" laver den.
  const hus = uuid(900)
  t.kost_husstand_v1.push({ id: hus, oprettet_af: ATHLETE_ID, created_at: MANDAG_FORMIDDAG, budget_kr: null })
  for (const [id, navn] of [[ATHLETE_ID, 'Forælder A'], [B_ID, 'Forælder B']]) t.kost_husstand_medlem_v1.push({ husstand_id: hus, athlete_id: id, navn, status: 'accepteret',
    joined_at: MANDAG_FORMIDDAG, left_at: null, kcal_maal: null, protein_maal: null, allergier: [], ikke_lide: [], kan_lide: [], tid_pr_dag: null, maaltider: null })
  return s
}

// Synlige tekstlinjer på siden (uden bundmenuen), oppefra, med lodret placering; kun det, der står på skærmen (ikke skjult, ikke lukket).
const linjer = page => page.evaluate(() => {
  const main = document.body
  const ud = []
  const w = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent.replace(/\s+/g, ' ').trim()
    if (!t) continue
    const el = n.parentElement
    if (!el || el.closest('nav, select, option') || !el.checkVisibility({ checkVisibilityCSS: true })) continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) continue
    ud.push({ y: Math.round(r.top + window.scrollY), t })
  }
  return ud
})

async function tilKost(a, t) {
  await t.tryk('A: fanen Kost', () => a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 60000 }))
  await a.locator('[data-kost-i-dag], [data-i-dag-4418]').first().waitFor({ state: 'visible', timeout: 60000 })
  // Kortet henter dag og plan; vent til pladsholderen er væk.
  await a.locator('[data-kost-i-dag-henter]').waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  await a.waitForTimeout(2500)
}

function dubletter(liste) {
  const set = new Map()
  for (const { t } of liste) if (/[a-zæøå]/i.test(t) && t.length >= 6) set.set(t, (set.get(t) ?? 0) + 1)
  return [...set].filter(([, n]) => n > 1).map(([t, n]) => `${t} (${n})`)
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables } = seed()
  const mock = createMockSupabase({ users, tables })
  mock.setClock?.(MANDAG_FORMIDDAG)
  await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
  await ctx.clock.install({ time: new Date(MANDAG_FORMIDDAG) })
  const fejl = [], log = [], ud = {}
  const t = taeller(log)
  const skud = (page, navn, fuld = true) => page.screenshot({ path: join(OUT, navn + '.png'), fullPage: fuld })
  try {
    const varm = await ctx.newPage()
    for (let i = 0; i < 2; i++) { await varm.goto(APP_URL, { timeout: 600000 }); await varm.locator('#athlete-auth-email').waitFor({ timeout: 300000 }).catch(() => {}); await varm.waitForTimeout(5000) }
    await varm.close()

    // Scene a: med kostplan og koblet aftensmad.
    const a = await nySide(ctx, fejl)
    a.setDefaultTimeout(60000)
    await logInd(a, ATHLETE_USER, t, 'A')
    await tilKost(a, t)
    ud.a = { linjer: await linjer(a), bredde: await vandret(a), skaermHoejde: 844 }
    await skud(a, 'a1-kost-med-plan-390')
    await skud(a, 'a1-kost-med-plan-foerste-skaerm-390', false)
    const maaltider = a.locator('[data-i-dag-maaltid]')
    ud.a.maaltider = await maaltider.count() ? await maaltider.evaluateAll(els => els.map(el => ({ id: el.getAttribute('data-i-dag-maaltid'), tid: el.getAttribute('data-tid'),
      tekst: el.innerText.replace(/\s+/g, ' ').trim(), y: Math.round(el.getBoundingClientRect().top + window.scrollY), knap: el.tagName === 'BUTTON' }))) : []
    ud.a.nu = await a.locator('[data-i-dag-nu]').evaluateAll(els => els.map(el => el.getAttribute('data-tid')))
    const ugen = a.getByRole('region', { name: 'Ugen' })
    ud.a.ugenSynligFoer = await ugen.isVisible().catch(() => false)
    ud.a.faelles = await a.getByRole('region', { name: 'Fælles', exact: true }).count()
    const ugeKnap = a.locator('[data-kost-ugen-knap]')
    const indkoebKnap = a.locator('[data-indkoeb-knap] button')
    ud.a.ugeKnap = await ugeKnap.count() ? (await ugeKnap.innerText()).trim() : null
    ud.a.indkoebKnap = await indkoebKnap.count() ? (await indkoebKnap.innerText()).trim() : null
    const tal = a.locator('[data-i-dag-tal]')
    ud.a.dagstal = await tal.count() ? { tekst: (await tal.innerText()).trim(), y: Math.round((await tal.boundingBox()).y) } : null
    if (ud.a.ugeKnap) ud.a.ugeKnapY = Math.round((await ugeKnap.boundingBox()).y)
    if (ud.a.indkoebKnap) ud.a.indkoebKnapY = Math.round((await indkoebKnap.boundingBox()).y)

    // Et tryk på Morgenmad logger den som spist.
    const morgen = ud.a.maaltider.find(m => /Morgenmad/.test(m.tekst))
    if (morgen?.knap) {
      const foer = mock.table('meal_logs').length
      await t.tryk('A: tryk på Morgenmad', () => a.locator(`[data-i-dag-maaltid="${morgen.id}"]`).click())
      await a.locator(`[data-i-dag-maaltid="${morgen.id}"][data-i-dag-spist]`).waitFor({ timeout: 30000 }).catch(() => {})
      await a.waitForTimeout(1500)
      ud.a.logget = mock.table('meal_logs').slice(foer).map(r => r.meal)
      ud.a.morgenEfter = (await a.locator(`[data-i-dag-maaltid="${morgen.id}"]`).innerText()).replace(/\s+/g, ' ').trim()
      ud.a.dagstalEfter = await tal.count() ? (await tal.innerText()).trim() : null
      await a.evaluate(() => window.scrollTo(0, 0))
      await skud(a, 'a2-efter-tryk-morgenmad-390', false)
    }
    if (ud.a.ugeKnap) {
      await t.tryk('A: Ugen', () => ugeKnap.click())
      await a.waitForTimeout(1200)
      ud.a.ugenSynligEfter = await ugen.isVisible().catch(() => false)
      await skud(a, 'a3-ugen-aaben-390')
      await t.tryk('A: Ugen lukkes', () => ugeKnap.click())
    }
    if (ud.a.indkoebKnap) {
      await t.tryk('A: Indkøb', () => indkoebKnap.click())
      await a.getByRole('region', { name: 'Indkøb fra kostplanen' }).waitFor({ timeout: 30000 }).catch(() => {})
      await a.waitForTimeout(1500)
      await skud(a, 'a4-indkoeb-aaben-390')
      ud.a.indkoebTekst = (await tekst(a.getByRole('region', { name: 'Indkøb fra kostplanen' }))).slice(0, 600)
    }
    await a.close()

    // Scene b: samme atlet uden kostplan i dag (pakken er aktiv, næste uge starter mandag 28. dec.; ellers har atleten ingen Kost-fane).
    for (const navn of ['kostplan_v1_approvals', 'kostplan_v1_plans']) {
      const tab = mock.table(navn)
      for (let i = tab.length - 1; i >= 0; i--) if (tab[i].athlete_id === ATHLETE_ID) tab.splice(i, 1)
    }
    {
      const plan = { id: uuid(800), athlete_id: ATHLETE_ID, valid_from: plus(MANDAG, 7), status: 'godkendt' }, vid = uuid(801)
      mock.table('kostplan_v1_plans').push(plan)
      mock.table('kostplan_v1_versions').push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
        basis_as_of: MANDAG, rationale: 'Syntetisk næste uge til 4418', ...structuredClone(uge(260)) })
      mock.table('kostplan_v1_approvals').push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: MANDAG + 'T08:00:00.000001Z', approval_kind: 'coach' })
    }
    const b = await nySide(ctx, fejl)
    b.setDefaultTimeout(60000)
    // Sessionen kan være husket; ellers logges ind igen.
    const email = b.locator('#athlete-auth-email'), kostFane = b.getByRole('button', { name: 'Kost', exact: true }).first()
    await email.or(kostFane).first().waitFor({ timeout: 120000 }).catch(async e => { await skud(b, 'b0-fejl'); writeFileSync(join(OUT, 'b0-fejl.txt'), await b.locator('body').innerText()); throw e })
    if (await email.isVisible()) await logInd(b, ATHLETE_USER, t, 'A uden plan')
    await tilKost(b, t)
    ud.b = { linjer: await linjer(b), bredde: await vandret(b) }
    ud.b.maaltider = await b.locator('[data-i-dag-maaltid]').count()
    await skud(b, 'b1-kost-uden-plan-390')
    await b.close()
  } finally {
    writeFileSync(join(OUT, 'resultat.json'), JSON.stringify({ ud, log, fejl }, null, 1))
    await ctx.close().catch(() => {}); await browser.close(); await mock.close().catch(() => {}); await vite.stop()
  }
  const brud = []
  const m = ud.a?.maaltider ?? []
  if (m.length !== 5) brud.push(`I dag viser ${m.length} måltider, planen har 5`)
  const tider = m.map(x => x.tid)
  if (tider.some(x => !/^\d\d:\d\d$/.test(x ?? '')) || tider.join() !== [...tider].sort().join()) brud.push(`måltiderne står ikke i tidsrækkefølge med klokkeslæt: ${tider.join(', ')}`)
  if (m.some(x => !/kl\. \d\d[.:]\d\d/.test(x.tekst) || !/\d+ g /.test(x.tekst) || !/kcal/.test(x.tekst) || !/protein/.test(x.tekst))) brud.push('et måltid mangler klokkeslæt, gram, kcal eller protein')
  if (m.some(x => !x.knap)) brud.push('et måltid er ikke en knap')
  const foersteY = m.length ? Math.min(...m.map(x => x.y)) : Infinity
  const over = (ud.a?.linjer ?? []).filter(l => l.y < foersteY - 2).map(l => l.t).filter(x => !/^(Entropi|\.|man\. 21\. dec\.)$/i.test(x))
  if (over.join('|') !== 'I dag') brud.push(`over dagens måltider står: ${over.join(' | ').slice(0, 300)}`)
  // Brugertesten: kl. 10 er skyr kl. 09:30 dagens næste måltid (Spis nu); morgenmaden kl. 7 er passeret.
  if ((ud.a?.nu ?? []).join() !== '09:30') brud.push(`Spis nu står ikke ved måltidet kl. 09:30: ${JSON.stringify(ud.a?.nu)}`)
  if (!ud.a?.dagstal || ud.a.dagstal.y < foersteY) brud.push('dagstallet står ikke under måltiderne')
  if (!ud.a?.ugeKnap || !ud.a?.indkoebKnap) brud.push('Indkøb og Ugen er ikke to knapper')
  else if (Math.abs(ud.a.ugeKnapY - ud.a.indkoebKnapY) > 8 || ud.a.ugeKnapY < ud.a.dagstal?.y) brud.push('Indkøb og Ugen står ikke sammen under dagstallet')
  if (ud.a?.ugenSynligFoer) brud.push('Ugen står åben uden tryk')
  if (ud.a?.ugeKnap && !ud.a?.ugenSynligEfter) brud.push('Ugen-knappen viser ikke Ugen')
  if (!(ud.a?.logget ?? []).some(x => /Morgenmad/.test(x))) brud.push(`et tryk på Morgenmad loggede ikke måltidet (${JSON.stringify(ud.a?.logget)})`)
  if (!/spist/i.test(ud.a?.morgenEfter ?? '')) brud.push('Morgenmad viser ikke spist efter trykket')
  if (!m.some(x => /Aftensmad/.test(x.tekst) && /Kyllingebryst/i.test(x.tekst))) brud.push('den koblede aftensmad står ikke som et normalt måltid')
  if (ud.a?.faelles) brud.push('Fælles-sektion på Kost')
  const dA = dubletter(ud.a?.linjer ?? []), dB = dubletter(ud.b?.linjer ?? [])
  if (dA.length) brud.push(`dubletter med plan: ${dA.join(', ')}`)
  if (dB.length) brud.push(`dubletter uden plan: ${dB.join(', ')}`)
  if (ud.b?.maaltider) brud.push('uden plan står planmåltider')
  if ((ud.a?.bredde ?? 0) > 390 || (ud.b?.bredde ?? 0) > 390) brud.push(`vandret rulning ${ud.a?.bredde}/${ud.b?.bredde}`)
  if (fejl.length) brud.push(`fejl i siden: ${fejl.slice(0, 3).join(' | ')}`)
  console.log(JSON.stringify({ brud, maaltider: m.map(x => x.tekst), over, dagstal: ud.a?.dagstal, logget: ud.a?.logget }, null, 1))
  console.log(`BRUD ${brud.length}`)
  process.exitCode = brud.length ? 1 : 0
}
main().catch(e => { console.error(e); process.exitCode = 2 })
