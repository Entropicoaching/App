import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { kostlogModel, kostlogView } from '../../src/entropi2/kostplan/coach/KostlogModPlan.mjs'
const days=[{date:'2026-12-13',label:'søn. 13. dec.',meals:[{name:'Morgenmad',kcal:500,recipeName:'Havregrød med skyr'},{name:'Frokost',kcal:700},{name:'Aftensmad',kcal:800}]},{date:'2026-12-14',label:'man. 14. dec.',meals:[{name:'Morgenmad',kcal:500}]}]
const logs=[{date:'2026-12-13',meal:'Havregrød med skyr',kcal:505},{date:'2026-12-13',meal:'Frokost',kcal:400},{date:'2026-12-13',meal:'Kage',kcal:300},{date:'2026-12-14',meal:'Morgenmad',kcal:510}]
writeFileSync('plan/3957/side.html','<meta charset=utf8><body style="font:16px sans-serif;margin:12px">'+renderToStaticMarkup(kostlogView(kostlogModel({days,mealLogs:logs,today:'2026-12-14'}))))
