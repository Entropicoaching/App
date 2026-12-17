// ORDRE 4329: familiens aftensmad og fælles liste efter dagens Generer-rettelser (4304, 4308, 4311, 4319, 4321).
// 390 px, mock, kun syntetiske navne og tal. En familie med en løfter (3.000 kcal, 190 g protein) og to voksne
// (1.900 og 2.300 kcal). Coachen laver løfterens uge med Generér (4 måltider) og aktiverer den; de to voksne har
// en godkendt syntetisk uge. Løfteren inviterer begge med kode og vælger fælles aftensmad. Tjek: samme ret for alle,
// løfterens portion rammer målet (28 % kcal, 25 % protein af dagen), de andres portioner er realistiske, og den
// fælles indkøbsliste har hver vare én gang med den samlede mængde.
// Kør: E2E_VITE_PORT=5329 E2E_MOCK_PORT=8329 VITE_SUPABASE_URL=http://127.0.0.1:8329 node e2e/familie-aftensmad-4329.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT } from './harness.mjs'
import { familieSeed, B_USER, B_ID, taeller, nySide, logInd, tilFaelles, tekst, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'
import { PAKNINGER } from '../src/entropi2/kostplan/husstand/indkoeb.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4329'
mkdirSync(OUT, { recursive: true })
const krav = (ok, t) => { if (!ok) throw new Error(t) }
const C_USER = { id: '43290000-0000-4000-8000-0000000000c0', email: 'c@e2e.test', password: 'e2e-pass-c', role: 'athlete' }
const C_ID = '43290000-0000-4000-8000-0000000000c2'
const MAAL = { L: [3000, 190], B: [1900, 110], C: [2300, 130] }
const uuid = n => `43290000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const vare = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return f }
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
// De voksnes godkendte uge: fire måltider med almindelige varer (ingen fra aftensretten nedenfor tjekkes mod dem).
const voksenUge = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 70, food: food(vare('Havregryn')) }] },
  { name: 'Frokost', portions: [{ grams: 120, food: food(vare('Rugbrød')) }] },
  { name: 'Mellemmåltid', portions: [{ grams: 200, food: food(vare('Skyr naturel')) }] },
  { name: 'Aftensmad', portions: [{ grams: 150, food: food(vare('Kyllingebryst')) }] }] })
// Løfterens uge før Generér (tre måltider, som i 4298); coachen retter i dag med Generér, og den dag gælder fremad.
const loefterGammel = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 200, food: food(FOODS[0]) }] },
  { name: 'Frokost', portions: [{ grams: 300, food: food(FOODS[2]) }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food(FOODS[3]) }] }] })

function seed() {
  const s = familieSeed()
  const { tables: t, today } = s
  for (const a of t.athletes) {
    if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Løfter L', kcal_target: MAAL.L[0], protein_target: MAAL.L[1], bodyweight: 90, age: 30, goal: 'maintain' })
    if (a.id === B_ID) Object.assign(a, { name: 'Voksen B', kcal_target: MAAL.B[0], protein_target: MAAL.B[1] })
  }
  t.profiles.push({ id: C_USER.id, role: 'athlete', email: C_USER.email, last_seen: null })
  t.athletes.push({ id: C_ID, coach_id: COACH_USER.id, user_id: C_USER.id, name: 'Voksen C', email: C_USER.email, status: 'active', hidden: false,
    kcal_target: MAAL.C[0], protein_target: MAAL.C[1], bodyweight: 75, goal: 'maintain', onboarding_completed_at: new Date().toISOString(), enkel_visning: null })
  const sendt = plus(today, -4) + 'T10:00:00.000001Z'
  let n = 1
  const uge = (athleteId, fra, til, snap) => {
    for (let i = fra; i <= til; i++) {
      const plan = { id: uuid(n++), athlete_id: athleteId, valid_from: plus(today, i), status: 'godkendt' }
      const vid = uuid(n++)
      t.kostplan_v1_plans.push(plan)
      t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
        basis_as_of: plus(today, -5), rationale: 'Syntetisk uge til 4329', ...structuredClone(snap()) })
      t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: athleteId, approved_at: sendt, approval_kind: 'coach' })
    }
  }
  uge(ATHLETE_ID, -3, 3, loefterGammel)
  uge(B_ID, -3, 6, voksenUge)
  uge(C_ID, -3, 6, voksenUge)
  return { ...s, users: [...s.users, C_USER] }
}

// Gram-tabellen (4268): en gruppe pr. vare med én række pr. person og I alt sidst.
const gramTabel = loc => loc.getByRole('table', { name: 'Gram pr. person' }).evaluate(tab => {
  const grupper = [...tab.querySelectorAll('tbody')].map(g => ({ vare: g.getAttribute('aria-label'),
    raekker: [...g.querySelectorAll('tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim())).filter(r => r.length === 2) }))
  const navne = grupper[0].raekker.map(r => r[0]).filter(n => n !== 'I alt')
  return { navne: ['Vare', ...navne, 'I alt'],
    raekker: grupper.map(g => [g.vare, ...navne.map(n => g.raekker.find(r => r[0] === n)?.[1] ?? ''), g.raekker.find(r => r[0] === 'I alt')?.[1] ?? '']) }
})
const tal = s => Number(String(s).replace(/\./g, '').replace(/[^\d]/g, '')) || 0
const kcalProtein = s => { const m = String(s).replace(/\./g, '').match(/(\d+)\s*kcal\D+(\d+)\s*g/); return m ? [Number(m[1]), Number(m[2])] : [0, 0] }

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables, today } = seed()
  const mock = createMockSupabase({ users, tables })
  await mock.listen(MOCK_PORT)
  const ctxC = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const ctx = { L: await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }),
    B: await browser.newContext({ viewport: { width: 390, height: 844 } }), C: await browser.newContext({ viewport: { width: 390, height: 844 } }) }
  const fejl = [], log = []
  const t = taeller(log)
  const ud = {}
  try {
    // 1. Coachen laver løfterens uge med Generér (3.000 kcal, 4 måltider) og aktiverer den (vejen fra 4298).
    const c = await nySide(ctxC, fejl)
    c.setDefaultTimeout(240000)
    await logInd(c, COACH_USER, t, 'Coach')
    await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
    await t.tryk('Coach: Åbn Løfter L', () => c.getByRole('button', { name: 'Åbn programmet for Løfter L' }).click())
    await t.tryk('Coach: Kost & mål', () => c.getByRole('button', { name: /Kost & mål/ }).first().click())
    const li = c.locator(`li[data-day="${today}"]`)
    await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
    await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
    await c.getByText('Plandato', { exact: true }).waitFor({ timeout: 15000 }); await c.waitForTimeout(1500)
    await c.locator('input[name="maintenanceKcal"]').fill(String(MAAL.L[0]))
    for (let mi = 0; mi < 3; mi++) {
      await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
      await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
      await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
    }
    await c.locator('select[name="maaltidstal"]').selectOption('4')
    await t.tryk('Coach: Generér forslag', () => c.locator('form:has(select[name="maaltidstal"])').getByRole('button', { name: 'Generér forslag' }).click())
    await c.getByText('Dagsplan til gennemgang').first().waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
    await t.tryk('Coach: Aktivér for atleten', () => c.getByRole('button', { name: 'Aktivér for atleten' }).click())
    await c.getByText('Planen er aktiveret for atleten.').waitFor(); await c.waitForTimeout(1000)
    const ids = mock.table('kostplan_v1_plans').filter(x => x.athlete_id === ATHLETE_ID && x.valid_from === today).map(x => x.id)
    const v = mock.table('kostplan_v1_versions').filter(x => ids.includes(x.plan_id)).at(-1)
    const genMaaltider = (v?.meals ?? []).map(m => ({ navn: m.name, varer: (m.portions ?? []).map(p => p.food.name) }))
    ud.generet = genMaaltider.map(m => `${m.navn}: ${m.varer.join(', ')}`).join(' / ')
    krav(genMaaltider.length === 4 && genMaaltider.some(m => m.navn === 'Aftensmad'), 'Generér gav ikke 4 måltider med Aftensmad: ' + ud.generet)
    const iPlaner = new Set([...genMaaltider.flatMap(m => m.varer), 'Havregryn', 'Rugbrød', 'Skyr naturel', 'Kyllingebryst', FOODS[0].name, FOODS[2].name, FOODS[3].name])
    await ctxC.close()

    // 2. Løfteren opretter familien og inviterer B og C med hver sin kode.
    const s = {}
    s.L = await nySide(ctx.L, fejl)
    await logInd(s.L, ATHLETE_USER, t, 'L')
    const f = { L: await tilFaelles(s.L, t, 'L') }
    for (const [hvem, user] of [['B', B_USER], ['C', C_USER]]) {
      await t.tryk('L: Invitér', () => f.L.getByRole('button', { name: 'Invitér' }).click())
      const kodeLinje = f.L.getByLabel('Ny kode')
      await kodeLinje.waitFor({ timeout: 15000 })
      if (hvem === 'C') await s.L.waitForFunction(gammel => document.querySelector('[aria-label="Ny kode"] strong')?.textContent.trim() !== gammel, ud.kodeB, { timeout: 15000 })
      const kode = (await kodeLinje.locator('strong').innerText()).trim()
      ud['kode' + hvem] = kode
      krav(/^\S{6,}$/.test(kode), 'Ingen kode til ' + hvem)
      s[hvem] = await nySide(ctx[hvem], fejl)
      await logInd(s[hvem], user, t, hvem)
      f[hvem] = await tilFaelles(s[hvem], t, hvem)
      await t.tryk(`${hvem}: skriver koden`, () => f[hvem].getByLabel('Kode', { exact: true }).fill(kode))
      await t.tryk(`${hvem}: Brug kode`, () => f[hvem].getByRole('button', { name: 'Brug kode' }).click())
      await f[hvem].getByRole('list', { name: 'Medlemmer' }).waitFor({ timeout: 15000 })
    }
    await t.tryk('L: Opdatér', () => f.L.locator('[data-opdater-medlemmer]').click())
    await s.L.waitForTimeout(1500)
    ud.medlemmer = await tekst(f.L.getByRole('list', { name: 'Medlemmer' }))
    krav(/Voksen B/.test(ud.medlemmer) && /Voksen C/.test(ud.medlemmer), 'L ser ikke begge voksne: ' + ud.medlemmer)

    // 3. Løfteren vælger fælles aftensmad; alle tre får en portion af samme ret.
    const retter = s.L.getByRole('list', { name: 'Retter' })
    await retter.waitFor({ timeout: 15000 })
    await t.tryk('L: Vælg første ret', () => retter.getByRole('button', { name: /^Vælg / }).first().click())
    const valgt = { L: s.L.getByLabel('Valgt ret') }
    await valgt.L.waitFor({ timeout: 15000 })
    await s.L.waitForTimeout(800)
    ud.ret = (await valgt.L.locator('h5').innerText()).trim()
    const tab = await gramTabel(valgt.L)
    ud.tab = JSON.stringify(tab)
    const kol = navn => tab.navne.findIndex(n => n.startsWith(navn))
    const iL = kol('Løfter L'), iB = kol('Voksen B'), iC = kol('Voksen C'), iAlt = tab.navne.length - 1
    krav(iL > 0 && iB > 0 && iC > 0, 'Gramtabellen mangler en person: ' + tab.navne.join(', '))
    const varer = tab.raekker.filter(r => r[0] !== 'Kcal og protein')
    const kp = tab.raekker.find(r => r[0] === 'Kcal og protein')
    krav(varer.length >= 3 && kp, 'Gramtabellen har ingen varer eller ingen kcal-række: ' + ud.tab)
    const roed = []
    // Løfterens portion rammer målet: 28 % af dagens kcal (±6 %) og 25 % af protein (±15 %).
    const [kL, pL] = kcalProtein(kp[iL])
    ud.loefter = `${kL} kcal, ${pL} g protein (mål ${Math.round(MAAL.L[0] * 0.28)} kcal, ${Math.round(MAAL.L[1] * 0.25)} g)`
    if (Math.abs(kL / (MAAL.L[0] * 0.28) - 1) > 0.06) roed.push('Løfterens aftensmad rammer ikke kcal: ' + ud.loefter)
    if (Math.abs(pL / (MAAL.L[1] * 0.25) - 1) > 0.15) roed.push('Løfterens aftensmad rammer ikke protein: ' + ud.loefter)
    // De andres portioner er realistiske: egen andel af dagen (±12 %), aldrig mere end løfteren, ingen vare over 450 g,
    // og hver vare i opskriften er med.
    for (const [navn, i] of [['B', iB], ['C', iC]]) {
      const [k, p] = kcalProtein(kp[i])
      ud['portion' + navn] = `${k} kcal, ${p} g protein`
      if (Math.abs(k / (MAAL[navn][0] * 0.28) - 1) > 0.12) roed.push(`Voksen ${navn}s portion passer ikke til målet: ${k} kcal mod ${Math.round(MAAL[navn][0] * 0.28)}`)
      for (const r of varer) {
        const g = tal(r[i])
        if (!(g > 0)) roed.push(`Voksen ${navn} får ingen ${r[0]}`)
        if (g > 450) roed.push(`Voksen ${navn} får ${g} g ${r[0]}`)
        if (g > tal(r[iL])) roed.push(`Voksen ${navn} får mere ${r[0]} end løfteren`)
      }
    }
    for (const r of varer) if (tal(r[iAlt]) !== tal(r[iL]) + tal(r[iB]) + tal(r[iC])) roed.push(`I alt for ${r[0]} er ikke summen: ${r.join(' ')}`)
    await valgt.L.screenshot({ path: join(OUT, 'loefter-390-aftensmad.png') })

    // De voksne ser samme ret og samme gram (Fælles har stået åben; løbende læsning, 4268).
    for (const hvem of ['B', 'C']) {
      valgt[hvem] = s[hvem].getByLabel('Valgt ret')
      const ses = await valgt[hvem].waitFor({ timeout: 30000 }).then(() => true, () => false)
      if (!ses) { roed.push(`Voksen ${hvem} ser ikke den fælles aftensmad`); continue }
      await s[hvem].waitForTimeout(600)
      const ret = (await valgt[hvem].locator('h5').innerText()).trim()
      if (ret !== ud.ret) roed.push(`Voksen ${hvem} ser en anden ret: ${ret}`)
      const tabH = await gramTabel(valgt[hvem])
      ud['tab' + hvem] = JSON.stringify(tabH)
      const pr = (tb, navn) => { const i = tb.navne.findIndex(n => n.startsWith(navn)); return tb.raekker.map(r => r[0] + '=' + r[i]).join(';') }
      for (const navn of ['Løfter L', 'Voksen B', 'Voksen C']) if (pr(tabH, navn) !== pr(tab, navn)) roed.push(`Voksen ${hvem} ser andre gram for ${navn}`)
    }

    // 4. Den fælles indkøbsliste: hver vare én gang, og aftensrettens varer med den samlede mængde.
    await t.tryk('L: Lav fælles indkøbsliste', () => f.L.getByRole('button', { name: 'Lav fælles indkøbsliste' }).click())
    const liste = s.L.getByRole('region', { name: 'Fælles indkøbsliste' })
    await liste.waitFor({ timeout: 60000 })
    await s.L.waitForTimeout(800)
    const linjer = await liste.locator('li').evaluateAll(ls => ls.map(l => l.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean))
    const etiketter = (await liste.getByLabel(/^Købt: /).evaluateAll(bs => bs.map(b => b.getAttribute('aria-label').slice(6))))
    ud.liste = etiketter.join(' | ').slice(0, 900)
    ud.listeTekst = (await tekst(liste)).slice(0, 900)
    krav(etiketter.length >= 5, 'Listen har næsten ingen varer: ' + ud.liste)
    // Løfterens uge står med fra i dag, også den dag coachen lige har rettet med Generér (før: fra i morgen, 4329).
    const iDag = `${Number(today.slice(8, 10))}.${Number(today.slice(5, 7))}.`
    if (!ud.listeTekst.includes(`Løfter L: ${iDag} til`)) roed.push(`Løfterens uge starter ikke i dag (${iDag}) på den fælles liste: ` + ud.listeTekst.slice(0, 200))
    // Varens navn uden antal og mængde: "2 stk Bananer (...)" og "Tomatpuré: 30 g" giver "Bananer (...)" og "Tomatpuré".
    const vareNavn = e => e.replace(/^\d+(?:[.,]\d+)?\s+\S+\s+/, '').replace(/:\s*[\d.]+\s*g$/, '').trim()
    const navne = etiketter.map(vareNavn)
    const dubletter = navne.filter((n, i) => navne.indexOf(n) !== i)
    if (dubletter.length) roed.push('Dubletter på den fælles liste: ' + [...new Set(dubletter)].join(', '))
    for (const [navn] of Object.entries(PAKNINGER)) {
      const gramLinje = navne.includes(navn) && etiketter.some(e => e.startsWith(navn + ':'))
      const pakLinje = etiketter.some(e => vareNavn(e) === PAKNINGER[navn].tekst || vareNavn(e).startsWith(PAKNINGER[navn].tekst + ' ('))
      if (gramLinje && pakLinje) roed.push(`${navn} står både i gram og som pakning`)
    }
    // Aftensrettens varer, som ingen kostplan bruger, står med præcis I alt fra gramtabellen (ret valgt én dag).
    const tjekket = []
    for (const r of varer) {
      if (iPlaner.has(r[0])) continue
      const alt = tal(r[iAlt])
      const gramL = etiketter.find(e => e.startsWith(r[0] + ':'))
      const pak = PAKNINGER[r[0]] && linjer.find(l => l.includes(PAKNINGER[r[0]].tekst))
      const fundet = gramL ? tal(gramL.split(':')[1]) : pak ? tal((pak.match(/planen bruger ([\d.]+) g/) ?? [])[1]) : null
      if (fundet == null) { roed.push(`${r[0]} fra aftensretten står ikke på listen`); continue }
      tjekket.push(`${r[0]} ${fundet}/${alt}`)
      if (fundet !== alt) roed.push(`${r[0]}: listen siger ${fundet} g, de tre portioner er ${alt} g`)
    }
    ud.tjekket = tjekket.join(', ')
    if (!tjekket.length) roed.push('Ingen vare fra aftensretten kunne tjekkes på listen')
    await liste.screenshot({ path: join(OUT, 'loefter-390-liste.png') })

    // 5. (4338) Voksen C's uge er slut i går, og coachen rettede én dag i den (ny plan, samme startdag). Dagen efter skal C
    // se "Ny kostuge er på vej fra Marc" (før: kun 7 planstarter blev læst, dubletten gav 6 dage, og banneret udeblev).
    const cPlaner = mock.table('kostplan_v1_plans').filter(x => x.athlete_id === C_ID)
    for (const p of cPlaner) p.valid_from = plus(p.valid_from, -10)
    for (const v of mock.table('kostplan_v1_versions').filter(x => cPlaner.some(p => p.id === x.plan_id))) v.effective_from = plus(v.effective_from, -10)
    const rettetFra = plus(today, -6), rettet = { id: uuid(900), athlete_id: C_ID, valid_from: rettetFra, status: 'godkendt' }
    mock.table('kostplan_v1_plans').push(rettet)
    mock.table('kostplan_v1_versions').push({ id: uuid(901), plan_id: rettet.id, version_no: 1, effective_from: rettetFra, portion_guidance: null,
      basis_as_of: plus(today, -7), rationale: 'Syntetisk rettet dag til 4338', ...structuredClone(voksenUge()) })
    mock.table('kostplan_v1_approvals').push({ version_id: uuid(901), plan_id: rettet.id, athlete_id: C_ID, approved_at: plus(today, -6) + 'T12:00:00.000001Z', approval_kind: 'coach' })
    await t.tryk('C: åbner appen dagen efter ugens slut', () => s.C.reload())
    await s.C.locator('[data-ny-kostuge]').first().waitFor({ timeout: 30000 }).catch(() => {})
    ud.nyKostuge = (await s.C.locator('[data-ny-kostuge]').count()) > 0 ? await tekst(s.C.locator('[data-ny-kostuge]').first()) : 'intet banner'
    if (ud.nyKostuge !== 'Ny kostuge er på vej fra Marc') roed.push('C ser ikke "Ny kostuge er på vej fra Marc" efter en uge med en rettet dag: ' + ud.nyKostuge)
    else await s.C.screenshot({ path: join(OUT, 'voksen-390-ny-kostuge.png') })
    if (await vandret(s.C) > 391) roed.push('Vandret rulning i 390 px hos C: ' + await vandret(s.C))

    ud.bredde = await vandret(s.L)
    if (ud.bredde > 391) roed.push('Vandret rulning i 390 px: ' + ud.bredde)
    if (fejl.length) roed.push('Sidefejl: ' + fejl.join('; '))
    if (roed.length) throw new Error(roed.join('; '))
    log.push(`Tryk i alt: ${t.antal}`)
    for (const [k, val] of Object.entries(ud)) log.push(`   ${k}: ${String(val).slice(0, 3000)}`)
    log.push('PASS familie-aftensmad-4329')
  } catch (err) {
    log.push(`FEJL: ${err.message}`)
    for (const [navn, cx] of Object.entries(ctx)) for (const page of cx.pages()) await page.screenshot({ path: join(OUT, `fejl-${navn}.png`), fullPage: true }).catch(() => {})
    for (const [k, val] of Object.entries(ud)) log.push(`   ${k}: ${String(val).slice(0, 3000)}`)
    throw err
  } finally {
    writeFileSync(join(OUT, 'tryk.txt'), log.join('\n') + '\n')
    process.stdout.write(log.join('\n') + '\n')
    for (const cx of Object.values(ctx)) await cx.close().catch(() => {})
    await ctxC.close().catch(() => {}); await browser.close(); await mock.close().catch(() => {}); await vite.stop()
  }
}

main().catch(err => { console.error(err); process.exit(1) })
