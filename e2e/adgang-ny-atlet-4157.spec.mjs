// ORDRE 4157: ny atlet fra invitation til første skærm uden blindgyder (mock, 390x844).
// (1) coachen inviterer og kopierer linket, (2) atleten åbner linket, taster forkert mail og ser "Næsten klar",
// logger ud og opretter med den rigtige mail og lander på sin første skærm, (3) linket bruges igen: besked om
// at kontoen findes og skift til Log ind, (4) udløbet eller brugt link fra mail giver en dansk besked,
// (5) glemt kode giver en kvittering med vej tilbage, (6) udløbet nulstillingslink hænger ikke i "Bekræfter linket...",
// (7) coachen logger ind på atletens invitationslink og får coachvisningen.
// Egen kørsel: E2E_VITE_PORT=5287 E2E_MOCK_PORT=8987 VITE_SUPABASE_URL=http://127.0.0.1:8987 node e2e/adgang-ny-atlet-4157.spec.mjs
// Billeder: UDMAPPE=<sti>.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { buildAdgangSeed, COACH_USER, INVITERET, UDLOEBET_HASH } from './adgang-ny-atlet-4157.fixtures.mjs'

const OUT_DIR = process.env.UDMAPPE || ''
if (OUT_DIR) mkdirSync(OUT_DIR, { recursive: true })
const MOBIL = { width: 390, height: 844 }
const LINK_UDLOEBET = /Linket er udløbet eller allerede brugt/

async function main() {
  const { createMockSupabase } = await import('./mock-supabase.mjs')
  const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
  const vite = await startVite()
  const browser = await launchBrowser()
  const mock = createMockSupabase(buildAdgangSeed())
  await mock.listen(MOCK_PORT)
  const base = APP_URL.replace(/\/+$/, '')
  const fejl = []
  async function side(navn, extra = {}) {
    const ctx = await browser.newContext({ viewport: MOBIL, ...extra })
    const page = await ctx.newPage()
    page.on('pageerror', err => { fejl.push(`${navn}: ${err.message}`); console.error('[browser pageerror ' + navn + ']', err.message) })
    return { ctx, page }
  }
  const billede = (page, navn) => OUT_DIR ? page.screenshot({ path: join(OUT_DIR, navn) }) : null
  const tekst = page => page.evaluate(() => document.body.innerText)
  const ingenVandretRulning = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'vandret rulning ved 390 px')
  try {
    // (1) Coachen opretter atleten og kopierer invitationen.
    const c = await side('coach', { permissions: ['clipboard-read', 'clipboard-write'] })
    await c.page.goto(APP_URL)
    await c.page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await c.page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await c.page.getByRole('button', { name: 'Log ind' }).click()
    await c.page.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 20000 })
    await c.page.getByPlaceholder('For- og efternavn').fill(INVITERET.navn)
    await c.page.getByPlaceholder('email@eksempel.dk').fill(INVITERET.email)
    await c.page.getByRole('button', { name: 'Opret nu', exact: true }).click()
    await c.page.getByRole('button', { name: 'Kopiér invitation' }).click({ timeout: 10000 })
    await c.page.getByText('Invitation kopieret').waitFor({ timeout: 10000 })
    const inv = await c.page.evaluate(() => navigator.clipboard.readText())
    const linje = inv.split('\n').find(l => l.startsWith('Åbn appen her: '))
    assert.ok(linje, `invitationen har intet link: ${inv}`)
    const link = new URL(linje.replace('Åbn appen her: ', '').trim())
    const invitation = `${base}/${link.search}`
    await billede(c.page, '4157-1-coach-invitation.png')
    await c.ctx.close()

    // (2) Atleten åbner linket, taster forkert mail: "Næsten klar" med vej videre.
    const a = await side('atlet')
    await a.page.goto(invitation)
    await a.page.getByRole('button', { name: /Opret konto/ }).waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await a.page.locator('#athlete-auth-email').inputValue(), INVITERET.email)
    await billede(a.page, '4157-2-opret-fra-link.png')
    await a.page.locator('#athlete-auth-email').fill(INVITERET.forkertEmail)
    await a.page.locator('#athlete-auth-password').fill(INVITERET.password)
    await a.page.getByRole('button', { name: /Opret konto/ }).click()
    await a.page.getByText('Næsten klar.').waitFor({ state: 'visible', timeout: 20000 })
    assert.doesNotMatch(await tekst(a.page), /Dataene kunne ikke hentes|Kunne ikke indlæse/)
    assert.ok(!new URL(a.page.url()).searchParams.has('opret'), 'invitationen står stadig i adressen efter oprettelse')
    await ingenVandretRulning(a.page)
    await billede(a.page, '4157-3-naesten-klar.png')
    await a.page.getByRole('button', { name: 'Log ud og skift mail' }).click()
    await a.page.locator('#athlete-auth-email').waitFor({ state: 'visible', timeout: 15000 })
    // Atleten åbner linket fra invitationen igen og opretter med den rigtige mail.
    await a.page.goto(invitation)
    await a.page.getByRole('button', { name: /Opret konto/ }).waitFor({ state: 'visible', timeout: 15000 })
    await a.page.locator('#athlete-auth-password').fill(INVITERET.password)
    await a.page.getByRole('button', { name: /Opret konto/ }).click()
    await a.page.getByRole('button', { name: /Videre|Se mit program|Se dit program/i }).first().waitFor({ state: 'visible', timeout: 20000 })
    const efter = await tekst(a.page)
    assert.doesNotMatch(efter, /Næsten klar|Dataene kunne ikke hentes|Kunne ikke indlæse/)
    assert.ok(mock.table('athletes').find(r => r.email === INVITERET.email)?.user_id, 'atletrækken blev koblet')
    await ingenVandretRulning(a.page)
    await billede(a.page, '4157-4-foerste-skaerm.png')
    await a.ctx.close()

    // (3) Linket bruges igen på en anden telefon: kontoen findes, skift til Log ind med mailen udfyldt.
    const b = await side('igen')
    await b.page.goto(invitation)
    await b.page.locator('#athlete-auth-password').fill('e2e-noget-andet-4157')
    await b.page.getByRole('button', { name: /Opret konto/ }).click()
    await b.page.getByText(`Der findes allerede en konto med ${INVITERET.email}.`, { exact: false }).waitFor({ state: 'visible', timeout: 10000 })
    assert.equal(await b.page.locator('#athlete-auth-email').inputValue(), INVITERET.email)
    await b.page.locator('form').getByRole('button', { name: 'Log ind' }).waitFor({ state: 'visible', timeout: 5000 })
    await billede(b.page, '4157-5-konto-findes.png')
    await b.page.locator('#athlete-auth-password').fill(INVITERET.password)
    await b.page.locator('form').getByRole('button', { name: 'Log ind' }).click()
    await b.page.getByRole('button', { name: /Videre|Se mit program|Se dit program/i }).first().waitFor({ state: 'visible', timeout: 20000 })
    await b.ctx.close()

    // (4) Udløbet eller brugt bekræftelseslink fra mail: dansk besked på Log ind, og fejlen fjernes fra adressen.
    const u = await side('udloebet')
    await u.page.goto(base + '/' + UDLOEBET_HASH)
    await u.page.getByText(LINK_UDLOEBET).waitFor({ state: 'visible', timeout: 15000 })
    assert.ok(!/error_code/.test(u.page.url()), 'fejlen står stadig i adressen')
    await billede(u.page, '4157-6-link-udloebet.png')

    // (5) Glemt kode: kvittering med mailen, vej tilbage og mulighed for at sende igen.
    await u.page.getByText('Glemt adgangskode?').click()
    await u.page.locator('#athlete-auth-email').fill(INVITERET.email)
    await u.page.getByRole('button', { name: 'Send nulstillingslink' }).click()
    await u.page.getByText('Tjek din mail').waitFor({ state: 'visible', timeout: 10000 })
    await u.page.getByText(/Hvis .* har en konto, er der sendt en mail/).waitFor({ state: 'visible', timeout: 5000 })
    assert.equal(await u.page.getByRole('button', { name: 'Send nulstillingslink' }).count(), 0, 'formularen står stadig under kvitteringen')
    assert.ok(mock.authCalls.some(k => k.path === 'recover' && k.email === INVITERET.email), 'nulstillingen blev ikke bestilt')
    await ingenVandretRulning(u.page)
    await billede(u.page, '4157-7-glemt-kode-kvittering.png')
    await u.page.getByRole('button', { name: 'Send linket igen' }).click()
    await u.page.getByRole('button', { name: 'Send nulstillingslink' }).waitFor({ state: 'visible', timeout: 5000 })
    assert.equal(await u.page.locator('#athlete-auth-email').inputValue(), INVITERET.email)
    await u.page.getByRole('button', { name: 'Log ind' }).click()
    await u.page.getByText('Glemt adgangskode?').waitFor({ state: 'visible', timeout: 5000 })
    await u.ctx.close()

    // (6) Udløbet nulstillingslink: besked og vej tilbage, ikke "Bekræfter linket..." for evigt.
    const r = await side('recovery-udloebet')
    await r.page.goto(base + '/#type=recovery&' + UDLOEBET_HASH.slice(1))
    await r.page.getByText(LINK_UDLOEBET).waitFor({ state: 'visible', timeout: 15000 })
    await billede(r.page, '4157-8-nulstilling-udloebet.png')
    await r.page.getByRole('button', { name: 'Tilbage til log ind' }).click()
    await r.page.locator('#athlete-auth-email').waitFor({ state: 'visible', timeout: 15000 })
    await r.ctx.close()

    // (7) Coachen åbner atletens invitationslink og logger ind som sig selv: coachvisningen.
    const k = await side('coach-paa-link')
    await k.page.goto(invitation)
    await k.page.getByRole('button', { name: 'Log ind', exact: true }).click()
    await k.page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await k.page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await k.page.locator('form').getByRole('button', { name: 'Log ind' }).click()
    await k.page.getByRole('button', { name: /Ny atlet/i }).first().waitFor({ state: 'visible', timeout: 20000 })
    assert.doesNotMatch(await tekst(k.page), /Næsten klar|Kunne ikke indlæse/)
    assert.ok(!new URL(k.page.url()).searchParams.has('opret'), 'invitationen står stadig i adressen efter login')
    await billede(k.page, '4157-9-coach-paa-link.png')
    await k.ctx.close()

    assert.deepEqual(fejl, [], 'browserfejl undervejs')
    console.log('adgang-ny-atlet-4157: OK (invitation, Næsten klar, første skærm, brugt link, udløbet link, glemt kode, coach på linket)')
  } finally {
    await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop().catch(() => {})
  }
}
main().catch(err => { console.error(err); process.exit(1) })
