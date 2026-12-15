// Ordre 4219: rettighedsbevis for u8_push_noegler, u8_push_cron_kald og cron-jobbet. Migrationsfilens SQL køres i PGlite.
// Vault, pg_net og pg_cron findes ikke i PGlite; de er syntetiske her med samme navne og kaldform som i Supabase.
// Syntetiske nøgler, ingen produktion, intet net. Prøven springer aldrig over.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sti = new URL('../../../supabase/migrations/20261215130000_u8_push_noegler_4219.sql', import.meta.url)
const sql = readFileSync(sti, 'utf8').replace(/\r\n/g, '\n')
const URL_ = 'https://prove-4219.supabase.test/functions/v1/u8-push'
const saet = (n = 'a') => ({ publicKey: 'B' + n.repeat(86), privateKey: n.repeat(43), cronSecret: n.repeat(43), url: URL_ })

test('4219 SQL: ingen tabel oprettes, ændres eller slettes; ingen nøgle i filen; begge funktioner er security definer med tom search_path', () => {
  const code = sql.replace(/--[^\n]*/g, '')
  assert.doesNotMatch(code, /\b(create|alter|drop)\s+table\b/i)
  assert.doesNotMatch(code, /\bdrop\b/i)
  assert.doesNotMatch(sql, /[A-Za-z0-9_-]{43,}/, 'intet der ligner en nøgle eller hemmelighed')
  assert.equal([...code.matchAll(/security definer\s+set search_path = ''/g)].length, 2)
  assert.match(code, /revoke all on function public\.u8_push_noegler\(jsonb\) from public, anon, authenticated;/)
  assert.match(code, /grant execute on function public\.u8_push_noegler\(jsonb\) to service_role;/)
  assert.match(code, /revoke all on function public\.u8_push_cron_kald\(\) from public, anon, authenticated, service_role;/)
  assert.match(code, /cron\.schedule\('u8-push-send', '\*\/5 \* \* \* \*', 'select public\.u8_push_cron_kald\(\)'\)/)
  assert.ok('20261215130000' > '20261214150000', 'kører efter 4190')
})

test('REQUIRED PGlite 4219: anon og authenticated kan intet; service_role gemmer ét sæt; cron kalder først, når sættet findes', { timeout: 120000 }, async () => {
  let PGlite
  try { ({ PGlite } = await import('@electric-sql/pglite')) }
  catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    assert.fail('REQUIRED GATE NOT RUN: @electric-sql/pglite unavailable')
  }
  const db = new PGlite()
  const query = (text, args = []) => db.query(text, args)
  const as = async role => { await db.exec('reset role'); if (role) await db.exec(`set role ${role}`) }
  const reject = (promise, code) => assert.rejects(promise, { code })
  const hent = async nye => (await query('select public.u8_push_noegler($1::jsonb) as n', [nye === undefined ? null : JSON.stringify(nye)])).rows[0].n
  const kald = async () => (await query('select public.u8_push_cron_kald() as id')).rows[0].id
  try {
    // Som Supabase: nye funktioner i public får execute til anon og authenticated, medmindre migrationen fjerner det.
    await db.exec(`create role authenticated nologin; create role anon nologin; create role service_role nologin bypassrls;
      grant usage on schema public to authenticated, anon, service_role;
      alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
      create schema extensions;
      create schema vault;
      create table vault.secrets(id bigint generated always as identity primary key, name text unique, secret text not null, description text);
      create function vault.create_secret(new_secret text, new_name text, new_description text) returns bigint language sql as
        $$ insert into vault.secrets(name, secret, description) values (new_name, new_secret, new_description) returning id $$;
      create view vault.decrypted_secrets as select id, name, secret as decrypted_secret, description from vault.secrets;
      revoke all on schema vault from public;
      create schema net;
      create table net.kald(id bigint generated always as identity primary key, url text, body jsonb, headers jsonb, timeout_milliseconds int);
      create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
        returns bigint language sql as $$ insert into net.kald(url, body, headers, timeout_milliseconds) values (url, body, headers, timeout_milliseconds) returning id $$;
      revoke all on schema net from public;
      create schema cron;
      create table cron.job(jobid bigint generated always as identity primary key, jobname text unique, schedule text, command text);
      create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
        $$ insert into cron.job(jobname, schedule, command) values (job_name, schedule, command)
           on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
      revoke all on schema cron from public;`)
    const udvidelser = sql.match(/^create extension if not exists [a-z_]+ with schema [a-z_]+;$/gm)
    assert.deepEqual(udvidelser, ['create extension if not exists pg_net with schema extensions;', 'create extension if not exists pg_cron with schema pg_catalog;'])
    const kode = sql.replace(/^create extension [^\n]*$/gm, '')
    await db.exec(kode)
    await db.exec(kode) // Kan køres igen: cron-jobbet erstattes, intet dobbelt.
    assert.deepEqual((await query('select jobname, schedule, command from cron.job')).rows,
      [{ jobname: 'u8-push-send', schedule: '*/5 * * * *', command: 'select public.u8_push_cron_kald()' }])

    // Før første kald: cron gør intet, service_role læser null.
    assert.equal(await kald(), null)
    await as('service_role')
    assert.equal(await hent(), null)

    // anon og authenticated kan hverken læse, gemme, kalde cron eller se Vault.
    for (const role of ['anon', 'authenticated']) {
      await as(role)
      await reject(hent(), '42501')
      await reject(hent(saet('a')), '42501')
      await reject(kald(), '42501')
      await reject(query('select * from vault.decrypted_secrets'), '42501')
    }
    await as('service_role')
    await reject(kald(), '42501')
    await reject(query('select * from vault.decrypted_secrets'), '42501')

    // Forkert form gemmes ikke.
    for (const fejl of [{ ...saet('a'), publicKey: 'A' + 'a'.repeat(86) }, { ...saet('a'), privateKey: 'kort' }, { ...saet('a'), cronSecret: 'a'.repeat(42) },
      { ...saet('a'), url: 'http://x.test/functions/v1/u8-push' }, { ...saet('a'), url: 'https://x.test/functions/v1/andet' }, ['liste']])
      await reject(hent(fejl), '22023')
    assert.equal(await hent(), null)

    // Første sæt gemmes; et senere sæt ignoreres, og det gemte returneres.
    assert.deepEqual(await hent(saet('a')), saet('a'))
    assert.deepEqual(await hent(saet('b')), saet('a'))
    assert.deepEqual(await hent(), saet('a'))
    await as(null)
    assert.equal((await query('select count(*)::int as n from vault.secrets')).rows[0].n, 1)

    // Cron kalder u8-push med hemmeligheden i headeren; intet andet sendes.
    const id = await kald()
    assert.ok(id > 0)
    assert.deepEqual((await query('select url, body, headers, timeout_milliseconds from net.kald')).rows,
      [{ url: URL_, body: { action: 'send' }, headers: { 'Content-Type': 'application/json', 'x-u8-cron': 'a'.repeat(43) }, timeout_milliseconds: 30000 }])
  } finally {
    await db.close()
  }
})
