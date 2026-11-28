// ORDRE 2514 · atleten ser det, coachen gjorde: +2,5 kg (2506) og Slet øvelse med Fortryd (2509) i dagens pas.
// Koersel: E2E_VITE_PORT=5514 E2E_MOCK_PORT=8914 VITE_SUPABASE_URL=http://127.0.0.1:8914 node e2e/atlet-efter-coach-haev-slet-2514.spec.mjs
import assert from 'node:assert/strict'
import { COACH_USER, ATHLETE_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'
const idag = () => { const d = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date()) + 'T00:00:00Z'); return (d.getUTCDay() + 6) % 7 }
const frisk = () => { const s = seed(); s.tables.sessions.forEach((x, i) => { x.weekday = (idag() + i) % 7 }); return s }
const s0 = frisk(); const mock = createMockSupabase({ users: s0.users, tables: structuredClone(s0.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const nulstil = () => { const s = frisk(); for (const [t, rows] of Object.entries(s.tables)) mock.table(t).splice(0, mock.table(t).length, ...structuredClone(rows)) }
const tema = (p, v) => p.evaluate(t => (t === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), v)
async function log(browser, bruger, bredde, hoejde, navn, vent) {
  const ctx = await browser.newContext({ viewport: { width: bredde, height: hoejde } }); const page = await ctx.newPage()
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(bruger.email); await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator(vent).first().waitFor({ timeout: 20000 })
  await tema(page, navn); return { ctx, page }
}
// Atletens dagens pas: åbn Hjem, start passet og returnér den synlige tekst.
async function atletPas(bredde, hoejde, navn) {
  const { ctx, page } = await log(browser, ATHLETE_USER, bredde, hoejde, navn, 'text=Dagens pas')
  const start = page.getByRole('button', { name: /Start dagens pas/ }); if (await start.count()) await start.first().click({ timeout: 15000 })
  const se = page.getByText('Se øvelser og coachnoter'); if (await se.count()) await se.first().click({ timeout: 15000 })
  await page.waitForTimeout(1500)
  const tekst = await page.evaluate(() => document.body.innerText)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'atlet: ingen vandret overløb')
  if (process.env.DUMP) console.log(tekst)
  await ctx.close(); return tekst
}
async function coachAabn(bredde, hoejde, navn) {
  const { ctx, page } = await log(browser, COACH_USER, bredde, hoejde, navn, '[data-coach-idag]')
  await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click({ timeout: 15000 })
  const dag = page.getByRole('button', { name: 'Dag 1 Squat', exact: true }).last(); await dag.waitFor({ timeout: 15000 })
  if ((await dag.getAttribute('aria-expanded')) !== 'true') await dag.click({ timeout: 15000 })
  return { ctx, page }
}
const rapport = []
try {
  for (const [bredde, hoejde, tema_] of [[390, 844, 'lys'], [390, 844, 'moerk']]) {
    const k = `${bredde} ${tema_}`
    // (a) +2,5 kg
    nulstil()
    let c = await coachAabn(bredde, hoejde, tema_)
    await c.page.getByRole('button', { name: 'Hæv anbefalet vægt for Squat med 2,5 kg' }).last().click({ timeout: 15000 })
    await c.page.waitForFunction(() => document.body.innerText.includes('102,5'), null, { timeout: 8000 })
    await c.page.waitForTimeout(600); await c.ctx.close()
    assert.equal(mock.table('exercises').find(e => e.name === 'Squat').recommended_weight, 102.5, `${k}: gemt 102,5`)
    let t = await atletPas(bredde, hoejde, tema_)
    assert.match(t, /102,5\s*kg/, `${k} (a): atleten ser 102,5 kg`); assert.ok(!/(^|[^\d,])100\s*kg/.test(t), `${k} (a): ingen gammel 100 kg`)
    // (b) slet og Fortryd
    nulstil()
    c = await coachAabn(bredde, hoejde, tema_)
    await c.page.getByRole('button', { name: 'Slet Pausesquat' }).click({ timeout: 15000 })
    await c.page.getByRole('button', { name: 'Fortryd sletning af Pausesquat' }).click({ timeout: 5000 })
    await c.page.getByRole('button', { name: 'Slet Pausesquat' }).waitFor({ timeout: 5000 }); await c.page.waitForTimeout(9000); await c.ctx.close()
    t = await atletPas(bredde, hoejde, tema_)
    assert.match(t, /Pausesquat/, `${k} (b): atleten ser Pausesquat efter Fortryd`); assert.match(t, /0 af 13 sæt/, `${k} (b): 13 sæt`)
    // (c) slet uden Fortryd
    nulstil()
    c = await coachAabn(bredde, hoejde, tema_)
    await c.page.getByRole('button', { name: 'Slet Pausesquat' }).click({ timeout: 15000 })
    await c.page.getByText('Øvelse slettet: Pausesquat.').waitFor({ state: 'detached', timeout: 15000 }); await c.ctx.close()
    assert.equal(mock.table('exercises').filter(e => e.name === 'Pausesquat').length, 0)
    t = await atletPas(bredde, hoejde, tema_)
    assert.ok(!/Pausesquat/.test(t), `${k} (c): atleten ser ikke Pausesquat efter sletning`); assert.match(t, /Squat/, `${k} (c): øvrige øvelser står`); assert.match(t, /0 af 10 sæt/, `${k} (c): 10 sæt`)
    // (d) slet og luk siden inden 8 s
    nulstil()
    c = await coachAabn(bredde, hoejde, tema_)
    await c.page.getByRole('button', { name: 'Slet Pausesquat' }).click({ timeout: 15000 })
    await c.page.getByText('Øvelse slettet: Pausesquat.').waitFor({ timeout: 5000 })
    const advarsel = []; const dlg = c.page.waitForEvent('dialog', { timeout: 4000 }).then(d => { advarsel.push(d.type()); return d.accept() }, () => {})
    await c.page.close({ runBeforeUnload: true }); await dlg; await c.ctx.close()
    await new Promise(r => setTimeout(r, 10000))
    const staar = mock.table('exercises').filter(e => e.name === 'Pausesquat').length
    t = await atletPas(bredde, hoejde, tema_)
    rapport.push(`${k} (d): lukket efter ca. 1 s; Pausesquat ${staar ? 'bliver liggende' : 'slettet'}; advarsel ved lukning: ${advarsel.length ? 'ja' : 'nej'}; atleten ser den: ${/Pausesquat/.test(t) ? 'ja' : 'nej'}`)
    console.log(rapport.at(-1))
    // (d2) coachen bliver på siden efter advarslen: sletningen fuldføres, atleten ser den ikke
    nulstil()
    c = await coachAabn(bredde, hoejde, tema_)
    await c.page.getByRole('button', { name: 'Slet Pausesquat' }).click({ timeout: 15000 })
    const dlg2 = c.page.waitForEvent('dialog', { timeout: 4000 }).then(d => d.dismiss(), () => {})
    await c.page.close({ runBeforeUnload: true }).catch(() => {}); await dlg2
    await new Promise(r => setTimeout(r, 10000)); await c.ctx.close()
    assert.equal(mock.table('exercises').filter(e => e.name === 'Pausesquat').length, 0, `${k} (d2): bliver på siden, så slettes øvelsen`)
    console.log(`${k}: (a) (b) (c) (d2) OK`)
  }
  assert.ok(rapport.every(r => /advarsel ved lukning: ja/.test(r)), '(d) lukning uden advarsel: ' + rapport.join(' | '))
  console.log('atlet-efter-coach-haev-slet-2514: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
