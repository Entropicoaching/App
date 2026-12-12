import './reviewLoader.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mount, text } from './reviewDom.mjs'

// Ordre 2861: i den nye coachvisning (coachRyd) vises "Feedback gemt" kun, når der ligger en gemt retning (fokus eller næste sæt).
// Uden coachRyd er visningen uændret (de frosne coachRyd-baselineprøver kræver det).
async function visning(draft, coachRyd) {
  const {default: C} = await import('./VideoReviewModal.jsx')
  return text(mount(C,{coachRyd,coachId:'c',selectedAthlete:{id:'a',name:'A'},videoAnalysisReview:{id:'r',athlete_id:'a',status:'draft'},
    videoAnalysisFeedbackDraft:draft,videoAnalysisFeedbackDirty:false,videoBaselines:[],videoAnalyses:[]}).render())
}
// Ordre 3942p: 3922 erstattede Feedback gemt-knappen med Send til atleten. Intentionen fra 2861 består: tom feedback må aldrig se gemt ud.
test('2861: tom feedback ser ikke gemt ud, og Send til atleten er knappen', async () => {
  for (const coachRyd of [true, false]) {
    const tom = await visning({works:'',focus:'',next_set:''}, coachRyd)
    assert.match(tom, /Send til atleten/); assert.doesNotMatch(tom, /Feedback gemt ✓/)
    assert.doesNotMatch(await visning({works:'Lodret bane.',focus:'',next_set:''}, coachRyd), /Feedback gemt ✓/)
  }
})
test('2861: med fokus og cue står Send til atleten', async () => {
  assert.match(await visning({works:'',focus:'Brystet frem.',next_set:'Spænd overkroppen.'}, true), /Send til atleten/)
})
