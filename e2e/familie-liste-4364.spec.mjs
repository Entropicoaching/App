// ORDRE 4364: familiens fælles indkøbsliste og aftensmad ende til ende, efter 4348 til 4359.
// 390 px, mock, kun syntetiske navne og tal, dansk tid. Søndag 20. dec. 20:00: løfteren L har coachens sendte uge
// 14. til 20. dec. og den nye uge 21. til 27. dec.; coachen retter søndagen med Generér og aktiverer. Voksen B har
// coachens uger på samme måde. L inviterer B, vælger fælles aftensmad og laver listen; B åbner Fælles.
// Tjek: (1) samme aftensmad og samme gram hos begge, (2) listen har hver vare én gang, (3) L's kryds ses hos B efter
// genindlæsning, (4) mandag 21. dec. 07:00 er søndagens kryds stadig på listen (ugeskiftet tager listen med).
// Kør: E2E_VITE_PORT=5364 E2E_MOCK_PORT=8364 VITE_SUPABASE_URL=http://127.0.0.1:8364 node e2e/familie-liste-4364.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT } from './harness.mjs'
import { familieSeed, B_USER, B_ID, taeller, nySide, logInd, tilFaelles, tekst, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4364'
mkdirSync(OUT, { recursive: true })
const krav = (ok, t) => { if (!ok) throw new Error(t) }
// Dansk vintertid er UTC+1.
const SOENDAG = '2026-12-20', SOENDAG_AFTEN = '2026-12-20T19:00:00Z', MANDAG_MORGEN = '2026-12-21T06:00:00Z'
const uuid = n => `43640000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const vare = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return f }
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const uge = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 70, food: food(vare('Havregryn')) }] },
  { name: 'Frokost', portions: [{ grams: 120, food: food(vare('Rugbrød')) }] },
  { name: 'Mellemmåltid', portions: [{ grams: 200, food: food(vare('Skyr naturel')) }] },
  { name: 'Aftensmad', portions: [{ grams: 150, food: food(vare('Kyllingebryst')) }] }] })

function seed() {
  const s = familieSeed(new Date(SOENDAG_AFTEN))
  const { tables: t, today } = s
  krav(today === SOENDAG, 'Seed-dagen er ikke søndag: ' + today)
  for (const a of t.athletes) {
    if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Løfter L', kcal_target: 3000, protein_target: 190, bodyweight: 90, age: 30, goal: 'maintain' })
    if (a.id === B_ID) Object.assign(a, { name: 'Voksen B', kcal_target: 1900, protein_target: 110 })
  }
  let n = 1
  // Coachens to uger: 14. til 20. dec. (sendt mandag) og 21. til 27. dec. (sendt lørdag).
  for (const id of [ATHLETE_ID, B_ID]) for (const [fra, til, sendt] of [[-6, 0, -6], [1, 7, -1]]) {
    for (let i = fra; i <= til; i++) {
      const plan = { id: uuid(n++), athlete_id: id, valid_from: plus(today, i), status: 'godkendt' }
      const vid = uuid(n++)
      t.kostplan_v1_plans.push(plan)
      t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
        basis_as_of: plus(today, sendt - 1), rationale: 'Syntetisk uge til 4364', ...structuredClone(uge()) })
      t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: id, approved_at: plus(today, sendt) + 'T10:00:00.000001Z', approval_kind: 'coach' })
    }
  }
  return s
}

const gram = loc => loc.getByRole('table', { name: 'Gram pr. person' }).evaluate(tab => [...tab.querySelectorAll('tbody')]
  .map(g => g.getAttribute('aria-label') + ': ' + [...g.querySelectorAll('tr')].map(tr => tr.textContent.trim()).sort().join(' / ')).join(' | '))
const vareNavn = e => e.replace(/^\d+(?:[.,]\d+)?\s+\S+\s+/, '').replace(/:\s*[\d.]+\s*g$/, '').trim()

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables, today } = seed()
  const mock = createMockSupabase({ users, tables })
  mock.setClock?.(SOENDAG_AFTEN)
  await mock.listen(MOCK_PORT)
  const ny = async () => { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' }); await c.clock.install({ time: new Date(SOENDAG_AFTEN) }); return c }
  const ctxC = await ny()
  const ctx = { L: await ny(), B: await ny() }
  const fejl = [], log = [], roed = [], ud = {}
  const t = taeller(log)
  const s = {}, f = {}
  const liste = async (hvem, lav = true) => {
    if (lav) await t.tryk(`${hvem}: Lav fælles indkøbsliste`, () => f[hvem].getByRole('button', { name: 'Lav fælles indkøbsliste' }).click())
    const r = s[hvem].getByRole('region', { name: 'Fælles indkøbsliste' })
    await r.waitFor({ timeout: 60000 }); await s[hvem].waitForTimeout(1500)
    const boks = await r.getByLabel(/^Købt: /).evaluateAll(bs => bs.map(b => [b.getAttribute('aria-label').slice(6), b.checked]))
    return { r, boks, etiketter: boks.map(b => b[0]), krydset: boks.filter(b => b[1]).map(b => b[0]) }
  }
  try {
    // 1. Coachen retter søndagen med Generér (4 måltider) og aktiverer (vejen fra 4298 og 4329).
    const c = await nySide(ctxC, fejl)
    c.setDefaultTimeout(240000)
    await logInd(c, COACH_USER, t, 'Coach')
    await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
    await t.tryk('Coach: Åbn Løfter L', () => c.getByRole('button', { name: 'Åbn programmet for Løfter L' }).click())
    await t.tryk('Coach: Kost & mål', () => c.getByRole('button', { name: /Kost & mål/ }).first().click())
    // Coachen ser den nye uge søndag aften; rettes første dag i listen (mandag 21. dec.), hvis søndagen ikke står der.
    await c.locator('li[data-day]').first().waitFor({ timeout: 60000 })
    const dage = await c.locator('li[data-day]').evaluateAll(ls => ls.map(l => l.getAttribute('data-day')))
    ud.coachDag = dage.includes(today) ? today : dage[0]
    ud.coachDage = dage.join(', ')
    const li = c.locator(`li[data-day="${ud.coachDag}"]`)
    await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
    await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
    await c.getByText('Plandato', { exact: true }).waitFor({ timeout: 15000 }); await c.waitForTimeout(1500)
    await c.locator('input[name="maintenanceKcal"]').fill('3000')
    for (let mi = 0; mi < 4; mi++) {
      if (!(await c.locator(`select[name="template-food-${mi}-0"]`).count())) continue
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
    await ctxC.close()

    // 2. L opretter familien og inviterer B; B åbner Fælles og bruger koden.
    s.L = await nySide(ctx.L, fejl)
    await logInd(s.L, ATHLETE_USER, t, 'L')
    f.L = await tilFaelles(s.L, t, 'L')
    await t.tryk('L: Invitér', () => f.L.getByRole('button', { name: 'Invitér' }).click())
    const kode = (await f.L.getByLabel('Ny kode').locator('strong').innerText()).trim()
    krav(/^\S{6,}$/.test(kode), 'Ingen kode')
    s.B = await nySide(ctx.B, fejl)
    await logInd(s.B, B_USER, t, 'B')
    f.B = await tilFaelles(s.B, t, 'B')
    await t.tryk('B: skriver koden', () => f.B.getByLabel('Kode', { exact: true }).fill(kode))
    await t.tryk('B: Brug kode', () => f.B.getByRole('button', { name: 'Brug kode' }).click())
    await f.B.getByRole('list', { name: 'Medlemmer' }).waitFor({ timeout: 15000 })
    await t.tryk('L: Opdatér', () => f.L.locator('[data-opdater-medlemmer]').click())
    await s.L.waitForTimeout(1500)

    // 3. L vælger fælles aftensmad; B ser samme ret og samme gram.
    const retter = s.L.getByRole('list', { name: 'Retter' })
    await retter.waitFor({ timeout: 15000 })
    await t.tryk('L: Vælg første ret', () => retter.getByRole('button', { name: /^Vælg / }).first().click())
    const valgtL = s.L.getByLabel('Valgt ret'); await valgtL.waitFor({ timeout: 15000 }); await s.L.waitForTimeout(800)
    ud.ret = (await valgtL.locator('h5').innerText()).trim()
    ud.gramL = await gram(valgtL)
    const valgtB = s.B.getByLabel('Valgt ret')
    if (!(await valgtB.waitFor({ timeout: 30000 }).then(() => true, () => false))) roed.push('(1) B ser ikke den fælles aftensmad')
    else {
      await s.B.waitForTimeout(600)
      const retB = (await valgtB.locator('h5').innerText()).trim()
      if (retB !== ud.ret) roed.push(`(1) B ser en anden ret: ${retB} mod ${ud.ret}`)
      ud.gramB = await gram(valgtB)
      if (ud.gramB !== ud.gramL) roed.push('(1) B ser andre gram end L')
    }

    // 4. Listen hos L og B: hver vare én gang og samme linjer hos begge.
    const lL = await liste('L')
    const lB = await liste('B')
    ud.liste = lL.etiketter.join(' | ').slice(0, 900)
    krav(lL.etiketter.length >= 5, 'Listen har næsten ingen varer: ' + ud.liste)
    const navne = lL.etiketter.map(vareNavn)
    const dubletter = navne.filter((x, i) => navne.indexOf(x) !== i)
    if (dubletter.length) roed.push('(2) Dubletter på den fælles liste: ' + [...new Set(dubletter)].join(', '))
    if (lB.etiketter.join('|') !== lL.etiketter.join('|')) roed.push('(2) B har ikke samme liste som L: ' + lB.etiketter.join(' | ').slice(0, 300))
    const noteL = await tekst(lL.r)
    if (!/Egne aftensmåltider fra kostugen de dage er taget af listen/.test(noteL)) roed.push('(2) Familiens aftensmad er ikke trukket fra de egne aftensmåltider')

    // 5. L krydser to varer af; B genindlæser og ser krydsene.
    const vaelg = [lL.etiketter.find(e => /Havregryn/i.test(e)) ?? lL.etiketter[0], lL.etiketter.find(e => /Skyr/i.test(e)) ?? lL.etiketter[1]]
    ud.krydset = vaelg.join(' | ')
    for (const e of vaelg) await t.tryk(`L: krydser ${vareNavn(e)} af`, () => lL.r.getByLabel('Købt: ' + e, { exact: true }).check())
    await s.L.waitForTimeout(1500)
    await t.tryk('B: genindlæser', () => s.B.reload())
    f.B = await tilFaelles(s.B, t, 'B')
    const lB2 = await liste('B')
    for (const e of vaelg) if (!lB2.krydset.includes(e)) roed.push(`(3) B ser ikke L's kryds på ${vareNavn(e)} efter genindlæsning`)
    await lB2.r.screenshot({ path: join(OUT, 'b-familiemedlem-soendag-390.png') })

    // 6. Mandag 21. dec. 07:00: begge genindlæser; søndagens kryds står stadig, og listen følger den nye uge.
    mock.setClock?.(MANDAG_MORGEN)
    for (const hvem of ['L', 'B']) {
      await ctx[hvem].clock.setSystemTime(new Date(MANDAG_MORGEN))
      await t.tryk(`${hvem}: åbner appen mandag`, () => s[hvem].reload())
      f[hvem] = await tilFaelles(s[hvem], t, hvem)
      const m = await liste(hvem)
      ud['mandag' + hvem] = (await tekst(m.r)).slice(0, 400)
      if (m.etiketter.length < 5) roed.push(`(4) ${hvem}s liste mandag er næsten tom`)
      for (const e of vaelg) {
        const nu = m.boks.find(b => vareNavn(b[0]) === vareNavn(e))
        if (!nu) roed.push(`(4) ${vareNavn(e)} står ikke på ${hvem}s liste mandag`)
        else if (!nu[1]) roed.push(`(4) ${hvem}: søndagens kryds på ${vareNavn(e)} er væk mandag`)
      }
      if (await vandret(s[hvem]) > 391) roed.push(`Vandret rulning i 390 px hos ${hvem}`)
      if (hvem === 'L') await m.r.screenshot({ path: join(OUT, 'l-atlet-mandag-390.png') })
    }
    if (fejl.length) roed.push('Sidefejl: ' + fejl.join('; '))
    if (roed.length) throw new Error(roed.join('; '))
    log.push(`Tryk i alt: ${t.antal}`)
    for (const [k, val] of Object.entries(ud)) log.push(`   ${k}: ${String(val).slice(0, 1500)}`)
    log.push('PASS familie-liste-4364')
  } catch (err) {
    log.push(`FEJL: ${err.message}`)
    for (const [navn, cx] of Object.entries(ctx)) for (const page of cx.pages()) await page.screenshot({ path: join(OUT, `fejl-${navn}.png`), fullPage: true }).catch(() => {})
    for (const [k, val] of Object.entries(ud)) log.push(`   ${k}: ${String(val).slice(0, 1500)}`)
    throw err
  } finally {
    writeFileSync(join(OUT, 'tryk.txt'), log.join('\n') + '\n')
    process.stdout.write(log.join('\n') + '\n')
    for (const cx of Object.values(ctx)) await cx.close().catch(() => {})
    await ctxC.close().catch(() => {}); await browser.close(); await mock.close().catch(() => {}); await vite.stop()
  }
}

main().catch(err => { console.error(err); process.exit(1) })
