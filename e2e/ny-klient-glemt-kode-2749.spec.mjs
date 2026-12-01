// ORDRE 2749: ny klient glemmer koden eller faar ikke bekraeftelsesmailen (mock, 390x844).
// (a) glemt kode: neutral besked, (b) recovery-link: ny kode og Hjem, (c) for kort kode: dansk besked og intet kald,
// (d) "email not confirmed": "send igen" kalder resend. Egen koersel: `npm run e2e:ny-klient-glemt-kode-2749`.
import assert from 'node:assert/strict'
import { ATHLETE_USER, buildSeed } from './fixtures.mjs'

async function main() {
  const { createMockSupabase } = await import('./mock-supabase.mjs')
  const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
  const seed = buildSeed()
  const ubekraeftet = { id: 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb', email: 'ubekraeftet@e2e.test', password: 'e2e-pass-ubek-1', role: 'athlete', unconfirmed: true }
  seed.users.push(ubekraeftet)
  const vite = await startVite()
  const browser = await launchBrowser()
  const mock = createMockSupabase(seed)
  await mock.listen(MOCK_PORT)
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()
    page.on('pageerror', err => console.error('[browser pageerror]', err))
    const tekst = async () => page.evaluate(() => document.body.innerText)

    // (a) Glemt adgangskode: neutral besked, recover kaldt en gang.
    await page.goto(APP_URL)
    await page.getByText('Glemt adgangskode?').click()
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.getByRole('button', { name: 'Send nulstillingslink' }).click()
    await page.getByText(/Hvis .* har en konto, er der sendt en mail/).waitFor({ state: 'visible', timeout: 10000 })
    assert.equal(mock.authCalls.filter(c => c.path === 'recover').length, 1)

    // (b) Recovery-link: ny kode og land paa Hjem. Syntetisk token, ingen rigtig mail.
    const token = mock.issueToken(ATHLETE_USER.email)
    const rctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const rp = await rctx.newPage()
    rp.on('pageerror', err => console.error('[browser pageerror]', err))
    await rp.goto(`${APP_URL.replace(/\/+$/, '')}/#type=recovery&access_token=${token}&refresh_token=e2e-refresh-recovery&expires_in=3600&token_type=bearer`)
    const felt = rp.locator('input[type=password]')
    await felt.waitFor({ state: 'visible', timeout: 15000 })
    // (c) For kort kode: dansk besked, intet kald.
    await felt.fill('abc')
    await rp.getByRole('button', { name: 'Gem adgangskode' }).click()
    await rp.getByText('Adgangskoden skal være mindst 6 tegn.').waitFor({ state: 'visible', timeout: 5000 })
    assert.equal(mock.authCalls.filter(c => c.path === 'update-user').length, 0)
    await felt.fill('e2e-ny-kode-2749')
    await rp.getByRole('button', { name: 'Gem adgangskode' }).click()
    await rp.getByRole('button', { name: 'Se mit program' }).first().waitFor({ state: 'visible', timeout: 20000 })
    assert.equal(mock.authCalls.filter(c => c.path === 'update-user').length, 1)
    assert.doesNotMatch(await rp.evaluate(() => document.body.innerText), /Ny adgangskode/)
    assert.ok(!/#.*type=recovery/.test(rp.url()), 'recovery-fragmentet blev ikke ryddet')
    await rp.screenshot({ path: process.env.SKAERM_2749 || 'e2e/.2749-hjem.png' }).catch(() => {})

    // Den nye kode virker ved login.
    const lctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const lp = await lctx.newPage()
    await lp.goto(APP_URL)
    await lp.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await lp.locator('#athlete-auth-password').fill('e2e-ny-kode-2749')
    await lp.getByRole('button', { name: 'Log ind' }).click()
    await lp.getByRole('button', { name: 'Se mit program' }).first().waitFor({ state: 'visible', timeout: 20000 })

    // (d) Email not confirmed: dansk besked og "send igen" kalder resend.
    const uctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const up = await uctx.newPage()
    await up.goto(APP_URL)
    await up.locator('#athlete-auth-email').fill(ubekraeftet.email)
    await up.locator('#athlete-auth-password').fill(ubekraeftet.password)
    await up.getByRole('button', { name: 'Log ind' }).click()
    await up.getByText('Bekræft din email via linket, før du logger ind.').waitFor({ state: 'visible', timeout: 10000 })
    assert.doesNotMatch(await up.evaluate(() => document.body.innerText), /not confirmed/i)
    await up.getByText('Send bekræftelseslink igen').click()
    await up.getByText(`Der er sendt et nyt bekræftelseslink til ${ubekraeftet.email}.`).waitFor({ state: 'visible', timeout: 10000 })
    const resend = mock.authCalls.filter(c => c.path === 'resend')
    assert.equal(resend.length, 1)
    assert.equal(resend[0].email, ubekraeftet.email)
    assert.equal(resend[0].type, 'signup')

    console.log('ny-klient-glemt-kode-2749: OK (glemt kode, recovery, kort kode, send igen)')
    await ctx.close(); await rctx.close(); await lctx.close(); await uctx.close()
  } finally {
    await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop().catch(() => {})
  }
}
main().catch(err => { console.error(err); process.exit(1) })
