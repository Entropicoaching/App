// Ordre 4442: et byttet eller spist ude måltid logges i meal_logs uden ny migration. Prøven kører på produktionens skema
// (scripts/generalproeve/prod-skema-20261108.sql + kostplanen som kørt live) i PGlite: atleten må skrive rækken fra
// logPost (hele tal passer i meal_logs' integer-kolonner), coachen læser den, en anden atlet kan hverken skrive eller læse
// den, og coachens kostplan røres ikke. Kun syntetiske prøvebrugere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRehearsalDb, PEOPLE, ATHLETES } from '../../../scripts/generalproeve/proeveDb.mjs'
import { dagMedAfvigelser, logPost } from './atlet/variation4425.mjs'

const v = (name, grams, kcal100, protein100, carb100, fat100) => ({ name, grams, kcal100, protein100, carb100, fat100 })
const plan = [
  { id: 'm1', name: 'Frokost', foods: [v('Rugbrød', 120, 220, 7, 40, 3), v('Kyllingebryst', 120, 110, 23, 0, 2)] },
  { id: 'm2', name: 'Aftensmad', foods: [v('Laks', 180, 200, 20, 0, 13), v('Ris kogt', 300, 130, 3, 28, 0.3)] },
]
const maal = { kcal: 1500, protein: 90 }
const dag = dagMedAfvigelser(plan, [{ type: 'ude', mealId: 'm1', skoen: 'normal' },
  { type: 'byt', mealId: 'm2', ret: { navn: 'Kylling og pasta', foods: [v('Kyllingebryst', 200, 110, 23, 0, 2), v('Pasta kogt', 250, 150, 5, 30, 1)] } }], { maal })
const ude = logPost(dag.maaltider.find(m => m.id === 'm1'), 'Frokost')
const byt = logPost(dag.maaltider.find(m => m.id === 'm2'), 'Aftensmad')

test('4442 RLS: atleten logger spist ude og byttet måltid i meal_logs på produktionens skema; andre kan ikke', async () => {
  const { db } = await createRehearsalDb()
  const as = async p => {
    await db.exec('reset role')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [p?.id ?? ''])
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(p ? { sub: p.id, email: p.email, role: 'authenticated' } : {})])
    await db.exec(`set role ${p ? 'authenticated' : 'anon'}`)
  }
  const ind = post => db.query('insert into public.meal_logs(athlete_id,date,meal,kcal,protein,carb,fat) values ($1,current_date,$2,$3,$4,$5,$6) returning id',
    [ATHLETES.mine, post.meal, post.kcal, post.protein, post.carb, post.fat])
  try {
    await db.exec('reset role')
    const planFoer = (await db.query('select count(*)::int n from public.kostplan_v1_versions')).rows[0].n
    assert.ok(ude && byt, 'begge måltider giver en række')
    await as(PEOPLE.athlete)
    await ind(ude); await ind(byt)
    const egne = (await db.query('select meal,kcal,protein,carb,fat from public.meal_logs where athlete_id = $1 order by meal', [ATHLETES.mine])).rows
    assert.deepEqual(egne.map(r => [r.meal, r.kcal, r.protein]), [['Aftensmad', byt.kcal, byt.protein], ['Frokost', ude.kcal, ude.protein]])
    // Et decimaltal ville fejle i integer-kolonnen; derfor runder logPost.
    await assert.rejects(db.query('insert into public.meal_logs(athlete_id,meal,kcal) values ($1,$2,$3)', [ATHLETES.mine, 'Frokost', '575.4']), e => e.code === '22P02')
    await as(PEOPLE.coach)
    assert.equal((await db.query('select * from public.meal_logs where athlete_id = $1', [ATHLETES.mine])).rows.length, 2, 'coachen læser rækkerne')
    await as(PEOPLE.otherAthlete)
    assert.equal((await db.query('select * from public.meal_logs where athlete_id = $1', [ATHLETES.mine])).rows.length, 0)
    await assert.rejects(ind(ude), e => e.code === '42501')
    await as(PEOPLE.otherCoach)
    await assert.rejects(ind(byt), e => e.code === '42501')
    await db.exec('reset role')
    assert.equal((await db.query('select count(*)::int n from public.kostplan_v1_versions')).rows[0].n, planFoer, 'coachens plan er uændret')
  } finally { await db.close() }
})
