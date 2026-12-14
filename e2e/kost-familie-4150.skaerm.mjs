// ORDRE 4150: en familie i Kost, Fælles mod mocken: to voksne med login (A og B) og et barn uden login.
// A: ser husstanden, tilføjer barnet, vælger fælles aftensmad, laver listen og krydser en linje af med pris.
// B: logger ind i egen browserkontekst, ser barnet, aftensmaden med gram pr. person og A's kryds, sætter budget.
// ORDRE 4165: fælles aftensmad i dag (Pasta bolognese, uden kylling). Egen aftensmad fra kostugen (kylling, ris, broccoli)
// står ikke på den fælles eller den personlige liste i dag; de andre seks dage er uændrede.
// ORDRE 4170: den personlige liste er læst igen af sig selv, da retten blev valgt; intet tryk på "Hent indkøbsgrundlag igen".
// Skærmbilleder i 390 og 1280 px. Kun syntetiske navne. Mocken kender ingen funktioner; rpc svares af dette script
// og retter i de samme tabeller, som mocken læser (samme virkning som databasens funktioner).
// Egne porte: E2E_VITE_PORT, E2E_MOCK_PORT og VITE_SUPABASE_URL sættes af kalderen.
// Kør: node e2e/kost-familie-4150.skaerm.mjs <billedmappe>
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4150'
mkdirSync(OUT, { recursive: true })
const B_USER = { id: '41500000-0000-4000-8000-0000000000b0', email: 'b@e2e.test', password: 'e2e-pass-b', role: 'athlete' }
const PARTNER_ID = '41500000-0000-4000-8000-0000000000b2'
const HUS = '41500000-0000-4000-8000-0000000000c1'
const uuid = n => `41500000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const vare = navn => FOODS.find(f => f.name === navn)
const uge = faktor => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 250 * faktor, food: vare('Skyr naturel') }, { grams: 60 * faktor, food: vare('Havregryn') }] },
  { name: 'Aftensmad', portions: [{ grams: 150 * faktor, food: vare('Kyllingebryst') }, { grams: 250 * faktor, food: vare('Ris kogt') }, { grams: 150 * faktor, food: vare('Broccoli') }] }] })

function seed(now = new Date()) {
  const s = buildSeed({ now })
  const t = s.tables
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Prøvebruger A', kcal_target: 2600, protein_target: 160 })
  t.profiles.push({ id: B_USER.id, role: 'athlete', email: B_USER.email, last_seen: null })
  t.athletes.push({ id: PARTNER_ID, coach_id: COACH_USER.id, user_id: B_USER.id, name: 'Prøvebruger B', email: B_USER.email, status: 'active', hidden: false,
    kcal_target: 2000, protein_target: 120, onboarding_completed_at: now.toISOString(), enkel_visning: null })
  for (const name of ['meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[name] = t[name] ?? []
  const sendt = plus(today, -1) + 'T10:00:00.000001Z'
  ;[[ATHLETE_ID, 1, 1.2], [PARTNER_ID, 101, 0.9]].forEach(([athlete, base, faktor]) => {
    for (let i = 0; i < 7; i++) {
      const plan = { id: uuid(base + i), athlete_id: athlete, valid_from: plus(today, i), status: 'godkendt' }
      t.kostplan_v1_plans.push(plan)
      t.kostplan_v1_versions.push({ id: uuid(base + 20 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
        basis_as_of: plus(today, -2), rationale: 'Syntetisk uge til 4150', ...structuredClone(uge(faktor)) })
      t.kostplan_v1_approvals.push({ version_id: uuid(base + 20 + i), plan_id: plan.id, athlete_id: athlete, approved_at: sendt, approval_kind: 'coach' })
    }
  })
  t.kost_husstand_v1 = [{ id: HUS, oprettet_af: ATHLETE_ID, budget_kr: null }]
  t.kost_husstand_medlem_v1 = [
    { husstand_id: HUS, athlete_id: ATHLETE_ID, navn: 'Prøvebruger A', status: 'accepteret', kcal_maal: null, protein_maal: null, allergier: [], ikke_lide: [] },
    { husstand_id: HUS, athlete_id: PARTNER_ID, navn: 'Prøvebruger B', status: 'accepteret', kcal_maal: 2000, protein_maal: 120, allergier: ['fisk'], ikke_lide: [] }]
  t.kost_husstand_invitation_v1 = []
  t.kost_husstand_profil_v1 = []
  t.kost_husstand_maaltid_v1 = []
  t.kost_husstand_kryds_v1 = []
  return { ...s, users: [...s.users, B_USER], today }
}

// Databasens funktioner, spillet af scriptet mod mockens egne tabeller (mock.table). Én handler pr. side, så den indloggede er kendt.
function funktioner(mock, mig) {
  const tab = navn => mock.table(navn)
  return async route => {
    const navn = route.request().url().split('/rpc/')[1].split('?')[0]
    const p = route.request().postDataJSON() ?? {}
    const svar = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) })
    if (navn === 'kost_husstand_v1_dagstal') return svar([{ athlete_id: ATHLETE_ID, kcal: 1840, protein: 131 }, { athlete_id: PARTNER_ID, kcal: 1290, protein: 88 }])
    if (navn === 'kost_husstand_v1_saet_medlem') {
      const m = tab('kost_husstand_medlem_v1').find(x => x.athlete_id === mig), a = tab('athletes').find(x => x.id === mig)
      Object.assign(m, { kcal_maal: p.p_kcal ?? a.kcal_target, protein_maal: p.p_protein ?? a.protein_target, allergier: p.p_allergier ?? m.allergier, ikke_lide: p.p_ikke_lide ?? m.ikke_lide })
      return svar(true)
    }
    if (navn === 'kost_husstand_v1_profil_gem') {
      const id = p.p_id ?? uuid(500 + tab('kost_husstand_profil_v1').length)
      const row = { id, husstand_id: HUS, navn: p.p_navn, alder: p.p_alder, andel: p.p_andel, kcal_maal: p.p_kcal, protein_maal: p.p_protein, allergier: p.p_allergier ?? [], ikke_lide: p.p_ikke_lide ?? [] }
      const n = tab('kost_husstand_profil_v1').findIndex(x => x.id === id)
      if (n >= 0) tab('kost_husstand_profil_v1')[n] = row; else tab('kost_husstand_profil_v1').push(row)
      return svar(id)
    }
    if (navn === 'kost_husstand_v1_profil_slet') { const n = tab('kost_husstand_profil_v1').findIndex(x => x.id === p.p_id); if (n >= 0) tab('kost_husstand_profil_v1').splice(n, 1); return svar(n >= 0) }
    if (navn === 'kost_husstand_v1_vaelg_maaltid') {
      const n = tab('kost_husstand_maaltid_v1').findIndex(m => m.dato === p.p_dato && m.slot === p.p_slot)
      if (n >= 0) tab('kost_husstand_maaltid_v1').splice(n, 1)
      if (p.p_opskrift) tab('kost_husstand_maaltid_v1').push({ id: uuid(600 + tab('kost_husstand_maaltid_v1').length), husstand_id: HUS, dato: p.p_dato, slot: p.p_slot, opskrift_id: p.p_opskrift, valgt_af: mig })
      return svar(null)
    }
    if (navn === 'kost_husstand_v1_kryds') {
      const n = tab('kost_husstand_kryds_v1').findIndex(k => k.uge === p.p_uge && k.noegle === p.p_noegle)
      const row = { husstand_id: HUS, uge: p.p_uge, noegle: p.p_noegle, kryds: p.p_kryds, pris_kr: p.p_pris, af: mig }
      if (n >= 0) tab('kost_husstand_kryds_v1')[n] = row; else tab('kost_husstand_kryds_v1').push(row)
      return svar(true)
    }
    if (navn === 'kost_husstand_v1_saet_budget') { tab('kost_husstand_v1')[0].budget_kr = p.p_kr; return svar(true) }
    return svar(true)
  }
}

async function logInd(ctx, user, fejl, rpc) {
  const page = await ctx.newPage()
  page.on('pageerror', err => fejl.push(err.message))
  // u8-push (push-varsler) findes ikke i mocken og er ikke en del af 4150; favicon heller ikke.
  page.on('response', r => { if (r.status() >= 400 && !/\/favicon|\/functions\/v1\/u8-push/.test(r.url())) fejl.push(`${r.status()} ${r.request().method()} ${r.url().slice(0, 160)}`) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.route('**/rest/v1/rpc/*', rpc)
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 30000 })
  await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForTimeout(1500)
  const faelles = page.getByRole('region', { name: 'Fælles', exact: true })
  await faelles.scrollIntoViewIfNeeded()
  await faelles.getByRole('button', { name: 'Åbn Fælles' }).click()
  await faelles.getByRole('list', { name: 'Medlemmer' }).waitFor({ timeout: 15000 })
  await page.waitForTimeout(800)
  return { page, faelles }
}
const vandret = page => page.evaluate(() => document.documentElement.scrollWidth)

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const seeded = seed()
  const { users, tables } = seeded
  const mock = createMockSupabase({ users, tables })
  await mock.listen(MOCK_PORT)
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const fejl = []
  const ud = {}
  try {
    // A på telefon.
    const a = await logInd(ctxA, ATHLETE_USER, fejl, funktioner(mock, ATHLETE_ID))
    ud.medlemmerA = (await a.faelles.getByRole('list', { name: 'Medlemmer' }).innerText()).replace(/\n/g, ' | ')
    await a.faelles.getByRole('button', { name: 'Tilføj barn' }).click()
    await a.page.getByLabel('Barnets navn eller kælenavn').fill('Lille')
    await a.page.getByLabel('Barnets alder').fill('6')
    await a.page.getByLabel('Barnets allergi: nødder').check()
    await a.page.getByRole('button', { name: 'Gem barn' }).click()
    await a.faelles.getByRole('list', { name: 'Børn' }).waitFor({ timeout: 15000 })
    ud.boernA = (await a.faelles.getByRole('list', { name: 'Børn' }).innerText()).replace(/\n/g, ' | ')
    await a.page.getByRole('button', { name: 'Vælg Pasta bolognese med gulerod' }).click()
    const valgtA = a.page.getByLabel('Valgt ret')
    await valgtA.waitFor({ timeout: 15000 })
    ud.aftensmadA = (await valgtA.getByRole('table', { name: 'Gram pr. person' }).innerText()).replace(/\n/g, ' | ').replace(/\t/g, ' ')
    await a.page.getByLabel('Husstanden').screenshot({ path: join(OUT, 'a-390-husstanden.png') })
    await a.faelles.getByRole('button', { name: 'Lav fælles indkøbsliste' }).click()
    const listeA = a.page.getByRole('region', { name: 'Fælles indkøbsliste' })
    await listeA.waitFor({ timeout: 30000 })
    await a.page.waitForTimeout(500)
    const boksA = listeA.getByLabel(/^Købt: .*Hakket oksekød/)
    await a.page.getByLabel(/^Pris for .*Hakket oksekød/).fill('45')
    await boksA.check()
    await a.page.waitForTimeout(800)
    ud.budgetA = (await listeA.getByLabel('Budget', { exact: true }).innerText()).replace(/\n/g, ' | ')
    // 4165: kylling kun fra egen aftensmad. A 180 g og B 135 g pr. dag i 7 dage = 2205 g; i dag er fælles, så 6 dage = 1890 g.
    ud.kyllingFaelles = (await listeA.getByText(/Kyllingebryst/).first().innerText()).replace(/\n/g, ' ')
    ud.noteFaelles = await listeA.getByRole('note').innerText()
    ud.bredde390 = await vandret(a.page)
    await a.faelles.screenshot({ path: join(OUT, 'a-390-faelles.png') })
    await listeA.screenshot({ path: join(OUT, 'a-390-liste.png') })
    // B på computer: ser barnet, aftensmaden og A's kryds. Sætter budget.
    const b = await logInd(ctxB, B_USER, fejl, funktioner(mock, PARTNER_ID))
    ud.medlemmerB = (await b.faelles.getByRole('list', { name: 'Medlemmer' }).innerText()).replace(/\n/g, ' | ')
    ud.boernB = (await b.faelles.getByRole('list', { name: 'Børn' }).innerText()).replace(/\n/g, ' | ')
    const valgtB = b.page.getByLabel('Valgt ret')
    await valgtB.waitFor({ timeout: 15000 })
    ud.aftensmadB = (await valgtB.getByRole('table', { name: 'Gram pr. person' }).innerText()).replace(/\n/g, ' | ').replace(/\t/g, ' ')
    await b.faelles.getByRole('button', { name: 'Lav fælles indkøbsliste' }).click()
    const listeB = b.page.getByRole('region', { name: 'Fælles indkøbsliste' })
    await listeB.waitFor({ timeout: 30000 })
    await b.page.waitForTimeout(500)
    ud.krydsSetAfB = await listeB.getByLabel(/^Købt: .*Hakket oksekød/).isChecked()
    await b.page.getByLabel('Ugebudget i kr').fill('900')
    await b.page.getByRole('button', { name: 'Gem budget' }).click()
    await b.page.waitForTimeout(800)
    ud.budgetB = (await listeB.getByLabel('Budget', { exact: true }).innerText()).replace(/\n/g, ' | ')
    ud.bredde1280 = await vandret(b.page)
    await b.faelles.screenshot({ path: join(OUT, 'b-1280-faelles.png') })
    await listeB.screenshot({ path: join(OUT, 'b-1280-liste.png') })
    // A trykker Opdatér og ser B's budget.
    await listeA.getByRole('button', { name: 'Opdatér' }).click()
    await a.page.waitForTimeout(800)
    ud.budgetAEfter = (await listeA.getByLabel('Budget', { exact: true }).innerText()).replace(/\n/g, ' | ')
    // 4165: A's personlige liste (Uge og indkøb). 180 g kylling pr. dag i 7 dage = 1260 g; i dag fælles, så 1080 g.
    await a.page.getByRole('button', { name: 'Uge og indkøb' }).click()
    const egen = a.page.getByRole('region', { name: 'Indkøb fra kostplanen' })
    // 4170: listen blev læst ved login, før retten blev valgt; den er læst igen af sig selv, da retten blev valgt (intet tryk på "Hent indkøbsgrundlag igen").
    await egen.locator('[data-shopping-complete="true"]').waitFor({ timeout: 30000 })
    ud.noteEgen = await egen.locator('[data-faelles-aftensmad]').innerText({ timeout: 5000 }).catch(() => '(ingen note)')
    ud.kyllingEgen = await egen.getByRole('list', { name: 'Samlet bruttobehov' }).getByText(/^Kyllingebryst/).innerText()
    ud.skyrEgen = await egen.getByRole('list', { name: 'Samlet bruttobehov' }).getByText(/^Skyr naturel/).innerText()
    ud.egenBredde390 = await vandret(a.page)
    await egen.screenshot({ path: join(OUT, process.env.E2E_SKAERM_NAVN || 'a-390-egen-liste.png') })
    for (const [k, v] of Object.entries(ud)) console.log(`${k}: ${v}`)
    console.log('sidefejl', JSON.stringify(fejl))
    if (ud.bredde390 > 391) throw new Error('Vandret scroll på 390 px: ' + ud.bredde390)
    if (!ud.krydsSetAfB) throw new Error('B ser ikke A\'s kryds')
    if (!/900 kr/.test(ud.budgetAEfter)) throw new Error('A ser ikke B\'s budget efter Opdatér')
    if (!/Lille/.test(ud.boernB)) throw new Error('B ser ikke barnet')
    if (!/planen bruger 1890 g/.test(ud.kyllingFaelles)) throw new Error('Fælles liste: egen aftensmad står stadig på listen den fælles dag: ' + ud.kyllingFaelles)
    if (!/taget af listen/.test(ud.noteFaelles)) throw new Error('Fælles liste: noten om fælles aftensmad mangler')
    if (!/^Kyllingebryst: 1080 g/.test(ud.kyllingEgen)) throw new Error('Personlig liste: egen aftensmad står stadig på listen: ' + ud.kyllingEgen)
    if (!/^Skyr naturel: 2100 g/.test(ud.skyrEgen)) throw new Error('Personlig liste: morgenmaden er ændret: ' + ud.skyrEgen)
    if (!/eget aftensmåltid de dage er ikke med/.test(ud.noteEgen)) throw new Error('Personlig liste: noten mangler')
    if (ud.egenBredde390 > 391) throw new Error('Vandret scroll på 390 px i egen liste: ' + ud.egenBredde390)
    if (fejl.length) throw new Error('Sidefejl: ' + fejl.join('; '))
  } catch (err) {
    // Fejlsøgning: det, siderne viste, da det gik galt.
    for (const [navn, ctx] of [['a', ctxA], ['b', ctxB]]) for (const page of ctx.pages()) {
      await page.screenshot({ path: join(OUT, `fejl-${navn}.png`), fullPage: true }).catch(() => {})
      console.log(`${navn} viste:`, (await page.getByRole('region', { name: 'Fælles', exact: true }).innerText().catch(() => '(ingen Fælles)')).replace(/\n/g, ' | ').slice(0, 1500))
    }
    console.log('sidefejl', JSON.stringify(fejl))
    throw err
  } finally { await ctxA.close(); await ctxB.close(); await browser.close(); await mock.close().catch(() => {}); await vite.stop() }
}

main().catch(err => { console.error(err); process.exit(1) })
