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
test('2861: coachRyd, tom feedback ser ikke gemt ud', async () => {
  const tom = await visning({works:'',focus:'',next_set:''}, true)
  assert.match(tom, /Ingen feedback gemt/); assert.doesNotMatch(tom, /Feedback gemt ✓/)
  assert.match(await visning({works:'Lodret bane.',focus:'',next_set:''}, true), /Gemt, mangler retning/)
  assert.match(await visning({works:'',focus:'Brystet frem.',next_set:'Spænd overkroppen.'}, true), /Feedback gemt ✓/)
})
test('2861: uden coachRyd er knappen uændret', async () => {
  assert.match(await visning({works:'',focus:'',next_set:''}, false), /Feedback gemt ✓/)
})
