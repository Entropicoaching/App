// Ordre 4605 (Marc 19. dec.: "tænker appen stadig kan forbedres så den er mere brugervenlig men samtidig har det
// professionelle Entropi look"). Ét sæt tokens og fælles byggeklodser til atletens skærme (plan\4492\UDTRYK.md).
// Farverne er tema.css' variabler, så mørkt og lyst tema følger med uden varmTema. Ikke til canvas: canvas forstår ikke var().

export const farve = {
  bg: 'var(--e-bg)', flade: 'var(--e-flade)', flade2: 'var(--e-flade2)', flade3: 'var(--e-flade3)',
  kant: 'var(--e-kant)', kant2: 'var(--e-kant2)',
  tekst: 'var(--e-tekst)', tekst2: 'var(--e-tekst2)', daempet: 'var(--e-daempet)',
  amber: 'var(--e-amber)', amber2: 'var(--e-amber2)', groen: 'var(--e-groen)', roed: 'var(--e-roed)',
  // Tonet amber flade (fx "som sidst") uden fast rgba.
  amberTone: 'color-mix(in srgb, var(--e-amber) 18%, transparent)',
}

export const skrift = {
  tekst: "'IBM Plex Sans', Arial, sans-serif",
  mono: "'IBM Plex Mono', Consolas, monospace",
  overskrift: "'Playfair Display', Georgia, serif",
}

// Fem trin; 11 er Marcs mindste tekst (13. nov.).
export const str = { etiket: 11, lille: 14, broed: 16, overskrift: 22, titel: 28 }

export const afstand = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 32 }

export const hjoerne = { knap: 8, kort: 12 }

export const skygge = { ingen: 'none', svaev: '0 4px 20px rgba(var(--e-bg-rgb), 0.55)' }

export const knapHoejde = { primaer: 52, sekundaer: 44 }

const knapBase = {
  boxSizing: 'border-box', width: '100%', borderRadius: hjoerne.knap, cursor: 'pointer',
  fontFamily: 'inherit', fontSize: str.broed, letterSpacing: 0, textTransform: 'none', padding: `${afstand.s}px ${afstand.l}px`,
}

export const klods = {
  knapPrimaer: { ...knapBase, minHeight: knapHoejde.primaer, background: farve.amber, color: farve.bg, border: 0, fontWeight: 600 },
  knapSekundaer: { ...knapBase, minHeight: knapHoejde.sekundaer, background: 'transparent', color: farve.tekst, border: `1px solid ${farve.kant2}`, fontWeight: 500 },
  kort: { background: farve.flade, border: `1px solid ${farve.kant}`, borderRadius: hjoerne.kort, padding: afstand.xl, marginBottom: afstand.l, boxShadow: skygge.ingen },
  sektionsOverskrift: { fontFamily: skrift.overskrift, fontSize: str.overskrift, lineHeight: 1.2, fontWeight: 400, color: farve.tekst, margin: `${afstand.xs}px 0 ${afstand.m}px` },
  etiket: { fontFamily: skrift.mono, fontSize: str.etiket, fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: farve.amber, marginBottom: afstand.s },
  tal: { fontSize: str.titel, lineHeight: 1.1, fontWeight: 600, color: farve.tekst, fontVariantNumeric: 'tabular-nums' },
  enhed: { fontSize: str.lille, fontWeight: 400, color: farve.tekst2, marginLeft: afstand.xs },
  tomTilstand: { border: `1px dashed ${farve.kant2}`, borderRadius: hjoerne.kort, padding: afstand.xl, marginBottom: afstand.l, color: farve.tekst2, fontSize: str.broed, lineHeight: 1.5 },
}

// Tal med enhed og tom tilstand som elementer; h er React.createElement fra kalderen (harnesser stubber react).
export const talMedEnhed = (h, tal, enhed, props = {}) =>
  h('span', { ...props, 'data-tal-med-enhed': '' }, h('span', { style: klods.tal }, tal), enhed ? h('span', { style: klods.enhed }, enhed) : null)

export const tomTilstand = (h, tekst, props = {}) =>
  h('p', { ...props, 'data-tom-tilstand': '', style: { ...klods.tomTilstand, ...props.style } }, tekst)

// Pas og Kost er CSS-skærme med låste kontrastprøver på deres egne filer; byggeklodserne lægges ovenpå som regler.
export const byggeklodserCss = {
  pas: `.e2-session .card{border-radius:${hjoerne.kort}px}
.e2-session button,.e2-session .plate-tool > summary{border-radius:${hjoerne.knap}px}
.e2-session .approve{min-height:${knapHoejde.primaer}px;font-size:${str.broed}px;font-weight:600}
.e2-session h2{font-family:${skrift.overskrift};font-weight:400}
`,
  kost: `[data-entropi2-athlete] .e2-nutrition .card{border-radius:${hjoerne.kort}px}
`,
}
