// ORDRE 4191, trin 2: vejen som en NY familie i appen EFTER rettelserne. Coachen har to nye klienter med mål (A og B),
// ingen kostuge, ingen husstand. Coachen udfylder A's kostønsker fra samtalen og laver første uge med ét tryk, sender
// den med ét tryk; så har A Kost-fanen. A inviterer med kode, B bruger koden, A tilføjer to børn, svarer selv på
// kostønskerne, vælger fælles aftensmad og laver den fælles indkøbsliste. Coachens forside viser familien samlet.
// Hvert tryk tælles; skærmbilleder pr. trin i 390 px (familien) og 1280 px (coachen). Kun syntetiske navne.
// Kør: E2E_VITE_PORT=5492 E2E_MOCK_PORT=8492 VITE_SUPABASE_URL=http://127.0.0.1:8492 node e2e/familie-start-4191.skaerm.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT } from './harness.mjs'
import { familieSeed, B_USER, B_ID, taeller, nySide, logInd, tilFaelles, tekst, vandret } from './familie-start-4191.foer.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4191'
mkdirSync(OUT, { recursive: true })
const krav = (ok, t) => { if (!ok) throw new Error(t) }

async function coachTilKost(c, t, navn) {
  await t.tryk(`Coach: Åbn programmet for ${navn}`, () => c.getByRole('button', { name: `Åbn programmet for ${navn}` }).click())
  await t.tryk('Coach: Kost & mål', () => c.getByRole('button', { name: /Kost & mål/ }).first().click())
  await c.locator('[data-foerste-uge]').first().waitFor({ timeout: 30000 })
  await c.waitForTimeout(600)
}

// Coachen udfylder de seks spørgsmål for én klient og laver og sender ugen.
async function coachLaverUge(c, t, navn, svar, skud) {
  await coachTilKost(c, t, navn)
  const sektion = c.locator('[data-foerste-uge]').first()
  if (!(await sektion.locator('[data-praef-skema]').evaluate(d => d.open))) await t.tryk('Coach: Udfyld kostønskerne', () => sektion.locator('[data-praef-skema] summary').click())
  await sektion.getByLabel('Kan lide', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
  await t.tryk('Coach: kan lide', () => sektion.getByLabel('Kan lide', { exact: true }).fill(svar.kanLide))
  await t.tryk('Coach: kan ikke lide', () => sektion.getByLabel('Kan ikke lide', { exact: true }).fill(svar.kanIkkeLide))
  for (const a of svar.allergier) await t.tryk(`Coach: allergi ${a}`, () => sektion.getByLabel(`Allergi: ${a}`).check())
  if (!svar.allergier.length) await t.tryk('Coach: ingen allergier', () => sektion.getByLabel('Ingen allergier eller intolerancer').check())
  await t.tryk('Coach: budget', () => sektion.getByLabel('Budget pr. uge i kr').fill(String(svar.budget)))
  await t.tryk('Coach: tid', () => sektion.getByLabel('Tid pr. dag i minutter').fill(String(svar.tid)))
  await t.tryk(`Coach: ${svar.maaltider} måltider`, () => sektion.getByLabel(`${svar.maaltider} måltider om dagen`).check())
  await t.tryk('Coach: Gem kostønsker', () => sektion.getByRole('button', { name: 'Gem kostønsker' }).click())
  await sektion.locator('[data-kost-praeferencer="svaret"]').waitFor({ state: 'attached', timeout: 15000 })
  await c.waitForTimeout(400)
  await skud('kost-oensker-' + navn.replace(/\s/g, '-').toLowerCase(), sektion)
  await t.tryk('Coach: Lav første uge (udkast)', () => sektion.locator('[data-lav-foerste-uge]').click())
  await c.locator('[data-claude-week="udkast"]').first().waitFor({ timeout: 60000 })
  await c.waitForTimeout(600)
  const uge = c.locator('[data-claude-week="udkast"]').first()
  const ugeTekst = await tekst(uge)
  await skud('udkast-' + navn.replace(/\s/g, '-').toLowerCase(), uge)
  await t.tryk('Coach: Send uge til atleten', () => uge.getByRole('button', { name: 'Send uge til atleten' }).click())
  await c.locator('[data-claude-week="sendt"]').first().waitFor({ timeout: 30000 })
  await c.waitForTimeout(400)
  return ugeTekst
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables, today } = familieSeed()
  const mock = createMockSupabase({ users, tables })
  await mock.listen(MOCK_PORT)
  const ctxC = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const fejl = [], log = []
  const t = taeller(log)
  const ud = {}
  try {
    // 1. Coachen: begge voksne får kostønsker, første uge og Send.
    const c = await nySide(ctxC, fejl)
    await logInd(c, COACH_USER, t, 'Coach')
    await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await c.waitForTimeout(800)
    const skudC = (navn, loc) => (loc ?? c).screenshot({ path: join(OUT, `c-1280-${navn}.png`) })
    ud.ugeA = await coachLaverUge(c, t, 'Forælder A', { kanLide: 'kylling, dansk', kanIkkeLide: 'svampe', allergier: ['fisk'], budget: 1800, tid: 45, maaltider: 5 }, skudC)
    await skudC('sendt-a', c.locator('[data-claude-week="sendt"]').first())
    const tilbage = c.getByRole('button', { name: /Tilbage til atleter/i }).first()
    await t.tryk('Coach: Tilbage til atleter', () => tilbage.click())
    await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await c.waitForTimeout(500)
    ud.ugeB = await coachLaverUge(c, t, 'Forælder B', { kanLide: 'okse, asiatisk', kanIkkeLide: '', allergier: [], budget: 1800, tid: 45, maaltider: 4 }, skudC)
    log.push(`   Coachen har sendt to uger. A: ${ud.ugeA.slice(0, 220)}`)
    // 2. A: Kost-fanen findes nu. Fælles: trinliste, invitér med kode.
    const a = await nySide(ctxA, fejl)
    await logInd(a, ATHLETE_USER, t, 'A')
    const fA = await tilFaelles(a, t, 'A')
    const skudA = (navn, loc) => (loc ?? a).screenshot({ path: join(OUT, `a-390-${navn}.png`) })
    ud.praefA = await tekst(a.locator('[data-kost-praeferencer]'))
    await skudA('kost-oensker', a.locator('[data-kost-praeferencer]'))
    const guideA = fA.getByLabel('Sådan kommer I i gang')
    ud.guide1 = await tekst(guideA)
    await skudA('faelles-start', fA)
    await t.tryk('A: Invitér (uden e-mail)', () => fA.getByRole('button', { name: 'Invitér' }).click())
    const kodeLinje = fA.getByLabel('Ny kode')
    await kodeLinje.waitFor({ timeout: 15000 })
    const kode = (await kodeLinje.locator('strong').innerText()).trim()
    await fA.getByRole('list', { name: 'Åbne invitationer' }).waitFor({ timeout: 15000 })
    await a.waitForTimeout(400)
    ud.guide2 = await tekst(guideA)
    await skudA('kode', fA)
    // 3. B: bruger koden.
    const b = await nySide(ctxB, fejl)
    await logInd(b, B_USER, t, 'B')
    const fB = await tilFaelles(b, t, 'B')
    await t.tryk('B: skriver koden', () => fB.getByLabel('Kode', { exact: true }).fill(kode))
    await t.tryk('B: Brug kode', () => fB.getByRole('button', { name: 'Brug kode' }).click())
    await fB.getByRole('list', { name: 'Medlemmer' }).waitFor({ timeout: 15000 })
    await b.waitForTimeout(600)
    ud.medlemmerB = await tekst(fB.getByRole('list', { name: 'Medlemmer' }))
    await b.screenshot({ path: join(OUT, 'b-390-koblet.png') })
    // 4. A: Opdatér, to børn, fælles aftensmad, liste.
    await t.tryk('A: Opdatér', () => fA.locator('[data-opdater-medlemmer]').click())
    await a.waitForTimeout(800)
    ud.medlemmerA = await tekst(fA.getByRole('list', { name: 'Medlemmer' }))
    krav(/Forælder B/.test(ud.medlemmerA), 'A ser ikke B efter Opdatér: ' + ud.medlemmerA)
    for (const [navn, alder] of [['Lille', '6'], ['Store', '11']]) {
      await t.tryk('A: Tilføj barn', () => fA.getByRole('button', { name: 'Tilføj barn' }).click())
      await t.tryk(`A: barnets navn (${navn})`, () => a.getByLabel('Barnets navn eller kælenavn').fill(navn))
      await t.tryk(`A: barnets alder (${alder})`, () => a.getByLabel('Barnets alder').fill(alder))
      if (navn === 'Lille') await t.tryk('A: barnets allergi nødder', () => a.getByLabel('Barnets allergi: nødder').check())
      await t.tryk('A: Gem barn', () => a.getByRole('button', { name: 'Gem barn' }).click())
      await a.waitForTimeout(800)
    }
    ud.boern = await tekst(fA.getByRole('list', { name: 'Børn' }))
    ud.guide3 = await tekst(guideA)
    await skudA('husstanden', a.getByLabel('Husstanden'))
    const retter = a.getByRole('list', { name: 'Retter' })
    ud.retter = (await tekst(retter)).slice(0, 400)
    await t.tryk('A: Vælg første ret', () => retter.getByRole('button', { name: /^Vælg / }).first().click())
    await a.getByLabel('Valgt ret').waitFor({ timeout: 15000 })
    ud.aftensmad = (await tekst(a.getByLabel('Valgt ret'))).slice(0, 400)
    await t.tryk('A: Lav fælles indkøbsliste', () => fA.getByRole('button', { name: 'Lav fælles indkøbsliste' }).click())
    const liste = a.getByRole('region', { name: 'Fælles indkøbsliste' })
    await liste.waitFor({ timeout: 60000 })
    await a.waitForTimeout(800)
    ud.liste = (await tekst(liste)).slice(0, 700)
    ud.guideVaek = await guideA.count()
    await skudA('liste', liste)
    ud.bredde390 = await vandret(a)
    // 5. Coachens forside: familien samlet.
    await t.tryk('Coach: Tilbage til atleter', () => c.getByRole('button', { name: /Tilbage til atleter/i }).first().click())
    await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await t.tryk('Coach: åbner forsiden igen', () => c.reload())
    await c.locator('[data-u11-familie]').first().waitFor({ timeout: 30000 })
    await c.waitForTimeout(600)
    ud.forside = (await c.locator('[data-u11-atlet]').allInnerTexts()).map(r => r.replace(/\n+/g, ' ')).join(' || ')
    ud.familieMaerker = await c.locator('[data-u11-familie]').count()
    await c.getByLabel('Flere tal for Forælder A').click()
    await c.waitForTimeout(300)
    ud.husstandLinje = await c.locator('[data-u11-husstand]').first().innerText()
    await skudC('forside')
    log.push(`Tryk i alt: ${t.antal}`)
    for (const [k, v] of Object.entries(ud)) log.push(`   ${k}: ${String(v).slice(0, 700)}`)
    log.push(`Sidefejl: ${JSON.stringify(fejl)}`)
    krav(/Fælles ligger|Sådan kommer I i gang/.test(ud.guide1), 'trinlisten mangler')
    krav(/^✓ /.test(ud.guide2.split(' | ')[1] ?? '') || /✓ Invitér/.test(ud.guide2), 'trin 1 er ikke markeret efter invitationen: ' + ud.guide2)
    krav(/Lille/.test(ud.boern) && /Store/.test(ud.boern), 'børnene mangler')
    krav(/Forælder A: /.test(ud.liste) && /Forælder B: /.test(ud.liste), 'listen mangler de voksnes uger: ' + ud.liste)
    krav(!/ingen sendt kostuge/.test(ud.liste), 'listen siger stadig ingen sendt kostuge')
    krav(ud.guideVaek === 0, 'trinlisten står der stadig efter listen')
    krav(ud.familieMaerker === 2, 'Familie-mærket mangler på forsiden: ' + ud.familieMaerker)
    krav(/Husstand med Forælder B · 2 børn/.test(ud.husstandLinje), 'husstandslinjen: ' + ud.husstandLinje)
    krav(ud.bredde390 <= 391, 'vandret rulning 390: ' + ud.bredde390)
    // Begrundelsen nævner selv "allergier: fisk"; kun dagene og måltiderne tjekkes.
    krav(!/laks|tun|makrel|torsk|fisk/i.test(ud.ugeA.replace(/allergier: fisk/g, '')), 'A\'s uge indeholder fisk trods allergi')
    krav(!fejl.length, 'Sidefejl: ' + fejl.join('; '))
  } catch (err) {
    log.push(`FEJL i scriptet: ${err.message}`)
    for (const [navn, ctx] of [['a', ctxA], ['b', ctxB], ['c', ctxC]]) for (const page of ctx.pages()) await page.screenshot({ path: join(OUT, `fejl-${navn}.png`), fullPage: true }).catch(() => {})
    throw err
  } finally {
    writeFileSync(join(OUT, 'tryk.txt'), log.join('\n') + '\n')
    process.stdout.write(log.join('\n') + '\n')
    await ctxA.close(); await ctxB.close(); await ctxC.close(); await browser.close(); await mock.close().catch(() => {}); await vite.stop()
  }
}

main().catch(err => { console.error(err); process.exit(1) })
