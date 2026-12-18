// Ordre 4408: "Gem som billede". Rapporten tegnes på et canvas i browseren og gemmes som PNG. Ingen eksterne
// tjenester; kun de tal og den kommentar, atleten allerede ser.
export const BILLEDE_BREDDE = 1080
const MARGEN = 72
const FARVER = { bund: '#171714', tekst: '#edeae2', svag: '#b9b4a8', accent: '#e8c46a', streg: '#414139' }

// Afsnittene i samme rækkefølge som skærmen: højdepunkter, løft, vægt, logning, coachens kommentar.
export function rapportAfsnit(row) {
  const r = row?.data || {}
  const afsnit = []
  const hp = (r.hoejdepunkter || []).map(x => x.tekst).filter(Boolean)
  if (hp.length) afsnit.push({ titel: 'Højdepunkter', linjer: hp })
  const loeft = (r.loeft || []).map(l => l.tekst).filter(Boolean)
  if (loeft.length) afsnit.push({ titel: 'Løft', linjer: loeft })
  if (r.vaegt?.tekst) afsnit.push({ titel: 'Vægt', linjer: [r.vaegt.tekst] })
  const logning = [r.pas?.tekst, r.kost?.tekst].filter(Boolean)
  if (logning.length) afsnit.push({ titel: 'Logning', linjer: logning })
  const kommentar = String(row?.kommentar || '').trim()
  if (kommentar) afsnit.push({ titel: 'Coachens kommentar', linjer: [kommentar], kommentar: true })
  return afsnit
}

function ombryd(ctx, tekst, bredde) {
  const ud = []
  for (const afsnit of String(tekst).split('\n')) {
    let linje = ''
    for (const ord of afsnit.split(/\s+/).filter(Boolean)) {
      const proeve = linje ? `${linje} ${ord}` : ord
      if (linje && ctx.measureText(proeve).width > bredde) { ud.push(linje); linje = ord } else linje = proeve
    }
    ud.push(linje)
  }
  return ud
}

// Tegner på ctx og returnerer højden. Kaldes først med maal=true for at finde højden.
export function tegnRapport(ctx, row, { bredde = BILLEDE_BREDDE, maal = false } = {}) {
  const indre = bredde - 2 * MARGEN
  let y = MARGEN
  const skriv = (tekst, { font, farve, hoejde }) => {
    ctx.font = font
    for (const linje of ombryd(ctx, tekst, indre)) {
      y += hoejde
      if (!maal) { ctx.fillStyle = farve; ctx.fillText(linje, MARGEN, y) }
    }
  }
  if (!maal) { ctx.fillStyle = FARVER.bund; ctx.fillRect(0, 0, bredde, ctx.canvas?.height ?? 0) }
  skriv('Entropi fremgangsrapport', { font: '600 30px system-ui, sans-serif', farve: FARVER.svag, hoejde: 36 })
  skriv(String(row?.label || ''), { font: '700 60px system-ui, sans-serif', farve: FARVER.tekst, hoejde: 72 })
  for (const a of rapportAfsnit(row)) {
    y += 36
    if (!maal) { ctx.fillStyle = FARVER.streg; ctx.fillRect(MARGEN, y, indre, 2) }
    y += 12
    skriv(a.titel, { font: '700 34px system-ui, sans-serif', farve: a.kommentar ? FARVER.accent : FARVER.tekst, hoejde: 48 })
    for (const l of a.linjer) skriv(l, { font: `${a.kommentar ? 'italic ' : ''}400 32px system-ui, sans-serif`, farve: FARVER.tekst, hoejde: 44 })
  }
  return Math.ceil(y + MARGEN)
}

export function lavRapportCanvas(row, doc = globalThis.document) {
  const canvas = doc?.createElement?.('canvas')
  const ctx = canvas?.getContext?.('2d')
  if (!ctx) return null
  canvas.width = BILLEDE_BREDDE
  canvas.height = tegnRapport(ctx, row, { maal: true })
  tegnRapport(canvas.getContext('2d'), row)
  return canvas
}

export const billedNavn = row => `fremgangsrapport-${String(row?.periode_fra || 'rapport').slice(0, 7)}.png`

// Laver PNG'en og gemmer den som fil. Returnerer blob'en, eller null hvis browseren ikke kan.
export function gemRapportBillede(row, doc = globalThis.document) {
  const canvas = lavRapportCanvas(row, doc)
  if (!canvas || typeof canvas.toBlob !== 'function') return Promise.resolve(null)
  return new Promise(resolve => canvas.toBlob(blob => {
    if (!blob) return resolve(null)
    try {
      const url = URL.createObjectURL(blob)
      const a = doc.createElement('a')
      a.href = url; a.download = billedNavn(row)
      doc.body?.append?.(a); a.click(); a.remove?.()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { /* billedet er lavet; gemningen afgøres af browseren */ }
    resolve(blob)
  }, 'image/png'))
}
