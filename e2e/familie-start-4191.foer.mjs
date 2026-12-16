// ORDRE 4191, trin 1: vejen som en NY familie i appen som den er FØR rettelserne i 4191 (husstand 4099 til 4170 flettet).
// To voksne med login (A og B, begge coachens klienter med mål, ingen kostuge endnu) og to børn uden login. Fra A's
// invitation til B's kode, børn, egne oplysninger, fælles aftensmad og fælles indkøbsliste, og coachens forside og
// Kost & mål for A. Hvert tryk og hver indtastning tælles, og skærmbilleder gemmes pr. trin. Scriptet stopper ikke
// ved et dødt spor; det noterer det (STOP) og går videre. Kun syntetiske navne. Mocken kender husstandens funktioner
// (e2e/husstand-rpc.mjs).
// Kør: E2E_VITE_PORT=5491 E2E_MOCK_PORT=8491 VITE_SUPABASE_URL=http://127.0.0.1:8491 node e2e/familie-start-4191.foer.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4191-foer'
mkdirSync(OUT, { recursive: true })
export const B_USER = { id: '41910000-0000-4000-8000-0000000000b0', email: 'b@e2e.test', password: 'e2e-pass-b', role: 'athlete' }
export const B_ID = '41910000-0000-4000-8000-0000000000b2'

export function familieSeed(now = new Date()) {
  const s = buildSeed({ now })
  const t = s.tables
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  // Begge voksne er oprettet af coachen med mål (NyAtletModal). Ingen kostuge, ingen husstand endnu.
  for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Forælder A', kcal_target: 2400, protein_target: 150, bodyweight: 82, goal: 'maintain' })
  t.profiles.push({ id: B_USER.id, role: 'athlete', email: B_USER.email, last_seen: null })
  t.athletes.push({ id: B_ID, coach_id: COACH_USER.id, user_id: B_USER.id, name: 'Forælder B', email: B_USER.email, status: 'active', hidden: false,
    kcal_target: 1900, protein_target: 115, bodyweight: 64, goal: 'maintain', onboarding_completed_at: now.toISOString(), enkel_visning: null })
  for (const name of ['meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen',
    'kost_husstand_v1', 'kost_husstand_medlem_v1', 'kost_husstand_invitation_v1', 'kost_husstand_profil_v1', 'kost_husstand_maaltid_v1', 'kost_husstand_kryds_v1']) t[name] = t[name] ?? []
  return { ...s, users: [...s.users, B_USER], today }
}

// Tæller: hvert tryk og hver indtastning er ét "tryk" for familien.
export function taeller(log) {
  let n = 0
  return {
    async tryk(tekst, fn) { n++; log.push(`${n}. ${tekst}`); await fn() },
    stop(tekst) { log.push(`STOP: ${tekst}`) },
    note(tekst) { log.push(`   ${tekst}`) },
    get antal() { return n },
  }
}

export async function nySide(ctx, fejl) {
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', err => fejl.push(err.message))
  page.on('response', r => { if (r.status() >= 400 && !/\/favicon|\/functions\/v1\/u8-push/.test(r.url())) fejl.push(`${r.status()} ${r.request().method()} ${r.url().slice(0, 160)}`) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL)
  return page
}

export async function logInd(page, user, t, hvem) {
  await t.tryk(`${hvem}: skriver e-mail`, () => page.locator('#athlete-auth-email').fill(user.email))
  await t.tryk(`${hvem}: skriver kodeord`, () => page.locator('#athlete-auth-password').fill(user.password))
  await t.tryk(`${hvem}: Log ind`, () => page.getByRole('button', { name: 'Log ind' }).click())
}

export async function tilFaelles(page, t, hvem) {
  await t.tryk(`${hvem}: fanen Kost`, () => page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 30000 }))
  await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForTimeout(1200)
  const faelles = page.getByRole('region', { name: 'Fælles', exact: true })
  await faelles.scrollIntoViewIfNeeded()
  // 4268: siden 4232 ligger Fælles øverst på Kost for en familie (før stod der nederst her).
  t.note(`Fælles ligger øverst på Kost for en familie.`)
  await t.tryk(`${hvem}: Åbn Fælles`, () => faelles.getByRole('button', { name: 'Åbn Fælles' }).click())
  await faelles.getByRole('heading', { name: 'Koblet på din kost' }).waitFor({ timeout: 15000 })
  await page.waitForTimeout(600)
  return faelles
}
export const tekst = async loc => (await loc.innerText()).replace(/\n+/g, ' | ').replace(/\t/g, ' ').trim()
export const vandret = page => page.evaluate(() => document.documentElement.scrollWidth)

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables, today } = familieSeed()
  const mock = createMockSupabase({ users, tables })
  const plusDage = (dato, n) => new Date(Date.parse(dato + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
  await mock.listen(MOCK_PORT)
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const ctxC = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const fejl = [], log = []
  const t = taeller(log)
  const skud = (page, navn, loc) => (loc ?? page).screenshot({ path: join(OUT, navn + '.png'), ...(loc ? {} : { fullPage: false }) })
  try {
    // A: ind, Kost, Fælles, invitér uden e-mail (koden gives til B).
    const a = await nySide(ctxA, fejl)
    await logInd(a, ATHLETE_USER, t, 'A')
    // 4158: uden kostpakke (en godkendt kostplan) er Kost skjult; familien finder kun "Kost er ikke slået til" under Mere.
    await a.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ timeout: 30000 })
    await a.waitForTimeout(1500)
    const kostFane = await a.getByRole('button', { name: 'Kost', exact: true }).count()
    if (kostFane === 0) {
      await t.tryk('A: Mere', () => a.locator('[data-entropi2-bundnav] summary', { hasText: 'Mere' }).first().click())
      await a.waitForTimeout(500)
      const forklaring = a.locator('[data-kost-ikke-slaaet-til]')
      await t.tryk('A: Kost er ikke slået til', () => forklaring.locator('summary').click())
      await a.waitForTimeout(400)
      log.push(`   Under Mere: ${await tekst(forklaring)}`)
      await skud(a, '00-a-ingen-kost-fane')
      t.stop('Ingen Kost-fane uden sendt kostuge (kostpakke, 4158): familien kan hverken invitere, oprette børn eller skrive ønsker, før coachen har sendt en uge.')
      // Videre som om coachen har slået kost til for begge (en godkendt plan 30 dage frem, ingen uge i de næste 7 dage).
      mock.table('kostplan_v1_plans').push({ id: '41910000-0000-4000-8000-0000000000e1', athlete_id: B_ID, valid_from: plusDage(today, 30), status: 'godkendt' },
        { id: '41910000-0000-4000-8000-0000000000e0', athlete_id: ATHLETE_ID, valid_from: plusDage(today, 30), status: 'godkendt' })
      await t.tryk('A: åbner appen igen (coachen har slået kost til)', () => a.reload())
      await a.getByRole('button', { name: 'Kost', exact: true }).first().waitFor({ timeout: 30000 })
    }
    const fA = await tilFaelles(a, t, 'A')
    log.push(`   A ser i Fælles: ${await tekst(fA)}`)
    await skud(a, '01-a-faelles-tom', fA)
    await t.tryk('A: Invitér (uden e-mail)', () => fA.getByRole('button', { name: 'Invitér' }).click())
    const kodeLinje = fA.getByLabel('Ny kode')
    await kodeLinje.waitFor({ timeout: 15000 })
    const kode = (await kodeLinje.locator('strong').innerText()).trim()
    log.push(`   A fik koden ${kode}. Teksten: ${await tekst(kodeLinje)}`)
    await skud(a, '02-a-kode', fA)
    log.push(`   A's Fælles efter invitationen: ${await tekst(fA)}`)
    // B: ind, Kost, Fælles, brug koden.
    const b = await nySide(ctxB, fejl)
    await logInd(b, B_USER, t, 'B')
    const fB = await tilFaelles(b, t, 'B')
    await t.tryk('B: skriver koden', () => fB.getByLabel('Kode', { exact: true }).fill(kode))
    await t.tryk('B: Brug kode', () => fB.getByRole('button', { name: 'Brug kode' }).click())
    await fB.getByRole('list', { name: 'Medlemmer' }).waitFor({ timeout: 15000 })
    await b.waitForTimeout(800)
    log.push(`   B ser: ${await tekst(fB.getByRole('list', { name: 'Medlemmer' }))}`)
    await skud(b, '03-b-koblet', fB)
    // A ser ikke B, før Fælles læses igen: der er ingen knap til det; A må lukke og åbne.
    const medlemmerA = await tekst(fA.getByRole('list', { name: 'Medlemmer' }))
    if (!/Forælder B/.test(medlemmerA)) {
      t.stop(`A ser stadig kun sig selv (${medlemmerA}); der er ingen Opdatér i medlemslisten. A må lukke og åbne Fælles.`)
      await t.tryk('A: Luk Fælles', () => fA.getByRole('button', { name: 'Luk Fælles' }).click())
      await t.tryk('A: Åbn Fælles igen', () => fA.getByRole('button', { name: 'Åbn Fælles' }).click())
      await fA.getByRole('list', { name: 'Medlemmer' }).waitFor({ timeout: 15000 })
      await a.waitForTimeout(800)
    }
    log.push(`   A ser nu: ${await tekst(fA.getByRole('list', { name: 'Medlemmer' }))}`)
    // A: to børn.
    for (const [navn, alder] of [['Lille', '6'], ['Store', '11']]) {
      await t.tryk(`A: Tilføj barn`, () => fA.getByRole('button', { name: 'Tilføj barn' }).click())
      await t.tryk(`A: barnets navn (${navn})`, () => a.getByLabel('Barnets navn eller kælenavn').fill(navn))
      await t.tryk(`A: barnets alder (${alder})`, () => a.getByLabel('Barnets alder').fill(alder))
      if (navn === 'Lille') await t.tryk('A: barnets allergi nødder', () => a.getByLabel('Barnets allergi: nødder').check())
      await t.tryk('A: Gem barn', () => a.getByRole('button', { name: 'Gem barn' }).click())
      await a.waitForTimeout(800)
    }
    log.push(`   Børn: ${await tekst(fA.getByRole('list', { name: 'Børn' }))}`)
    await skud(a, '04-a-husstanden', a.getByLabel('Husstanden'))
    // A: egne oplysninger (det, der findes i dag: mål, allergier, kan ikke lide).
    await t.tryk('A: Min allergi fisk', () => a.getByLabel('Min allergi: fisk').check())
    await t.tryk('A: kan ikke lide', () => a.getByLabel('Mine kan ikke lide').fill('svampe'))
    await t.tryk('A: Gem mine oplysninger', () => a.getByRole('button', { name: 'Gem mine oplysninger' }).click())
    await a.waitForTimeout(800)
    t.note('Der spørges ikke om kan lide, budget pr. uge, tid pr. dag eller antal måltider (kostskillens seks spørgsmål).')
    // A: fælles aftensmad i dag.
    const retter = a.getByRole('list', { name: 'Retter' })
    log.push(`   Retter til i dag: ${(await tekst(retter)).slice(0, 300)}`)
    await t.tryk('A: Vælg første ret', () => retter.getByRole('button', { name: /^Vælg / }).first().click())
    await a.getByLabel('Valgt ret').waitFor({ timeout: 15000 })
    log.push(`   Valgt ret: ${(await tekst(a.getByLabel('Valgt ret'))).slice(0, 300)}`)
    await skud(a, '05-a-aftensmad', a.getByLabel('Fælles aftensmad'))
    // A: fælles indkøbsliste uden kostuge.
    await t.tryk('A: Lav fælles indkøbsliste', () => fA.getByRole('button', { name: 'Lav fælles indkøbsliste' }).click())
    const liste = a.getByRole('region', { name: 'Fælles indkøbsliste' })
    await liste.waitFor({ timeout: 30000 })
    await a.waitForTimeout(600)
    log.push(`   Fælles indkøbsliste: ${(await tekst(liste)).slice(0, 600)}`)
    await skud(a, '06-a-liste', liste)
    t.stop('Ingen af de voksne har en sendt kostuge. Familien kan ikke komme videre i appen uden coachen.')
    log.push(`   Vandret bredde 390: ${await vandret(a)}`)
    // Coach: forsiden og A's Kost & mål.
    const c = await nySide(ctxC, fejl)
    await logInd(c, COACH_USER, t, 'Coach')
    await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await c.waitForTimeout(800)
    const raekker = await c.locator('[data-u11-atlet]').allInnerTexts()
    log.push(`   Coachens klientliste: ${raekker.map(r => r.replace(/\n+/g, ' ')).join(' || ')}`)
    t.stop('Coachen ser to klienter uden tegn på, at de er én familie.')
    await skud(c, '07-coach-forside')
    await t.tryk('Coach: Åbn programmet for Forælder A', () => c.getByRole('button', { name: 'Åbn programmet for Forælder A' }).click())
    await t.tryk('Coach: Kost & mål', () => c.getByRole('button', { name: /Kost & mål/ }).first().click())
    await c.waitForTimeout(1500)
    const kostTekst = (await c.locator('main, body').first().innerText()).replace(/\s+/g, ' ')
    log.push(`   Coachens Kost & mål for A (uddrag): ${kostTekst.slice(0, 700)}`)
    t.stop('Intet forslag og ingen knap til at lave en uge ud fra familiens oplysninger; ugen laves uden for appen (skillen entropi-kost).')
    await skud(c, '08-coach-kost-a')
    log.push(`Tryk i alt: ${t.antal}`)
    log.push(`Sidefejl: ${JSON.stringify(fejl)}`)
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

// Kun når scriptet køres direkte; familie-start-4191.skaerm.mjs importerer hjælperne herfra.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch(err => { console.error(err); process.exit(1) })
