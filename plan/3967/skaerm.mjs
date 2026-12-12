import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { pathToFileURL } from 'node:url'
import { writeFileSync } from 'node:fs'
const root = 'C:/Users/nugga/Hara-worker-worktrees/3967/'
const { default: KostplanAtlet } = await import(pathToFileURL(root + 'src/entropi2/kostplan/atlet/KostplanAtlet.mjs'))
const { setup } = await import(pathToFileURL(root + 'src/entropi2/kostplan/atlet/day.fixture.mjs'))
const { model } = setup(); await model.load()
const body = renderToStaticMarkup(h(KostplanAtlet, { enabled: true, controller: model }))
const html = (open) => `<body style="background:#111;color:#edeae2;font-family:sans-serif;margin:0">${open ? body.replace('<details aria-label="Dagens plan">', '<details aria-label="Dagens plan" open="">') : body}</body>`
writeFileSync(root + 'plan/3967/foldet.html', html(false)); writeFileSync(root + 'plan/3967/aaben.html', html(true))
