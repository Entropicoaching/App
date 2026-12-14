// Ordre 4165: en dag med fælles aftensmad giver kun den fælles aftensmads ingredienser for aftensmåltidet,
// ikke også personens egen aftensmad fra kostugen. Gælder både den personlige liste ("Indkøb fra kostplanen")
// og den fælles indkøbsliste. Dage uden fælles aftensmad er uændrede. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApprovedShopping } from '../atlet/approvedShoppingController.mjs'
import { formatApprovedShopping } from '../atlet/approvedShoppingModel.mjs'
import { shoppingFixture, today, dates, athleteId, mealNames } from '../atlet/approvedShopping.fixture.mjs'
import { laesFaellesIndkoeb, laesFaellesAftensmad } from './faellesKlient.mjs'

// Fixturen: dag i har faktor i+1; Aftensmad (måltid 4) har 14 g Linser og 28 g Ris pr. faktor.
// Hele tre dage: Linser 450 g, Ris 900 g. Fælles aftensmad på dates[1] (faktor 2) fjerner 28 g Linser og 56 g Ris.
const grams = result => result.items.map(i => i.grams)

test('personlig liste: dagen med fælles aftensmad mister kun sit eget aftensmåltid', async t => {
  const f = shoppingFixture()
  const c = createApprovedShopping({ enabled: true, client: f.client, athleteId, today, faellesAftensmad: async valgte => {
    assert.deepEqual(valgte, dates)
    return [dates[1]]
  } })
  t.after(c.dispose)
  assert.equal(await c.load(), true)
  const r = c.snapshot().result
  assert.deepEqual(grams(r), ['422', '844', '42', '66', '78'])
  assert.deepEqual(r.days[0].mealNames, mealNames)
  assert.deepEqual(r.days[1].mealNames, mealNames.filter(n => n !== 'Aftensmad'))
  assert.equal(r.days[1].faellesAftensmad, true)
  assert.equal(r.days[0].faellesAftensmad, undefined)
  assert.match(formatApprovedShopping(r), /Fælles aftensmad i husstanden; eget aftensmåltid er ikke med/)
  assert.equal(f.writes().length, 0)
})

test('personlig liste: uden fælles aftensmad, uden læser eller med fejl i læsningen er listen uændret', async t => {
  for (const faellesAftensmad of [undefined, async () => [], async () => { throw Error('net') }, async () => ['2026-12-31']]) {
    const f = shoppingFixture()
    const c = createApprovedShopping({ enabled: true, client: f.client, athleteId, today, faellesAftensmad })
    t.after(c.dispose)
    assert.equal(await c.load(), true)
    const r = c.snapshot().result
    assert.deepEqual(grams(r), ['450', '900', '42', '66', '78'])
    assert.ok(r.days.every(d => d.faellesAftensmad === undefined))
    assert.deepEqual(r.days.map(d => d.mealNames), [mealNames, mealNames, mealNames])
  }
})

test('fælles liste: personens egen aftensmad står ikke på listen de dage, der er fælles aftensmad', async () => {
  const f = shoppingFixture()
  const medlemmer = [{ athleteId, navn: 'Prøvebruger A' }]
  const ekstra = [{ athleteId: 'faelles', navn: 'Fælles aftensmad', result: { complete: true, dates: [dates[1]], items: [{ key: 'x', foodId: 'egen:Fælles gryde', names: ['Fælles gryde'], grams: '900' }] } }]
  const uden = await laesFaellesIndkoeb({ client: f.client, today, medlemmer, ekstra })
  const med = await laesFaellesIndkoeb({ client: f.client, today, medlemmer, ekstra, faellesDage: [dates[1]] })
  const gram = (liste, navn) => liste.gram.find(r => r.key === navn)?.gram
  assert.equal(gram(uden, 'Linser'), 450 + 42 + 78 - 0)
  assert.equal(gram(med, 'Linser'), gram(uden, 'Linser') - 28)
  assert.equal(gram(med, 'Ris'), gram(uden, 'Ris') - 56)
  // Den fælles aftensmad står der stadig.
  assert.equal(gram(med, 'Fælles gryde'), 900)
  // Dage uden fælles aftensmad uændrede: kun dates[0] fælles giver 14 og 28 mindre.
  const kunFoerste = await laesFaellesIndkoeb({ client: f.client, today, medlemmer, ekstra, faellesDage: [dates[0]] })
  assert.equal(gram(kunFoerste, 'Linser'), gram(uden, 'Linser') - 14)
})

test('husstandens fælles aftensmåltider læses som datoer; uden tabellen er der ingen', async () => {
  // Kun kendte retter tæller (som på den fælles liste): en ukendt ret fjerner ikke eget aftensmåltid.
  const rows = [{ dato: '2026-11-09', slot: 'aftensmad', opskrift_id: 'hh-bolognese' }, { dato: '2026-11-10', slot: 'frokost', opskrift_id: 'hh-bolognese' },
    { dato: '2026-11-20', slot: 'aftensmad', opskrift_id: 'hh-bolognese' }, { dato: '2026-11-08', slot: 'aftensmad', opskrift_id: null },
    { dato: '2026-11-10', slot: 'aftensmad', opskrift_id: 'fjernet-ret' }]
  const client = table => ({ from: name => ({ select: () => Promise.resolve(name === 'kost_husstand_maaltid_v1' && table ? { data: rows, error: null } : { data: null, error: { code: '42P01' } }) }) })
  assert.deepEqual(await laesFaellesAftensmad(client(true), dates), ['2026-11-09'])
  assert.deepEqual(await laesFaellesAftensmad(client(false), dates), [])
})

test('priserne ligger ét sted: appen og opskrift-uge bruger samme objekt, tallene er uændrede', async () => {
  const { createHash } = await import('node:crypto')
  const ét = await import('../husstand/priser.mjs')
  const app = await import('./praeferencer.mjs')
  const script = await import('../../../../scripts/kostplan/opskrift-uge.mjs')
  assert.equal(app.PRISER, ét.PRISER)
  assert.equal(script.PRISER, ét.PRISER)
  assert.equal(app.raekkePris, ét.raekkePris)
  // Fingeraftryk af de 90 priser før samlingen (4150, 61180ff5).
  assert.equal(Object.keys(ét.PRISER).length, 90)
  assert.equal(Object.values(ét.PRISER).reduce((a, b) => a + b, 0), 1801.5)
  assert.equal(createHash('sha256').update(JSON.stringify(ét.PRISER)).digest('hex').slice(0, 16), '1d10020ac566d40e')
})
