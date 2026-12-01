// ORDRE 2752: invitationens link aabner Opret med mailen udfyldt, og forkert login uden konto peger paa Opret (mock, 390x844).
// (a) coachen opretter atlet og kopierer invitationen, (b) linket aabner Opret med mailen, kontoen oprettes med emailRedirectTo og atleten kommer ind,
// (c) uden parametre er alt som foer, (d) forkert login uden konto viser "Opret her"-hjaelpen, (e) skift-knappen er en knap med laesbar kontrast.
// Egen koersel: `npm run e2e:ny-klient-invitation-link-2752` (egne porte kraever VITE_SUPABASE_URL).
import assert from 'node:assert/strict'
import { COACH_USER, buildSeed } from './fixtures.mjs'

const MAIL = 'klient.link@e2e.test'

function luminans(rgb) {
  const [r, g, b] = rgb.map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const kontrast = (a, b) => { const [x, y] = [luminans(a), luminans(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
const tal = css => (css.match(/[\d.]+/g) || []).slice(0, 3).map(Number)

async function main() {
  const { createMockSupabase } = await import('./mock-supabase.mjs')
  const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
  const vite = await startVite()
  const browser = await launchBrowser()
  const mock = createMockSupabase(buildSeed())
  await mock.listen(MOCK_PORT)
  try {
    const mobil = { width: 390, height: 844 }
    // (a) Coachen opretter atleten og kopierer invitationen.
    const cctx = await browser.newContext({ viewport: mobil, permissions: ['clipboard-read', 'clipboard-write'] })
    const coach = await cctx.newPage()
    coach.on('pageerror', err => console.error('[browser pageerror]', err))
    await coach.goto(APP_URL)
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email)
    await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 15000 })
    await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
    await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
    await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
    await coach.getByRole('button', { name: 'Kopiér invitation' }).click({ timeout: 10000 })
    await coach.getByText('Invitation kopieret').waitFor({ timeout: 10000 })
    const inv = await coach.evaluate(() => navigator.clipboard.readText())
    const linje = inv.split('\n').find(l => l.startsWith('Åbn appen her: '))
    assert.ok(linje, `invitationen har intet link: ${inv}`)
    const link = new URL(linje.replace('Åbn appen her: ', '').trim())
    assert.equal(link.searchParams.get('opret'), '1')
    assert.equal(link.searchParams.get('mail'), MAIL)

    // (b) Atleten aabner linket (appens adresse lokalt i stedet for produktionens).
    const actx = await browser.newContext({ viewport: mobil })
    const atlet = await actx.newPage()
    atlet.on('pageerror', err => console.error('[browser pageerror]', err))
    await atlet.goto(`${APP_URL.replace(/\/+$/, '')}/${link.search}`)
    await atlet.getByRole('button', { name: /Opret konto/ }).waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await atlet.locator('#athlete-auth-email').inputValue(), MAIL)
    // (e) Skift-knappen er en rigtig knap med laesbar kontrast mod baggrunden.
    const skift = atlet.getByRole('button', { name: 'Log ind', exact: true })
    assert.equal(await skift.count(), 1, 'skift-knappen Log ind mangler')
    const farve = await skift.evaluate(el => ({ fg: getComputedStyle(el).color, bg: getComputedStyle(el.closest('div[style*="min-height"]') || document.body).backgroundColor, type: el.type }))
    assert.equal(farve.type, 'button')
    assert.ok(kontrast(tal(farve.fg), tal(farve.bg)) >= 4.5, `kontrast for lav: ${JSON.stringify(farve)}`)
    await atlet.screenshot({ path: process.env.SKAERM_2752 || 'e2e/.2752-opret.png' }).catch(() => {})
    await atlet.locator('#athlete-auth-password').fill('e2e-pass-link-1')
    await atlet.getByRole('button', { name: /Opret konto/ }).click()
    await atlet.getByRole('button', { name: /Videre|Se mit program|Se dit program/i }).first().waitFor({ state: 'visible', timeout: 20000 })
    const signup = mock.authCalls.filter(c => c.path === 'signup')
    assert.equal(signup.length, 1)
    assert.equal(signup[0].email, MAIL)
    assert.equal((signup[0].redirectTo || '').replace(/\/+$/, ''), APP_URL.replace(/\/+$/, ''), 'signUp mangler emailRedirectTo')

    // (c) Uden parametre starter Log ind som foer, og mailen er tom.
    const pctx = await browser.newContext({ viewport: mobil })
    const plain = await pctx.newPage()
    await plain.goto(APP_URL)
    await plain.getByRole('button', { name: 'Opret her' }).waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await plain.locator('#athlete-auth-email').inputValue(), '')

    // (d) Forkert login uden konto: hjaelpen peger paa Opret her, og knappen skifter til Opret.
    await plain.locator('#athlete-auth-email').fill('ingen.konto@e2e.test')
    await plain.locator('#athlete-auth-password').fill('e2e-forkert-1')
    await plain.locator('form').getByRole('button', { name: 'Log ind' }).click()
    await plain.getByText('Ingen konto endnu? Tryk Opret her.').waitFor({ state: 'visible', timeout: 10000 })
    await plain.getByRole('button', { name: 'Opret her' }).click()
    await plain.getByRole('button', { name: /Opret konto/ }).waitFor({ state: 'visible', timeout: 5000 })

    console.log('ny-klient-invitation-link-2752: OK (link, forudfyldt mail, emailRedirectTo, uden parametre, forkert login)')
    await cctx.close(); await actx.close(); await pctx.close()
  } finally {
    await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop().catch(() => {})
  }
}
main().catch(err => { console.error(err); process.exit(1) })
