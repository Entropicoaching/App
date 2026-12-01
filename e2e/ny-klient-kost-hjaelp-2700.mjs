// Faelles trin for ny-klient-kost-e2e (2697, 2700): coachen laver foerste kostplan med tryk, atleten opretter login og lander i Kost.
import { COACH_USER } from './fixtures.mjs'
import { APP_URL } from './harness.mjs'

export const MOBILE = { width: 390, height: 844 }
export const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

// Coachen: Aabn programmet -> Kost & maal -> Ret -> kostplan med Frida-foedevarer -> generer -> kladde -> aktiver. Returnerer antal tryk, kontekst og side.
export async function coachLavPlan({ browser, mock, navn, fejl, skaermbillede }) {
  let tryk = 0
  const klik = async l => { tryk++; await l.click({ timeout: 15000 }) }
  const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' }), c = await cctx.newPage()
  c.setDefaultTimeout(15000); c.on('pageerror', e => fejl.push(`coach: ${e.message}`))
  await c.goto(APP_URL); await c.evaluate(() => { try { localStorage.clear() } catch {} }); await c.goto(APP_URL)
  await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
  await c.getByRole('button', { name: 'Log ind' }).click(); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await klik(c.getByRole('button', { name: `Åbn programmet for ${navn}` }))
  await klik(c.getByRole('button', { name: /Kost & mål/ }).first())
  await klik(c.getByText('Ret', { exact: true }).first())
  await klik(c.getByRole('button', { name: 'Åbn kostplan med Frida-fødevarer' })); await c.waitForTimeout(2500)
  for (let m = 0; m < 3; m++) {
    const sel = c.locator(`select[name="template-food-${m}-0"]`)
    const valg = await sel.locator('option').evaluateAll(o => o.map(x => x.value).filter(Boolean))
    await sel.selectOption(valg[m])
    await c.locator(`input[name="template-grams-${m}-0"]`).fill('250')
  }
  await c.locator('input[name="maintenanceKcal"]').fill('2600')
  const fedt = c.locator('input[name="fat"]'); if (await fedt.count()) await fedt.fill('70')
  const prot = c.locator('input[name="protein"]'); if (await prot.count()) await prot.fill('160')
  await klik(c.getByRole('button', { name: /Brug måltider og generér dagsplan/ }))
  await klik(c.getByRole('button', { name: 'Gem som kladde' })); await c.getByText('Kladde gemt.').waitFor()
  await klik(c.getByRole('button', { name: 'Aktivér for atleten' })); await c.getByText('Planen er aktiveret for atleten.').waitFor({ timeout: 20000 })
  if (skaermbillede) await c.screenshot({ path: skaermbillede })
  return { tryk, cctx, c }
}

// Atleten: opret konto, gaa guiden igennem, aabn Kost. Returnerer side og kontekst.
export async function atletTilKost({ browser, mail, kode, fejl }) {
  const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' }), a = await actx.newPage()
  a.setDefaultTimeout(15000); a.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
  await a.goto(APP_URL)
  await a.getByText('Opret her').click({ timeout: 15000 })
  await a.locator('#athlete-auth-email').fill(mail); await a.locator('#athlete-auth-password').fill(kode)
  await a.getByRole('button', { name: /Opret konto/ }).click()
  await a.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 15000 })
  for (let i = 0; i < 8; i++) {
    const v = a.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
    if (!(await v.count())) break
    await v.first().click(); await a.waitForTimeout(500)
  }
  const spring = a.getByRole('button', { name: /Spring guiden over/ }); if (await spring.count()) await spring.first().click().catch(() => {})
  await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = a.getByRole('region', { name: 'Kost i dag' }); await kost.waitFor({ timeout: 20000 }); await a.waitForTimeout(2500)
  return { actx, a, kost }
}
