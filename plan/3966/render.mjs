// Skærmbillede af dagknapperne (mock): før viser 13. til 19., efter viser 14. til 20. Kun syntetisk.
import { writeFileSync } from 'node:fs'
import { danskDato } from '../../src/entropi2/kostplan/atlet/approvedShoppingModel.mjs'
const dag = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const uge = n0 => Array.from({ length: 7 }, (_, i) => dag('2026-12-13', n0 + i))
const side = (titel, dage, valgt) => `<meta charset=utf8><body style="font:16px sans-serif;background:#12120f;color:#edeae2;margin:12px"><h3>${titel}</h3><fieldset><legend>Dage til indkøb</legend>${dage.map(d => `<label style="display:block;min-height:44px"><input type=checkbox ${valgt.includes(d) ? 'checked' : ''}> ${danskDato(d)}</label>`).join('')}</fieldset>`
for (const [navn, dage] of [['foer', uge(0)], ['efter', uge(1)]]) {
  writeFileSync(`plan/3966/${navn}.html`, side(navn === 'foer' ? 'Før: knapper fra i dag (søn. 13.)' : 'Efter: knapper som valgt uge (man. 14.)', dage, uge(1)))
}
