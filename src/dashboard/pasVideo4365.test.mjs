import test from 'node:test'
import assert from 'node:assert/strict'
import { videoDag, videoerTilPas } from './pasVideo4365.mjs'

test('4365: videoens dag regnes i dansk tid', () => {
  assert.equal(videoDag({ created_at: '2026-12-16T23:30:00Z' }), '2026-12-17')
  assert.equal(videoDag({ created_at: '2026-12-17T10:00:00Z' }), '2026-12-17')
  assert.equal(videoDag({ created_at: 'ikke en dato' }), null)
})

test('4365: kun videoer fra passets dag med en sti står ved passet, ældste først', () => {
  const rows = [
    { id: 'b', video_path: 'a/b.mp4', created_at: '2026-12-17T12:00:00Z' },
    { id: 'a', video_path: 'a/a.mp4', created_at: '2026-12-17T08:00:00Z' },
    { id: 'c', video_path: 'a/c.mp4', created_at: '2026-12-16T08:00:00Z' },
    { id: 'd', video_path: null, created_at: '2026-12-17T09:00:00Z' },
  ]
  assert.deepEqual(videoerTilPas(rows, '2026-12-17').map(v => v.id), ['a', 'b'])
  assert.deepEqual(videoerTilPas(null, '2026-12-17'), [])
})
