// ORDRE 4271: ny klient, første uge ende til ende ved 390 px (mock, kun opdigtede navne og tal).
// Torsdag: coachen opretter "Klient Ny", kopierer invitationen, lægger program (uge 1 med ét pas) og kostmål, udfylder
// kostønskerne og sender første kostuge fra næste mandag. Torsdag aften: klienten åbner invitationen, opretter konto og ser
// på Hjem, at kostplanen og programmet starter mandag, og krydser en vare af på indkøbslisten. Mandag morgen: dagens ting
// står på Hjem uden forklaring; klienten vejer sig, logger et måltid og laver dagens pas. Hvert trin får et skærmbillede.
// Kør: E2E_VITE_PORT=5471 E2E_MOCK_PORT=8471 VITE_SUPABASE_URL=http://127.0.0.1:8471 node e2e/ny-klient-4271.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { taeller, logInd, tekst, vandret } from './familie-start-4191.foer.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4271'
mkdirSync(OUT, { recursive: true })
const MOBIL = { width: 390, height: 844 }
const KLIENT = { navn: 'Klient Ny', email: 'klient-ny-4271@e2e.test', kode: 'e2e-pass-klient-4271' }
// Torsdag i uge 50 og mandagen efter (dansk tid, vintertid).
const TORSDAG = '2026-12-10T13:00:00.000Z'
const TORSDAG_AFTEN = '2026-12-10T18:30:00.000Z'
const MANDAG = '2026-12-14T06:30:00.000Z'
const MANDAG_DATO = '2026-12-14'
const krav = (ok, t) => { if (!ok) throw new Error(t) }


async function main() {
  const seed = buildSeed()
  const tb = seed.tables
  tb.athletes = []; tb.weeks = []; tb.sessions = []; tb.exercises = []; tb.exercise_logs = []; tb.readiness_logs = []
  for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen',
    'kost_praeferencer', 'kost_husstand', 'kost_husstand_medlem', 'kost_husstand_invitation']) tb[n] = tb[n] ?? []
  const vite = await startVite()
  const browser = await launchBrowser()
  const mock = createMockSupabase(seed)
  await mock.listen(MOCK_PORT)
  mock.setClock(TORSDAG)
  const ctxC = await browser.newContext({ viewport: MOBIL, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] })
  const ctxK = await browser.newContext({ viewport: MOBIL, deviceScaleFactor: 2 })
  for (const ctx of [ctxC, ctxK]) await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const fejl = [], log = []
  const t = taeller(log)
  const ud = {}
  const billede = (page, navn, full = false) => page.screenshot({ path: join(OUT, navn), fullPage: full })
  let k = null
  try {
    // 1. Torsdag: coachen opretter klienten og kopierer invitationen.
    const c = await ctxC.newPage()
    c.setDefaultTimeout(20000)
    c.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await c.clock.install({ time: new Date(TORSDAG) })
    await c.goto(APP_URL)
    await logInd(c, COACH_USER, t, 'Coach')
    await t.tryk('Coach: Ny atlet', () => c.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 20000 }))
    await c.getByPlaceholder('For- og efternavn').fill(KLIENT.navn)
    await c.getByPlaceholder('email@eksempel.dk').fill(KLIENT.email)
    await t.tryk('Coach: Opret nu', () => c.getByRole('button', { name: 'Opret nu', exact: true }).click())
    await t.tryk('Coach: Kopiér invitation', () => c.getByRole('button', { name: 'Kopiér invitation' }).click({ timeout: 10000 }))
    await c.getByText('Invitation kopieret').waitFor({ timeout: 10000 })
    const inv = await c.evaluate(() => navigator.clipboard.readText())
    const linje = inv.split('\n').find(l => l.startsWith('Åbn appen her: '))
    krav(linje, 'invitationen har intet link: ' + inv)
    const invitation = `${APP_URL.replace(/\/+$/, '')}/${new URL(linje.replace('Åbn appen her: ', '').trim()).search}`
    const klient = mock.table('athletes').find(a => a.email === KLIENT.email)
    krav(klient, 'klienten blev ikke oprettet')
    await billede(c, '1-coach-opretter.png')

    // 2. Coachen lægger program: uge 1 med ét pas (Squat 3x5).
    await c.goto(APP_URL)
    await t.tryk('Coach: Åbn programmet', () => c.getByRole('button', { name: `Åbn programmet for ${KLIENT.navn}` }).first().click({ timeout: 20000 }))
    await c.waitForTimeout(1000)
    await t.tryk('Coach: + Ny uge', () => c.getByRole('button', { name: '+ Ny uge' }).first().click())
    await t.tryk('Coach: Tilføj uge', () => c.getByRole('button', { name: 'Tilføj uge', exact: true }).click())
    await c.getByText(/Uge 1/i).first().waitFor({ timeout: 10000 })
    await c.waitForTimeout(600)
    // 4274 a: en ny uge uden pas er ikke et udløbet program.
    ud.ugeUdenPas = (await tekst(c.locator('body'))).slice(0, 900)
    krav(!/Programmet er udløbet/.test(ud.ugeUdenPas), 'coachen ser "Programmet er udløbet" for en ny klient: ' + ud.ugeUdenPas)
    krav(/Uge 1 har ingen pas endnu/.test(ud.ugeUdenPas), 'coachen ser ikke "Uge 1 har ingen pas endnu": ' + ud.ugeUdenPas)
    if (!(await c.getByRole('button', { name: '+ Tilføj træning' }).count())) await t.tryk('Coach: Uge 1', () => c.getByRole('button', { name: /^UGE 1/i }).first().click())
    await t.tryk('Coach: + Tilføj træning', () => c.getByRole('button', { name: '+ Tilføj træning' }).first().click())
    await c.getByLabel('Titel').fill('Dag 1 Squat')
    await t.tryk('Coach: Tilføj pas', () => c.getByRole('button', { name: 'Tilføj', exact: true }).click())
    await c.getByText('Dag 1 Squat').first().waitFor({ timeout: 10000 })
    await c.waitForTimeout(600)
    if (!(await c.getByRole('button', { name: '+ Tilføj øvelse' }).count())) await t.tryk('Coach: Åbn pas', () => c.getByRole('button', { name: /^Dag 1 Squat/ }).first().click())
    await t.tryk('Coach: + Tilføj øvelse', () => c.getByRole('button', { name: '+ Tilføj øvelse' }).first().click())
    await c.getByLabel('Navn', { exact: true }).fill('Squat')
    await c.getByLabel('Sæt', { exact: true }).fill('3')
    await c.getByLabel('Reps', { exact: true }).fill('5')
    await c.getByLabel('Intensitet', { exact: true }).fill('8')
    await t.tryk('Coach: Tilføj øvelse', () => c.getByRole('button', { name: 'Tilføj', exact: true }).click())
    await c.getByText('Squat', { exact: true }).first().waitFor({ timeout: 10000 })
    const uge = mock.table('weeks').find(w => w.athlete_id === klient.id)
    ud.programStart = uge?.start_date
    krav(uge?.start_date === MANDAG_DATO, 'programmets uge 1 starter ikke mandag ' + MANDAG_DATO + ': ' + uge?.start_date)
    const pas = mock.table('sessions').find(s => s.week_id === uge.id)
    ud.pasUgedag = pas?.weekday
    await billede(c, '2-coach-program.png')

    // 3. Coachen sætter kostmål og sender første kostuge fra mandag.
    await t.tryk('Coach: Kost & mål', () => c.getByRole('button', { name: /Kost & mål/ }).first().click())
    const maal = c.getByRole('region', { name: 'Kostmål og vægtgrundlag' })
    await maal.waitFor({ timeout: 20000 })
    ud.maalFoer = (await tekst(maal)).slice(0, 400)
    await t.tryk('Coach: Rediger kostmål', () => maal.getByRole('button', { name: /^(Rediger|Sæt kostmål)$/ }).first().click({ timeout: 15000 }))
    ud.maalSkema = (await tekst(maal)).slice(0, 600)
    const tal = maal.locator('input[type=number]')
    const n = await tal.count()
    krav(n >= 2, 'kostmål har ikke felter til kcal og protein: ' + ud.maalSkema)
    await tal.nth(n - 2).fill('2300'); await tal.nth(n - 1).fill('150')
    await t.tryk('Coach: Gem kostmål', () => maal.getByRole('button', { name: /^Gem/ }).first().click())
    await c.waitForTimeout(1200)
    krav(klient.kcal_target === 2300 && klient.protein_target === 150, `kostmålet blev ikke gemt: ${klient.kcal_target}/${klient.protein_target}`)
    const sektion = c.locator('[data-foerste-uge]').first()
    await sektion.waitFor({ timeout: 30000 })
    if (!(await sektion.locator('[data-praef-skema]').evaluate(d => d.open))) await t.tryk('Coach: Udfyld kostønskerne', () => sektion.locator('[data-praef-skema] summary').click())
    await sektion.getByLabel('Kan lide', { exact: true }).fill('kylling, ris, havregryn')
    await sektion.getByLabel('Kan ikke lide', { exact: true }).fill('svampe')
    await sektion.getByLabel('Ingen allergier eller intolerancer').check()
    await sektion.getByLabel('Budget pr. uge i kr').fill('900')
    await sektion.getByLabel('Tid pr. dag i minutter').fill('40')
    await sektion.getByLabel('4 måltider om dagen').check()
    await t.tryk('Coach: Gem kostønsker', () => sektion.getByRole('button', { name: 'Gem kostønsker' }).click())
    await sektion.locator('[data-kost-praeferencer="svaret"]').waitFor({ state: 'attached', timeout: 15000 })
    await t.tryk('Coach: Lav første uge', () => sektion.locator('[data-lav-foerste-uge]').click())
    const kostuge = c.locator('[data-claude-week="udkast"]').first()
    await kostuge.waitFor({ timeout: 60000 })
    await t.tryk('Coach: Send uge til atleten', () => kostuge.getByRole('button', { name: 'Send uge til atleten' }).click())
    await c.locator('[data-claude-week="sendt"]').first().waitFor({ timeout: 30000 })
    const planer = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === klient.id).map(p => p.valid_from).sort()
    ud.kostDage = planer.join(',')
    krav(planer[0] === MANDAG_DATO, 'kostugen starter ikke mandag: ' + ud.kostDage)
    await billede(c, '3-coach-kostuge-sendt.png')
    await ctxC.close()

    // 4. Torsdag aften: klienten åbner invitationen og opretter konto.
    mock.setClock(TORSDAG_AFTEN)
    k = await ctxK.newPage()
    k.setDefaultTimeout(20000)
    k.on('pageerror', e => fejl.push(`klient: ${e.message}`))
    await k.clock.install({ time: new Date(TORSDAG_AFTEN) })
    await k.goto(invitation)
    await k.getByRole('button', { name: /Opret konto/ }).waitFor({ timeout: 15000 })
    krav(await k.locator('#athlete-auth-email').inputValue() === KLIENT.email, 'mailen står ikke udfyldt fra invitationen')
    await k.locator('#athlete-auth-password').fill(KLIENT.kode)
    await t.tryk('Klient: Opret konto', () => k.getByRole('button', { name: /Opret konto/ }).click())
    await k.waitForTimeout(2000)
    await billede(k, '4-klient-foerste-skaerm.png')
    ud.foersteSkaerm = (await tekst(k.locator('body'))).slice(0, 900)
    // Guiden må gerne vises; klienten går den igennem med Videre.
    for (let i = 0; i < 10; i++) {
      const v = k.getByRole('button', { name: /^(Videre|Gå til forsiden)/i })
      if (!(await v.count())) break
      const navn = (await v.first().innerText()).trim()
      await t.tryk('Klient: ' + navn.slice(0, 30), () => v.first().click())
      await k.waitForTimeout(600)
      if (/forsiden/i.test(navn)) break
    }

    // 5. Torsdag aften, første gang på Hjem: kostplanen starter mandag, og vejen til indkøb står på Hjem (4271).
    const starter = k.locator('[data-hjem-kostplan-starter]')
    await starter.waitFor({ timeout: 20000 })
    ud.torsdagHjem = (await tekst(k.locator('body'))).slice(0, 1200)
    krav(/Din kostplan starter mandag 14\. dec\.(?!\.)/.test(await starter.innerText()), 'Hjem siger ikke, at kostplanen starter mandag: ' + ud.torsdagHjem)
    krav(/Din første uge starter mandag 14\. dec\./.test(ud.torsdagHjem), 'Hjem siger ikke, at programmet starter mandag')
    // 4274 c og d: mad er ikke en mangel før planen starter, og knappen ses uden rulning over Log mad.
    krav(!/Mangler i dag:[^|]*\bmad\b/i.test(ud.torsdagHjem), 'Hjem tæller mad som mangel før planen er startet: ' + ud.torsdagHjem)
    const seKnap = starter.getByRole('button', { name: 'Se planen og køb ind' })
    const seBoks = await seKnap.boundingBox()
    ud.seKnapBoks = JSON.stringify(seBoks)
    krav(seBoks && seBoks.y + seBoks.height <= MOBIL.height - 70, 'Se planen og køb ind ses ikke uden rulning ved 390 px: ' + ud.seKnapBoks)
    const logMad = k.getByRole('button', { name: 'Log mad', exact: true })
    if (await logMad.count()) krav((await logMad.first().boundingBox()).y > seBoks.y, 'Log mad står over Se planen og køb ind')
    await starter.scrollIntoViewIfNeeded()
    await billede(k, '5-klient-torsdag-hjem.png')
    await t.tryk('Klient: Se planen og køb ind', () => starter.getByRole('button', { name: 'Se planen og køb ind' }).click())
    await k.getByRole('region', { name: 'Kost i dag' }).waitFor({ timeout: 20000 })
    await k.waitForTimeout(800)
    ud.kost = (await tekst(k.locator('body'))).slice(0, 1200)
    krav(/Ny kostplan fra mandag 14\. december/.test(ud.kost), 'Kost viser ikke den nye plan fra mandag: ' + ud.kost)

    // 6. Krydser en vare af på indkøbslisten til ugen.
    const indkoebKnap = k.getByRole('button', { name: /^Indkøb \(\d+ varer?\)$/ }).first()
    await t.tryk('Klient: ' + (await indkoebKnap.innerText()).trim(), () => indkoebKnap.click())
    const indkoeb = k.locator('section[aria-label="Indkøb fra kostplanen"]').first()
    await indkoeb.locator('[data-shopping-complete="true"]').waitFor({ timeout: 20000 })
    const boks = indkoeb.getByRole('checkbox', { name: /^Købt:/ }).first()
    ud.vare = await boks.getAttribute('aria-label')
    await t.tryk('Klient: ' + ud.vare, () => boks.check())
    await k.waitForTimeout(800)
    krav(await boks.isChecked(), 'krydset holder ikke')
    await boks.scrollIntoViewIfNeeded()
    await billede(k, '6-klient-indkoeb.png')

    // 7. Mandag morgen: klienten åbner appen igen.
    mock.setClock(MANDAG)
    await k.clock.setSystemTime(new Date(MANDAG))
    await k.reload()
    // Krydset fra torsdag står der stadig mandag.
    await t.tryk('Klient: Kost', () => k.getByRole('button', { name: 'Kost', exact: true }).first().click())
    await k.getByRole('region', { name: 'Kost i dag' }).waitFor({ timeout: 20000 })
    const indkoebMandag = k.getByRole('button', { name: /^Indkøb \(\d+ varer?\)$/ }).first()
    await t.tryk('Klient: Indkøb', () => indkoebMandag.click())
    const indkoeb2 = k.locator('section[aria-label="Indkøb fra kostplanen"]').first()
    await indkoeb2.locator('[data-shopping-complete="true"]').waitFor({ timeout: 20000 })
    krav(await indkoeb2.getByLabel(ud.vare, { exact: true }).isChecked(), `${ud.vare} er ikke krydset mandag`)
    await t.tryk('Klient: Hjem', () => k.getByRole('button', { name: 'Hjem', exact: true }).first().click())

    // 8. Hjem mandag: dagens ting står uden forklaring.
    const iDag = k.locator('[data-u5-today]')
    await iDag.waitFor({ timeout: 20000 })
    await k.waitForTimeout(1000)
    ud.hjem = (await tekst(k.locator('body'))).slice(0, 1500)
    await billede(k, '7-klient-mandag-hjem.png')
    krav(await k.getByRole('button', { name: 'Start dagens pas' }).count(), 'Hjem viser ikke Start dagens pas mandag: ' + ud.hjem)
    krav(await iDag.locator('[data-u5-weight]').count(), 'Hjem viser ikke vægten i I dag')

    // 9. Vejer sig.
    await k.getByLabel('Din kropsvægt i kg', { exact: true }).fill('78,6')
    await t.tryk('Klient: Gem vægt', () => iDag.locator('[data-u5-weight]').getByRole('button', { name: /^Gem/ }).first().click())
    await k.waitForTimeout(1000)
    const vaegt = mock.table('weight_logs').filter(r => r.athlete_id === klient.id)
    ud.vaegt = JSON.stringify(vaegt.map(r => [r.logged_at, r.weight]))
    krav(vaegt.length === 1 && vaegt[0].logged_at === MANDAG_DATO, 'vægten blev ikke gemt: ' + ud.vaegt)
    await billede(k, '8-klient-vaegt.png')

    // 10. Logger et måltid som planlagt fra Hjem.
    ud.efterVaegt = (await tekst(iDag)).slice(0, 800)
    const etTryk = k.locator('[data-hjem-et-tryk-plan]').first()
    krav(await etTryk.count(), 'Hjem viser ikke et måltid at logge med ét tryk: ' + ud.efterVaegt)
    ud.maaltidKnap = await etTryk.getAttribute('aria-label')
    await t.tryk('Klient: ' + ud.maaltidKnap, () => etTryk.click())
    await k.waitForTimeout(1200)
    const maaltider = mock.table('meal_logs').filter(r => r.athlete_id === klient.id)
    ud.maaltider = JSON.stringify(maaltider.map(r => [r.date, r.meal, r.kcal]))
    krav(maaltider.length === 1 && maaltider[0].date === MANDAG_DATO, 'måltidet blev ikke logget i dag: ' + ud.maaltider)
    await billede(k, '9-klient-maaltid.png')

    // 11. Dagens pas fra Hjem.
    // Ét tryk på måltidet åbner Kost med kvitteringen; klienten går tilbage til Hjem for passet.
    await t.tryk('Klient: Hjem', () => k.getByRole('button', { name: 'Hjem', exact: true }).first().click())
    await t.tryk('Klient: Start dagens pas', () => k.getByRole('button', { name: 'Start dagens pas' }).first().click({ timeout: 15000 }))
    for (let i = 1; i <= 3; i++) {
      await k.getByText(`Sæt ${i} af 3`, { exact: true }).waitFor({ timeout: 15000 })
      await k.locator('[data-field="weight"]').fill('60')
      await k.locator('[data-field="reps"]').fill('5')
      await t.tryk(`Klient: sæt ${i} godkendt`, () => k.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().click())
      await k.waitForTimeout(700)
    }
    await k.waitForTimeout(1200)
    const saet = mock.table('exercise_logs').filter(r => r.athlete_id === klient.id)
    ud.saet = saet.length
    krav(saet.length === 3, 'passet gav ikke 3 sæt: ' + saet.length)
    await billede(k, '10-klient-pas.png')
    const hjemKnap = k.getByRole('button', { name: 'Hjem', exact: true }).first()
    if (await hjemKnap.count()) await hjemKnap.click().catch(() => {})
    await k.waitForTimeout(1200)
    ud.hjemSlut = (await tekst(k.locator('body'))).slice(0, 1200)
    await billede(k, '11-klient-hjem-slut.png')

    ud.bredde = await vandret(k)
    krav(ud.bredde <= 391, `vandret rulning i 390 px: ${ud.bredde}`)
    krav(!fejl.length, 'Sidefejl: ' + fejl.join('; '))
    log.push(`Tryk i alt: ${t.antal}`)
    for (const [key, v] of Object.entries(ud)) log.push(`   ${key}: ${String(v).slice(0, 1500)}`)
    log.push('PASS ny-klient-4271')
  } catch (err) {
    log.push(`FEJL: ${err.message}`)
    for (const ctx of [ctxC, ctxK]) for (const page of ctx.pages()) await page.screenshot({ path: join(OUT, `fejl-${ctx === ctxK ? 'klient' : 'coach'}.png`), fullPage: true }).catch(() => {})
    for (const [key, v] of Object.entries(ud)) log.push(`   ${key}: ${String(v).slice(0, 1500)}`)
    log.push(`Sidefejl: ${JSON.stringify(fejl)}`)
    throw err
  } finally {
    writeFileSync(join(OUT, 'tryk.txt'), log.join('\n') + '\n')
    process.stdout.write(log.join('\n') + '\n')
    await ctxK.close().catch(() => {}); await ctxC.close().catch(() => {}); await browser.close(); await mock.close().catch(() => {}); await vite.stop()
  }
}

main().catch(err => { console.error(err); process.exit(1) })
