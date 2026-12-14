import { createElement as h } from 'react'
import { maaltidsTabel, mikroSum, KILDE_FRIDA } from '../foedevarer/naeringsopslag.mjs'

// 4163 (Marc 13. dec.): "fødevaredata for dette måltid ... er bare en tekst". Nu en tabel med gram,
// kcal, protein, kulhydrat, fedt og fibre pr. ingrediens og i alt, og måltidets vitaminer og mineraler.
// Makroerne er planens egne tal (samme som måltidets kcal-linje); fibre og mikrostoffer er Frida 5.5.
const control = { minHeight: 44, paddingBlock: 12, cursor: 'pointer', font: 'inherit', boxSizing: 'border-box' }
const fmt = value => value === null || value === undefined ? '?'
  : value.toLocaleString('da-DK', { maximumFractionDigits: value < 10 ? 1 : 0 })
const gramTekst = value => value === null ? '?' : value.toLocaleString('da-DK', { maximumFractionDigits: 1 })
const cell = { padding: '4px 4px', textAlign: 'right', whiteSpace: 'nowrap' }
const KOLONNER = [['gram', 'g'], ['energyKcal', 'kcal'], ['proteinG', 'Prot.'], ['carbohydrateG', 'Kulh.'], ['fatG', 'Fedt'], ['fibreG', 'Fibre']]

export default function MealFoodData({ meal, koen }) {
  const tabel = maaltidsTabel(meal)
  const mikro = mikroSum(meal.foods, { koen })
  const naermeste = tabel.raekker.filter(r => r.kilde?.slags === 'naermeste')
  const uden = tabel.raekker.filter(r => !r.kilde).map(r => r.navn)
  return h('details', { 'data-foedevaredata': '', style: { minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' } },
    h('summary', { style: control, 'aria-label': `${meal.name}: Fødevaredata for dette måltid` }, 'Fødevaredata for dette måltid'),
    h('div', { style: { overflowX: 'auto', maxWidth: '100%' } },
      h('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: 14 } },
        h('thead', null, h('tr', null,
          h('th', { scope: 'col', style: { ...cell, textAlign: 'left', whiteSpace: 'normal' } }, 'Fødevare'),
          ...KOLONNER.map(([key, label]) => h('th', { key, scope: 'col', style: cell }, label)))),
        h('tbody', null, ...tabel.raekker.map(r => h('tr', { key: r.id, style: { borderTop: '1px solid #414139' } },
          h('th', { scope: 'row', style: { ...cell, textAlign: 'left', whiteSpace: 'normal', fontWeight: 400 } },
            `${r.navn}${r.kilde?.slags === 'naermeste' ? ' *' : ''}${r.kilde ? '' : ' †'}`),
          ...KOLONNER.map(([key]) => h('td', { key, style: cell }, key === 'gram' ? gramTekst(r.gram) : fmt(r[key])))))),
        h('tfoot', null, h('tr', { style: { borderTop: '2px solid currentColor', fontWeight: 700 } },
          h('th', { scope: 'row', style: { ...cell, textAlign: 'left' } }, 'I alt'),
          ...KOLONNER.map(([key]) => h('td', { key, style: cell }, key === 'gram' ? gramTekst(tabel.total.gram) : fmt(tabel.total[key]))))))),
    h('p', { style: { fontSize: 14 } }, 'Gram er måltidets portion; retter du gram, følger tabellen med. Prot. = protein, Kulh. = kulhydrat, alle i gram.'),
    h('h4', { style: { marginBottom: 4 } }, 'Vitaminer og mineraler i måltidet'),
    h('dl', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.25rem 0.5rem', margin: 0, fontSize: 14 } },
      ...mikro.flatMap(s => [h('dt', { key: `${s.key}-l` }, s.label),
        h('dd', { key: s.key, style: { margin: 0 } }, s.value === null ? `ukendt (mangler for ${s.mangler.join(', ')})`
          : `${s.mindst ? 'mindst ' : ''}${fmt(s.value)} ${s.unit} · ${s.mindst ? 'mindst ' : ''}${s.procent} % af dagens anbefaling`)])),
    naermeste.map(r => h('p', { key: 'n' + r.id, style: { fontSize: 14 } }, `* ${r.navn} findes ikke i Frida; tallene er den nærmeste række: ${r.kilde.navn}.`)),
    uden.length > 0 && h('p', { style: { fontSize: 14 } }, `† ${uden.join(', ')} findes ikke i Frida. Fibre, vitaminer og mineraler regnes uden ${uden.length > 1 ? 'dem' : 'den'}.`),
    h('details', null,
      h('summary', { style: control, 'aria-label': `${meal.name}: Kilde` }, 'Kilde'),
      h('p', { style: { fontSize: 14 } }, KILDE_FRIDA + ' Referenceværdier pr. 100 g, ikke en måling af din portion eller et bestemt mærke.'),
      h('ul', { style: { fontSize: 14, paddingInlineStart: '1.25rem' } }, ...tabel.raekker.filter(r => r.kilde).map(r =>
        h('li', { key: r.id }, `${r.navn}: ${r.kilde.navn} (Frida-id ${r.kilde.foodId})`)))))
}
