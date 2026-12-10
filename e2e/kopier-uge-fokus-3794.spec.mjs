// ORDRE 3794 · "Kopiér seneste uge": succes fokuserer den nye uge, en afvist uge giver dansk linje uden hængende fokus eller knap, en delvis uge giver fokus og mangler-linje.
// Koersel: E2E_VITE_PORT=5307 E2E_MOCK_PORT=8907 VITE_SUPABASE_URL=http://127.0.0.1:8907 node e2e/kopier-uge-fokus-3794.spec.mjs
import assert from 'node:assert/strict'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const NU = new Date('2026-12-02T09:00:00+01:00')
const BILLEDE = process.env.E2E_BILLEDE
const MOCK = `http://127.0.0.1:${MOCK_PORT}`
const tabel = async navn => (await fetch(`${MOCK}/__e2e/table?name=${navn}`)).json()
const fejl = (pathPrefix) => fetch(`${MOCK}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pathPrefix, method: 'POST', mode: '500', times: 1 }) })
const KNAP = { name: 'Kopiér seneste uge' }

async function aaben(page) {
  await page.clock.setFixedTime(NU)
  await page.goto(APP_URL, { timeout: 180000 }); await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 90000 })
  await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click()
  await page.getByRole('button', KNAP).waitFor()
}
const nyeUger = async foer => (await tabel('weeks')).filter(w => !foer.has(w.id))
const aabneUger = async page => (await page.locator('[aria-expanded="true"]').filter({ hasText: /^Uge \d+$/i }).allInnerTexts()).map(t => t.toUpperCase())

async function koer(tema) {
  const mock = createMockSupabase(buildSeed({ now: NU })); await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage(); page.setDefaultTimeout(45000)
    await aaben(page)
    let foer = new Set((await tabel('weeks')).map(w => w.id))
    const knap = page.getByRole('button', KNAP)

    // 1) succes: fokus på den nye uge og dens første pas
    foer = new Set((await tabel('weeks')).map(w => w.id))
    await knap.click()
    await page.locator('[data-hav-vaegt]').first().waitFor({ timeout: 10000 })
    const ny = await nyeUger(foer)
    assert.equal(ny.length, 1, 'succes opretter præcis én uge')
    assert.deepEqual(await aabneUger(page), [`UGE ${ny[0].week_number}`], 'succes fokuserer den nye uge')
    if (BILLEDE && tema === 'moerk') await page.screenshot({ path: BILLEDE.replace('.png', '-succes.png') })

    foer = new Set((await tabel('weeks')).map(w => w.id))
    await page.waitForTimeout(3200)
    const baseline = await aabneUger(page)

    // 2) afvist uge: dansk linje, ingen ny uge, knappen hænger ikke, intet fokus
    await fejl('/rest/v1/weeks')
    await knap.click()
    await page.getByText(/Ugen blev ikke gemt|Kunne ikke gemme ugen/).waitFor({ timeout: 8000 })
    assert.equal((await nyeUger(foer)).length, 0, 'afvist uge må ikke oprettes')
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('Kopiér seneste uge')); return b && !b.disabled && b.getAttribute('aria-busy') !== 'true' })
    assert.deepEqual(await aabneUger(page), baseline, 'afvist kopi må ikke ændre hvilken uge der er åben')
    if (BILLEDE && tema === 'lys') await page.screenshot({ path: BILLEDE.replace('.png', '-fejl.png') })

    // 3) delvis uge: en afvist øvelse giver fokus på den nye uge og en mangler-linje
    await page.waitForTimeout(3200)
    await fejl('/rest/v1/exercises')
    await knap.click()
    await page.getByText(/pas eller øvelser mangler/).waitFor({ timeout: 8000 })
    const delvis = await nyeUger(foer)
    assert.equal(delvis.length, 1, 'delvis kopi opretter ugen')
    await page.getByText(`Uge ${delvis[0].week_number}`, { exact: true }).first().waitFor()
    assert.deepEqual(await aabneUger(page), [`UGE ${delvis[0].week_number}`], 'delvis uge får fokus')
    if (BILLEDE && tema === 'lys') await page.screenshot({ path: BILLEDE.replace('.png', '-delvis.png') })

  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
try {
  for (const tema of ['lys', 'moerk']) await koer(tema)
  console.log('kopier-uge-fokus-3794: OK, fejl, delvis og succes ved 390 px lys og mørk')
} catch (e) { console.error(e); process.exitCode = 1 }
