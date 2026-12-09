// ORDRE 3503: coachen opretter uger, pas og oevelser i Program med dobbeltklik paa Tilfoej (én række hver) og kopierer pas til næste uge (samme rækkefølge og ugedag). Mock, 390x844, syntetiske data.
// Koersel: E2E_SCHEME=light|dark E2E_VITE_PORT=5503 E2E_MOCK_PORT=8903 VITE_SUPABASE_URL=http://127.0.0.1:8903 node e2e/coach-program-kopi-formular-3503.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const SCHEME = process.env.E2E_SCHEME === 'dark' ? 'dark' : 'light'
const MAIL = 'klient@e2e.test'

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []; const brud = []
  try {
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: SCHEME })
    const coach = await ctx.newPage(); coach.setDefaultTimeout(30000); coach.on('pageerror', e => fejl.push(e.message))
    await coach.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await coach.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email)
    await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 120000 })
    await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
    await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
    await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
    await coach.getByRole('button', { name: 'Kopiér invitation' }).waitFor({ timeout: 10000 })
    await coach.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 120000 })
    await coach.waitForTimeout(1200)

    // To uger: uge 1 med pas, uge 2 tom som kopimål. Dobbeltklik paa Tilfoej uge.
    for (const n of [1, 2]) {
      await coach.getByRole('button', { name: '+ Ny uge' }).first().click()
      await coach.getByRole('button', { name: 'Tilføj uge', exact: true }).dblclick()
      await coach.getByRole('button', { name: new RegExp('^UGE ' + n, 'i') }).first().waitFor({ timeout: 10000 })
      await coach.waitForTimeout(500)
    }
    const uger = mock.table('weeks')
    if (uger.length !== 2) brud.push('dobbeltklik paa Tilfoej uge gav ' + uger.length + ' uger i stedet for 2')
    const uge1 = uger.find(w => w.week_number === 1) || uger[0]
    const uge2 = uger.find(w => w.week_number === 2) || uger[1]
    await coach.getByRole('button', { name: /^UGE 1/i }).first().click()

    // Pas med dobbeltklik paa Tilfoej: Dag A onsdag (2), Dag B fredag (4), Dag C uden dag.
    const nytPas = async (titel, dag) => {
      await coach.getByRole('button', { name: '+ Tilføj træning' }).first().click()
      await coach.getByLabel('Titel').fill(titel)
      if (dag) await coach.getByRole('group', { name: /Fast ugedag/ }).getByRole('button', { name: dag, exact: true }).click()
      await coach.getByRole('button', { name: 'Tilføj', exact: true }).dblclick()
      await coach.getByRole('button', { name: new RegExp('^' + titel) }).first().waitFor({ timeout: 10000 })
      await coach.waitForTimeout(500)
    }
    await nytPas('Dag A', 'Ons'); await nytPas('Dag B', 'Fre'); await nytPas('Dag C')
    const pasUge1 = mock.table('sessions').filter(s => s.week_id === uge1.id)
    if (pasUge1.length !== 3) brud.push('dobbeltklik paa Tilfoej traening gav ' + pasUge1.length + ' pas i stedet for 3')
    const dagA = pasUge1.find(s => s.title === 'Dag A')

    // To oevelser i Dag A med dobbeltklik paa Tilfoej.
    await coach.getByRole('button', { name: /^Dag A/ }).first().click()
    for (const [navn, saet, reps] of [['Squat', '4', '5'], ['Bænk', '3', '8']]) {
      await coach.getByRole('button', { name: '+ Tilføj øvelse' }).first().click()
      await coach.getByLabel('Navn', { exact: true }).fill(navn)
      await coach.getByLabel('Sæt', { exact: true }).fill(saet)
      await coach.getByLabel('Reps', { exact: true }).fill(reps)
      await coach.getByRole('button', { name: 'Tilføj', exact: true }).dblclick()
      await coach.getByText(navn, { exact: true }).first().waitFor({ timeout: 10000 })
      await coach.waitForTimeout(500)
    }
    const oevelserA = mock.table('exercises').filter(e => e.session_id === dagA?.id)
    if (oevelserA.length !== 2) brud.push('dobbeltklik paa Tilfoej oevelse gav ' + oevelserA.length + ' rækker i stedet for 2')

    // Kopier de tre pas til uge 2 i rækkefølge.
    for (const titel of ['Dag A', 'Dag B', 'Dag C']) {
      const raekke = coach.locator('div').filter({ has: coach.getByRole('button', { name: `Flyt ${titel} op` }) }).last()
      await raekke.getByRole('button', { name: 'Kopiér', exact: true }).click()
      await coach.getByLabel(`Kopiér ${titel} til uge`).selectOption(uge2.id)
      await coach.waitForTimeout(900)
    }
    const kopier = mock.table('sessions').filter(s => s.week_id === uge2.id).sort((a, b) => a.session_order - b.session_order)
    console.log('KOPIER ' + JSON.stringify(kopier.map(s => [s.title, s.session_order, s.weekday])))
    if (kopier.length !== 3) brud.push('uge 2 har ' + kopier.length + ' pas i stedet for 3')
    ;[['Dag A', 2], ['Dag B', 4], ['Dag C', null]].forEach(([titel, dag], i) => {
      const k = kopier[i]
      if (!k || k.title !== titel) brud.push('rækkefølge: plads ' + i + ' er ' + (k && k.title) + ', forventet ' + titel)
      else if ((k.weekday ?? null) !== dag) brud.push(titel + ' fik ugedag ' + k.weekday + ', forventet ' + dag)
    })
    const ordner = kopier.map(s => s.session_order)
    if (new Set(ordner).size !== ordner.length) brud.push('dublet i session_order: ' + ordner.join(','))
    const kopiA = kopier.find(s => s.title === 'Dag A')
    const kopiOev = mock.table('exercises').filter(e => e.session_id === kopiA?.id).sort((a, b) => a.exercise_order - b.exercise_order)
    if (kopiOev.map(e => e.name).join() !== 'Squat,Bænk') brud.push('kopierede øvelser: ' + kopiOev.map(e => e.name).join())
    const oOrd = kopiOev.map(e => e.exercise_order)
    if (new Set(oOrd).size !== oOrd.length) brud.push('dublet i exercise_order: ' + oOrd.join(','))

    // Ordre 3542: kopi af en enkelt oevelse til et andet pas faar naeste ledige exercise_order, ogsaa naar samme oevelse kopieres to gange.
    const dagB = mock.table('sessions').find(s => s.week_id === uge1.id && s.title === 'Dag B')
    const kopierOevelse = async navn => {
      const raekke = coach.locator('div').filter({ has: coach.getByRole('button', { name: `Rediger ${navn}` }) }).last()
      await raekke.getByRole('button', { name: 'Kopiér', exact: true }).click()
      await coach.getByLabel(`Kopiér ${navn} til træning`).selectOption(dagB.id)
      await coach.waitForTimeout(900)
    }
    await kopierOevelse('Squat'); await kopierOevelse('Bænk'); await kopierOevelse('Squat')
    const enkelt = mock.table('exercises').filter(e => e.session_id === dagB?.id).sort((a, b) => a.exercise_order - b.exercise_order)
    console.log('ENKELT ' + JSON.stringify(enkelt.map(e => [e.name, e.exercise_order])))
    if (enkelt.map(e => e.name).join() !== 'Squat,Bænk,Squat') brud.push('enkelt-oevelse-kopi: ' + enkelt.map(e => e.name).join())
    const eOrd = enkelt.map(e => e.exercise_order)
    if (new Set(eOrd).size !== eOrd.length || eOrd.join() !== '0,1,2') brud.push('enkelt-oevelse-kopi exercise_order: ' + eOrd.join(','))

    await coach.screenshot({ path: join(OUT_DIR, `3503-${SCHEME}-efter-kopi.png`) })
    if (await coach.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (fejl.length) brud.push('browserfejl: ' + fejl.join(' | ').slice(0, 300))
    if (brud.length) { console.error('BRUD (' + SCHEME + '):', brud.join('; ')); process.exitCode = 1 } else console.log('coach-program-kopi-formular-3503: OK (' + SCHEME + ')')
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
