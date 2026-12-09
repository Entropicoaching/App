import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { withDatabase, mounted } from './generatorSql.fixture.mjs'
import { memoryStorage } from './portal.fixture.mjs'

test('a database can start while the mounted harness window is installed (3531)', { timeout: 120000 }, async () => withDatabase(async f => {
  await mounted(f.client, memoryStorage(), async () => {
    const other = new PGlite()
    try { assert.equal((await other.query('select 1 as n')).rows[0].n, 1) } finally { await other.close() }
  }, { today: f.calendar.today })
}))
