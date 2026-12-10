// ORDRE 3661: selvproeve af sidefejl.mjs uden browser. Koer: node e2e/sidefejl.selvproeve.mjs
import { overvaag } from './sidefejl.mjs'
const lyt = {}
const page = { on: (h, f) => { lyt[h] = f } }
const sf = overvaag(page, 'prøve')
const msg = (url, tekst = 'Failed to load resource: the server responded with a status of 404 (Not Found)') => lyt.console({ type: () => 'error', text: () => tekst, location: () => ({ url }) })
msg('http://127.0.0.1:8991/functions/v1/u8-push')
const kendt = sf.fund().length
msg('http://127.0.0.1:8991/rest/v1/ukendt_tabel')
msg('http://127.0.0.1:8991/functions/v1/u8-push-andet')
lyt.pageerror(new Error('boom'))
const ukendt = sf.fund().length
const ok = kendt === 0 && ukendt === 3
console.log(ok ? 'SELVPROEVE PASS: kendt 404 tilladt, ukendt 404 og pageerror fejler' : `SELVPROEVE FAIL kendt=${kendt} ukendt=${ukendt}`)
process.exit(ok ? 0 : 1)
