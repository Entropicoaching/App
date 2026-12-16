// ORDRE 4266: en ny familie ende til ende i 390 px med to opdigtede brugere (Forælder A og Forælder B, ingen husstand).
// Coachen sender hver sin første kostuge, så begge har Kost. A opretter familien og inviterer med kode, B bruger koden.
// Begge ser hinandens dag (kcal og protein i dag). A vælger fælles aftensmad; både A og B ser hver sin portion i gram
// efter eget kcal-mål (A 2400, B 1900); 4268: B ser valget, mens Fælles står åben, og gram pr. person står helt i 390 px. A krydser en vare af på den fælles indkøbsliste; B ser den krydset af.
// Kun syntetiske navne og tal.
// Kør: E2E_VITE_PORT=5426 E2E_MOCK_PORT=8426 VITE_SUPABASE_URL=http://127.0.0.1:8426 node e2e/familie-4266.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT } from './harness.mjs'
import { familieSeed, B_USER, B_ID, taeller, nySide, logInd, tilFaelles, tekst, vandret } from './familie-start-4191.foer.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4266'
mkdirSync(OUT, { recursive: true })
const krav = (ok, t) => { if (!ok) throw new Error(t) }

// Coachen udfylder kostønskerne for én klient og laver og sender første uge (samme vej som 4191).
async function coachSenderUge(c, t, navn, svar) {
  await t.tryk(`Coach: Åbn programmet for ${navn}`, () => c.getByRole('button', { name: `Åbn programmet for ${navn}` }).click())
  await t.tryk('Coach: Kost & mål', () => c.getByRole('button', { name: /Kost & mål/ }).first().click())
  const sektion = c.locator('[data-foerste-uge]').first()
  await sektion.waitFor({ timeout: 30000 })
  await c.waitForTimeout(600)
  if (!(await sektion.locator('[data-praef-skema]').evaluate(d => d.open))) await t.tryk('Coach: Udfyld kostønskerne', () => sektion.locator('[data-praef-skema] summary').click())
  await sektion.getByLabel('Kan lide', { exact: true }).fill(svar.kanLide)
  await sektion.getByLabel('Kan ikke lide', { exact: true }).fill(svar.kanIkkeLide)
  await sektion.getByLabel('Ingen allergier eller intolerancer').check()
  await sektion.getByLabel('Budget pr. uge i kr').fill('1800')
  await sektion.getByLabel('Tid pr. dag i minutter').fill('45')
  await sektion.getByLabel(`${svar.maaltider} måltider om dagen`).check()
  await t.tryk('Coach: Gem kostønsker', () => sektion.getByRole('button', { name: 'Gem kostønsker' }).click())
  await sektion.locator('[data-kost-praeferencer="svaret"]').waitFor({ state: 'attached', timeout: 15000 })
  await t.tryk('Coach: Lav første uge', () => sektion.locator('[data-lav-foerste-uge]').click())
  const uge = c.locator('[data-claude-week="udkast"]').first()
  await uge.waitFor({ timeout: 60000 })
  await t.tryk('Coach: Send uge til atleten', () => uge.getByRole('button', { name: 'Send uge til atleten' }).click())
  await c.locator('[data-claude-week="sendt"]').first().waitFor({ timeout: 30000 })
  await t.tryk('Coach: Tilbage til atleter', () => c.getByRole('button', { name: /Tilbage til atleter/i }).first().click())
  await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await c.waitForTimeout(500)
}

// Gram-tabellen som { navne: ['Vare', person..., 'I alt'], raekker: [[vare, g1, g2, ..., i alt]] }.
// 4268: tabellen har en gruppe pr. vare med én række pr. person (navn, gram) og I alt sidst.
const gramTabel = loc => loc.getByRole('table', { name: 'Gram pr. person' }).evaluate(tab => {
  const grupper = [...tab.querySelectorAll('tbody')].map(g => ({ vare: g.getAttribute('aria-label'),
    raekker: [...g.querySelectorAll('tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim())).filter(r => r.length === 2) }))
  const navne = grupper[0].raekker.map(r => r[0]).filter(n => n !== 'I alt')
  return { navne: ['Vare', ...navne, 'I alt'],
    raekker: grupper.map(g => [g.vare, ...navne.map(n => g.raekker.find(r => r[0] === n)?.[1] ?? ''), g.raekker.find(r => r[0] === 'I alt')?.[1] ?? '']) }
})
// 4268: tabellen står helt i 390 px: ingen kasse ruller til siden, og højre kant er inden for skærmen.
const gramPasser = loc => loc.getByRole('table', { name: 'Gram pr. person' }).evaluate(tab => {
  const ret = tab.getBoundingClientRect().right, bredde = document.documentElement.clientWidth
  const rullende = []
  for (let n = tab; n && n !== document.body; n = n.parentElement) if (n.scrollWidth > n.clientWidth + 1) rullende.push(`${n.tagName} ${n.scrollWidth}>${n.clientWidth}`)
  return { ok: ret <= bredde + 1 && rullende.length === 0, tekst: `højre kant ${Math.round(ret)} af ${bredde}; ruller: ${rullende.join(', ') || 'ingen'}` }
})
const gram = s => Number(String(s).replace(/[^\d]/g, '')) || 0

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables, today } = familieSeed()
  // Begge har spist lidt i dag, så hver kan se den andens dag med tal.
  tables.meal_logs.push(
    { id: '42660000-0000-4000-8000-0000000000a1', athlete_id: ATHLETE_ID, date: today, meal: 'Havregrød', kcal: 640, protein: 31, carb: 90, fat: 14, created_at: `${today}T07:30:00Z` },
    { id: '42660000-0000-4000-8000-0000000000b1', athlete_id: B_ID, date: today, meal: 'Skyr med bær', kcal: 410, protein: 27, carb: 50, fat: 6, created_at: `${today}T07:45:00Z` })
  const mock = createMockSupabase({ users, tables })
  await mock.listen(MOCK_PORT)
  const ctxC = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const fejl = [], log = []
  const t = taeller(log)
  const ud = {}
  try {
    // 1. Coachen sender første uge til begge, så begge har Kost-fanen og en uge til indkøbslisten.
    const c = await nySide(ctxC, fejl)
    await logInd(c, COACH_USER, t, 'Coach')
    await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await c.waitForTimeout(800)
    await coachSenderUge(c, t, 'Forælder A', { kanLide: 'kylling, pasta', kanIkkeLide: 'svampe', maaltider: 5 })
    await coachSenderUge(c, t, 'Forælder B', { kanLide: 'okse, ris', kanIkkeLide: '', maaltider: 4 })
    await ctxC.close()

    // 2. A opretter familien og inviterer med kode.
    const a = await nySide(ctxA, fejl)
    await logInd(a, ATHLETE_USER, t, 'A')
    const fA = await tilFaelles(a, t, 'A')
    await t.tryk('A: Invitér', () => fA.getByRole('button', { name: 'Invitér' }).click())
    const kodeLinje = fA.getByLabel('Ny kode')
    await kodeLinje.waitFor({ timeout: 15000 })
    const kode = (await kodeLinje.locator('strong').innerText()).trim()
    krav(/^\S{6,}$/.test(kode), 'A fik ingen kode: ' + kode)
    await a.screenshot({ path: join(OUT, 'a-390-kode.png') })

    // 3. B tilslutter med koden.
    const b = await nySide(ctxB, fejl)
    await logInd(b, B_USER, t, 'B')
    const fB = await tilFaelles(b, t, 'B')
    await t.tryk('B: skriver koden', () => fB.getByLabel('Kode', { exact: true }).fill(kode))
    await t.tryk('B: Brug kode', () => fB.getByRole('button', { name: 'Brug kode' }).click())
    await fB.getByRole('list', { name: 'Medlemmer' }).waitFor({ timeout: 15000 })
    await b.waitForTimeout(800)

    // 4. Begge ser hinandens dag.
    await t.tryk('A: Opdatér', () => fA.locator('[data-opdater-medlemmer]').click())
    await a.waitForTimeout(1000)
    ud.medlemmerA = await tekst(fA.getByRole('list', { name: 'Medlemmer' }))
    ud.medlemmerB = await tekst(fB.getByRole('list', { name: 'Medlemmer' }))
    krav(/Forælder B · i dag 410 kcal, 27 g protein/.test(ud.medlemmerA), 'A ser ikke B\'s dag: ' + ud.medlemmerA)
    krav(/Forælder A · i dag 640 kcal, 31 g protein/.test(ud.medlemmerB), 'B ser ikke A\'s dag: ' + ud.medlemmerB)
    await fA.getByRole('list', { name: 'Medlemmer' }).screenshot({ path: join(OUT, 'a-390-ser-b.png') })
    await fB.getByRole('list', { name: 'Medlemmer' }).screenshot({ path: join(OUT, 'b-390-ser-a.png') })

    // 5. A vælger fælles aftensmad; hver får sin egen portion.
    const retter = a.getByRole('list', { name: 'Retter' })
    await retter.waitFor({ timeout: 15000 })
    await t.tryk('A: Vælg første ret', () => retter.getByRole('button', { name: /^Vælg / }).first().click())
    const valgtA = a.getByLabel('Valgt ret')
    await valgtA.waitFor({ timeout: 15000 })
    await a.waitForTimeout(600)
    // 4268: to nye trin, begge tjekkes, før der stoppes. Gram pr. person står helt hos A, og B ser A's valg
    // med Fælles stadig åben (løbende læsning, højst 20 s), uden at lukke og åbne.
    const roed = []
    const passerA = await gramPasser(valgtA)
    ud.passerA = passerA.tekst
    if (!passerA.ok) roed.push('Gram pr. person står ikke helt hos A i 390 px: ' + passerA.tekst)
    const valgtB = b.getByLabel('Valgt ret')
    const t0 = Date.now()
    const sesB = await valgtB.waitFor({ timeout: 30000 }).then(() => true, () => false)
    ud.bSerValget = sesB ? `efter ${Math.round((Date.now() - t0) / 1000)} s uden at lukke Fælles` : 'ikke inden for 30 s'
    t.note(`B ser A's aftensmad ${ud.bSerValget}.`)
    if (!sesB) roed.push('B ser ikke A\'s aftensmad uden at lukke og åbne Fælles')
    if (sesB) {
      await b.waitForTimeout(600)
      await valgtB.scrollIntoViewIfNeeded()
      const passerB = await gramPasser(valgtB)
      ud.passerB = passerB.tekst
      if (!passerB.ok) roed.push('Gram pr. person står ikke helt hos B i 390 px: ' + passerB.tekst)
    }
    if (roed.length) { await valgtA.screenshot({ path: join(OUT, 'a-390-aftensmad.png') }); throw new Error(roed.join('; ')) }
    ud.retA = (await valgtA.locator('h5').innerText()).trim()
    const tabA = await gramTabel(valgtA)
    ud.tabA = JSON.stringify(tabA)
    const iA = tabA.navne.findIndex(n => /Forælder A/.test(n)), iB = tabA.navne.findIndex(n => /Forælder B/.test(n))
    krav(iA > 0 && iB > 0, 'gramtabellen mangler A eller B: ' + tabA.navne.join(', '))
    const varer = tabA.raekker.filter(r => r[0] !== 'Kcal og protein')
    krav(varer.length > 0, 'gramtabellen har ingen varer')
    krav(varer.some(r => gram(r[iA]) !== gram(r[iB])), 'A og B får samme gram for alle varer: ' + ud.tabA)
    krav(varer.every(r => gram(r[iA]) >= gram(r[iB])), 'B (1900 kcal) får mere end A (2400 kcal) af en vare: ' + ud.tabA)
    const kcalRaekke = tabA.raekker.find(r => r[0] === 'Kcal og protein')
    krav(kcalRaekke && gram(kcalRaekke[iA].split(' kcal')[0]) > gram(kcalRaekke[iB].split(' kcal')[0]), 'A\'s portion har ikke flere kcal end B\'s: ' + kcalRaekke)
    await valgtA.screenshot({ path: join(OUT, 'a-390-aftensmad.png') })

    // B ser samme ret og samme portioner (Fælles har stået åben hele tiden).
    ud.retB = (await valgtB.locator('h5').innerText()).trim()
    krav(ud.retB === ud.retA, `B ser en anden ret: ${ud.retB} mod ${ud.retA}`)
    const tabB = await gramTabel(valgtB)
    // Hver ser sig selv først i tabellen; portionerne sammenlignes pr. navn.
    const pr = (tab, navn) => { const i = tab.navne.findIndex(n => n.startsWith(navn)); return tab.raekker.map(r => r[0] + '=' + r[i]).join(';') }
    krav(/^Forælder B/.test(tabB.navne[1]), 'B står ikke først hos B: ' + tabB.navne.join(', '))
    krav(pr(tabB, 'Forælder A') === pr(tabA, 'Forælder A') && pr(tabB, 'Forælder B') === pr(tabA, 'Forælder B'), 'B ser andre portioner end A: ' + JSON.stringify(tabB))
    await valgtB.screenshot({ path: join(OUT, 'b-390-aftensmad.png') })

    // 6. Én fælles indkøbsliste: A krydser af, B ser krydset.
    await t.tryk('A: Lav fælles indkøbsliste', () => fA.getByRole('button', { name: 'Lav fælles indkøbsliste' }).click())
    const listeA = a.getByRole('region', { name: 'Fælles indkøbsliste' })
    await listeA.waitFor({ timeout: 60000 })
    await a.waitForTimeout(800)
    ud.listeA = (await tekst(listeA)).slice(0, 600)
    krav(/Forælder A: /.test(ud.listeA) && /Forælder B: /.test(ud.listeA), 'listen mangler en af de voksne: ' + ud.listeA)
    const boks = listeA.getByLabel(/^Købt: /).first()
    const vare = (await boks.getAttribute('aria-label')) ?? ''
    ud.vare = vare
    krav(vare, 'listen har ingen vare at krydse af')
    await t.tryk(`A: krydser ${vare}`, () => boks.check())
    await a.waitForTimeout(800)
    krav(await boks.isChecked(), 'krydset holder ikke hos A')
    await listeA.screenshot({ path: join(OUT, 'a-390-liste-krydset.png') })

    await t.tryk('B: Lav fælles indkøbsliste', () => fB.getByRole('button', { name: 'Lav fælles indkøbsliste' }).click())
    const listeB = b.getByRole('region', { name: 'Fælles indkøbsliste' })
    await listeB.waitFor({ timeout: 60000 })
    await b.waitForTimeout(800)
    // B åbnede Fælles før A krydsede; listen skal alligevel vise krydset straks, uden Opdatér (4266).
    const boksB = listeB.getByLabel(vare, { exact: true })
    krav(await boksB.isChecked(), `${vare} er ikke krydset af hos B, når B laver listen`)
    await boksB.scrollIntoViewIfNeeded()
    await b.screenshot({ path: join(OUT, 'b-390-liste-krydset.png') })
    await b.screenshot({ path: join(OUT, 'b-390-hele.png'), fullPage: true })

    ud.breddeA = await vandret(a)
    ud.breddeB = await vandret(b)
    krav(ud.breddeA <= 391 && ud.breddeB <= 391, `vandret rulning i 390 px: A ${ud.breddeA}, B ${ud.breddeB}`)
    krav(!fejl.length, 'Sidefejl: ' + fejl.join('; '))
    log.push(`Tryk i alt: ${t.antal}`)
    for (const [k, v] of Object.entries(ud)) log.push(`   ${k}: ${String(v).slice(0, 700)}`)
    log.push('PASS familie-4266')
  } catch (err) {
    log.push(`FEJL: ${err.message}`)
    for (const [navn, ctx] of [['a', ctxA], ['b', ctxB]]) for (const page of ctx.pages()) await page.screenshot({ path: join(OUT, `fejl-${navn}.png`), fullPage: true }).catch(() => {})
    for (const [k, v] of Object.entries(ud)) log.push(`   ${k}: ${String(v).slice(0, 700)}`)
    log.push(`Sidefejl: ${JSON.stringify(fejl)}`)
    throw err
  } finally {
    writeFileSync(join(OUT, 'tryk.txt'), log.join('\n') + '\n')
    process.stdout.write(log.join('\n') + '\n')
    await ctxA.close(); await ctxB.close(); await ctxC.close().catch(() => {}); await browser.close(); await mock.close().catch(() => {}); await vite.stop()
  }
}

main().catch(err => { console.error(err); process.exit(1) })
