// ORDRE 4447 (Marc 18. dec.: kosten "kommer med retter som der ikke er handlet ind til"; atleten skal kunne vælge mellem
// 2 til 3 retter): atleten har sagt "vil ikke have" til fire varer og har 10 ønsker. Coachens Generér bruger ingen af
// varerne, hvert måltid har mindst 2 retter eller en tekst til coachen, og atletens 11. ønske afvises med en tekst.
// 390 px, mock, kun syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5447 E2E_MOCK_PORT=8447 VITE_SUPABASE_URL=http://127.0.0.1:8447 BILLED_MAPPE=<mappe> node e2e/kost-oensker-4447.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, OUT_DIR, MOCK_PORT } from './harness.mjs'
import { seed as grundSeed } from './kost-set-paa-main.spec.mjs'

const OUT = process.env.BILLED_MAPPE || OUT_DIR
mkdirSync(OUT, { recursive: true })
const MOBILE = { width: 390, height: 844 }
const VIL_IKKE = ['Kyllingebryst', 'Laks fersk', 'Skyr naturel', 'Havregryn']
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
async function login(p, user) {
  await p.goto(APP_URL); await p.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await p.goto(APP_URL)
  await p.locator('#athlete-auth-email').fill(user.email); await p.locator('#athlete-auth-password').fill(user.password)
  await p.getByRole('button', { name: 'Log ind' }).click()
}

const vite = await startVite(), browser = await launchBrowser(), errors = [], ud = {}
let fejl = null
try {
  const s = grundSeed(); Object.assign(s.tables.athletes[0], { age: 30, bodyweight: 80, goal: 'maintain' })
  for (const name of ['kost_valg_v1_alternativer', 'kost_valg_v1_valg', 'kost_oensker_v1']) s.tables[name] = s.tables[name] ?? []
  const athleteId = s.tables.athletes[0].id
  s.tables.kost_oensker_v1.push(
    ...VIL_IKKE.map((v, i) => ({ id: `vil-ikke-${i}`, athlete_id: athleteId, slags: 'vil_ikke', maaltid: null, varer: [v], tekst: null, created_at: `2026-12-18T20:0${i}:00Z` })),
    ...Array.from({ length: 10 }, (_, i) => ({ id: `oenske-${i}`, athlete_id: athleteId, slags: 'tekst', maaltid: null, varer: null, tekst: `syntetisk ønske ${i + 1}`, created_at: `2026-12-18T21:0${i}:00Z` })))
  const imorgen = plus(s.today, 1)
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), c = await cctx.newPage(); c.setDefaultTimeout(240000)
    c.on('pageerror', e => errors.push(`coach: ${e.message}`))
    await login(c, COACH_USER); await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
    await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
    const li = c.locator(`li[data-day="${imorgen}"]`)
    await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
    await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
    await c.locator('input[name="maintenanceKcal"]').waitFor()
    for (let mi = 0; mi < 3; mi++) {
      await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
      await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
      await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
    }
    await c.waitForTimeout(1500)
    await c.locator('form:has(select[name="maaltidstal"])').getByRole('button', { name: 'Generér forslag' }).click()
    const bokse = c.locator('[data-valg-retter]'), grunde = c.locator('[data-valg-grund]')
    await bokse.first().waitFor({ timeout: 60000 })
    ud.retter = await bokse.evaluateAll(el => el.map(e => Number(e.getAttribute('data-valg-retter'))))
    ud.grunde = await grunde.allTextContents()
    krav(ud.retter.every(n => n >= 2 && n <= 3), `coach: 2 til 3 retter pr. måltid, fik ${ud.retter}`)
    // Ret 1 står i boksen som "(måltidet ovenfor)", så boksenes tekst dækker alle retter.
    const retTekst = await bokse.evaluateAll(el => el.map(e => e.innerText).join('\n'))
    ud.vilIkkeIRetter = VIL_IKKE.filter(v => retTekst.includes(v))
    krav(!ud.vilIkkeIRetter.length, `coach: "vil ikke have" i retterne: ${ud.vilIkkeIRetter}`)
    await bokse.first().scrollIntoViewIfNeeded()
    await c.screenshot({ path: `${OUT}/c1-coach-generer-uden-vil-ikke-390.png` })
    ud.coachBredde = await c.evaluate(() => document.documentElement.scrollWidth)
    await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
    await c.getByRole('button', { name: 'Aktivér for atleten' }).click()
    await c.getByText('Planen er aktiveret for atleten. Atleten kan vælge mellem retterne.').waitFor({ timeout: 60000 })
    const gemt = mock.table('kost_valg_v1_alternativer')
    ud.alternativer = gemt.length
    ud.vilIkkeGemt = gemt.filter(a => (a.meal?.portions ?? []).some(p => VIL_IKKE.includes(p?.food?.name))).length
    krav(ud.vilIkkeGemt === 0, `mock: ${ud.vilIkkeGemt} gemte retter med "vil ikke have"`)
    await cctx.close()
    // Siden 4437 vises atletens linje kun for en hel uge (7 dage). Coachens sendte dag kopieres til de 6 næste dage
    // (samme måltider og retter), så atleten kan nå ønskerne.
    const plans = mock.table('kostplan_v1_plans'), versions = mock.table('kostplan_v1_versions'), approvals = mock.table('kostplan_v1_approvals')
    const version = versions.find(v => v.id === gemt[0]?.version_id)
    const plan = plans.find(p => p.id === version?.plan_id && p.athlete_id === athleteId && p.status === 'godkendt')
    krav(plan && version, 'mock: den sendte dag findes ikke som godkendt plan')
    ud.foerKopi = { plan: { valid_from: plan.valid_from, status: plan.status }, altCreated: gemt[0]?.created_at ?? null, dagtype: gemt[0]?.dagtype ?? null, approvals: approvals.filter(x => x.version_id === version.id).length }
    for (let i = 1; i <= 6; i++) {
      const pid = `44470000-0000-4000-8000-00000000000${i}`, vid = `44470000-0000-4000-8000-00000000010${i}`
      plans.push({ ...structuredClone(plan), id: pid, valid_from: plus(imorgen, i) })
      versions.push({ ...structuredClone(version), id: vid, plan_id: pid, effective_from: plus(imorgen, i), version_no: 99 })
      for (const ap of approvals.filter(x => x.version_id === version.id)) approvals.push({ ...structuredClone(ap), version_id: vid, plan_id: pid })
      for (const alt of gemt.filter(x => x.version_id === version.id)) gemt.push({ ...structuredClone(alt), version_id: vid })
    }

    {
      const m = await import('../src/entropi2/kostplan/atlet/vaelgModel4424.mjs')
      const fake = { from: t => { let rows = mock.table(t); const q = { select: () => q, gt: (k, v) => { rows = rows.filter(r => r[k] > v); return q },
        in: (k, v) => { rows = rows.filter(r => v.includes(r[k])); return q }, eq: (k, v) => { rows = rows.filter(r => r[k] === v); return q },
        limit: () => q, then: f => f({ data: rows, error: null }) }; return q } }
      const uge = await m.laesNaesteUge({ client: fake, athleteIds: [athleteId], today: s.today })
      const dage = m.ugeDage(uge.dage.filter(d => d.athleteId === athleteId), uge.alternativer)
      ud.debug = { v99: mock.table('kostplan_v1_versions').filter(v => v.version_no === 99).length, alt: mock.table('kost_valg_v1_alternativer').length, alleAlt: uge.alternativer.length, dage: dage.map(d => d.date), alle: uge.dage.map(d => d.date + ':' + d.versionNo), kan: m.kanVaelge(dage, s.today), skridt: m.vaelgSkridt(dage, uge.alternativer, uge.valg).length }
    }
    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), a = await actx.newPage(); a.setDefaultTimeout(240000)
    a.on('pageerror', e => errors.push(`atlet: ${e.message}`))
    await login(a, ATHLETE_USER)
    await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 240000 })
    const linje = a.locator('[data-kost-vaelg-linje]')
    await linje.waitFor({ timeout: 60000 }).catch(async e => { await a.screenshot({ path: `${OUT}/fejl-atlet-kost-390.png`, fullPage: true }); throw e })
    await linje.click()
    await a.locator('[data-kost-ret]').first().waitFor()
    ud.kortFoerste = await a.locator('[data-kost-ret]').count()
    await a.screenshot({ path: `${OUT}/a1-atlet-vaelger-390.png` })
    await a.locator('[data-kost-oensker-knap]').click()
    await a.getByPlaceholder('fx laks i ovn').fill('syntetisk ønske 11')
    await a.getByRole('button', { name: 'Send ønske' }).click()
    await a.getByText('Du kan højst have 10 ønsker. Fjern et ønske først.').waitFor({ timeout: 20000 })
    ud.oenskerEfter = mock.table('kost_oensker_v1').filter(o => o.slags === 'tekst').length
    krav(ud.oenskerEfter === 10, `mock: ${ud.oenskerEfter} ønsker efter det 11.`)
    await a.getByText('Du kan højst have 10 ønsker. Fjern et ønske først.').scrollIntoViewIfNeeded()
    await a.screenshot({ path: `${OUT}/a2-atlet-oenske-loft-390.png` })
    ud.atletBredde = await a.evaluate(() => document.documentElement.scrollWidth)
    krav(ud.atletBredde <= MOBILE.width + 1 && ud.coachBredde <= MOBILE.width + 1, `vandret rul: coach ${ud.coachBredde}, atlet ${ud.atletBredde}`)
    await actx.close()
  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log(JSON.stringify(ud))
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log(JSON.stringify(ud)); console.log('RESULTAT: FAIL') } finally {
  writeFileSync(`${OUT}/resultat.json`, JSON.stringify({ ...ud, fejl: fejl?.message ?? null }, null, 1))
  await browser.close(); await vite.stop()
}
if (fejl) { console.error(fejl); process.exitCode = 1 }
