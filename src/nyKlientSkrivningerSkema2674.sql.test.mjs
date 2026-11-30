// Ordre 2674: ny klients og coachens skrivninger (2659, 2660, 2661, 2664) prøvet mod produktionens regler i PGlite.
// Skemaet er generalprøvens kopi af produktionen (athletes, profiles, meal_logs med rettigheder, check og RLS) plus
// de repo-filer, der faktisk definerer en skrivning (complete_athlete_onboarding_v1, messages.category).
// Tabeller uden live-DDL i repoet (weeks, sessions, exercises, exercise_logs, personal_records, readiness_logs-politikker,
// messages-politikker) kan ikke prøves ærligt og er ikke gættet her. Kun syntetiske personer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { createRehearsalDb, PEOPLE, ATHLETES, read } from '../scripts/generalproeve/proeveDb.mjs'
import { mealTemplateItems } from './athlete/kostSkabeloner.mjs'

const NY = { id: '77777777-7777-4777-8777-777777777777', email: 'ny-klient@e2e.test', role: 'athlete' }

async function opsaet() {
  const { db } = await createRehearsalDb({ PGlite })
  // Funktionen ordret fra repoets fil (kun create function ... og grants).
  const sql = read('supabase/sql/athlete-onboarding-guide-v1.sql')
  await db.exec(sql.slice(sql.indexOf('create or replace function')))
  // messages.category som i migrationen 2026-07-25, trin 1 (trin 2 til 5 hører til video_analyses).
  // Generalprøvens messages-stub har allerede en kolonne category uden regel; migrationen kørte live på en tabel uden den.
  await db.exec('alter table public.messages drop column category')
  const mt = read('supabase/sql/message-tracks-and-athlete-seen.sql')
  await db.exec(mt.slice(mt.indexOf('alter table public.messages'), mt.indexOf(';', mt.indexOf('check (category')) + 1))
  await db.exec(`create policy proeve_messages_all on public.messages for all to authenticated using (true) with check (true);
    grant select, insert, update on public.messages to authenticated;`)
  return db
}
// Kører én sætning som rolle authenticated med auth.uid og e-mail sat, i en transaktion der rulles tilbage.
async function som(db, person, sql, args = []) {
  await db.exec('begin')
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
      [JSON.stringify({ sub: person.id, email: person.email, role: 'authenticated', aud: 'authenticated' }), person.id])
    await db.exec('set local role authenticated')
    const r = await db.query(sql, args)
    await db.exec('commit')
    return { ok: true, rows: r.rows, affected: r.affectedRows }
  } catch (e) {
    await db.exec('rollback').catch(() => {})
    return { ok: false, code: e.code, message: e.message }
  }
}

test('1 coach opretter ny klient (atletHandlinger.js:103): lovlig; som atlet afvist af athletes_insert', async () => {
  const db = await opsaet()
  const row = { coach_id: PEOPLE.coach.id, name: 'Syntetisk Ny', email: NY.email, age: 30, sex: 'm', bodyweight: 80, height: 180, weight_class: 83,
    status: 'active', goal: 'maintain', competition_date: null, notes: '', squat: 0, bench: 0, deadlift: 0, kcal_target: 2800, protein_target: 170 }
  const cols = Object.keys(row)
  const ins = `insert into public.athletes (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')}) returning id`
  assert.equal((await som(db, PEOPLE.coach, ins, Object.values(row))).ok, true)
  const afvist = await som(db, PEOPLE.athlete, ins, Object.values({ ...row, email: 'x@e2e.test' }))
  assert.equal(afvist.code, '42501')
  assert.match(afvist.message, /row-level security/)
})

test('3, 4, 5, 6 atlets første login: profil-upsert, claim_athlete_profile_v3, last_seen, onboarding-rpc', async () => {
  const db = await opsaet()
  await db.query('insert into auth.users (id, email) values ($1,$2)', [NY.id, NY.email])
  await db.query(`insert into public.athletes (coach_id, name, email) values ($1,'Syntetisk Ny',$2)`, [PEOPLE.coach.id, NY.email])
  // 3: App.jsx:192, upsert id, role athlete, email, ignoreDuplicates (insert ... on conflict do nothing)
  const p1 = await som(db, NY, `insert into public.profiles (id, role, email) values ($1,'athlete',$2) on conflict (id) do nothing`, [NY.id, NY.email])
  assert.equal(p1.ok, true)
  assert.equal((await som(db, NY, `insert into public.profiles (id, role, email) values ($1,'athlete',$2) on conflict (id) do nothing`, [NY.id, NY.email])).ok, true)
  // Profil for en anden bruger afvises af profiles_own.
  assert.equal((await som(db, NY, `insert into public.profiles (id, role, email) values ($1,'athlete','a@b.test')`, [PEOPLE.coach.id])).code, '42501')
  await db.query(`delete from public.profiles where id = $1`, [NY.id])
  assert.equal((await som(db, NY, `insert into public.profiles (id, role, email) values ($1,'athlete',$2)`, [NY.id, NY.email])).ok, true)
  // 4: laesninger.js:168
  const claim = await som(db, NY, 'select public.claim_athlete_profile_v3() as id')
  assert.equal(claim.ok, true, claim.message)
  const koblet = (await db.query('select user_id from public.athletes where email = $1', [NY.email])).rows[0].user_id
  assert.equal(koblet, NY.id)
  // 5: laesninger.js:206, kolonnerettighed
  const seen = await som(db, NY, `update public.profiles set last_seen = now() where id = $1 returning id`, [NY.id])
  assert.equal(seen.ok && seen.rows.length, 1)
  // 6: laesninger.js:743
  const ob = await som(db, NY, 'select public.complete_athlete_onboarding_v1() as t')
  assert.equal(ob.ok && ob.rows[0].t !== null, true)
  // Atleten må ikke selv sætte onboarding direkte: ingen athletes_update for atleten (rpc'en er vejen).
  const direkte = await som(db, NY, `update public.athletes set onboarding_completed_at = null where user_id = $1 returning id`, [NY.id])
  assert.equal(direkte.ok && direkte.rows.length, 0)
})

test('13 atlets måltid (contracts.mjs:42, 53): rækken som mealTemplateItems bygger er lovlig for egen atlet, afvist for en andens', async () => {
  const db = await opsaet()
  const item = mealTemplateItems([{ meal: 'Frokost', kcal: 650, protein: 45, carb: 70, fat: 20 }])[0]
  const ins = `insert into public.meal_logs (athlete_id, date, meal, kcal, protein, carb, fat) values ($1,$2,$3,$4,$5,$6,$7) returning id`
  const args = a => [a, '2026-11-20', item.meal, item.kcal, item.protein, item.carb, item.fat]
  assert.equal((await som(db, PEOPLE.athlete, ins, args(ATHLETES.mine))).ok, true)
  const fremmed = await som(db, PEOPLE.athlete, ins, args(ATHLETES.other))
  assert.equal(fremmed.code, '42501')
  assert.match(fremmed.message, /meal_logs/)
  assert.equal((await som(db, PEOPLE.coach, ins, args(ATHLETES.mine))).ok, true)
})

test('15, 16 besked (conversationAdapters.mjs:134): category besked lovlig, ukendt kategori afvist af check-reglen', async () => {
  const db = await opsaet()
  const ins = `insert into public.messages (athlete_id, sender_role, content, category) values ($1,$2,'Syntetisk tekst',$3) returning id`
  assert.equal((await som(db, PEOPLE.athlete, ins, [ATHLETES.mine, 'athlete', 'besked'])).ok, true)
  assert.equal((await som(db, PEOPLE.coach, ins, [ATHLETES.mine, 'coach', 'besked'])).ok, true)
  const d = await som(db, PEOPLE.athlete, ins, [ATHLETES.mine, 'athlete', 'andet'])
  assert.equal(d.ok, false, 'afvist'); assert.equal(d.code, '23514')
  assert.match(d.message, /messages_category_check/)
})
