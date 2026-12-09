// 3557: a changed athlete profile must not remount the open coach editor and drop
// unsaved fields. Actual StrictMode ReactDOM, synthetic profile and storage only.
import test from 'node:test'
import { lt } from '../lastTimeout.mjs'
import assert from 'node:assert/strict'
import * as vm from 'node:vm'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
if (!vm.SourceTextModule) {
 test('profile change keeps unsaved editor fields (serial isolated realm child)',{timeout:lt(180000)},()=>{
  const r=spawnSync(process.execPath,['--experimental-vm-modules','--test','--test-concurrency=1',fileURLToPath(import.meta.url)],{encoding:'utf8',timeout:lt(170000),env:{}})
  assert.equal(r.status,0,r.stdout+r.stderr)
 })
} else {
 const { mountFormPortal }=await import('./mealFormReact.fixture.mjs')
 const { memoryStorage }=await import('./portal.fixture.mjs')
 const { scope,profile }=await import('./generatorSql.fixture.mjs')
 const { FOODS }=await import('../foedevarer/index.mjs')
 const unavailable={from(){throw Error('synthetic unavailable')}}
 const p=athlete=>({enabled:true,athlete,today:scope.date,session:{user:{id:scope.coachId}},client:unavailable})
 const node=(ui,name)=>ui.host.querySelectorAll('input,select,textarea').find(n=>(n.name??n.getAttribute('name'))===name)
 const change=(ui,name,value)=>ui.invoke(node(ui,name),'onChange',{currentTarget:{value}})
 const notice=ui=>ui.host.querySelectorAll('p').find(n=>n.getAttribute('data-profil-aendret')!==null)

 test('changed profile recalculates but keeps unsaved template fields and says so',async()=>{
  const storage=memoryStorage()
  await mountFormPortal(storage,p(profile),async ui=>{
   await ui.open()
   await change(ui,'template-food-0-0',FOODS[0].id)
   await change(ui,'template-minGrams-0-0','55')
   await change(ui,'template-maxGrams-0-0','240')
   // A saved kcal target returns a new row with the same profile: nothing changes.
   await ui.render(p({...profile,kcal_target:2400}))
   assert.equal(node(ui,'template-minGrams-0-0').value,'55')
   assert.equal(notice(ui),undefined)
   // The returned row carries a bodyweight changed elsewhere: fields stay, change is shown.
   for(const athlete of [{...profile,bodyweight:84},{...profile,goal:'maintain'},{...profile,age:34},
     {...profile,training:{volume:'high',intensity:'high'}}]){
    await ui.render(p(athlete))
    assert.equal(node(ui,'template-minGrams-0-0').value,'55',JSON.stringify(athlete))
    assert.equal(node(ui,'template-maxGrams-0-0').value,'240')
    assert.ok(notice(ui),'profile change is shown')
    assert.match(notice(ui).textContent,/Dine ugemte måltidsvalg er bevaret/)
   }
   assert.equal([...storage.data].length,0,'nothing is written for a profile change')
  })
 })

 test('unsaved generated plan moves into the recalculated editor as meal choices',async()=>{
  const storage=memoryStorage()
  await mountFormPortal(storage,p(profile),async ui=>{
   await ui.open()
   for(let m=0;m<3;m++){
    await change(ui,`template-food-${m}-0`,FOODS[m].id)
    await change(ui,`template-minGrams-${m}-0`,'50')
    await change(ui,`template-maxGrams-${m}-0`,'300')
   }
   await ui.submit('Generér forslag')
   assert.equal(node(ui,'template-food-0-0'),undefined,'generated plan replaces the form')
   await ui.render(p({...profile,bodyweight:84}))
   assert.match(notice(ui).textContent,/beregnet igen ud fra den nye profil.*Dine ugemte måltidsvalg er bevaret/)
   for(let m=0;m<3;m++){
    assert.equal(node(ui,`template-food-${m}-0`).value,FOODS[m].id)
    assert.equal(node(ui,`template-minGrams-${m}-0`).value,'50')
    assert.equal(node(ui,`template-maxGrams-${m}-0`).value,'300')
   }
   assert.equal([...storage.data].length,0)
  })
 })
}
