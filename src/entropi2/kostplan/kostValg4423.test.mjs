import test from 'node:test'
import assert from 'node:assert/strict'
import { FOODS } from './foedevarer/index.mjs'
import { catalogFoods } from './coach/model.mjs'
import { forslagSkabelon } from './coach/PortalPlan.mjs'
import { DANSKE_DAGLIGVARER } from './realisme.mjs'
import * as regler from './maaltidsRegler.mjs'
import { lavUge } from '../../../scripts/kostplan/lav-uge.mjs'
import * as valg from './valg4423.mjs'
import { generateCoachValg } from './coach/coachValg4423.mjs'
import { sumApprovedShopping } from './atlet/approvedShoppingModel.mjs'
import { supportedFoodSnapshot } from './sqlSnapshot.mjs'

// Ordre 4423 (Marc 18. dec.: "kan vi lave en bedre måde / interfase hvor atleten måske kunne ønske måltider mere
// effektivt og evt selv vælge fx mellem 2 til 3 måltider"). Syntetiske mål og varer, ingen rigtige data.
const byId = new Map(FOODS.map(f => [f.id, f]))
const navn = p => p.name ?? p.food?.name ?? byId.get(p.foodId).name
const foods = catalogFoods(FOODS)
const tomme = [[{ foodId: '' }], [{ foodId: '' }], [{ foodId: '' }]]
const morgen = { name: 'Morgenmad', items: ['Havregryn', 'Mælk minimælk', 'Skyr naturel', 'Æble'] }
const frokost = { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Æg helt', 'Agurk', 'Tomat'] }
const mellem = { name: 'Mellemmåltid', items: ['Skyr naturel', 'Müsli uden sukker', 'Banan'] }
const aften1 = { name: 'Aftensmad', items: ['Ris kogt', 'Laks fersk', 'Broccoli', 'Olivenolie'] }
const aften2 = { name: 'Aftensmad', items: ['Pasta kogt', 'Hakket oksekød 8%', 'Peberfrugt rød', 'Olivenolie'] }
const ind = (kcal, protein, ekstra = {}) => {
  const fat = Math.round(0.3 * kcal / 9 / 5) * 5
  return { athleteId: '44230000-0000-4000-8000-00000000a001', goal: 'vedligehold', intensity: 0.5, rationale: 'Syntetisk kostklient.',
    basisAsOf: '2026-12-18', targets: { kcal, protein, as_of: '2026-12-18' }, fat, carb: Math.round((kcal - 4 * protein - 9 * fat) / 4 / 5) * 5,
    start: '2026-12-21', dagtyper: [[morgen, mellem, frokost, aften1], [morgen, frokost, mellem, aften2]], valg: 3, ...ekstra }
}
const MAAL = [[2000, 140], [3100, 190], [3800, 240]]
const kcalAf = portions => portions.reduce((s, p) => s + p.grams * byId.get(p.foodId).nutrientsPer100g.energyKcal / 100, 0)
const proteinAf = portions => portions.reduce((s, p) => s + p.grams * byId.get(p.foodId).nutrientsPer100g.proteinG / 100, 0)

test('4423: lav-uge giver 3 alternativer pr. måltid, hvert inden for 5 % af måltidets kcal og protein, kun danske dagligvarer', () => {
  const brud = []
  for (const [kcal, protein] of MAAL) {
    const { ugeplan, valg: v } = lavUge(ind(kcal, protein))
    assert.equal(v.antal, 3)
    assert.deepEqual(v.dagtypeFor, [0, 1, 0, 1, 0, 1, 0])
    v.alternativer.forEach((type, t) => type.forEach(alts => {
      const sted = `${kcal} dagtype ${t + 1} ${alts[0].name}`
      if (alts.length < 2) brud.push(`${sted}: kun ${alts.length} alternativ`)
      const mk = kcalAf(alts[0].portions), mp = proteinAf(alts[0].portions)
      const hoved = new Set()
      for (const a of alts) {
        if (Math.abs(kcalAf(a.portions) - mk) > 0.05 * mk) brud.push(`${sted}: kcal ${Math.round(kcalAf(a.portions))} mod ${Math.round(mk)}`)
        if (Math.abs(proteinAf(a.portions) - mp) > 0.05 * mp) brud.push(`${sted}: protein ${Math.round(proteinAf(a.portions))} mod ${Math.round(mp)}`)
        for (const p of a.portions) if (!DANSKE_DAGLIGVARER[navn(p)]) brud.push(`${sted}: ${navn(p)} er ikke en dansk dagligvare`)
        const h = valg.hovedvare(a.portions)
        if (hoved.has(h)) brud.push(`${sted}: to alternativer med ${h}`)
        hoved.add(h)
      }
    }))
    // Ugens dage er første alternativ (standarden uden valg).
    ugeplan.days.forEach((d, i) => assert.deepEqual(d.meals.map(m => m.portions), v.alternativer[v.dagtypeFor[i]].map(a => a[0].portions)))
  }
  assert.deepEqual(brud, [])
})

test('4423: alle tre alternativer i alle måltider består realismeprøven og kontrakten', () => {
  const { valg: v } = lavUge(ind(3100, 190))
  for (const type of v.alternativer) for (const alts of type) for (const a of alts) {
    const tjek = valg.tjekAlternativ({ name: a.name, items: a.portions.map(p => ({ ...p, name: navn(p) })) })
    assert.deepEqual(tjek.problemer, [], `${a.name}: ${a.portions.map(p => navn(p) + ' ' + p.grams).join(', ')}`)
  }
})

test('4423: enhver kombination af valg holder dagen inden for 5 % og 4417\'s fordeling (mindst 55 % efter kl. 16)', () => {
  const brud = []
  for (const [kcal, protein] of MAAL) {
    const { valg: v } = lavUge(ind(kcal, protein))
    v.alternativer.forEach((type, t) => {
      const navne = type.map(alts => alts[0].name)
      for (const key of ['kcal', 'protein']) for (const ret of [Math.max, Math.min]) {
        const af = key === 'kcal' ? kcalAf : proteinAf, maal = key === 'kcal' ? kcal : protein
        const sum = type.reduce((s, alts) => s + ret(...alts.map(a => af(a.portions))), 0)
        if (Math.abs(sum - maal) > 0.05 * maal) brud.push(`${kcal} dagtype ${t + 1}: ${key} ${Math.round(sum)} mod ${maal}`)
      }
      const tider = regler.maaltidsTider(navne)
      const efterMin = type.reduce((s, alts, j) => s + (tider[j].kl >= regler.DAG_SLUT_KL ? Math.min(...alts.map(a => kcalAf(a.portions))) : 0), 0)
      const foerMax = type.reduce((s, alts, j) => s + (tider[j].kl < regler.DAG_SLUT_KL ? Math.max(...alts.map(a => kcalAf(a.portions))) : 0), 0)
      if (efterMin / (efterMin + foerMax) < 0.55) brud.push(`${kcal} dagtype ${t + 1}: ${Math.round(efterMin / (efterMin + foerMax) * 100)} % efter kl. 16 i værste valg`)
      if (regler.foerKl16(navne) > 2) brud.push(`${kcal} dagtype ${t + 1}: flere end 2 måltider før kl. 16`)
    })
  }
  assert.deepEqual(brud, [])
})

test('4423: coachens Generér med valg giver 2 til 3 alternativer pr. måltid inden for 5 %', () => {
  for (const [kcal, kg] of [[2000, 65], [3100, 90], [3800, 110]]) {
    const protein = Math.round(kg * 2), carb = Math.round(kcal * 0.45 / 4)
    const targets = { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }
    const antal = regler.anbefaletAntal(kcal)
    const { meals, alternativer } = generateCoachValg(forslagSkabelon(tomme, antal, true), targets, foods, { holdAntal: true })
    assert.equal(alternativer.length, meals.length)
    for (const alts of alternativer) {
      assert.ok(alts.length >= 2 && alts.length <= 3, `${kcal} ${alts[0].name}: ${alts.length}`)
      const [k0, p0] = [alts[0].totals.kcal, alts[0].totals.protein]
      for (const a of alts) {
        assert.ok(Math.abs(a.totals.kcal - k0) <= 0.05 * k0, `${kcal} ${a.name} kcal ${a.totals.kcal} mod ${k0}`)
        assert.ok(Math.abs(a.totals.protein - p0) <= 0.05 * p0, `${kcal} ${a.name} protein`)
        for (const item of a.items) assert.ok(DANSKE_DAGLIGVARER[item.food.name], item.food.name)
      }
    }
    assert.deepEqual(meals.map(m => m.items), alternativer.map(a => a[0].items))
  }
})

test('4423: valget styrer indkøbet; ingen valg betyder første alternativ', () => {
  const { valg: v } = lavUge(ind(3100, 190))
  const alt = (t, j, k) => v.alternativer[t][j][k]
  const aftenJ = v.alternativer[0].findIndex(a => a[0].name === 'Aftensmad')
  const uden = valg.indkoebAfValg(valg.ugeMedValg(v.dagtypeFor, v.alternativer.map(type => type.map(alts => alts.map(a => ({ ...a, items: a.portions })))), {}))
  const med = valg.indkoebAfValg(valg.ugeMedValg(v.dagtypeFor, v.alternativer.map(type => type.map(alts => alts.map(a => ({ ...a, items: a.portions })))), { [valg.valgNoegle(0, aftenJ)]: 2 }))
  const gram = (liste, n) => liste.find(r => r.name === n)?.gram ?? 0
  const valgt = alt(0, aftenJ, 2).portions.map(navn), foerste = alt(0, aftenJ, 0).portions.map(navn)
  const nyVare = valgt.find(n => !foerste.includes(n) && gram(uden, n) === 0)
  assert.ok(nyVare, 'det valgte alternativ har en vare, der ellers ikke købes')
  // Dagtype 1 er dag 1, 3, 5 og 7: fire aftensmåltider med den valgte ret.
  assert.equal(gram(med, nyVare), 4 * alt(0, aftenJ, 2).portions.find(p => navn(p) === nyVare).grams)
  // Alternativ 2 (ikke valgt) står ikke på listen uden valg; første alternativs hovedvare er der.
  for (const n of alt(0, aftenJ, 1).portions.map(navn).filter(n => !foerste.includes(n) && !valgt.includes(n))) {
    const andre = v.alternativer.flatMap((type, t) => type.flatMap((alts, j) => alts[0].portions.map(navn)))
    if (!andre.includes(n)) assert.equal(gram(med, n), 0, n)
  }
})

test('4423: atletens indkøb (sumApprovedShopping) læser den valgte ret fra alternativerne', () => {
  const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
  const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
  const version = { id: 'v1', date: '2026-12-21', versionId: 'v1', versionNumber: 1, effectiveFrom: '2026-12-21',
    meals: [meal('Morgenmad', [['Skyr naturel', 200], ['Havregryn', 60]]), meal('Aftensmad', [['Laks fersk', 200], ['Ris kogt', 300]])] }
  const alternativer = [
    { version_id: 'v1', maaltid_nr: 1, alternativ_nr: 0, meal: version.meals[1] },
    { version_id: 'v1', maaltid_nr: 1, alternativ_nr: 1, meal: meal('Aftensmad', [['Kyllingebryst', 200], ['Pasta kogt', 300]]) },
  ]
  const navne = row => sumApprovedShopping('2026-12-21', ['2026-12-21'], [row]).items.flatMap(i => i.names)
  assert.ok(navne(valg.versionMedValg(version, alternativer, [])).includes('Laks fersk'))
  const valgt = navne(valg.versionMedValg(version, alternativer, [{ version_id: 'v1', maaltid_nr: 1, alternativ_nr: 1 }]))
  assert.ok(valgt.includes('Kyllingebryst') && valgt.includes('Pasta kogt'))
  assert.ok(!valgt.includes('Laks fersk') && !valgt.includes('Ris kogt'))
})

test('4423: ønskeretter står først, og fritekst flytter retter med ordet frem', () => {
  const oenskeret = ['Kyllingelår u/skind', 'Couscous kogt', 'Feta', 'Agurk', 'Olivenolie']
  const oensker = { retter: [{ maaltid: 'aftensmad', varer: oenskeret }], tekster: ['gerne svinekød i tomat'] }
  const { valg: v } = lavUge(ind(3100, 190, { oensker }))
  for (const type of v.alternativer) {
    const aften = type.find(a => a[0].name === 'Aftensmad')
    assert.equal(aften[0].kilde, 'oenske')
    assert.deepEqual(aften[0].portions.map(navn), oenskeret)
  }
  // Fritekst: retten med ordene står først blandt bibliotekets retter (holdDagen kan fjerne den en dag, der ligger på kanten).
  assert.ok(v.alternativer.some(type => type.find(a => a[0].name === 'Aftensmad').some(a => a.portions.some(p => navn(p) === 'Hakket svinekød'))), 'svinekød i tomat er med')
  const dagens = { name: 'Aftensmad', items: [{ name: 'Ris kogt', grams: 275 }, { name: 'Laks fersk', grams: 240 }, { name: 'Broccoli', grams: 50 }, { name: 'Olivenolie', grams: 15 }] }
  const foer = valg.lavAlternativer(dagens, {}), efter = valg.lavAlternativer(dagens, { oensker: { tekster: ['gerne svinekød i tomat'] } })
  assert.ok(!foer.some(a => a.items.some(i => i.name === 'Hakket svinekød')))
  assert.deepEqual(efter[1].items.map(i => i.name), ['Hakket svinekød', 'Pasta kogt', 'Tomatpuré', 'Ost 30+'])
  // Ønsker valideres: fritekst højst 80 tegn, ønskeretter kun med appens varer.
  assert.throws(() => valg.tjekOensker({ tekster: ['x'.repeat(81)] }), /80 tegn/)
  // KONTROL 4423: ukendte varer i ønskeretter og "vil ikke have" springes over i stedet for at stoppe ugen.
  assert.deepEqual(valg.tjekOensker({ retter: [{ maaltid: 'frokost', varer: ['Hummer'] }], vilIkke: ['Brocoli', 'Tomat'] }), { retter: [], tekster: [], vilIkke: ['Tomat'] })
  // Retter fra tidligere uger til listen at vælge fra.
  const r = valg.retterFraUger([{ meals: [{ name: 'Aftensmad', portions: [{ foodId: byId.get('local:' + encodeURIComponent('Laks fersk')).id, grams: 200 }, { foodId: 'local:' + encodeURIComponent('Ris kogt'), grams: 300 }] }] }])
  assert.deepEqual(r, [{ maaltid: 'aftensmad', varer: ['Laks fersk', 'Ris kogt'], navn: 'Laks fersk, Ris kogt' }])
})

test('4423: "vil ikke have" udelades i dagtyper, alternativer og coachens Generér', () => {
  const vilIkke = ['Laks fersk', 'Skyr naturel', 'Kyllingebryst']
  for (const [kcal, protein] of MAAL) {
    const { ugeplan, valg: v } = lavUge(ind(kcal, protein, { oensker: { vilIkke } }))
    const alle = [...ugeplan.days.flatMap(d => d.meals.flatMap(m => m.portions)), ...v.alternativer.flat(3).flatMap(a => a.portions)].map(navn)
    for (const n of vilIkke) assert.ok(!alle.includes(n), `${kcal}: ${n}`)
  }
  const targets = { kcal: 3100, protein: 180, carb: 350, fat: 90 }
  const { alternativer } = generateCoachValg(forslagSkabelon(tomme, 5, true), targets, foods, { holdAntal: true, oensker: { vilIkke } })
  const alle = alternativer.flat().flatMap(a => a.items.map(i => i.food.name))
  for (const n of vilIkke) assert.ok(!alle.includes(n), n)
})

// KONTROL 4423 (FAIL): generateCoachValg kastede ved mange mål fra 2.800 kcal, ved 4 måltider og med "vil ikke have",
// og lav-uge med valg fejlede ved 2.400 kcal og 150 g protein med en anden dagtype. Generér må aldrig stoppe af valget.
test('4423 KONTROL: Generér med valg stopper aldrig; lav-uge med valg virker, hvor lav-uge uden valg virker', () => {
  const brud = []
  for (const [kcal, protein, antal, vilIkke] of [[2400, 150, 4, ['Kyllingebryst']], [3000, 144, 4, ['Kyllingebryst']], [3400, 120, 5, ['Kyllingebryst']],
    [3000, 200, 4, []], [3600, 180, 4, []], [4200, 160, 4, []], [1800, 192, 4, []], [3400, 136, 5, []]]) {
    const carb = Math.round(kcal * 0.45 / 4), targets = { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }
    try {
      const { alternativer } = generateCoachValg(forslagSkabelon(tomme, antal, true), targets, foods, { holdAntal: true, oensker: { vilIkke } })
      assert.equal(alternativer.length, antal)
      const flere = alternativer.filter(a => a.length >= 2).length
      if (flere < antal / 2) brud.push(`${kcal}/${protein}: kun ${flere} af ${antal} måltider med valg`)
      for (const a of alternativer.flat()) for (const i of a.items) if (vilIkke.includes(i.food.name)) brud.push(`${kcal}/${protein}: ${i.food.name}`)
    } catch (e) { brud.push(`${kcal}/${protein}/${antal}: ${e.message}`) }
  }
  const m2 = { name: 'Morgenmad', items: ['Havregryn', 'Mælk minimælk', 'Hytteost', 'Banan'] }
  for (const [kcal, protein] of [[2400, 150], [2400, 170], [2900, 200]]) {
    const anden = { ...ind(kcal, protein), dagtyper: [[m2, frokost, mellem, aften2], [morgen, mellem, frokost, aften1]] }
    try { lavUge(anden) } catch { continue }
    try { lavUge({ ...anden, valg: 3 }) } catch (e) { brud.push(`lav-uge ${kcal}/${protein}: ${e.message.slice(0, 120)}`) }
  }
  assert.deepEqual(brud, [])
})
