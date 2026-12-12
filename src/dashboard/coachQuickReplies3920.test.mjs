import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import CoachQuickReplies, { mergeIntoDraft } from './CoachQuickReplies.mjs'
import { saveCoachTemplates } from './coachTemplateMessages.mjs'

// Ordre 3920: favoritsvar med ét tryk i beskedsvaret og check-in-svaret; teksten lægges i feltet og sendes aldrig af sig selv.
const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, v) } }

test('teksten lægges efter det, coachen allerede har skrevet, og erstatter et tomt felt', () => {
  assert.equal(mergeIntoDraft('', 'Flot uge'), 'Flot uge')
  assert.equal(mergeIntoDraft('   ', 'Flot uge'), 'Flot uge')
  assert.equal(mergeIntoDraft('Hej Mia \n', 'Flot uge'), 'Hej Mia\n\nFlot uge')
  assert.equal(mergeIntoDraft('Hej', 'Flot uge', ' '), 'Hej Flot uge')
})

test('favoritsvar står som knapper med atletens navn indsat, og for lange springes over', () => {
  const storage = store()
  saveCoachTemplates(storage, 'coach-x', [{ name: 'Flot', text: 'Flot uge, {atlet}' }, { name: 'Lang', text: 'x'.repeat(40) }])
  const html = renderToStaticMarkup(h(CoachQuickReplies, { coachId: 'coach-x', athleteName: 'Testatlet', current: '', maxLength: 30, onPick() {}, storage: () => storage }))
  assert.match(html, /data-favoritsvar/)
  assert.match(html, /<button type="button"[^>]*>Flot<\/button>/)
  assert.doesNotMatch(html, />Lang</)
})

test('uden skabeloner eller med ulæselige skabeloner vises de fem startsvar og Ret-knappen (ordre 3934, 3951)', () => {
  const buttons = html => (html.match(/<button/g) || []).length
  assert.equal(buttons(renderToStaticMarkup(h(CoachQuickReplies, { coachId: 'coach-x', onPick() {}, storage: store }))), 6)
  const bad = { getItem: () => '{', setItem() {} }
  assert.equal(buttons(renderToStaticMarkup(h(CoachQuickReplies, { coachId: 'coach-x', onPick() {}, storage: () => bad }))), 6)
  assert.equal(renderToStaticMarkup(h(CoachQuickReplies, { onPick() {}, readCoachId: () => '', storage: store })), '')
})

test('kun indsættelse: ingen send, ingen skrivning og begge svarflader bruger favoritsvar', () => {
  const read = n => readFileSync(new URL(n, import.meta.url), 'utf8')
  const source = read('./CoachQuickReplies.mjs')
  assert.doesNotMatch(source, /\.insert\(|\.from\(|setItem|saveCoachTemplates|onSubmit/)
  assert.match(read('./BeskederTab.jsx'), /CoachQuickReplies\.mjs[\s\S]*onPick=\{text => \{ setMessageInput\(text\)/)
  assert.match(read('../entropi2/checkin/CoachWeeklyCheckin.mjs'), /CoachQuickReplies\.mjs[\s\S]*onPick: setText/)
})
