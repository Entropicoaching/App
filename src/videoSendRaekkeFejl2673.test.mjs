// ORDRE 2673: reglens navn video_analyses_v3_payload_bounds må ikke nå skærmen; afventende rækker afvist af reglen får dansk tekst.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { videoSendRaekkeFejl, VIDEO_RAEKKE_AFVIST_TEKST } from './videoCoachUpload.js'

const regelFejl = { code: '23514', message: 'new row for relation "video_analyses" violates check constraint "video_analyses_v3_payload_bounds"' }

test('2673: databasens regelnavn bliver til dansk tekst uden regelnavn', () => {
  const tekst = videoSendRaekkeFejl(regelFejl, 'standard')
  assert.equal(tekst, VIDEO_RAEKKE_AFVIST_TEKST)
  assert.doesNotMatch(tekst, /payload|bounds|v3|constraint|video_analyses/i)
  assert.equal(videoSendRaekkeFejl({ message: 'x', details: 'Failing row violates video_analyses_v3_payload_bounds' }), VIDEO_RAEKKE_AFVIST_TEKST)
})

test('2673: andre fejl beholder deres tekst, tom fejl får standardteksten', () => {
  assert.equal(videoSendRaekkeFejl({ message: 'Forbindelsen blev afbrudt. Prøv igen' }, 'standard'), 'Forbindelsen blev afbrudt. Prøv igen')
  assert.equal(videoSendRaekkeFejl({ code: '23514', message: 'andet check' }, 'standard'), 'andet check')
  assert.equal(videoSendRaekkeFejl({}, 'standard'), 'standard')
  assert.equal(videoSendRaekkeFejl(null, 'standard'), 'standard')
})

test('2673: atletens send bruger oversættelsen', () => {
  const src = readFileSync(new URL('./athlete/useVideoCoachBro.js', import.meta.url), 'utf8')
  assert.match(src, /videoSendRaekkeFejl\(saved\.error,/)
})
